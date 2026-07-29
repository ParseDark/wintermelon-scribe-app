import { Tabs, TabsList, TabsTrigger } from './ui/tabs'

export type View = 'home' | 'history' | 'settings'

const NAV_ITEMS: { value: View; label: string }[] = [
  { value: 'home', label: '主页' },
  { value: 'history', label: '历史' },
  { value: 'settings', label: '设置' },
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
      <TabsList>
        {NAV_ITEMS.map((item) => (
          <TabsTrigger key={item.value} value={item.value}>
            {item.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}
