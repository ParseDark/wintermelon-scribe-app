import { cn } from '../lib/utils'

/**
 * 「快速」模式的闪电角标。定位在宿主元素的右上角，因此宿主必须是 relative。
 *
 * 抽成组件而不是到处写 ⚡ 字面量：这个标识出现在 5 处（首页状态、设置分段控件、
 * 历史筛选、历史条目徽章、引导页），字号和偏移量各处不同但视觉重量要一致，
 * 集中在这里改一次就能全部对齐。
 *
 * aria-hidden：它纯粹是「快速」这两个字的视觉强化，读屏时重复念出来只会啰嗦。
 */
export function FastMark({ className }: { className?: string } = {}): React.JSX.Element {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute -top-2 -right-3 text-[13px] leading-none',
        'text-warning drop-shadow-[0_0_2px_rgba(0,0,0,0.25)] select-none',
        className,
      )}
    >
      ⚡
    </span>
  )
}
