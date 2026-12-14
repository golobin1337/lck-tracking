import { createClient } from '@/lib/supabase/server'
import {
  getOverviewStats,
  getRevenueStats,
  getEventsPerDay,
  getSalesGeoBreakdown,
  getPaymentBreakdown,
  getApprovalRates,
  getProductBreakdown,
  getProductQtyBreakdown,
  getSalesByHour,
  getSalesByWeekday,
  getSourceBreakdown,
  getOrderBumpBreakdown,
  type DateRange,
} from '@/lib/analytics'
import { PageHeader } from '@/components/dashboard/page-header'
import { FunnelChart } from '@/components/dashboard/funnel-chart'
import { EventsChart } from '@/components/dashboard/events-chart'
import { GeoSection } from '@/components/dashboard/geo-section'
import { OverviewFilter } from '@/components/dashboard/overview-filter'
import { PaymentDonut } from '@/components/dashboard/payment-donut'
import { ApprovalRates } from '@/components/dashboard/approval-rates'
import { ProductSales } from '@/components/dashboard/product-sales'
import { SalesByHour } from '@/components/dashboard/sales-by-hour'
import { ProfitByHour } from '@/components/dashboard/profit-by-hour'
import { WeekdayChart } from '@/components/dashboard/weekday-chart'
import { BreakdownList } from '@/components/dashboard/breakdown-list'
import { OrderBumpsList } from '@/components/dashboard/order-bumps-list'
import {
  resolveRange,
  fmtRangeLabel,
  type RangeSP,
} from '@/lib/date-range'
import { getOwnerUserId } from '@/lib/owner'
import { getCurrentOfferId } from '@/lib/offers'
import { getActiveAdAccounts } from '@/lib/destinations'
import {
  getAdClicksTotal,
  getAdSpendTotal,
  getAdSpendByHour,
  getAdTotalsFetchedAt,
} from '@/lib/meta-ads'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card'
import {
  formatCurrency,
  formatNumber,
  formatDecimal,
  formatPercent,
  cn,
} from '@/lib/utils'

async function getMetaData(
  range: DateRange,
  offerId: string | null
): Promise<{
  clicks: number
  spend: number
  spendByHour: number[]
  fetchedAt: number
}> {
  const zeros = {
    clicks: 0,
    spend: 0,
    spendByHour: new Array(24).fill(0),
    fetchedAt: 0,
  }
  const ownerId = await getOwnerUserId()
  if (!ownerId) return zeros
  const accounts = await getActiveAdAccounts(ownerId, offerId)
  if (!accounts.length) return zeros
  const tz = range.tz ?? 0
  const localDate = (iso: string) =>
    new Date(new Date(iso).getTime() - tz * 60000).toISOString().slice(0, 10)
  const since = localDate(range.from)
  const until = localDate(range.to)
  try {
    const [clicks, spend, spendByHour] = await Promise.all([
      getAdClicksTotal(accounts, since, until),
      getAdSpendTotal(accounts, since, until),
      getAdSpendByHour(accounts, since, until),
    ])
    const fetchedAt = getAdTotalsFetchedAt(accounts, since, until)
    return { clicks, spend, spendByHour, fetchedAt }
  } catch {
    return zeros
  }
}

