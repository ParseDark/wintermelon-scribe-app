#!/usr/bin/env node
// 把 release/ 目录下打包好的 dmg 上传到 Cloudflare R2。
// 直接调用 R2 的 S3 REST API（https://developers.cloudflare.com/r2/api/s3/api/），
// 用 Node 内置 fetch + crypto 做 AWS SigV4 签名，不依赖任何第三方包。
//
// 用法：
//   node scripts/upload-release-to-r2.mjs
//   node scripts/upload-release-to-r2.mjs --dir ./release --version 0.2.2
//
// 密钥从 .env 读取，不要写进代码或命令行参数：
//   R2_ACCOUNT_ID=...              Cloudflare 账号 ID
//   R2_ACCESS_KEY_ID=...           R2 API 令牌 Access Key ID
//   R2_SECRET_ACCESS_KEY=...       R2 API 令牌 Secret Access Key
//   R2_BUCKET=wintermelon-scribe-app

import { createHash, createHmac } from 'node:crypto'
import { readdirSync, statSync } from 'node:fs'
import { open as openFile } from 'node:fs/promises'
import { execSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import 'dotenv/config'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(__dirname, '..')

// 分片上传参数：与之前七牛的 8MB 分片保持一致（R2 要求分片 >= 5MB，最后一片除外）
const PART_SIZE = 8 * 1024 * 1024

// 只上传 dmg 安装包（arm64 + x64），不上传 zip / blockmap / yml 等其他产物
const UPLOAD_EXTENSIONS = new Set(['.dmg'])

function parseArgs(argv) {
  const args = { dir: 'release', version: undefined }
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--dir') args.dir = argv[++i]
    else if (argv[i] === '--version') args.version = argv[++i]
  }
  return args
}

function requireEnv(name) {
  const value = process.env[name]
  if (!value) {
    console.error(`缺少环境变量 ${name}，请在 .env 中配置`)
    process.exit(1)
  }
  return value
}

function listReleaseAssets(dir) {
  return readdirSync(dir)
    .filter((name) => UPLOAD_EXTENSIONS.has(path.extname(name)))
    .filter((name) => statSync(path.join(dir, name)).isFile())
}

function formatBytes(bytes) {
  const mb = bytes / 1024 / 1024
  return `${mb.toFixed(1)}MB`
}

// ---- AWS SigV4 签名（S3 服务，region 固定为 R2 的 auto）----

function uriEncode(str) {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  )
}

function encodePath(pathname) {
  return pathname.split('/').map(uriEncode).join('/')
}

function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex')
}

function hmacSha256(key, data) {
  return createHmac('sha256', key).update(data).digest()
}

function signingKey(secretAccessKey, dateStamp, region, service) {
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp)
  const kRegion = hmacSha256(kDate, region)
  const kService = hmacSha256(kRegion, service)
  return hmacSha256(kService, 'aws4_request')
}

function canonicalQueryString(query) {
  return Object.keys(query)
    .sort()
    .map((k) => `${uriEncode(k)}=${uriEncode(query[k] ?? '')}`)
    .join('&')
}

async function s3Request({ method, key, query = {}, extraHeaders = {}, body, s3 }) {
  const region = 'auto'
  const service = 's3'
  const objectPath = key ? `/${s3.bucket}/${key}` : `/${s3.bucket}`
  const canonicalUri = encodePath(objectPath)
  const queryString = canonicalQueryString(query)
  const url = new URL(`${s3.endpoint}${canonicalUri}${queryString ? `?${queryString}` : ''}`)

  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '')
  const dateStamp = amzDate.slice(0, 8)
  const payloadHash = extraHeaders['x-amz-content-sha256'] ?? sha256Hex(body ?? '')

  const canonicalHeaders = {
    host: url.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    ...extraHeaders,
  }
  const sortedHeaderNames = Object.keys(canonicalHeaders).sort()
  const canonicalHeadersString = sortedHeaderNames
    .map((name) => `${name.toLowerCase()}:${canonicalHeaders[name].trim()}\n`)
    .join('')
  const signedHeaders = sortedHeaderNames.map((name) => name.toLowerCase()).join(';')

  const canonicalRequest = [
    method,
    canonicalUri,
    queryString,
    canonicalHeadersString,
    signedHeaders,
    payloadHash,
  ].join('\n')

  const scope = `${dateStamp}/${region}/${service}/aws4_request`
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join('\n')

  const signature = hmacSha256(
    signingKey(s3.secretAccessKey, dateStamp, region, service),
    stringToSign,
  ).toString('hex')

  const headers = {
    ...extraHeaders,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    authorization: `AWS4-HMAC-SHA256 Credential=${s3.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  }

  return fetch(url, { method, headers, body: body ?? undefined })
}

// ---- R2 分片上传（S3 API：CreateMultipartUpload / UploadPart / CompleteMultipartUpload）----

async function createMultipartUpload(s3, key) {
  const res = await s3Request({ method: 'POST', key, query: { uploads: '' }, s3 })
  const xml = await res.text()
  if (!res.ok) {
    throw new Error(`CreateMultipartUpload 失败 [${res.status}]: ${xml}`)
  }
  const match = xml.match(/<UploadId>([^<]+)<\/UploadId>/)
  if (!match) {
    throw new Error(`解析 UploadId 失败: ${xml}`)
  }
  return match[1]
}

async function uploadPart(s3, key, uploadId, partNumber, data) {
  const contentMd5 = createHash('md5').update(data).digest('base64')
  const res = await s3Request({
    method: 'PUT',
    key,
    query: { partNumber, uploadId },
    extraHeaders: { 'content-md5': contentMd5 },
    body: data,
    s3,
  })
  await res.arrayBuffer()
  if (!res.ok) {
    throw new Error(`UploadPart #${partNumber} 失败 [${res.status}]`)
  }
  const etag = res.headers.get('etag')
  if (!etag) {
    throw new Error(`UploadPart #${partNumber} 未返回 ETag`)
  }
  return etag
}

