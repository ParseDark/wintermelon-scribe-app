import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Input } from './input'
import { cn } from '../../lib/utils'

// 密钥输入框：默认打码，可临时显形以便核对粘贴是否正确。
export function SecretInput({
  value,
  onValueChange,
  invalid,
  placeholder,
}: {
  value: string
  onValueChange: (next: string) => void
  invalid?: boolean
  placeholder?: string
}): React.JSX.Element {
  const [revealed, setRevealed] = useState(false)

  return (
    <div className="relative">
      <Input
        type={revealed ? 'text' : 'password'}
        value={value}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => onValueChange(e.target.value)}
        className={cn('pr-8 font-mono', invalid && 'border-destructive focus:border-destructive')}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={revealed ? '隐藏密钥' : '显示密钥'}
        onClick={() => setRevealed((prev) => !prev)}
        className={cn(
          'absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-1',
          'text-muted-foreground transition-colors hover:text-foreground',
        )}
      >
        {revealed ? <EyeOff size={13} /> : <Eye size={13} />}
      </button>
    </div>
  )
}
