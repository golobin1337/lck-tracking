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

// Rótulo do valor: positivos acima do topo da barra; negativos ABAIXO do fim
// da barra. A folga no domínio do eixo Y (ver YAxis) garante que nenhuma barra
// encoste na borda, então o rótulo de baixo nunca colide com o eixo das horas.
function ProfitLabel(props: {
  x?: number
  y?: number
  width?: number
  height?: number
  value?: number | string
}) {
  const { x = 0, y = 0, width = 0, height = 0, value } = props
  const n = Number(value)
  if (!n) return null
  const cx = x + width / 2
  // Positivo: `y` é o topo da barra → rótulo acima (y - 5).
  // Negativo: recharts manda `y` = linha do zero e `height` negativo; o fundo
  // real da barra é y + |height| → rótulo abaixo dele.
  const ly = n >= 0 ? y - 5 : y + Math.abs(height) + 12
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
    min < 0 ? min * 1.6 - 2 : 0,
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
