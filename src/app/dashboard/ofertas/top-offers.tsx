'use client'

import { useRouter } from 'next/navigation'
import {
  Crown,
  Trophy,
  Medal,
  ArrowUpRight,
  SlidersHorizontal,
  Gauge,
} from 'lucide-react'
import { formatCurrency, formatDecimal, formatPercent, cn } from '@/lib/utils'
import type { OfferCardData } from './offer-cards'

const RANKS = [
  {
    label: 'Oferta em destaque',
    Icon: Crown,
    accent: 'amber',
    card: 'border-amber/50 bg-amber/[0.04] shadow-lg shadow-amber/10',
    badge: 'bg-amber/15 text-amber',
    text: 'text-amber',
  },
  {
    label: '2º melhor',
    Icon: Trophy,
    accent: 'zinc',
    card: 'border-border bg-card/60',
    badge: 'bg-foreground/10 text-foreground/80',
    text: 'text-foreground/80',
  },
  {
    label: '3º melhor',
    Icon: Medal,
    accent: 'orange',
    card: 'border-border bg-card/60',
    badge: 'bg-amber/10 text-amber/80',
    text: 'text-amber/80',
  },
] as const

function Metric({
  label,
  value,
  color,
}: {
  label: string
  value: string
  color?: string
}) {
  return (
    <div className="min-w-0 rounded-lg border border-border/50 bg-background/40 px-3 py-2">
      <p className="truncate text-[10px] uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p
        className={cn(
          'tabular mt-0.5 break-words text-[13px] font-bold leading-tight sm:text-sm',
          color
        )}
      >
        {value}
      </p>
    </div>
  )
}

export function TopOffers({ cards }: { cards: OfferCardData[] }) {
  const router = useRouter()

  // Top 3 por lucro (desc).
  const top = [...cards].sort((a, b) => b.lucro - a.lucro).slice(0, 3)
  if (top.length === 0) return null

  function go(id: string, path: string) {
    document.cookie = `lck_offer=${id}; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax`
    router.push(path)
  }

  return (
    <div className="mb-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Trophy className="size-4 text-amber" />
          Top 3 Ofertas em Destaque
        </h2>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {top.map((card, i) => {
          const rank = RANKS[i]
          const Icon = rank.Icon
          const margem =
            card.revenue > 0 ? (card.lucro / card.revenue) * 100 : null
          return (
            <div
              key={card.id}
              className={cn(
                'relative overflow-hidden rounded-xl border p-4',
                rank.card
              )}
            >
              {/* Cabeçalho: ícone + classificação + nome */}
              <div className="mb-3 flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      'flex size-9 shrink-0 items-center justify-center rounded-lg',
                      rank.badge
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <p
                      className={cn(
                        'text-[11px] font-semibold uppercase tracking-wide',
                        rank.text
                      )}
                    >
                      {rank.label}
                    </p>
                    <p className="truncate text-sm font-medium" title={card.name}>
                      {card.name}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => go(card.id, '/dashboard')}
                  title={`Abrir ${card.name}`}
                  className="text-muted-foreground transition-colors hover:text-foreground"
                >
                  <ArrowUpRight className="size-4" />
                </button>
              </div>

              {/* Métricas 2x2 */}
              <div className="grid grid-cols-2 gap-2">
                <Metric
                  label="Lucro"
                  value={formatCurrency(card.lucro)}
                  color={card.lucro >= 0 ? 'text-success' : 'text-destructive'}
                />
                <Metric
                  label="Receita"
                  value={formatCurrency(card.revenue)}
                  color="text-success"
                />
                <Metric
                  label="ROAS"
                  value={card.roi !== null ? `${formatDecimal(card.roi)}x` : '—'}
                  color={
                    card.roi !== null
                      ? card.roi >= 1
                        ? 'text-success'
                        : 'text-destructive'
                      : 'text-muted-foreground'
                  }
                />
                <Metric
                  label="Margem"
                  value={margem !== null ? formatPercent(margem, 1) : '—'}
                  color={
                    margem !== null
                      ? margem >= 0
                        ? 'text-success'
                        : 'text-destructive'
                      : 'text-muted-foreground'
                  }
                />
              </div>

              {/* Ações */}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => go(card.id, '/dashboard')}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-xs font-medium text-success transition-colors hover:bg-success/20"
                >
                  <SlidersHorizontal className="size-3.5" />
                  Gestão
                </button>
                <button
                  type="button"
                  onClick={() => go(card.id, '/dashboard/campanhas')}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-border bg-background/40 px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-secondary/60"
                >
                  <Gauge className="size-3.5" />
                  Tráfego
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
