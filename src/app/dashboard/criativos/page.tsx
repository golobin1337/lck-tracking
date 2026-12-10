import Link from 'next/link'
import { RefreshCw, Play, Trophy, TrendingUp, Flame, AlertTriangle } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getCurrentOfferId } from '@/lib/offers'
import { getActiveAdAccounts } from '@/lib/destinations'
import { getRevenueByMetaId } from '@/lib/analytics'
import {
  fetchAdInsightsRange,
  fetchAdCreatives,
  getCampaignMeta,
  type AdInsightRow,
  type DatePreset,
} from '@/lib/meta-ads'
import { PageHeader } from '@/components/dashboard/page-header'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  formatCurrency,
  formatNumber,
  formatDecimal,
  formatPercent,
  cn,
} from '@/lib/utils'

type SP = { account?: string; preset?: string; refresh?: string }

const PRESETS: { value: DatePreset; label: string }[] = [
  { value: 'today', label: 'Hoje' },
  { value: 'yesterday', label: 'Ontem' },
  { value: 'last_7d', label: 'Últimos 7 dias' },
  { value: 'last_14d', label: 'Últimos 14 dias' },
  { value: 'last_30d', label: 'Últimos 30 dias' },
  { value: 'this_month', label: 'Este mês' },
  { value: 'last_month', label: 'Mês passado' },
]

const BRT = 180
function presetRange(preset: DatePreset): { from: string; to: string } {
  const now = new Date()
  const local = new Date(now.getTime() - BRT * 60000)
  const y = local.getUTCFullYear()
  const m = local.getUTCMonth()
  const d = local.getUTCDate()
  const startOf = (yy: number, mm: number, dd: number) =>
    new Date(Date.UTC(yy, mm, dd) + BRT * 60000)
  const endOf = (yy: number, mm: number, dd: number) =>
    new Date(Date.UTC(yy, mm, dd, 23, 59, 59, 999) + BRT * 60000)
  let from: Date
  let to: Date = now
  switch (preset) {
    case 'today':
      from = startOf(y, m, d)
      break
    case 'yesterday':
      from = startOf(y, m, d - 1)
      to = endOf(y, m, d - 1)
      break
    case 'last_7d':
      from = startOf(y, m, d - 6)
      break
    case 'last_14d':
      from = startOf(y, m, d - 13)
      break
    case 'this_month':
      from = startOf(y, m, 1)
      break
    case 'last_month':
      from = startOf(y, m - 1, 1)
      to = endOf(y, m, 0)
      break
    default:
      from = startOf(y, m, d - 29)
  }
  return { from: from.toISOString(), to: to.toISOString() }
}

type CreativeData = {
  id: string
  name: string
  campaign: string
  status: string
  thumb: string | null
  spend: number
  revenue: number
  sales: number
  ic: number
  clicks: number
  // Retenção de vídeo
  impressions: number
  views3s: number
  thruplay: number
  plays: number
  p25: number
  p50: number
  p75: number
  p95: number
  p100: number
  avgTime: number
}

// Pontos da curva de retenção (% relativo aos plays), do início ao fim.
function retentionPoints(c: CreativeData) {
  const base = c.plays || 0
  const pct = (n: number) => (base > 0 ? Math.min(100, (n / base) * 100) : 0)
  return [
    { label: 'Início', at: 0, ret: base > 0 ? 100 : 0 },
    { label: '25%', at: 25, ret: pct(c.p25) },
    { label: '50%', at: 50, ret: pct(c.p50) },
    { label: '75%', at: 75, ret: pct(c.p75) },
    { label: '95%', at: 95, ret: pct(c.p95) },
    { label: '100%', at: 100, ret: pct(c.p100) },
  ]
}

// Maior queda entre dois pontos consecutivos.
function biggestDrop(pts: ReturnType<typeof retentionPoints>) {
  let best = { from: '', to: '', drop: 0 }
  for (let i = 1; i < pts.length; i++) {
    const drop = pts[i - 1].ret - pts[i].ret
    if (drop > best.drop) best = { from: pts[i - 1].label, to: pts[i].label, drop }
  }
  return best.drop > 0 ? best : null
}

