import { Suspense } from 'react'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getActiveAdAccounts } from '@/lib/destinations'
import { getAdSpendTotal } from '@/lib/meta-ads'
import { getOwnerUserId } from '@/lib/owner'
import { PageHeader } from '@/components/dashboard/page-header'
import { Card, CardContent } from '@/components/ui/card'
import { formatCurrency, formatDecimal, formatPercent, cn } from '@/lib/utils'
import { resolveRange } from '@/lib/date-range'
import { OverviewFilter } from '@/components/dashboard/overview-filter'
import { OfferCards, type OfferCardData } from './offer-cards'
import { TopOffers } from './top-offers'

type SP = { preset?: string; from?: string; to?: string; tz?: string }

// Cabeçalho + filtro aparecem na hora; o resumo (que depende do Meta Ads)
// é transmitido por streaming dentro do <Suspense>, com skeleton no lugar.
export default async function OfertasPage(props: {
  searchParams: Promise<SP>
}) {
  const sp = await props.searchParams
  const { preset } = resolveRange(sp)

  return (
    <>
      <PageHeader
        title="Ofertas"
        description="Visão geral de todas as suas ofertas."
      />

      <div className="mb-6">
        <OverviewFilter basePath="/dashboard/ofertas" autoToday preset={preset} />
      </div>

      <Suspense key={JSON.stringify(sp)} fallback={<OverviewSkeleton />}>
        <OffersOverview sp={sp} />
      </Suspense>
    </>
  )
}

// Esqueleto exibido enquanto o resumo das ofertas carrega (Meta Ads).
function OverviewSkeleton() {
  return (
    <div className="animate-pulse">
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-[76px] rounded-xl border border-border bg-card/40"
          />
        ))}
      </div>
      <div className="mb-6 h-44 rounded-xl border border-border bg-card/40" />
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="h-28 rounded-xl border border-border bg-card/40" />
        <div className="h-28 rounded-xl border border-border bg-card/40" />
      </div>
      <div className="h-64 rounded-xl border border-border bg-card/40" />
    </div>
  )
}

