import { useEffect, useState } from 'react'
import type { AppConfig } from '../../shared/ipc'
import { NavTabs, type View } from './components/NavTabs'
import { Home } from './pages/Home'
import { History } from './pages/History'
import { Settings } from './pages/Settings'
import { Onboarding } from './pages/Onboarding'
import './App.css'

function Shell(): React.JSX.Element {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [view, setView] = useState<View>('home')

  useEffect(() => {
    window.scribeBridge.getConfig().then(setConfig)
  }, [])

  if (!config) {
    return (
      <div className="flex h-full items-center justify-center text-[13px] text-muted-foreground">
        加载中...
      </div>
    )
  }

  if (!config.onboarded) {
    return <Onboarding config={config} onComplete={setConfig} />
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
