import type { QuotaInfo } from '../../../shared/ipc'
import { Progress } from './ui/progress'

/** 精确到秒的时长展示，避免把"还剩 3578 秒"四舍五入成"59 分钟"这种丢精度的写法。 */
function formatSeconds(total: number): string {
  const t = Math.max(0, Math.round(total))
  if (t < 60) return `${t} 秒`
  const minutes = Math.floor(t / 60)
  const seconds = t % 60
  if (seconds === 0) return `${minutes} 分钟`
  return `${minutes} 分 ${seconds} 秒`
}

/**
 * 剩余额度仪表：进度条填充「剩余比例」，下方给精确的剩余/已用/总量，
 * 再往下是订阅周期（剩余天数 + 到期日，由 resetAt 驱动）。
 * 剩余 >20% 绿、10~20% 琥珀、<10% 红。
 */
export function QuotaGauge({ quota }: { quota: QuotaInfo }): React.JSX.Element {
  const total = quota.totalSeconds
  const used = quota.usedSeconds
  const remaining = Math.max(0, total - used)
  const percent = total > 0 ? (remaining / total) * 100 : 0
  const color = percent > 20 ? 'bg-success' : percent > 10 ? 'bg-warning' : 'bg-destructive'
  const daysLeft = quota.resetAt
    ? Math.max(0, Math.ceil((new Date(quota.resetAt).getTime() - Date.now()) / 86400000))
    : null

  return (
    <div className="flex flex-col gap-1.5">
      <Progress value={percent} indicatorClassName={color} />
      <div className="flex items-baseline justify-between text-[11px]">
        <span className="font-semibold text-foreground">剩余 {formatSeconds(remaining)}</span>
        <span className="text-muted-foreground">
          已用 {formatSeconds(used)} / 共 {formatSeconds(total)}
        </span>
      </div>
      {daysLeft !== null && (
        <div className="flex items-baseline justify-between text-[11px] text-muted-foreground">
          <span>
            订阅周期剩余{' '}
            <span className={`font-semibold ${daysLeft <= 3 ? 'text-destructive' : 'text-foreground'}`}>
              {daysLeft}
            </span>{' '}
            天
          </span>
          <span>
            {new Date(quota.resetAt as string).toLocaleDateString('zh-CN', {
              month: 'long',
              day: 'numeric',
            })}{' '}
            到期
          </span>
        </div>
      )}
    </div>
  )
}
