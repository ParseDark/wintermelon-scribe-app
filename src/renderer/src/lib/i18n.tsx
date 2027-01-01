import { createContext, useContext, useEffect, useState } from 'react'

export type Locale = 'zh' | 'en'

const STORAGE_KEY = 'feiniao-locale'

function detectInitialLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'zh' || saved === 'en') return saved
  } catch {
    // ignore storage errors
  }
  if (typeof navigator !== 'undefined' && /^zh/i.test(navigator.language)) {
    return 'zh'
  }
  return 'en'
}

interface I18nContextValue {
  locale: Locale
  setLocale: (next: Locale) => void
  t: (zh: string, en: string) => string
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'zh',
  setLocale: () => {},
  t: (zh) => zh,
})

export function I18nProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [locale, setLocaleState] = useState<Locale>(detectInitialLocale)

  const setLocale = (next: Locale): void => {
    setLocaleState(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // ignore storage errors
    }
  }

  useEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en'
    document.title = locale === 'zh' ? '飞鸟速记' : 'Feiniao Scribe'
  }, [locale])

  const t = (zh: string, en: string): string => (locale === 'zh' ? zh : en)

  return (
    <I18nContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </I18nContext.Provider>
  )
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext)
}
