import { useCallback, useEffect, useState } from 'react'
import type { AppConfig, PermissionsStatus } from '../../shared/ipc'
import { NavTabs, type View } from './components/NavTabs'
import { Home } from './pages/Home'
import { History } from './pages/History'
import { Settings } from './pages/Settings'
import { Onboarding } from './pages/Onboarding'
import './App.css'

function Shell(): React.JSX.Element {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [permissions, setPermissions] = useState<PermissionsStatus | null>(null)
  const [view, setView] = useState<View>('home')

  const refreshPermissions = useCallback((): void => {
    window.scribeBridge.checkPermissions().then(setPermissions)
  }, [])

  useEffect(() => {
    window.scribeBridge.getConfig().then(setConfig)
  }, [])

  // 权限可能在应用运行期间被系统设置里撤销，回到前台时重新检测。
  useEffect(() => {
    refreshPermissions()
    window.addEventListener('focus', refreshPermissions)
    return () => window.removeEventListener('focus', refreshPermissions)
  }, [refreshPermissions])

  if (!config || !permissions) {
    return (
      <div className="flex h-full items-center justify-center text-[13px] text-muted-foreground">
        加载中...
      </div>
    )
  }

  // 缺少任一核心权限时应用无法工作，回到引导页处理，而不是停在主界面。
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
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-background/85 px-6 py-3.5 backdrop-blur-xl">
        <div className="flex items-center gap-2">
          <div className="flex size-6 items-center justify-center rounded-md bg-primary text-[13px]">
            🍉
          </div>
          <div className="text-[14px] font-semibold tracking-tight">冬瓜速记</div>
        </div>
        <NavTabs value={view} onChange={setView} />
      </header>

      {view === 'home' && <Home config={config} onNavigate={setView} />}
      {view === 'history' && <History />}
      {view === 'settings' && <Settings config={config} onConfigChange={setConfig} />}
    </div>
  )
}

export default Shell