function MiniCard({
  label,
  value,
  accent,
  hint,
}: {
  label: string
  value: string
  accent?: string
  hint?: string
}) {
  return (
    <Card>
      <CardContent className="py-3 px-4">
        <p className={cn('text-xs', accent ? 'font-medium' : 'text-muted-foreground')}>
          {label}
        </p>
        <p className={cn('mt-0.5 text-lg font-semibold tabular', accent)}>
          {value}
        </p>
        {hint && <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>}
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
  const [
    meta,
    revenue,
    perDay,
    geo,
    payments,
    approval,
    products,
    productsQty,
    salesByHour,
    weekday,
    sources,
    orderBumps,
  ] = await Promise.all([
    getMetaData(range, offerId),
    getRevenueStats(supabase, range, offerId),
    getEventsPerDay(supabase, range, offerId),
    getSalesGeoBreakdown(supabase, range, offerId),
    getPaymentBreakdown(supabase, range, offerId),
    getApprovalRates(supabase, range, offerId),
    getProductBreakdown(supabase, range, offerId),
    getProductQtyBreakdown(supabase, range, offerId),
    getSalesByHour(supabase, range, offerId),
    getSalesByWeekday(supabase, range, offerId),
    getSourceBreakdown(supabase, range, offerId),
    getOrderBumpBreakdown(supabase, range, offerId),
  ])
  const stats = await getOverviewStats(supabase, range, meta.clicks, offerId)

  const adSpend = meta.spend
  const lucro = revenue.revenue - adSpend
  const roi = adSpend > 0 ? revenue.revenue / adSpend : null
  const cpa =
    adSpend > 0 && revenue.paidCount > 0 ? adSpend / revenue.paidCount : null
  const arpu = revenue.paidCount > 0 ? revenue.revenue / revenue.paidCount : null
  const netRevenue =
    revenue.revenue - revenue.refundedAmount - revenue.chargebackAmount
  const refundPct =
    revenue.revenue > 0 ? (revenue.refundedAmount / revenue.revenue) * 100 : 0

  const profitByHour = salesByHour.map((b) => ({
    label: b.label,
    profit: b.revenue - (meta.spendByHour[b.hour] ?? 0),
  }))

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
        <p className="mt-1 text-[11px] text-muted-foreground/80">
          Gastos do Meta Ads
          {meta.fetchedAt > 0 && (
            <>
              {' · última atualização '}
              {(() => {
                const sp = new Date(meta.fetchedAt - 180 * 60000)
                const hh = String(sp.getUTCHours()).padStart(2, '0')
                const mm = String(sp.getUTCMinutes()).padStart(2, '0')
                return `${hh}:${mm}`
              })()}
            </>
          )}
          {' · cache de 20 min, rate limit conservador'}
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
          'relative overflow-hidden',
          lucro >= 0 && 'border-success/40 bg-success/5',
          lucro < 0 && 'border-destructive/40 bg-destructive/5'
        )}>
          {/* Linha de destaque no topo */}
          <div className={cn(
            'absolute inset-x-0 top-0 h-0.5',
            lucro >= 0
              ? 'bg-gradient-to-r from-success/30 via-success to-success/30'
              : 'bg-gradient-to-r from-destructive/30 via-destructive to-destructive/30'
          )} />
          <CardContent className="py-4 px-5">
            <p className={cn(
              'text-xs font-medium',
              lucro >= 0 ? 'text-success' : 'text-destructive'
            )}>
              Lucro
            </p>
            <p className={cn(
              'mt-1 text-2xl font-semibold tabular',
              lucro >= 0 ? 'text-success' : 'text-destructive'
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
            value={roi !== null ? formatDecimal(roi) : '—'}
            accent={roi !== null ? (roi >= 1 ? 'text-success' : 'text-destructive') : undefined}
          />
        </div>
      </div>

      {/* ── Vendas por dia da semana + Vendas por pagamento ── */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Vendas por Dia da Semana</CardTitle>
          </CardHeader>
          <CardContent>
            <WeekdayChart data={weekday} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Vendas por Pagamento</CardTitle>
          </CardHeader>
          <CardContent>
            <PaymentDonut data={payments} />
          </CardContent>
        </Card>
      </div>

      {/* ── Vendas por horário ── */}
      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="text-base">Vendas por Horário</CardTitle>
        </CardHeader>
        <CardContent>
          <SalesByHour data={salesByHour} />
        </CardContent>
      </Card>

      {/* ── Lucro por horário ── */}
      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="text-base">Lucro por Horário</CardTitle>
          <CardDescription>
            {adSpend > 0
              ? 'Receita da hora menos o gasto em anúncios da hora.'
              : 'Mostrando a receita por hora. Conecte o Meta Ads para ver o lucro/prejuízo real.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProfitByHour data={profitByHour} />
        </CardContent>
      </Card>

      {/* ── Cards financeiros ── */}
      <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MiniCard
          label="Faturamento Líquido Total"
          value={formatCurrency(netRevenue)}
          hint="receita − reembolsos − chargebacks"
        />
        <MiniCard
          label="Reembolso"
          value={formatPercent(refundPct, 1)}
          accent={refundPct > 0 ? 'text-destructive' : undefined}
          hint={formatCurrency(revenue.refundedAmount)}
        />
        <MiniCard
          label="Vendas chargeback"
          value={formatCurrency(revenue.chargebackAmount)}
          accent={revenue.chargebackAmount > 0 ? 'text-destructive' : undefined}
          hint={`${formatNumber(revenue.chargebackCount)} venda(s)`}
        />
        <MiniCard
          label="ROAS"
          value={roi !== null ? formatDecimal(roi) : '—'}
          accent={roi !== null ? (roi >= 1 ? 'text-success' : 'text-destructive') : undefined}
          hint="retorno sobre o investimento"
        />
      </div>

      {/* ── Taxa de aprovação + Vendas por fonte ── */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Taxa de Aprovação</CardTitle>
          </CardHeader>
          <CardContent>
            <ApprovalRates data={approval} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Vendas por Fonte</CardTitle>
          </CardHeader>
          <CardContent>
            <BreakdownList data={sources} />
          </CardContent>
        </Card>
      </div>

      {/* ── Order bumps vendidos (por nome) ── */}
      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="text-base">Order bumps vendidos</CardTitle>
          <CardDescription>
            Quantas vezes cada order bump foi comprado no período.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OrderBumpsList data={orderBumps} />
        </CardContent>
      </Card>

      {/* ── Vendas por produto (receita + quantidade) ── */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Vendas por Produto</CardTitle>
            <CardDescription>Por faturamento</CardDescription>
          </CardHeader>
          <CardContent>
            <ProductSales data={products} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Vendas por Produto</CardTitle>
            <CardDescription>Por quantidade</CardDescription>
          </CardHeader>
          <CardContent>
            <BreakdownList data={productsQty} />
          </CardContent>
        </Card>
      </div>

      {/* ── Eventos por dia ── */}
      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="text-base">Eventos por dia</CardTitle>
          <CardDescription>{fmtRangeLabel(range)}</CardDescription>
        </CardHeader>
        <CardContent>
          <EventsChart data={perDay} />
        </CardContent>
      </Card>

      {/* ── Geolocalização / mapa (por último) ── */}
      <div className="mt-6">
        <h2 className="mb-1 text-base font-semibold">Vendas por País</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          {formatNumber(geo.located)} de {formatNumber(geo.total)} venda(s)
          localizada(s) pelo IP.
        </p>
        <GeoSection geo={geo} unit="vendas" />
      </div>
    </>
  )
}
