import Link from 'next/link'
import {
  RefreshCw,
  Building2,
  FolderPlus,
  LayoutGrid,
  MonitorSmartphone,
  ListFilter,
  X,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getCurrentOfferId } from '@/lib/offers'
import { getActiveAdAccounts } from '@/lib/destinations'
import {
  getRevenueByMetaId,
  getOrderBumpsByMetaId,
  getOtherSourcesTree,
} from '@/lib/analytics'
import { SourcesTree } from '@/components/dashboard/sources-tree'
import {
  fetchAdInsightsRange,
  getCampaignMeta,
  type AdInsightRow,
  type DatePreset,
} from '@/lib/meta-ads'
import { PageHeader } from '@/components/dashboard/page-header'
import {
  CampaignsFlat,
  type FlatCampaign,
} from '@/components/dashboard/campaigns-flat'
import { CampaignPeriod } from '@/components/dashboard/campaign-period'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'

type SP = {
  account?: string
  preset?: string
  refresh?: string
  q?: string
  level?: string
  camp?: string
  from?: string // YYYY-MM-DD (período personalizado)
  to?: string // YYYY-MM-DD (período personalizado)
  only?: string // '1' = mostrar só os itens selecionados
  sel?: string // ids selecionados p/ filtrar em Conjuntos/Anúncios
}

type Level = 'account' | 'campaign' | 'adset' | 'ad'
const LEVELS: {
  value: Level
  label: string // singular, para o filtro por nome
  tabLabel: string // rótulo da aba
  column: 'utm_campaign' | 'utm_medium' | 'utm_content'
  icon: typeof Building2
}[] = [
  { value: 'account', label: 'Contas', tabLabel: 'Contas', column: 'utm_campaign', icon: Building2 },
  { value: 'campaign', label: 'Campanhas', tabLabel: 'Campanhas', column: 'utm_campaign', icon: FolderPlus },
  { value: 'adset', label: 'Conjuntos', tabLabel: 'CJs de 1 campanha', column: 'utm_medium', icon: LayoutGrid },
  { value: 'ad', label: 'Anúncios', tabLabel: 'ADs de 1 campanha', column: 'utm_content', icon: MonitorSmartphone },
]

// Rótulo "N conjuntos selecionados" conforme o nível (para a barra de filtro).
function selectionNoun(level: Level, n: number): string {
  if (level === 'adset') return n === 1 ? 'conjunto selecionado' : 'conjuntos selecionados'
  if (level === 'ad') return n === 1 ? 'anúncio selecionado' : 'anúncios selecionados'
  return n === 1 ? 'campanha selecionada' : 'campanhas selecionadas'
}

// Converte o date_preset do Meta num intervalo de datas no fuso de São Paulo
// (America/Sao_Paulo, UTC-3) para filtrar a receita/vendas e alinhar com o
// gasto do período.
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
    default: // last_30d
      from = startOf(y, m, d - 29)
  }
  return { from: from.toISOString(), to: to.toISOString() }
}

// Período personalizado: duas datas YYYY-MM-DD (no fuso de SP) → intervalo
// do 00:00 do primeiro dia até 23:59:59.999 do último, como instantes UTC.
function customRange(fromDay: string, toDay: string): { from: string; to: string } {
  const parse = (v: string) => {
    const [y, m, d] = v.split('-').map(Number)
    return { y, m: (m || 1) - 1, d: d || 1 }
  }
  const startOf = (p: { y: number; m: number; d: number }) =>
    new Date(Date.UTC(p.y, p.m, p.d) + BRT * 60000)
  const endOf = (p: { y: number; m: number; d: number }) =>
    new Date(Date.UTC(p.y, p.m, p.d, 23, 59, 59, 999) + BRT * 60000)
  let a = parse(fromDay)
  let b = parse(toDay)
  // Garante from <= to.
  if (Date.UTC(a.y, a.m, a.d) > Date.UTC(b.y, b.m, b.d)) [a, b] = [b, a]
  return { from: startOf(a).toISOString(), to: endOf(b).toISOString() }
}

