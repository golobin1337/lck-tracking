import { createClient } from '@/lib/supabase/server'
import {
  getOverviewStats,
  getRevenueStats,
  getEventsPerDay,
  getGeoBreakdown,
  type DateRange,
} from '@/lib/analytics'
import { PageHeader } from '@/components/dashboard/page-header'
import { FunnelChart } from '@/components/dashboard/funnel-chart'
import { EventsChart } from '@/components/dashboard/events-chart'
import { GeoSection } from '@/components/dashboard/geo-section'
import { OverviewFilter } from '@/components/dashboard/overview-filter'
import {
  resolveRange,
  fmtRangeLabel,
  type RangeSP,
} from '@/lib/date-range'
import { getOwnerUserId } from '@/lib/owner'
import { getCurrentOfferId } from '@/lib/offers'
import { getActiveAdAccounts } from '@/lib/destinations'
import { getAdClicksTotal, getAdSpendTotal } from '@/lib/meta-ads'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card'
import { formatCurrency, formatNumber, cn } from '@/lib/utils'

async function getMetaData(
  range: DateRange,
  offerId: string | null
): Promise<{ clicks: number; spend: number }> {
  const ownerId = await getOwnerUserId()
  if (!ownerId) return { clicks: 0, spend: 0 }
  const accounts = await getActiveAdAccounts(ownerId, offerId)
  if (!accounts.length) return { clicks: 0, spend: 0 }
  const tz = range.tz ?? 0
  const localDate = (iso: string) =>
    new Date(new Date(iso).getTime() - tz * 60000).toISOString().slice(0, 10)
  const since = localDate(range.from)
  const until = localDate(range.to)
  try {
    const [clicks, spend] = await Promise.all([
      getAdClicksTotal(accounts, since, until),
      getAdSpendTotal(accounts, since, until),
    ])
    return { clicks, spend }
  } catch {
    return { clicks: 0, spend: 0 }
  }
}

function MiniCard({
  label,
  value,
  accent,
}: {
  label: string
  value: string
  accent?: string
}) {
  return (
    <Card>
      <CardContent className="py-3 px-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={cn('mt-0.5 text-lg font-semibold tabular', accent)}>
          {value}
        </p>
      </CardContent>
    </Card>
  )
}

export default async function DashboardPage(props: {
  searchParams: Promise<RangeSP>
}) {
  const sp = await props.searchParams
  const { range, preset, isDefault } = resolveRange(sp)
  const offerId = await getCurrentOfferId()

  const supabase = await createClient()
  const [meta, revenue, perDay, geo] = await Promise.all([
    getMetaData(range, offerId),
    getRevenueStats(supabase, range, offerId),
    getEventsPerDay(supabase, range, offerId),
    getGeoBreakdown(supabase, range, offerId),
  ])
  const stats = await getOverviewStats(supabase, range, meta.clicks, offerId)

  const adSpend = meta.spend
  const lucro = revenue.revenue - adSpend
  const roi = adSpend > 0 ? revenue.revenue / adSpend : null
  const cpa =
    adSpend > 0 && revenue.paidCount > 0 ? adSpend / revenue.paidCount : null
  const arpu = revenue.paidCount > 0 ? revenue.revenue / revenue.paidCount : null

  return (
    <>
      <PageHeader
        title="Visão geral"
        description="Resumo de gastos, faturamento e conversões."
      />

      <div className="mb-4">
        <OverviewFilter
          preset={preset}
          from={range.from}
          to={range.to}
          autoToday={isDefault}
        />
        <p className="mt-2 text-xs text-muted-foreground">
          Período: <span className="text-foreground">{fmtRangeLabel(range)}</span>
        </p>
      </div>

      {/* ── Top 3 cards: Gastos / Faturamento / Lucro ── */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="py-4 px-5">
            <p className="text-xs text-muted-foreground">Gastos com anúncios</p>
            <p className="mt-1 text-2xl font-semibold tabular">
              {formatCurrency(adSpend)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="py-4 px-5">
            <p className="text-xs text-muted-foreground">Faturamento Bruto Total</p>
            <p className="mt-1 text-2xl font-semibold tabular">
              {formatCurrency(revenue.revenue)}
            </p>
          </CardContent>
        </Card>

        <Card className={cn(
          lucro > 0 && 'border-success/40',
          lucro < 0 && 'border-destructive/40'
        )}>
          <CardContent className="py-4 px-5">
            <p className={cn(
              'text-xs font-medium',
              lucro > 0 ? 'text-success' : lucro < 0 ? 'text-destructive' : 'text-muted-foreground'
            )}>
              Lucro
            </p>
            <p className={cn(
              'mt-1 text-2xl font-semibold tabular',
              lucro > 0 ? 'text-success' : lucro < 0 ? 'text-destructive' : ''
            )}>
              {formatCurrency(lucro)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* ── Funil (esquerda) + Cards de métricas (direita) ── */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader>
            <CardTitle className="text-base">Funil de Conversão (Meta Ads)</CardTitle>
            <CardDescription>
              Cliques → Vis. Página → ICs → Vendas Inic. → Vendas Apr.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FunnelChart stages={stats.funnel} />
          </CardContent>
        </Card>

        <div className="lg:col-span-4 grid grid-cols-2 gap-4 lg:grid-cols-1 lg:auto-rows-min">
          <MiniCard
            label="CPA"
            value={cpa !== null ? formatCurrency(cpa) : '—'}
          />
          <MiniCard
            label="ARPU"
            value={arpu !== null ? formatCurrency(arpu) : '—'}
          />
          <MiniCard
            label="Vendas Pendentes"
            value={formatCurrency(revenue.pendingAmount)}
            accent={revenue.pendingAmount > 0 ? 'text-amber' : undefined}
          />
          <MiniCard
            label="ROI"
            value={roi !== null ? roi.toFixed(2) : '—'}
            accent={roi !== null ? (roi >= 1 ? 'text-success' : 'text-destructive') : undefined}
          />
        </div>
      </div>

      {/* ── Eventos por dia ── */}
      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="text-base">Eventos por dia</CardTitle>
          <CardDescription>
            {fmtRangeLabel(range)}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <EventsChart data={perDay} />
        </CardContent>
      </Card>

      {/* ── Geolocalização ── */}
      <div className="mt-6">
        <h2 className="mb-1 text-base font-semibold">Geolocalização</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          {formatNumber(geo.located)} de {formatNumber(geo.total)} visitantes
          localizados pelo IP.
        </p>
        <GeoSection geo={geo} />
      </div>
    </>
  )
}
