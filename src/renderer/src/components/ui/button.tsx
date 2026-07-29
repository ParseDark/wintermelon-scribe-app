import { cn } from '../../lib/utils'

export function Button({
  className,
  variant = 'primary',
  ...props
}: React.ComponentProps<'button'> & { variant?: 'primary' | 'ghost' }): React.JSX.Element {
  return (
    <button
      className={cn(
        'inline-flex h-7 items-center justify-center gap-1.5 rounded-md px-3',
        'text-[12px] font-medium transition outline-none',
        'focus-visible:ring-2 focus-visible:ring-ring',
        'disabled:cursor-default disabled:opacity-55',
        variant === 'primary'
          ? 'bg-primary text-primary-foreground hover:brightness-110 active:brightness-95'
          : 'text-muted-foreground hover:bg-muted hover:text-foreground',
        className,
      )}
      {...props}
    />
  )
}
