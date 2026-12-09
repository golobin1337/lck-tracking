'use client'

import * as React from 'react'
import { Trophy, Info } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

// Níveis de premiação (R$). O primeiro é 100 mil; sobe sozinho ao bater a meta.
const TIERS = [
  100_000, 250_000, 500_000, 1_000_000, 2_500_000, 5_000_000, 10_000_000,
]

function fmtCompact(v: number): string {
  if (v >= 1_000_000) {
    const m = v / 1_000_000
    return `R$ ${m.toFixed(m % 1 === 0 ? 0 : 1).replace('.', ',')}M`
  }
  if (v >= 1_000) return `R$ ${Math.round(v / 1_000)} mil`
  return `R$ ${v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`
}

// Faturamento pago total → meta atual + % de progresso. Atualiza a cada 1 min.
function usePrizeProgress() {
  const [revenue, setRevenue] = React.useState<number | null>(null)

  React.useEffect(() => {
    let active = true
    const load = async () => {
      const supabase = createClient()
      // Pagina de 1000 em 1000 (limite padrão do Supabase) para somar TODAS as
      // compras pagas, não só as primeiras 1000.
      const PAGE = 1000
      let fromIdx = 0
      let total = 0
      for (;;) {
        const { data, error } = await supabase
          .from('purchases')
          .select('valor')
          .eq('status', 'paid')
          .range(fromIdx, fromIdx + PAGE - 1)
        if (error || !data || data.length === 0) break
        for (const r of data) total += Number(r.valor) || 0
        if (data.length < PAGE) break
        fromIdx += PAGE
      }
      if (!active) return
      setRevenue(total)
    }
    load()
    const t = setInterval(load, 60_000)
    return () => {
      active = false
      clearInterval(t)
    }
  }, [])

  const cur = revenue ?? 0
  const target = TIERS.find((t) => cur < t) ?? TIERS[TIERS.length - 1]
  const pct = Math.min(100, (cur / target) * 100)
  return { cur, target, pct }
}

// Conteúdo interno (título + barra + valores), reutilizado nas duas variantes.
function PrizeProgress({
  cur,
  target,
  pct,
}: {
  cur: number
  target: number
  pct: number
}) {
  return (
    <div className="min-w-[9rem]">
      <div className="flex items-center gap-1 text-xs font-semibold">
        Prêmios
        <Info className="size-3 text-muted-foreground" />
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
        <div
          className="h-full rounded-full bg-gradient-to-r from-amber to-destructive transition-[width] duration-700"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="mt-1 text-[11px] tabular text-muted-foreground">
        <span className="font-semibold text-foreground">{fmtCompact(cur)}</span>{' '}
        / {fmtCompact(target)}
      </div>
    </div>
  )
}

// Desktop: badge flutuante no canto superior direito. Oculto no mobile.
export function PrizeBadge() {
  const { cur, target, pct } = usePrizeProgress()

  return (
    <div className="pointer-events-auto fixed right-4 top-4 z-40 hidden md:block">
      <div
        className="flex items-center gap-3 rounded-xl border border-border bg-card/90 px-3 py-2 shadow-lg backdrop-blur-xl"
        title="Premiação por faturamento total (pago) das ofertas"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber/15 text-amber">
          <Trophy className="size-4" />
        </span>
        <PrizeProgress cur={cur} target={target} pct={pct} />
      </div>
    </div>
  )
}

// Mobile: só o troféu (no header, ao lado da marca). Toque abre um popup.
export function PrizeTrophyMobile() {
  const { cur, target, pct } = usePrizeProgress()
  const [open, setOpen] = React.useState(false)
  const ref = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  return (
    <div ref={ref} className="relative md:hidden">
      <button
        type="button"
        aria-label="Prêmios"
        onClick={() => setOpen((v) => !v)}
        className="flex size-9 items-center justify-center rounded-lg bg-amber/15 text-amber transition-colors hover:bg-amber/25"
      >
        <Trophy className="size-4" />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-56 rounded-xl border border-border bg-card p-3 shadow-xl">
          <PrizeProgress cur={cur} target={target} pct={pct} />
          <p className="mt-2 text-[11px] text-muted-foreground">
            Premiação por faturamento total (pago) das ofertas.
          </p>
        </div>
      )}
    </div>
  )
}
