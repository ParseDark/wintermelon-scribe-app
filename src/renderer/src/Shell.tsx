import { useCallback, useEffect, useState } from 'react'
import type { AppConfig, PermissionsStatus } from '../../shared/ipc'
import { I18nProvider, useI18n } from './lib/i18n'
import { NavTabs, type View } from './components/NavTabs'
import { Home } from './pages/Home'
import { History } from './pages/History'
import { Settings } from './pages/Settings'
import { Onboarding } from './pages/Onboarding'
import logoUrl from './assets/logo-home.png'
import './App.css'

function ShellContent(): React.JSX.Element {
  const { t } = useI18n()
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [permissions, setPermissions] = useState<PermissionsStatus | null>(null)
  const [loadError, setLoadError] = useState<'permissions' | 'config' | null>(null)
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
        setLoadError('permissions')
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
        setLoadError('config')
      })
  }, [])

  useEffect(() => {
    loadConfig()
  }, [loadConfig])

  useEffect(() => {
    refreshPermissions()
    window.addEventListener('focus', refreshPermissions)
    return () => window.removeEventListener('focus', refreshPermissions)
  }, [refreshPermissions])

  if (loadError && (!config || !permissions)) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="text-[13px] text-destructive">
          {loadError === 'permissions'
            ? t('无法获取系统权限状态，请重试。', 'Unable to check system permissions. Please retry.')
            : t('无法加载应用配置，请重试。', 'Unable to load app settings. Please retry.')}
        </div>
        <button
          type="button"
          className="rounded-md border border-border bg-card px-3 py-1.5 text-[12px] font-medium hover:bg-accent"
          onClick={() => {
            setLoadError(null)
            loadConfig()
            refreshPermissions()
          }}
        >
          {t('重试', 'Retry')}
        </button>
      </div>
    )
  }

  if (!config || !permissions) {
    return (
      <div className="flex h-full items-center justify-center text-[13px] text-muted-foreground">
        {t('加载中...', 'Loading...')}
      </div>
    )
  }

  const permissionsGranted = permissions.microphone === 'granted' && permissions.accessibility

  if (!config.onboarded || !permissionsGranted) {
    return (
      <Onboarding
        config={config}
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
          <div className="text-[14.5px] font-semibold tracking-tight">
            {t('飞鸟速记', 'Feiniao Scribe')}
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

function Shell(): React.JSX.Element {
  return (
    <I18nProvider>
      <ShellContent />
    </I18nProvider>
  )
}

export default Shell
