'use client'

import {
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  ReferenceLine,
  LabelList,
  ResponsiveContainer,
} from 'recharts'
import { formatCurrency } from '@/lib/utils'

export type HourProfit = { label: string; profit: number }

// Rótulo do valor: positivos acima do topo da barra; negativos logo ACIMA da
// linha do zero (o `y` de uma barra negativa é a baseline). Assim o valor nunca
// desce até o eixo das horas e não há colisão.
function ProfitLabel(props: {
  x?: number
  y?: number
  width?: number
  value?: number | string
}) {
  const { x = 0, y = 0, width = 0, value } = props
  const n = Number(value)
  if (!n) return null
  const cx = x + width / 2
  return (
    <text
      x={cx}
      y={y - 5}
      textAnchor="middle"
      fontSize={9}
      fill="hsl(var(--muted-foreground))"
    >
      {formatCurrency(n)}
    </text>
  )
}

export function ProfitByHour({ data }: { data: HourProfit[] }) {
  const POS = 'hsl(222 85% 58%)'
  const NEG = 'hsl(var(--destructive))'

  return (
    <div>
      <div className="mb-2 flex items-center justify-center gap-5 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: POS }} />
          Lucro +
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: NEG }} />
          Prejuízo −
        </span>
      </div>
      <div className="h-64 w-full">
        <ResponsiveContainer>
          <BarChart
            data={data}
            margin={{ top: 20, right: 6, left: 0, bottom: 0 }}
          >
            <XAxis
              dataKey="label"
              interval={0}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
            />
            <YAxis hide />
            <ReferenceLine y={0} stroke="hsl(var(--border))" />
            <Bar dataKey="profit" radius={[3, 3, 0, 0]} isAnimationActive={false}>
              {data.map((d, i) => (
                <Cell key={i} fill={d.profit >= 0 ? POS : NEG} />
              ))}
              <LabelList dataKey="profit" content={<ProfitLabel />} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
