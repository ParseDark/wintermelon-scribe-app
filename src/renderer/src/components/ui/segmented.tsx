import { cn } from '../../lib/utils'
import { FastMark } from '../FastMark'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  hint?: string
  /** 给「快速」这类选项加右上角闪电角标。由调用方决定，控件本身不猜标签含义。 */
  mark?: boolean
}

// macOS 风格分段控件。相比下拉框，选项少时能直接看到全部候选项，
// 也省掉一次点击。
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: SegmentedOption<T>[]
  onChange: (next: T) => void
}): React.JSX.Element {
  return (
    <div role="radiogroup" className="inline-flex w-full gap-0.5 rounded-md bg-muted p-1">
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'flex-1 rounded-sm px-3 py-1.5 text-[12px] transition-colors outline-none',
              'focus-visible:ring-[3px] focus-visible:ring-ring/50',
              active
                ? 'bg-card font-semibold text-foreground shadow-sm'
                : 'font-medium text-muted-foreground hover:text-foreground',
            )}
          >
            {/* 角标锚在文字上而不是按钮上：按钮是 flex-1 撑满的，锚在按钮上闪电会
                飘到离「快速」两个字很远的右边缘。 */}
            <span className="relative inline-block max-w-full truncate">
              {option.label}
              {option.mark && <FastMark />}
            </span>
            {option.hint && (
              <span className="mt-0.5 block truncate text-[10px] font-normal text-muted-foreground">
                {option.hint}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
