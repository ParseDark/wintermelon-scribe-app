import { useEffect, useRef } from 'react'
import confetti from 'canvas-confetti'
import type { QuotaInfo } from '../../../shared/ipc'
import { Button } from './ui/button'

function formatHours(totalSeconds: number): string {
  const h = totalSeconds / 3600
  return Number.isInteger(h) ? String(h) : h.toFixed(1)
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

/**
 * 激活码兑换成功的撒花页：全屏 overlay + 双侧对喷彩带 + 套餐摘要。
 * 彩带画布只覆盖本组件生命周期，关闭即清理。
 */
export function ActivationCelebration({
  quota,
  onClose,
}: {
  quota: QuotaInfo
  onClose: () => void
}): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    // useWorker: false —— Vite/Electron 下 canvas-confetti 自带的 worker 加载会失败
    const burst = confetti.create(canvas, { resize: true, useWorker: false })
    const colors = ['#6366f1', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6']
    const end = Date.now() + 1600
    let raf = 0
    const frame = (): void => {
      void burst({ particleCount: 5, angle: 60, spread: 55, origin: { x: 0, y: 0.7 }, colors })
      void burst({ particleCount: 5, angle: 120, spread: 55, origin: { x: 1, y: 0.7 }, colors })
      if (Date.now() < end) raf = requestAnimationFrame(frame)
    }
    frame()
    return () => {
      cancelAnimationFrame(raf)
      burst.reset()
    }
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-50 size-full" />
      <div className="relative z-10 flex w-full max-w-sm flex-col items-center gap-4 rounded-2xl border bg-card px-7 py-8 text-center shadow-2xl">
        <div className="text-[44px]">🎉</div>
        <div className="text-[18px] font-bold">激活成功！</div>
        <div className="text-[13px] leading-relaxed text-muted-foreground">
          套餐已生效：
          <span className="font-semibold text-foreground">
            {formatHours(quota.totalSeconds)} 小时
          </span>
          {quota.resetAt && <> · {formatDate(quota.resetAt)} 到期</>}
        </div>
        <Button className="mt-1 w-full" size="lg" onClick={onClose}>
          开始使用
        </Button>
      </div>
    </div>
  )
}
