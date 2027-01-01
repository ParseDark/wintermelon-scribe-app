import { cn } from '../../lib/utils'

// 进度条：对齐 shadcn/ui Progress 的结构（data-slot），但不引 Radix ——
// 这里的额度展示是静态的，用原生 div + 宽度百分比就够，不需要动画/无障碍原语。
export function Progress({
  value,
  className,
  indicatorClassName,
}: {
  /** 0-100，超出会被夹到 [0, 100] */
  value: number
  className?: string
  indicatorClassName?: string
}): React.JSX.Element {
  const clamped = Math.min(100, Math.max(0, value))
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      data-slot="progress"
      className={cn('h-2 w-full overflow-hidden rounded-full bg-muted', className)}
    >
      <div
        data-slot="indicator"
        className={cn('h-full rounded-full transition-all', indicatorClassName)}
        style={{ width: `${clamped}%` }}
      />
    </div>
  )
}
