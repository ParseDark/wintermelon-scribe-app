import * as SwitchPrimitive from '@radix-ui/react-switch'
import { cn } from '../../lib/utils'

// 尺寸与配色对齐 macOS 原生开关（扁长胶囊 + 绿色选中态）
export function Switch({
  className,
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root>): React.JSX.Element {
  return (
    <SwitchPrimitive.Root
      className={cn(
        'peer inline-flex h-[26px] w-[42px] shrink-0 cursor-pointer items-center rounded-full',
        'border-2 border-transparent transition-colors outline-none',
        'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
        'disabled:cursor-not-allowed disabled:opacity-50',
        'ui-on:bg-success ui-off:bg-muted',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          'pointer-events-none block h-[22px] w-[22px] rounded-full bg-white shadow-sm',
          'transition-transform ui-on:translate-x-4 ui-off:translate-x-0',
        )}
      />
    </SwitchPrimitive.Root>
  )
}
