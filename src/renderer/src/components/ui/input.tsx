import { cn } from '../../lib/utils'

export function Input({ className, ...props }: React.ComponentProps<'input'>): React.JSX.Element {
  return (
    <input
      className={cn(
        'h-8 w-full rounded-md border border-border bg-input px-2.5',
        'text-[13px] text-foreground outline-none transition',
        'placeholder:text-muted-foreground',
        'focus:border-ring focus:ring-2 focus:ring-ring/25',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  )
}

export function Textarea({
  className,
  ...props
}: React.ComponentProps<'textarea'>): React.JSX.Element {
  return (
    <textarea
      className={cn(
        'w-full resize-y rounded-md border border-border bg-input px-2.5 py-2',
        'text-[13px] leading-relaxed text-foreground outline-none transition',
        'placeholder:text-muted-foreground',
        'focus:border-ring focus:ring-2 focus:ring-ring/25',
        className,
      )}
      {...props}
    />
  )
}
