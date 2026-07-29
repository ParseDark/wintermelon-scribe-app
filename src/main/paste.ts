import { clipboard } from 'electron'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const MAX_RETRIES = 3

// 这里只发送一次 ⌘V。之前脚本内部的 `on error` 分支会再补发一次按键，叠加外层
// 重试循环后，一次成功但超时的粘贴会被重复注入到光标处。宁可失败也不要重复粘贴。
const PASTE_SCRIPT = `
tell application "System Events"
  delay 0.2
  keystroke "v" using command down
  delay 0.1
end tell
`

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function verifyClipboard(expected: string): boolean {
  return clipboard.readText().trim().includes(expected.trim())
}

type PasteOutcome = 'ok' | 'retryable' | 'fatal'

async function runPasteScript(): Promise<PasteOutcome> {
  try {
    await execFileAsync('osascript', ['-e', PASTE_SCRIPT], { timeout: 8000 })
    return 'ok'
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const lower = message.toLowerCase()

    if (lower.includes('not allowed') || lower.includes('authorized')) {
      console.error('检测到权限问题，请检查辅助功能权限')
      return 'fatal'
    }

    // 超时意味着按键可能已经送达、只是脚本没能正常退出。此时重试会造成重复粘贴，
    // 因此一律当作不可重试。
    const timedOut = (error as { killed?: boolean }).killed === true || lower.includes('etimedout')
    if (timedOut) {
      console.error('[paste] osascript 超时，无法确认粘贴结果，放弃重试以避免重复输入')
      return 'fatal'
    }

    return 'retryable'
  }
}

export async function pasteToCursor(text: string): Promise<boolean> {
  clipboard.writeText(text)

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    if (!verifyClipboard(text)) {
      clipboard.writeText(text)
      await sleep(200)
    }

    const outcome = await runPasteScript()
    if (outcome === 'ok') {
      await sleep(300)
      return true
    }
    if (outcome === 'fatal') return false

    if (attempt < MAX_RETRIES - 1) {
      await sleep(800 + attempt * 300)
    }
  }

  // 保留剪贴板内容，失败时用户还能手动 ⌘V，不至于丢失整段转录结果。
  return false
}