export default async function CampanhasPage(props: {
  searchParams: Promise<SP>
}) {
  const sp = await props.searchParams
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const offerId = await getCurrentOfferId()
  const accounts = user ? await getActiveAdAccounts(user.id, offerId) : []
  const presetSel = (sp.preset as string) || 'today'
  // Personalizado: só vale com as duas datas preenchidas; senão cai no default.
  const isCustom = presetSel === 'custom' && !!(sp.from && sp.to)
  const preset = (isCustom || presetSel === 'custom'
    ? 'today'
    : presetSel) as DatePreset
  const selected = sp.account && sp.account !== 'all' ? sp.account : 'all'
  const force = sp.refresh === '1'
  const levelCfg =
    LEVELS.find((l) => l.value === sp.level) ?? LEVELS[0]
  const level = levelCfg.value
  // Campanhas selecionadas para o drill-down (abas CJs/ADs). Multi-seleção:
  // `camp` é uma lista separada por vírgula.
  const campList = sp.camp ? sp.camp.split(',').filter(Boolean) : []
  const camp = campList[0] ?? null
  // Seleção para "Filtrar selecionados" em Conjuntos/Anúncios (param `sel`).
  const selList = sp.sel ? sp.sel.split(',').filter(Boolean) : []

  // Estado vazio: nenhuma conta configurada.
  if (accounts.length === 0) {
    return (
      <>
        <PageHeader
          title="Campanhas"
          description="Insights do Meta Ads cruzados com receita (ROAS e CPA)."
        />
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Nenhuma conta de anúncio configurada. Adicione uma em{' '}
            <Link
              href="/dashboard/configuracoes"
              className="text-primary underline-offset-4 hover:underline"
            >
              Configurações
            </Link>{' '}
            (Fase 7).
          </CardContent>
        </Card>
      </>
    )
  }

  const toQuery =
    selected === 'all' ? accounts : accounts.filter((a) => a.id === selected)

  const range = isCustom ? customRange(sp.from!, sp.to!) : presetRange(preset)
  // Datas YYYY-MM-DD no fuso de São Paulo (UTC-3) para pedir o gasto ao Meta
  // alinhado ao dia de SP (e não ao fuso da conta de anúncio).
  const spDate = (iso: string) =>
    new Date(new Date(iso).getTime() - BRT * 60000).toISOString().slice(0, 10)
  const since = spDate(range.from)
  const until = spDate(range.to)

  const revColumn = level === 'account' ? 'utm_campaign' : levelCfg.column
  const [revById, bumpsById, paidCountRes, results, campMeta, otherSources] =
    await Promise.all([
    getRevenueByMetaId(supabase, revColumn, offerId, range),
    // Order bumps só são exibidos no nível de anúncio — evita query à toa.
    level === 'ad'
      ? getOrderBumpsByMetaId(supabase, revColumn, offerId, range)
      : Promise.resolve(new Map<string, { bumps: number; valor: number }>()),
    (() => {
      let q = supabase
        .from('purchases')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'paid')
        .gte('created_at', range.from)
        .lte('created_at', range.to)
      if (offerId) q = q.eq('offer_id', offerId)
      return q
    })(),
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
    getOtherSourcesTree(supabase, range, offerId),
  ])

  let fetchedAt = 0
  let error: string | null = null
  let allCached = true
  let throttled = false
  for (const r of results) {
    fetchedAt = Math.max(fetchedAt, r.fetchedAt)
    if (r.error) error = r.error
    allCached = allCached && r.cached
    throttled = throttled || r.throttled
  }

  let flatRows: FlatCampaign[]
  // Campanhas selecionadas que não têm anúncios com entrega no período (o Meta
  // só retorna linhas de anúncios que gastaram) — para avisar no drill-down.
  const campsWithData = new Set<string>()

  // Mapa entity_id → accountId (DB id) para o toggle saber qual token usar.
  const entityAccount = new Map<string, string>()
  for (let i = 0; i < toQuery.length; i++) {
    for (const r of results[i].rows) {
      if (!entityAccount.has(r.campaign_id)) entityAccount.set(r.campaign_id, toQuery[i].id)
      if (!entityAccount.has(r.adset_id)) entityAccount.set(r.adset_id, toQuery[i].id)
      if (!entityAccount.has(r.ad_id)) entityAccount.set(r.ad_id, toQuery[i].id)
    }
  }

  if (level === 'account') {
    flatRows = toQuery.map((acc, i) => {
      const accRows = results[i].rows
      const spend = accRows.reduce((s, r) => s + r.spend, 0)
      const clicks = accRows.reduce((s, r) => s + r.clicks, 0)
      const impressions = accRows.reduce((s, r) => s + r.impressions, 0)
      const reach = accRows.reduce((s, r) => s + r.reach, 0)
      const video_views_3s = accRows.reduce((s, r) => s + r.video_views_3s, 0)
      const thruplay = accRows.reduce((s, r) => s + r.thruplay, 0)
      const video_p100 = accRows.reduce((s, r) => s + r.video_p100, 0)
      const ic = accRows.reduce((s, r) => s + r.ic, 0)
      const campIds = new Set(accRows.map((r) => r.campaign_id))
      let revenue = 0
      let sales = 0
      let bumps = 0
      for (const cid of campIds) {
        const rev = revById.get(cid)
        if (rev) { revenue += rev.revenue; sales += rev.count }
        const bp = bumpsById.get(cid)
        if (bp) bumps += bp.bumps
      }
      return {
        id: acc.id,
        name: acc.label,
        status: '',
        budget: null,
        spend, clicks, impressions, reach, video_views_3s, thruplay, video_p100,
        revenue, sales, ic, bumps,
        accountId: acc.id,
      }
    })
  } else {
    let allRows: AdInsightRow[] = results.flatMap((r) => r.rows)
    // Drill-down: em CJs/ADs de 1 campanha, mostra só os filhos da campanha selecionada.
    if ((level === 'adset' || level === 'ad') && campList.length) {
      allRows = allRows.filter((r) => campList.includes(r.campaign_id))
      for (const r of allRows) campsWithData.add(r.campaign_id)
    }
    const groups = new Map<
      string,
      { id: string; name: string; spend: number; clicks: number; impressions: number; reach: number; video_views_3s: number; thruplay: number; video_p100: number; ic: number }
    >()
    for (const r of allRows) {
      const id =
        level === 'campaign'
          ? r.campaign_id
          : level === 'adset'
            ? r.adset_id
            : r.ad_id
      const name =
        level === 'campaign'
          ? r.campaign_name
          : level === 'adset'
            ? r.adset_name
            : r.ad_name
      if (!id) continue
      const e = groups.get(id) ?? { id, name, spend: 0, clicks: 0, impressions: 0, reach: 0, video_views_3s: 0, thruplay: 0, video_p100: 0, ic: 0 }
      e.spend += r.spend
      e.clicks += r.clicks
      e.impressions += r.impressions
      e.reach += r.reach
      e.video_views_3s += r.video_views_3s
      e.thruplay += r.thruplay
      e.video_p100 += r.video_p100
      e.ic += r.ic
      groups.set(id, e)
    }

    flatRows = [...groups.values()].map((g) => {
      const rev = revById.get(g.id)
      const bump = bumpsById.get(g.id)
      return {
        id: g.id,
        name: g.name,
        status: campMeta[g.id]?.status ?? '',
        budget: level === 'campaign' ? campMeta[g.id]?.budget ?? null : null,
        budgetNative:
          level === 'campaign' ? campMeta[g.id]?.budgetNative ?? null : null,
        currency: campMeta[g.id]?.currency ?? 'BRL',
        budgetType:
          level === 'campaign' ? campMeta[g.id]?.budgetType ?? null : null,
        spend: g.spend,
        clicks: g.clicks,
        impressions: g.impressions,
        reach: g.reach,
        video_views_3s: g.video_views_3s,
        thruplay: g.thruplay,
        video_p100: g.video_p100,
        revenue: rev?.revenue ?? 0,
        sales: rev?.count ?? 0,
        ic: g.ic,
        bumps: bump?.bumps ?? 0,
        accountId: entityAccount.get(g.id) ?? '',
      }
    })
  }
  // Nomes das campanhas selecionadas (para o cabeçalho das abas de drill-down).
  const campNameById = new Map<string, string>()
  if (campList.length) {
    for (const r of results.flatMap((x) => x.rows)) {
      if (campList.includes(r.campaign_id) && !campNameById.has(r.campaign_id)) {
        campNameById.set(r.campaign_id, r.campaign_name)
      }
    }
  }
  const campName =
    campList.map((id) => campNameById.get(id) ?? id).join(', ') || null
  // Selecionadas sem anúncios no período (sem entrega) — aviso no drill-down.
  const campsMissing =
    level === 'adset' || level === 'ad'
      ? campList
          .filter((id) => !campsWithData.has(id))
          .map((id) => campNameById.get(id) ?? id)
      : []

  const q = (sp.q ?? '').trim().toLowerCase()
  if (q) flatRows = flatRows.filter((r) => r.name.toLowerCase().includes(q))

  // "Filtrar selecionados" (estilo UTMify): mostra só as linhas marcadas pelos
  // checkboxes. Campanhas usam a lista `camp` (também do drill-down); Conjuntos
  // e Anúncios usam a lista própria `sel`. Contas não têm seleção.
  const selectionIds =
    level === 'campaign'
      ? campList
      : level === 'adset' || level === 'ad'
        ? selList
        : []
  const onlySelected = sp.only === '1' && selectionIds.length > 0
  if (onlySelected)
    flatRows = flatRows.filter((r) => selectionIds.includes(r.id))

  const totalSales = flatRows.reduce((s, r) => s + r.sales, 0)
  const untracked = Math.max(0, (paidCountRes.count ?? 0) - totalSales)

  const hrefWith = (patch: Partial<SP>) => {
    const params = new URLSearchParams()
    params.set('account', patch.account ?? selected)
    params.set('preset', patch.preset ?? presetSel)
    // Mantém as datas do período personalizado ao navegar (abas, Atualizar…).
    if (isCustom) {
      params.set('from', sp.from!)
      params.set('to', sp.to!)
    }
    params.set('level', patch.level ?? level)
    // camp: '' no patch limpa a seleção; undefined mantém a atual.
    const nextCamp =
      patch.camp !== undefined ? patch.camp : campList.join(',')
    if (nextCamp) params.set('camp', nextCamp)
    // sel: '' no patch limpa; undefined mantém a atual.
    const nextSel = patch.sel !== undefined ? patch.sel : selList.join(',')
    if (nextSel) params.set('sel', nextSel)
    // only: '' no patch limpa o filtro; undefined mantém o atual.
    const nextOnly = patch.only !== undefined ? patch.only : sp.only ?? ''
    if (nextOnly === '1') params.set('only', '1')
    if (sp.q) params.set('q', sp.q)
    if (patch.refresh) params.set('refresh', '1')
    return `/dashboard/campanhas?${params.toString()}`
  }

  const lastUpdate = fetchedAt
    ? (() => {
        const sp = new Date(fetchedAt - 180 * 60000)
        const hh = String(sp.getUTCHours()).padStart(2, '0')
        const mm = String(sp.getUTCMinutes()).padStart(2, '0')
        return `${hh}:${mm}`
      })()
    : '—'

  return (
    <>
      <PageHeader
        title="Campanhas"
        description="Insights do Meta Ads cruzados com receita (ROAS e CPA)."
      >
        {untracked > 0 && (
          <span className="rounded-md border border-amber/40 bg-amber/10 px-2.5 py-1 text-xs font-medium text-amber">
            {untracked} venda(s) não trackeada(s)
          </span>
        )}
        <Button variant="outline" size="sm" asChild>
          <Link href={hrefWith({ refresh: '1' })}>
            <RefreshCw />
            Atualizar
          </Link>
        </Button>
      </PageHeader>

      {/* Abas por nível (estilo UTMify: pills com ícone) */}
      <div className="mb-4 flex flex-wrap gap-2">
        {LEVELS.map((l) => {
          const Icon = l.icon
          const active = level === l.value
          const isDrill = l.value === 'adset' || l.value === 'ad'
          // Abas de drill mostram "Conjuntos"/"Anúncios" até selecionar uma
          // campanha; aí viram "CJs/ADs de 1 campanha" (igual UTMify).
          const shownLabel =
            isDrill && campList.length > 0
              ? `${l.value === 'adset' ? 'CJs' : 'ADs'} de ${
                  campList.length === 1
                    ? '1 campanha'
                    : `${campList.length} campanhas`
                }`
              : l.label
          return (
            <Link
              key={l.value}
              href={hrefWith({ level: l.value })}
              className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                active
                  ? 'border-primary/50 bg-primary/10 text-primary'
                  : 'border-border bg-card/40 text-muted-foreground hover:border-border hover:bg-secondary/40 hover:text-foreground'
              }`}
            >
              <Icon className="size-4" />
              {shownLabel}
              {l.value === 'campaign' && campList.length > 0 && (
                <span className="ml-1 inline-flex items-center gap-1 rounded-md bg-primary/20 px-1.5 py-0.5 text-[11px] text-primary">
                  {campList.length}{' '}
                  {campList.length === 1 ? 'item' : 'itens'}
                </span>
              )}
            </Link>
          )
        })}
      </div>

      {/* Banner da campanha selecionada no drill-down */}
      {(level === 'adset' || level === 'ad') && campList.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
          <span>
            {level === 'adset' ? 'Conjuntos' : 'Anúncios'} de{' '}
            {campList.length === 1
              ? 'campanha'
              : `${campList.length} campanhas`}
            :{' '}
            <span className="font-medium text-foreground">
              {campName ?? camp}
            </span>
          </span>
          <Link
            href={hrefWith({ level: 'campaign', camp: '' })}
            className="text-xs text-primary underline-offset-4 hover:underline"
          >
            ← voltar às campanhas
          </Link>
          {campsMissing.length > 0 && (
            <p className="w-full text-xs text-amber">
              Sem entrega no período (o Meta não retorna anúncios de campanhas
              que não gastaram):{' '}
              <span className="font-medium">{campsMissing.join(', ')}</span>.
              Tente um período maior.
            </p>
          )}
        </div>
      )}

      {/* Filtros */}
      <Card className="mb-4">
        <CardContent className="pt-5">
          <form className="flex flex-wrap items-end gap-3" method="get">
            <input type="hidden" name="level" value={level} />
            {campList.length > 0 && (
              <input type="hidden" name="camp" value={campList.join(',')} />
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="q">{levelCfg.label.slice(0, -1)}</Label>
              <Input
                id="q"
                name="q"
                defaultValue={sp.q ?? ''}
                placeholder="Filtrar por nome"
                className="w-48"
              />
            </div>
            {accounts.length > 1 && level !== 'account' && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="account">Conta de anúncio</Label>
                <select
                  id="account"
                  name="account"
                  defaultValue={selected}
                  className="h-10 rounded-md border border-input bg-background/60 px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="all">Todas as contas</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <CampaignPeriod preset={presetSel} from={sp.from} to={sp.to} />
            <Button type="submit">Aplicar</Button>
          </form>
        </CardContent>
      </Card>

      {error && (
        <Card className="mb-4 border-destructive/40">
          <CardContent className="py-3 text-sm">
            {/(blocked|5258005)/i.test(error) ? (
              <p className="text-destructive">
                <b>Acesso à Marketing API bloqueado pelo Facebook</b> (erro
                5258005). O login conectou suas contas, mas o <b>app</b> do
                Facebook não tem permissão de ler insights. Verifique no
                developers.facebook.com: a <b>Marketing API</b> adicionada, o app
                em modo que permita o acesso e o <i>Data Use Checkup</i> em dia.
              </p>
            ) : (
              <p className="text-destructive">
                Erro ao buscar o Meta Ads: {error}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      <p className="mt-3 text-xs text-muted-foreground">
        Última atualização: {lastUpdate}
        {allCached && ' · em cache'}
        {throttled && ' · aguarde alguns minutos para atualizar de novo'}
        {' · '}cache de 20 min, rate limit conservador
      </p>

      {/* Barra de seleção (estilo UTMify): filtrar só os itens marcados.
          Campanhas limpam via `camp`; Conjuntos/Anúncios via `sel`. */}
      {level !== 'account' && selectionIds.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {onlySelected ? (
            <span className="inline-flex items-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary">
              <ListFilter className="size-4" />
              Mostrando {selectionIds.length}{' '}
              {selectionNoun(level, selectionIds.length)}
              <Link
                href={hrefWith(
                  level === 'campaign'
                    ? { only: '', camp: '' }
                    : { only: '', sel: '' }
                )}
                title="Limpar filtro e seleção"
                className="ml-1 inline-flex size-5 items-center justify-center rounded-md hover:bg-primary/20"
              >
                <X className="size-3.5" />
              </Link>
            </span>
          ) : (
            <>
              <Button variant="outline" size="sm" asChild>
                <Link href={hrefWith({ only: '1' })}>
                  <ListFilter />
                  Filtrar{' '}
                  {level === 'campaign' ? 'selecionadas' : 'selecionados'} (
                  {selectionIds.length})
                </Link>
              </Button>
              <Link
                href={hrefWith(
                  level === 'campaign' ? { camp: '' } : { sel: '' }
                )}
                className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                Limpar seleção
              </Link>
            </>
          )}
        </div>
      )}

      <div className="mt-3">
        <CampaignsFlat
          rows={flatRows}
          nameLabel={levelCfg.label.slice(0, -1)}
          selectable={level !== 'account'}
          selectParam={level === 'campaign' ? 'camp' : 'sel'}
          selectedIds={selectionIds}
          showBumps={level === 'ad'}
        />
      </div>

      {/* ── Outras fontes (tráfego sem anúncio da Meta) ── */}
      <Card className="mt-6">
        <CardContent className="pt-5">
          <h2 className="text-base font-semibold">Outras fontes</h2>
          <p className="mt-0.5 mb-3 text-xs text-muted-foreground">
            Tráfego sem anúncio da Meta (bio, stories, direto, orgânico…) em{' '}
            <b>fonte → campanha → mídia → conteúdo</b>. Clique para expandir.
          </p>
          <SourcesTree nodes={otherSources} />
        </CardContent>
      </Card>
    </>
  )
}
