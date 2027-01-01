import { Clock3, Home as HomeIcon, Settings2 } from 'lucide-react'
import { Tabs, TabsList, TabsTrigger } from './ui/tabs'

export type View = 'home' | 'history' | 'settings'

const NAV_ITEMS: { value: View; label: string; Icon: typeof HomeIcon }[] = [
  { value: 'home', label: '主页', Icon: HomeIcon },
  { value: 'history', label: '历史', Icon: Clock3 },
  { value: 'settings', label: '设置', Icon: Settings2 },
]

export function NavTabs({
  value,
  onChange,
}: {
  value: View
  onChange: (next: View) => void
}): React.JSX.Element {
  return (
    <Tabs value={value} onValueChange={(next) => onChange(next as View)}>
      <TabsList className="h-9 rounded-xl border border-border bg-muted/70 p-1 backdrop-blur-md">
        {NAV_ITEMS.map(({ value: id, label, Icon }) => (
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
