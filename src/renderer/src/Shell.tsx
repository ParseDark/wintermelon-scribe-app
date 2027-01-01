import { useCallback, useEffect, useState } from 'react'
import type { AppConfig, PermissionsStatus } from '../../shared/ipc'
import { NavTabs, type View } from './components/NavTabs'
import { Home } from './pages/Home'
import { History } from './pages/History'
import { Settings } from './pages/Settings'
import { Onboarding } from './pages/Onboarding'
import logoUrl from './assets/logo-home.png'
import './App.css'

function Shell(): React.JSX.Element {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [permissions, setPermissions] = useState<PermissionsStatus | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [view, setView] = useState<View>('home')

  const refreshPermissions = useCallback((): void => {
    window.scribeBridge
      .checkPermissions()
      .then((next) => {
        setPermissions(next)
        setLoadError(null)
      })
      .catch((err) => {
        console.error('检查权限失败:', err)
        setLoadError('无法获取系统权限状态，请重试。')
      })
  }, [])

  const loadConfig = useCallback((): void => {
    window.scribeBridge
      .getConfig()
      .then((next) => {
        setConfig(next)
        setLoadError(null)
      })
      .catch((err) => {
        console.error('加载配置失败:', err)
        setLoadError('无法加载应用配置，请重试。')
      })
  }, [])

  useEffect(() => {
    loadConfig()
  }, [loadConfig])

  // 权限可能在应用运行期间被系统设置里撤销，回到前台时重新检测。
  useEffect(() => {
    refreshPermissions()
    window.addEventListener('focus', refreshPermissions)
    return () => window.removeEventListener('focus', refreshPermissions)
  }, [refreshPermissions])

  if (loadError && (!config || !permissions)) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="text-[13px] text-destructive">{loadError}</div>
        <button
          type="button"
          className="rounded-md border border-border bg-card px-3 py-1.5 text-[12px] font-medium hover:bg-accent"
          onClick={() => {
            setLoadError(null)
            loadConfig()
            refreshPermissions()
          }}
        >
          重试
        </button>
      </div>
    )
  }

  if (!config || !permissions) {
    return (
      <div className="flex h-full items-center justify-center text-[13px] text-muted-foreground">
        加载中...
      </div>
    )
  }

  // 缺少任一核心权限时应用无法工作，回到引导页处理，而不是停在主界面。
  // 这里刻意不看 needsRestart：那种情况权限其实已经给了，只是热键要等重启才生效，
  // 引导页会就地显示重启提示，没必要把已完成引导的用户整个打回引导流程。
  const permissionsGranted = permissions.microphone === 'granted' && permissions.accessibility

  if (!config.onboarded || !permissionsGranted) {
    return (
      <Onboarding
        config={config}
        // 已完成引导、仅因权限被撤销而回来时，直接从权限步骤开始。
        initialStep={config.onboarded ? 2 : 1}
        onComplete={(next) => {
          setConfig(next)
          refreshPermissions()
        }}
      />
    )
  }

  return (
    <div className="mx-auto flex h-full max-w-[720px] flex-col">
      {/* logo 为 40px（size-10），自带的留白已足够撑起头部高度，竖向 padding 相应收窄，
          避免头部变高——那和"面板整体更矮"的目标相反。 */}
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-background/70 px-6 py-2.5 backdrop-blur-xl">
        <div className="flex items-center gap-2.5">
          <img src={logoUrl} alt="" className="size-10 shrink-0 object-contain drop-shadow-sm" />
          <div className="flex items-center gap-2">
            <div className="text-[14.5px] font-semibold tracking-tight">冬瓜速记</div>
            <span className="rounded-full border border-border bg-accent/80 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-accent-foreground">
              LOCAL
            </span>
          </div>
        </div>
        <NavTabs value={view} onChange={setView} />
      </header>

      {view === 'home' && (
        <Home config={config} onNavigate={setView} needsRestart={permissions.needsRestart} />
      )}
      {view === 'history' && <History />}
      {view === 'settings' && <Settings config={config} onConfigChange={setConfig} />}
    </div>
  )
}

export default Shell
