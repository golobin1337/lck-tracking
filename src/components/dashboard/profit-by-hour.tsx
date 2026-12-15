'use client'

import {
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  ReferenceLine,
  ResponsiveContainer,
} from 'recharts'
import { formatCurrency } from '@/lib/utils'

export type HourProfit = { label: string; profit: number }

// Rótulo do valor. `y` é sempre a borda SUPERIOR do retângulo da barra: o topo
// (lucro) ou a linha do zero (prejuízo, pois a barra desce a partir do zero).
// Colocar o número logo acima dessa borda o mantém sempre perto do zero/topo e
// NUNCA perto do eixo das horas lá embaixo — elimina a colisão por completo.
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
  const ly = y - 5
  return (
    <text
      x={cx}
      y={ly}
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

  // Folga na escala: bastante espaço ABAIXO do mínimo (o rótulo de prejuízo fica
  // sob a barra e não pode encostar no eixo das horas) e acima do máximo.
  const vals = data.map((d) => d.profit)
  const max = Math.max(0, ...vals)
  const min = Math.min(0, ...vals)
  const domain: [number, number] = [
    min < 0 ? min * 1.12 - 1 : 0,
    max > 0 ? max * 1.2 + 1 : 1,
  ]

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
      <div className="h-72 w-full">
        <ResponsiveContainer>
          <BarChart
            data={data}
            margin={{ top: 20, right: 6, left: 0, bottom: 8 }}
          >
            <XAxis
              dataKey="label"
              interval={0}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
            />
            <YAxis hide domain={domain} />
            <ReferenceLine y={0} stroke="hsl(var(--border))" />
            <Bar
              dataKey="profit"
              radius={[3, 3, 0, 0]}
              isAnimationActive={false}
              label={<ProfitLabel />}
            >
              {data.map((d, i) => (
                <Cell key={i} fill={d.profit >= 0 ? POS : NEG} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
