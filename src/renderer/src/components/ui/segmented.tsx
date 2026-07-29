import { cn } from '../../lib/utils'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  hint?: string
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
    <div
      role="radiogroup"
      className="inline-flex w-full gap-1 rounded-lg border border-border bg-muted p-1"
    >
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
              'flex-1 rounded-md px-3 py-1.5 text-[12px] transition-colors outline-none',
              'focus-visible:ring-2 focus-visible:ring-ring',
              active
                ? 'bg-card font-semibold text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.10)]'
                : 'font-medium text-muted-foreground hover:text-foreground',
            )}
          >
            <span className="block truncate">{option.label}</span>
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
