import { cn } from '../../lib/utils'

export function Card({ className, ...props }: React.ComponentProps<'section'>): React.JSX.Element {
  return (
    <section
      className={cn(
        'rounded-app border border-border bg-card text-card-foreground',
        'shadow-[0_1px_2px_rgba(0,0,0,0.04)]',
        className,
      )}
      {...props}
    />
  )
}

export function CardHeader({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-2">
      <div className="min-w-0">
        <h2 className="text-[13px] leading-tight font-semibold">{title}</h2>
        {description && (
          <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{description}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

export function CardBody({ className, ...props }: React.ComponentProps<'div'>): React.JSX.Element {
  return <div className={cn('flex flex-col gap-3 px-4 pt-1 pb-4', className)} {...props} />
}

// 卡片内的分隔行：左侧标签 + 右侧控件，用于开关这类紧凑项
export function Row({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="text-[13px]">{label}</div>
        {hint && <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

// 竖排字段：标签在上，控件在下，适合输入框
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string
  hint?: string
  error?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-[12px] font-medium text-muted-foreground">{label}</label>
      {children}
      {error ? (
        <span className="text-[11px] text-destructive">{error}</span>
      ) : (
        hint && <span className="text-[11px] text-muted-foreground">{hint}</span>
      )}
    </div>
  )
}