// Monta o "path" da curva num box w×h (0..100% retenção no eixo Y).
function curvePath(pts: ReturnType<typeof retentionPoints>, w: number, h: number) {
  return pts
    .map((p, i) => {
      const x = (i / (pts.length - 1)) * w
      const y = h - (p.ret / 100) * h
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

function tagFor(c: CreativeData, isTop: boolean) {
  const roi = c.spend > 0 ? c.revenue / c.spend : null
  if (c.spend === 0 && c.sales === 0)
    return { label: 'Sem dados', cls: 'bg-secondary text-muted-foreground', Icon: null }
  if (isTop && c.revenue - c.spend > 0)
    return { label: 'Campeão', cls: 'bg-amber/15 text-amber', Icon: Trophy }
  if (roi !== null && roi >= 1.5)
    return { label: 'Escalar', cls: 'bg-success/15 text-success', Icon: Flame }
  if (roi !== null && roi >= 1)
    return { label: 'No azul', cls: 'bg-success/10 text-success', Icon: TrendingUp }
  return { label: 'Otimizar', cls: 'bg-destructive/15 text-destructive', Icon: AlertTriangle }
}

export default async function CriativosPage(props: {
  searchParams: Promise<SP>
}) {
  const sp = await props.searchParams
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const offerId = await getCurrentOfferId()
  const accounts = user ? await getActiveAdAccounts(user.id, offerId) : []
  const preset = (sp.preset as DatePreset) || 'today'
  const selected = sp.account && sp.account !== 'all' ? sp.account : 'all'
  const force = sp.refresh === '1'

  const hrefWith = (patch: Partial<SP>) => {
    const params = new URLSearchParams()
    params.set('account', patch.account ?? selected)
    params.set('preset', patch.preset ?? preset)
    if (patch.refresh) params.set('refresh', '1')
    return `/dashboard/criativos?${params.toString()}`
  }

  if (accounts.length === 0) {
    return (
      <>
        <PageHeader
          title="Criativos"
          description="Qual criativo está vendendo de verdade."
        />
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Nenhuma conta de anúncio configurada. Adicione uma em{' '}
            <Link
              href="/dashboard/configuracoes"
              className="text-primary underline-offset-4 hover:underline"
            >
              Configurações
            </Link>
            .
          </CardContent>
        </Card>
      </>
    )
  }

  const toQuery =
    selected === 'all' ? accounts : accounts.filter((a) => a.id === selected)
  const range = presetRange(preset)
  // Datas YYYY-MM-DD no fuso de São Paulo (UTC-3) para alinhar o gasto do Meta
  // ao dia de SP (date_preset segue o fuso DA CONTA, que pode diferir).
  const spDate = (iso: string) =>
    new Date(new Date(iso).getTime() - BRT * 60000).toISOString().slice(0, 10)
  const since = spDate(range.from)
  const until = spDate(range.to)

  const [revById, results, campMeta, ...creativeMaps] =
    await Promise.all([
      getRevenueByMetaId(supabase, 'utm_content', offerId, range),
      Promise.all(
        toQuery.map((acc) =>
          fetchAdInsightsRange(
            { id: acc.id, ad_account_id: acc.ad_account_id, token: acc.token },
            since,
            until,
            force
          )
        )
      ),
      getCampaignMeta(
        toQuery.map((a) => ({
          id: a.id,
          ad_account_id: a.ad_account_id,
          token: a.token,
        }))
      ),
      ...toQuery.map((acc) =>
        fetchAdCreatives({
          id: acc.id,
          ad_account_id: acc.ad_account_id,
          token: acc.token,
        })
      ),
    ])

  const thumbs: Record<string, string> = Object.assign({}, ...creativeMaps)

  let fetchedAt = 0
  for (const r of results) fetchedAt = Math.max(fetchedAt, r.fetchedAt)

  // Agrega por anúncio (ad_id).
  const allRows: AdInsightRow[] = results.flatMap((r) => r.rows)
  type G = {
    id: string
    name: string
    campaign: string
    spend: number
    clicks: number
    impressions: number
    views3s: number
    thruplay: number
    plays: number
    p25: number
    p50: number
    p75: number
    p95: number
    p100: number
    avgTimeXplays: number
    ic: number
  }
  const groups = new Map<string, G>()
  for (const r of allRows) {
    if (!r.ad_id) continue
    const e: G =
      groups.get(r.ad_id) ??
      {
        id: r.ad_id,
        name: r.ad_name,
        campaign: r.campaign_name,
        spend: 0,
        clicks: 0,
        impressions: 0,
        views3s: 0,
        thruplay: 0,
        plays: 0,
        p25: 0,
        p50: 0,
        p75: 0,
        p95: 0,
        p100: 0,
        avgTimeXplays: 0,
        ic: 0,
      }
    e.spend += r.spend
    e.clicks += r.clicks
    e.impressions += r.impressions
    e.views3s += r.video_views_3s
    e.thruplay += r.thruplay
    e.plays += r.video_plays
    e.p25 += r.video_p25
    e.p50 += r.video_p50
    e.p75 += r.video_p75
    e.p95 += r.video_p95
    e.p100 += r.video_p100
    e.avgTimeXplays += r.video_avg_time * r.video_plays
    e.ic += r.ic
    groups.set(r.ad_id, e)
  }

  let cards: CreativeData[] = [...groups.values()].map((g) => {
    const rev = revById.get(g.id)
    return {
      id: g.id,
      name: g.name,
      campaign: g.campaign,
      status: campMeta[g.id]?.status ?? '',
      thumb: thumbs[g.id] ?? null,
      spend: g.spend,
      revenue: rev?.revenue ?? 0,
      sales: rev?.count ?? 0,
      ic: g.ic,
      clicks: g.clicks,
      impressions: g.impressions,
      views3s: g.views3s,
      thruplay: g.thruplay,
      plays: g.plays,
      p25: g.p25,
      p50: g.p50,
      p75: g.p75,
      p95: g.p95,
      p100: g.p100,
      avgTime: g.plays > 0 ? g.avgTimeXplays / g.plays : 0,
    }
  })

  // Só criativos com algum gasto ou alguma venda; ordena por lucro desc.
  cards = cards
    .filter((c) => c.spend > 0 || c.sales > 0)
    .sort((a, b) => b.revenue - b.spend - (a.revenue - a.spend))

  const lastUpdate = fetchedAt
    ? new Date(fetchedAt).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—'

  return (
    <>
      <PageHeader
        title="Criativos"
        description="Qual criativo está vendendo de verdade (por lucro)."
      >
        <Button variant="outline" size="sm" asChild>
          <Link href={hrefWith({ refresh: '1' })}>
            <RefreshCw />
            Atualizar
          </Link>
        </Button>
      </PageHeader>

      {/* Filtros */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {PRESETS.map((p) => (
          <Link
            key={p.value}
            href={hrefWith({ preset: p.value })}
            className={cn(
              'rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
              preset === p.value
                ? 'border-primary/50 bg-primary/10 text-primary'
                : 'border-border bg-card/40 text-muted-foreground hover:bg-secondary/40 hover:text-foreground'
            )}
          >
            {p.label}
          </Link>
        ))}
        <span className="ml-auto text-xs text-muted-foreground">
          Atualizado {lastUpdate}
        </span>
      </div>

      {cards.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Nenhum criativo com dados no período.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {cards.map((c, i) => {
            const lucro = c.revenue - c.spend
            const roi = c.spend > 0 ? c.revenue / c.spend : null
            const cpa = c.sales > 0 ? c.spend / c.sales : null
            const tag = tagFor(c, i === 0)
            const active = c.status === 'ACTIVE'
            const isVideo = c.plays > 0
            const pts = retentionPoints(c)
            const drop = isVideo ? biggestDrop(pts) : null
            const hook =
              c.impressions > 0 && c.views3s > 0
                ? (c.views3s / c.impressions) * 100
                : null
            const hold =
              c.impressions > 0 && c.p100 > 0
                ? (c.p100 / c.impressions) * 100
                : null
            return (
              <div
                key={c.id}
                className="group overflow-hidden rounded-xl border border-border bg-card transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-xl"
              >
                {/* Thumbnail */}
                <div className="relative aspect-video w-full overflow-hidden bg-secondary">
                  {c.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={c.thumb}
                      alt={c.name}
                      className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center text-muted-foreground/40">
                      <Play className="size-8" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
                  <div className="absolute left-2 top-2 flex gap-1.5">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold',
                        tag.cls
                      )}
                    >
                      {tag.Icon && <tag.Icon className="size-3" />}
                      {tag.label}
                    </span>
                  </div>
                  {c.status && (
                    <span
                      className={cn(
                        'absolute right-2 top-2 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium',
                        active
                          ? 'bg-success/20 text-success'
                          : 'bg-background/70 text-muted-foreground'
                      )}
                    >
                      <span
                        className={cn(
                          'size-1.5 rounded-full',
                          active ? 'bg-success' : 'bg-muted-foreground'
                        )}
                      />
                      {active ? 'Ativo' : 'Pausado'}
                    </span>
                  )}
                </div>

                {/* Corpo */}
                <div className="p-3">
                  <p className="truncate text-sm font-semibold" title={c.name}>
                    {c.name}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground" title={c.campaign}>
                    {c.campaign}
                  </p>

                  <div className="mt-2">
                    <p className="text-[11px] text-muted-foreground">Lucro</p>
                    <p
                      className={cn(
                        'text-xl font-bold tabular',
                        lucro >= 0 ? 'text-success' : 'text-destructive'
                      )}
                    >
                      {formatCurrency(lucro)}
                    </p>
                  </div>

                  <div className="mt-2 grid grid-cols-4 gap-1 border-t border-border/60 pt-2 text-center">
                    <div>
                      <p className="text-[10px] text-muted-foreground">Gasto</p>
                      <p className="tabular text-xs font-medium">
                        {formatCurrency(c.spend)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground">Vendas</p>
                      <p className="tabular text-xs font-medium">{c.sales}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground">CPA</p>
                      <p className="tabular text-xs font-medium">
                        {cpa !== null ? formatCurrency(cpa) : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground">ROI</p>
                      <p
                        className={cn(
                          'tabular text-xs font-semibold',
                          roi === null
                            ? 'text-muted-foreground'
                            : roi >= 1
                              ? 'text-success'
                              : 'text-destructive'
                        )}
                      >
                        {roi !== null ? `${formatDecimal(roi)}x` : '—'}
                      </p>
                    </div>
                  </div>

                  {isVideo && (
                    <div className="mt-3 border-t border-border/60 pt-2">
                      <div className="mb-1 flex items-center justify-between text-[10px] text-muted-foreground">
                        <span>Retenção de vídeo</span>
                        {c.avgTime > 0 && (
                          <span className="tabular">
                            média {formatDecimal(c.avgTime, 1)}s
                          </span>
                        )}
                      </div>
                      <svg
                        viewBox="0 0 100 40"
                        preserveAspectRatio="none"
                        className="h-12 w-full"
                      >
                        {/* linhas de referência 50% e 100% */}
                        <line x1="0" y1="0.5" x2="100" y2="0.5" stroke="currentColor" className="text-border" strokeWidth="0.5" />
                        <line x1="0" y1="20" x2="100" y2="20" stroke="currentColor" className="text-border/50" strokeWidth="0.3" strokeDasharray="2 2" />
                        <path
                          d={`${curvePath(pts, 100, 40)} L100,40 L0,40 Z`}
                          className="fill-primary/15"
                        />
                        <path
                          d={curvePath(pts, 100, 40)}
                          fill="none"
                          stroke="currentColor"
                          className="text-primary"
                          strokeWidth="1.2"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <div className="flex justify-between text-[9px] text-muted-foreground">
                        {pts.map((p) => (
                          <span key={p.label}>{Math.round(p.ret)}%</span>
                        ))}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px]">
                        {hook !== null && (
                          <span className="text-muted-foreground">
                            Hook{' '}
                            <b className="text-foreground">{formatPercent(hook, 1)}</b>
                          </span>
                        )}
                        {hold !== null && (
                          <span className="text-muted-foreground">
                            Hold{' '}
                            <b className="text-foreground">{formatPercent(hold, 1)}</b>
                          </span>
                        )}
                        {drop && (
                          <span className="text-destructive">
                            maior queda {drop.from}→{drop.to} (−
                            {Math.round(drop.drop)}%)
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  <p className="mt-2 text-[10px] text-muted-foreground">
                    {formatNumber(c.clicks)} cliques · {c.ic} IC
                  </p>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}
