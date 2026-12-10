'use client'

import * as React from 'react'
import { Label } from '@/components/ui/label'

// Seletor de período das abas de Campanhas/Conjuntos/Anúncios. Mostra os campos
// De/Até só quando "Personalizado" está selecionado (estilo UTMify). Os inputs
// fazem parte do <form method="get"> pai, então são submetidos junto.
const PRESETS: { value: string; label: string }[] = [
  { value: 'today', label: 'Hoje' },
  { value: 'yesterday', label: 'Ontem' },
  { value: 'last_7d', label: 'Últimos 7 dias' },
  { value: 'last_14d', label: 'Últimos 14 dias' },
  { value: 'last_30d', label: 'Últimos 30 dias' },
  { value: 'this_month', label: 'Este mês' },
  { value: 'last_month', label: 'Mês passado' },
  { value: 'custom', label: 'Personalizado' },
]

const inputCls =
  'h-10 rounded-md border border-input bg-background/60 px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

export function CampaignPeriod({
  preset,
  from,
  to,
}: {
  preset: string
  from?: string
  to?: string
}) {
  const [sel, setSel] = React.useState(preset)
  const custom = sel === 'custom'

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="preset">Período</Label>
        <select
          id="preset"
          name="preset"
          value={sel}
          onChange={(e) => setSel(e.target.value)}
          className={`${inputCls} w-44`}
        >
          {PRESETS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </div>

      {custom && (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="from">De</Label>
            <input
              id="from"
              name="from"
              type="date"
              defaultValue={from ?? ''}
              className={`${inputCls} w-40`}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="to">Até</Label>
            <input
              id="to"
              name="to"
              type="date"
              defaultValue={to ?? ''}
              className={`${inputCls} w-40`}
            />
          </div>
        </>
      )}
    </>
  )
}
