import { useEffect, useRef, useState } from 'react'

/**
 * 打字机效果。
 *
 * 流式识别送来的是"累积全文"（每次都比上次长），不是增量分片，所以这里不能每次
 * 收到新文本就从头重打——那样光标会一直被拽回开头。做法是记住已经"打出"多少个
 * 字符，只把这个下标往前推：
 *   - target 变长（正常追加）：从当前下标继续往后打；
 *   - target 被改写（识别回溯，前缀不再匹配）：把下标退回到公共前缀处再往后打。
 *
 * 用 rAF + 时间戳而不是 setInterval，避免窗口被系统降频时积压一堆 tick 后突然刷完。
 */
export function useTypewriter(target: string, charsPerSecond = 42): string {
  const [shown, setShown] = useState('')
  const shownRef = useRef('')
  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    // 回溯时退回公共前缀，避免出现「已打出的文字和 target 不是同一句话」。
    let count = commonPrefixLength(shownRef.current, target)
    if (count !== shownRef.current.length) {
      shownRef.current = target.slice(0, count)
      setShown(shownRef.current)
    }

    if (count >= target.length) return

    let last = performance.now()
    let credit = 0
    let done = false

    const advance = (now: number): void => {
      credit += ((now - last) / 1000) * charsPerSecond
      last = now

      const step = Math.floor(credit)
      if (step > 0) {
        credit -= step
        count = Math.min(count + step, target.length)
        shownRef.current = target.slice(0, count)
        setShown(shownRef.current)
      }
      if (count >= target.length) done = true
    }

    const tick = (now: number): void => {
      advance(now)
      rafRef.current = done ? null : requestAnimationFrame(tick)
    }

    rafRef.current = requestAnimationFrame(tick)

    // 兜底：窗口被系统/浏览器判定为不可见时 rAF 会被挂起，光靠它文字就永远停在原地。
    // 这个低频定时器保证即使一帧都不渲染，文本也会推进到位。
    const fallback = setInterval(() => {
      if (!done) advance(performance.now())
    }, 250)

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
      rafRef.current = null
      clearInterval(fallback)
    }
  }, [target, charsPerSecond])

  return shown
}

function commonPrefixLength(a: string, b: string): number {
  const max = Math.min(a.length, b.length)
  let i = 0
  while (i < max && a[i] === b[i]) i += 1
  return i
}
