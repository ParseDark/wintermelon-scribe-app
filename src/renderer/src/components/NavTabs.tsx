import { Clock3, Home as HomeIcon, Settings2 } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { Tabs, TabsList, TabsTrigger } from './ui/tabs'

export type View = 'home' | 'history' | 'settings'

export function NavTabs({
  value,
  onChange,
}: {
  value: View
  onChange: (next: View) => void
}): React.JSX.Element {
  const { t } = useI18n()
  const items: { value: View; label: string; Icon: typeof HomeIcon }[] = [
    { value: 'home', label: t('主页', 'Home'), Icon: HomeIcon },
    { value: 'history', label: t('历史', 'History'), Icon: Clock3 },
    { value: 'settings', label: t('设置', 'Settings'), Icon: Settings2 },
  ]

  return (
    <Tabs value={value} onValueChange={(next) => onChange(next as View)}>
      <TabsList className="h-9 rounded-xl border border-border bg-muted/70 p-1 backdrop-blur-md">
        {items.map(({ value: id, label, Icon }) => (
          <TabsTrigger
            key={id}
            value={id}
            className="gap-1.5 rounded-lg px-3 py-1 text-[12.5px] font-medium transition-all"
          >
            <Icon className="size-3.5" />
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}
