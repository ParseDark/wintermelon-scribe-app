import { useRef, useState } from 'react'
import { Download, RefreshCw } from 'lucide-react'
import { check, type Update } from '@tauri-apps/plugin-updater'
import { relaunch } from '@tauri-apps/plugin-process'
import { useI18n } from '../lib/i18n'
import { Button } from './ui/button'
import { Row } from './ui/field'

type UpdatePhase =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'up-to-date' }
  | { kind: 'available'; version: string; body?: string }
  | { kind: 'downloading'; version: string; downloaded: number; total: number | null }
  | { kind: 'installing'; version: string }
  | { kind: 'error'; message: string }

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function UpdateRow({ appVersion }: { appVersion: string | null }): React.JSX.Element {
  const { t } = useI18n()
  const [phase, setPhase] = useState<UpdatePhase>({ kind: 'idle' })
  const pendingUpdateRef = useRef<Update | null>(null)

  async function handleCheck(): Promise<void> {
    setPhase({ kind: 'checking' })
    try {
      const update = await check()
      if (!update) {
        pendingUpdateRef.current = null
        setPhase({ kind: 'up-to-date' })
        return
      }
      pendingUpdateRef.current = update
      setPhase({
        kind: 'available',
        version: update.version,
        body: update.body ?? undefined,
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setPhase({ kind: 'error', message: msg })
    }
  }

  async function handleInstall(): Promise<void> {
    const update = pendingUpdateRef.current
    if (!update) return
    let downloaded = 0
    let total: number | null = null
    setPhase({ kind: 'downloading', version: update.version, downloaded, total })
    try {
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          total = event.data.contentLength ?? null
          setPhase({ kind: 'downloading', version: update.version, downloaded, total })
        } else if (event.event === 'Progress') {
          downloaded += event.data.chunkLength
          setPhase({ kind: 'downloading', version: update.version, downloaded, total })
        } else if (event.event === 'Finished') {
          setPhase({ kind: 'installing', version: update.version })
        }
      })
      await relaunch()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setPhase({ kind: 'error', message: msg })
    }
  }

  let hint: string
  switch (phase.kind) {
    case 'idle':
      hint = t(`当前版本 v${appVersion ?? '...'}`, `Current version v${appVersion ?? '...'}`)
      break
    case 'checking':
      hint = t('正在检查 GitHub 最新版本...', 'Checking for updates...')
      break
    case 'up-to-date':
      hint = t(
        `已是最新版本（v${appVersion ?? '...'}）`,
        `Up to date (v${appVersion ?? '...'})`,
      )
      break
    case 'available':
      hint = t(
        `发现新版本 v${phase.version}，点击下载并自动重启更新`,
        `New version v${phase.version} available`,
      )
      break
    case 'downloading': {
      const progress =
        phase.total && phase.total > 0
          ? `${Math.min(100, Math.round((phase.downloaded / phase.total) * 100))}%`
          : formatBytes(phase.downloaded)
      hint = t(`正在下载 v${phase.version}：${progress}`, `Downloading v${phase.version}: ${progress}`)
      break
    }
    case 'installing':
      hint = t(`正在安装 v${phase.version} 并重启...`, `Installing v${phase.version}...`)
      break
    case 'error':
      hint = t(`检查失败：${phase.message}`, `Update error: ${phase.message}`)
      break
  }

  return (
    <Row label={t('软件更新', 'Software Update')} hint={hint}>
      {phase.kind === 'available' ? (
        <Button type="button" size="sm" onClick={() => void handleInstall()}>
          <Download className="h-3.5 w-3.5" />
          {t('下载并更新', 'Download & Update')}
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={
            phase.kind === 'checking' ||
            phase.kind === 'downloading' ||
            phase.kind === 'installing'
          }
          onClick={() => void handleCheck()}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${phase.kind === 'checking' ? 'animate-spin' : ''}`}
          />
          {phase.kind === 'checking'
            ? t('检查中...', 'Checking...')
            : t('检查更新', 'Check for Updates')}
        </Button>
      )}
    </Row>
  )
}