// ── Resumo pesado (vendas no banco + gasto do Meta por oferta) ──
async function OffersOverview({ sp }: { sp: SP }) {
  const { range } = resolveRange(sp)

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  const admin = createAdminClient()
  const ownerId = await getOwnerUserId()
  const { data: offers } = await admin
    .from('offers')
    .select('id, name, slug')
    .eq('user_id', ownerId!)
    .order('sort_order', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true })

  if (!offers || offers.length === 0) {
    return (
      <p className="py-12 text-center text-sm text-muted-foreground">
        Nenhuma oferta cadastrada. Crie uma em Configurações.
      </p>
    )
  }

  const since = range.from.slice(0, 10)
  const until = range.to.slice(0, 10)

  const cards: OfferCardData[] = await Promise.all(
    offers.map(async (offer) => {
      const [revenueRes, accounts, sparkData] = await Promise.all([
        (async () => {
          const { data } = await supabase
            .from('purchases')
            .select('valor')
            .eq('status', 'paid')
            .eq('offer_id', offer.id)
            .gte('created_at', range.from)
            .lte('created_at', range.to)
          const rows = data ?? []
          const sum = rows.reduce((s, r) => s + Number(r.valor ?? 0), 0)
          return { sum, count: rows.length }
        })(),
        getActiveAdAccounts(user.id, offer.id),
        (async () => {
          const { data } = await supabase
            .from('purchases')
            .select('valor, created_at')
            .eq('status', 'paid')
            .eq('offer_id', offer.id)
            .gte('created_at', range.from)
            .lte('created_at', range.to)
            .order('created_at', { ascending: true })
          if (!data || data.length === 0) return []
          const buckets = new Map<string, number>()
          for (const r of data) {
            const day = r.created_at.slice(0, 10)
            buckets.set(day, (buckets.get(day) ?? 0) + Number(r.valor ?? 0))
          }
          return [...buckets.entries()].map(([d, v]) => ({ day: d, value: v }))
        })(),
      ])

      const spend = accounts.length > 0
        ? await getAdSpendTotal(
            accounts.map((a) => ({
              id: a.id,
              ad_account_id: a.ad_account_id,
              token: a.token,
            })),
            since,
            until
          )
        : 0

      const revenue = revenueRes.sum
      const vendas = revenueRes.count
      const lucro = revenue - spend
      const roi = spend > 0 ? revenue / spend : null
      const ticket = vendas > 0 ? revenue / vendas : null
      const cpa = spend > 0 && vendas > 0 ? spend / vendas : null

      return {
        id: offer.id,
        name: offer.name,
        slug: offer.slug,
        revenue,
        spend,
        lucro,
        roi,
        vendas,
        ticket,
        cpa,
        spark: sparkData,
      }
    })
  )

  const totalRevenue = cards.reduce((s, c) => s + c.revenue, 0)
  const totalSpend = cards.reduce((s, c) => s + c.spend, 0)
  const totalLucro = totalRevenue - totalSpend
  const totalRoi = totalSpend > 0 ? totalRevenue / totalSpend : null
  const totalVendas = cards.reduce((s, c) => s + c.vendas, 0)

  const totalOffers = cards.length
  const positives = cards.filter((c) => c.lucro >= 0).length
  const negatives = totalOffers - positives
  const posPct = totalOffers > 0 ? (positives / totalOffers) * 100 : 0
  const negPct = totalOffers > 0 ? (negatives / totalOffers) * 100 : 0

  return (
    <>
      {/* ── Resumo geral (todas as ofertas somadas) ── */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Card>
          <CardContent className="py-4 px-4 sm:px-5">
            <p className="text-xs text-muted-foreground">Faturamento total</p>
            <p className="mt-1 text-lg font-semibold tabular leading-tight break-words sm:text-2xl text-success">
              {formatCurrency(totalRevenue)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4 px-4 sm:px-5">
            <p className="text-xs text-muted-foreground">Investimento total</p>
            <p className="mt-1 text-lg font-semibold tabular leading-tight break-words sm:text-2xl">
              {formatCurrency(totalSpend)}
            </p>
          </CardContent>
        </Card>
        <Card
          className={cn(
            'relative overflow-hidden',
            totalLucro >= 0 && 'border-success/40 bg-success/5',
            totalLucro < 0 && 'border-destructive/40 bg-destructive/5'
          )}
        >
          {/* Linha de destaque no topo */}
          <div
            className={cn(
              'absolute inset-x-0 top-0 h-0.5',
              totalLucro >= 0
                ? 'bg-gradient-to-r from-success/30 via-success to-success/30'
                : 'bg-gradient-to-r from-destructive/30 via-destructive to-destructive/30'
            )}
          />
          <CardContent className="py-4 px-4 sm:px-5">
            <p
              className={cn(
                'text-xs font-medium',
                totalLucro >= 0 ? 'text-success' : 'text-destructive'
              )}
            >
              Lucro total
            </p>
            <p
              className={cn(
                'mt-1 text-lg font-semibold tabular leading-tight break-words sm:text-2xl',
                totalLucro >= 0 ? 'text-success' : 'text-destructive'
              )}
            >
              {formatCurrency(totalLucro)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4 px-4 sm:px-5">
            <p className="text-xs text-muted-foreground">ROI geral</p>
            <p
              className={cn(
                'mt-1 text-lg font-semibold tabular leading-tight break-words sm:text-2xl',
                totalRoi !== null
                  ? totalRoi >= 1
                    ? 'text-success'
                    : 'text-destructive'
                  : ''
              )}
            >
              {totalRoi !== null ? `${formatDecimal(totalRoi)}x` : '—'}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {totalVendas} venda(s)
            </p>
          </CardContent>
        </Card>
      </div>

      {/* ── Top 3 ofertas em destaque (por lucro) ── */}
      <TopOffers cards={cards} />

      {/* ── Ofertas positivas x negativas ── */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card>
          <CardContent className="py-4 px-4 sm:px-5">
            <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-success">
              <span className="size-1.5 rounded-full bg-success" />
              Ofertas positivas
            </p>
            <div className="mt-2 flex items-baseline justify-between">
              <p className="tabular text-success">
                <span className="text-3xl font-bold">{positives}</span>
                <span className="ml-1 text-sm text-muted-foreground">
                  de {totalOffers}
                </span>
              </p>
              <span className="tabular text-sm font-semibold text-success">
                {formatPercent(posPct, 1)}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-gradient-to-r from-success/60 to-success"
                style={{ width: `${posPct}%` }}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="py-4 px-4 sm:px-5">
            <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-destructive">
              <span className="size-1.5 rounded-full bg-destructive" />
              Ofertas negativas
            </p>
            <div className="mt-2 flex items-baseline justify-between">
              <p className="tabular text-destructive">
                <span className="text-3xl font-bold">{negatives}</span>
                <span className="ml-1 text-sm text-muted-foreground">
                  de {totalOffers}
                </span>
              </p>
              <span className="tabular text-sm font-semibold text-destructive">
                {formatPercent(negPct, 1)}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-gradient-to-r from-destructive/60 to-destructive"
                style={{ width: `${negPct}%` }}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      <OfferCards cards={cards} />
    </>
  )
}
