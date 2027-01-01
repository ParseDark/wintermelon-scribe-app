import * as SelectPrimitive from '@radix-ui/react-select'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '../../lib/utils'

/**
 * 单选下拉框。样式对齐 Input（同样的高度、圆角、focus 环），这样和相邻输入框
 * 放在一行时不会高低不齐。
 */
export function Select({
  value,
  onValueChange,
  options,
  placeholder,
  disabled,
  className,
}: {
  value: string
  onValueChange: (value: string) => void
  options: string[]
  placeholder?: string
  disabled?: boolean
  className?: string
}): React.JSX.Element {
  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectPrimitive.Trigger
        data-slot="select-trigger"
        className={cn(
          'flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-input px-3',
          'text-[13px] text-foreground shadow-xs outline-none transition-[color,box-shadow]',
          'data-[placeholder]:text-muted-foreground',
          'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
          'disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
      >
        {/* 值可能比容器长（模型名往往很长），截断而不是把箭头挤出去 */}
        <span className="truncate text-left">
          <SelectPrimitive.Value placeholder={placeholder} />
        </span>
        <SelectPrimitive.Icon asChild>
          <ChevronDown size={14} className="shrink-0 text-muted-foreground" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>

      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          className={cn(
            'z-50 max-h-[280px] min-w-[var(--radix-select-trigger-width)] overflow-hidden',
            'rounded-md border border-border bg-popover text-popover-foreground shadow-md',
          )}
        >
          <SelectPrimitive.Viewport className="p-1">
            {options.map((option) => (
              <SelectPrimitive.Item
                key={option}
                value={option}
                className={cn(
                  'relative flex cursor-default select-none items-center gap-2 rounded-sm py-1.5 pr-2 pl-7',
                  'text-[13px] outline-none',
                  'data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground',
                )}
              >
                <SelectPrimitive.ItemIndicator className="absolute left-2 flex items-center">
                  <Check size={13} />
                </SelectPrimitive.ItemIndicator>
                <SelectPrimitive.ItemText>{option}</SelectPrimitive.ItemText>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  )
}
