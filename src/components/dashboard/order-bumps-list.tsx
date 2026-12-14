import { formatCurrency, formatNumber } from '@/lib/utils'
import type { OrderBumpStat } from '@/lib/analytics'

// Ranking de order bumps vendidos (por nome). Barra proporcional ao mais
// vendido, quantidade e valor somado — estilo das outras listas do painel.
export function OrderBumpsList({ data }: { data: OrderBumpStat[] }) {
  if (!data.length) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        Nenhum order bump vendido no período.
      </p>
    )
  }
  const max = Math.max(...data.map((d) => d.count), 1)
  return (
    <div className="space-y-3">
      {data.map((d) => (
        <div key={d.title}>
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <span className="truncate text-sm" title={d.title}>
              {d.title}
            </span>
            <span className="shrink-0 text-sm tabular">
              <span className="font-semibold">{formatNumber(d.count)}</span>
              <span className="text-muted-foreground">
                {' '}
                · {formatCurrency(d.valor)}
              </span>
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${(d.count / max) * 100}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  )
}