async function completeMultipartUpload(s3, key, uploadId, parts) {
  const xml =
    '<CompleteMultipartUpload>' +
    parts
      .map(
        (p) =>
          `<Part><PartNumber>${p.partNumber}</PartNumber><ETag>${p.etag}</ETag></Part>`,
      )
      .join('') +
    '</CompleteMultipartUpload>'
  const res = await s3Request({
    method: 'POST',
    key,
    query: { uploadId },
    extraHeaders: { 'content-type': 'application/xml' },
    body: xml,
    s3,
  })
  const respXml = await res.text()
  if (!res.ok) {
    throw new Error(`CompleteMultipartUpload 失败 [${res.status}]: ${respXml}`)
  }
  return respXml.match(/<Key>([^<]+)<\/Key>/)?.at(1) ?? key
}

async function abortMultipartUpload(s3, key, uploadId) {
  try {
    const res = await s3Request({ method: 'DELETE', key, query: { uploadId }, s3 })
    await res.arrayBuffer()
  } catch {
    // 清理失败不影响主流程报错
  }
}

async function uploadMultipart(s3, key, filePath, onProgress) {
  const fileSize = statSync(filePath).size
  const uploadId = await createMultipartUpload(s3, key)
  const parts = []
  const handle = await openFile(filePath, 'r')
  try {
    let partNumber = 1
    let offset = 0
    while (offset < fileSize) {
      const length = Math.min(PART_SIZE, fileSize - offset)
      const buffer = Buffer.alloc(length)
      await handle.read(buffer, 0, length, offset)
      const etag = await uploadPart(s3, key, uploadId, partNumber, buffer)
      parts.push({ partNumber, etag })
      offset += length
      partNumber += 1
      onProgress?.(offset)
    }
  } catch (err) {
    await abortMultipartUpload(s3, key, uploadId)
    throw err
  } finally {
    await handle.close()
  }
  await completeMultipartUpload(s3, key, uploadId, parts)
}

// ---- 主流程 ----

async function ensureBucket(s3) {
  const res = await s3Request({ method: 'HEAD', key: '', s3 })
  await res.arrayBuffer()
  if (!res.ok) {
    console.error(
      `无法访问 R2 bucket "${s3.bucket}"（HTTP ${res.status}）\n` +
        '请确认：\n' +
        '  1. .env 中 R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY 配置正确\n' +
        '  2. R2 API 令牌已授予该 bucket 的「对象读写」权限（Dashboard → R2 → 管理 API 令牌）\n' +
        '  3. bucket 已创建，例如：wrangler r2 bucket create wintermelon-scribe-app',
    )
    process.exit(1)
  }
}

async function uploadOne(s3, { keyPrefix }, filePath) {
  const fileName = path.basename(filePath)
  const key = `${keyPrefix}/${fileName}`
  const fileSize = statSync(filePath).size
  let lastPercent = -1
  const onProgress = (loaded) => {
    const percent = Math.floor((loaded / fileSize) * 100)
    if (percent !== lastPercent) {
      lastPercent = percent
      process.stdout.write(`\r  ${fileName}: ${percent}% (${formatBytes(loaded)}/${formatBytes(fileSize)})`)
    }
  }

  try {
    await uploadMultipart(s3, key, filePath, onProgress)
  } finally {
    process.stdout.write('\n')
  }
  return key
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const releaseDir = path.isAbsolute(args.dir) ? args.dir : path.join(projectRoot, args.dir)

  const version = args.version || JSON.parse(
    execSync('node -p "JSON.stringify(require(\'./package.json\').version)"', { cwd: projectRoot, encoding: 'utf8' }),
  )

  const accountId = requireEnv('R2_ACCOUNT_ID')
  const accessKeyId = requireEnv('R2_ACCESS_KEY_ID')
  const secretAccessKey = requireEnv('R2_SECRET_ACCESS_KEY')
  const bucket = process.env.R2_BUCKET || 'wintermelon-scribe-app'

  // R2 API 令牌固定为 32 位 Access Key ID，提前校验避免收到晦涩的 400 错误
  if (accessKeyId.length !== 32) {
    console.error(
      `R2_ACCESS_KEY_ID 长度异常（当前 ${accessKeyId.length} 位，应为 32 位），` +
        '请在 .env 中填入真实令牌（Dashboard → R2 → 管理 API 令牌）',
    )
    process.exit(1)
  }

  const s3 = {
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    bucket,
    accessKeyId,
    secretAccessKey,
  }

  await ensureBucket(s3)

  const assets = listReleaseAssets(releaseDir)
  if (assets.length === 0) {
    console.error(`${releaseDir} 下没有找到 .dmg 文件，先跑 npm run build:mac`)
    process.exit(1)
  }

  const keyPrefix = `releases/v${version}`
  console.log(`上传 ${assets.length} 个文件到 r2://${bucket}/${keyPrefix}/`)

  for (const fileName of assets) {
    const filePath = path.join(releaseDir, fileName)
    const key = await uploadOne(s3, { keyPrefix }, filePath)
    console.log(`  ✓ ${key}`)
  }

  console.log('全部上传完成')
}

main().catch((err) => {
  console.error(err.message || err)
  process.exit(1)
})
