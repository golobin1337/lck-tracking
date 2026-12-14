import { GRAPH_API_VERSION } from '@/lib/meta'
import { getDailyRateToBrl } from '@/lib/fx-daily'

// ============================================================
// Meta Ads — Insights API (campanha → conjunto → anúncio)
// Doc: https://developers.facebook.com/docs/marketing-api/insights
// CACHE + rate limit CONSERVADOR (bem abaixo do documentado) para nunca abusar.
// ============================================================

const GRAPH_API_BASE = 'https://graph.facebook.com'

// Cache em memória (por instância). Serve dados por até 20 min.
export const AD_INSIGHTS_TTL_MS = 20 * 60_000
// Piso rígido entre chamadas reais à Meta por conta, mesmo em refresh manual.
const MIN_REFRESH_MS = 5 * 60_000

// Timeout + "circuit breaker": a chamada à Meta nunca pode travar a navegação.
// Se a Meta falhar (ex.: token bloqueado), paramos de chamar por 5 min.
const META_TIMEOUT_MS = 10000
let metaDownUntil = 0
let lastMetaError: string | null = null
function metaIsDown(): boolean {
  return Date.now() < metaDownUntil
}
function markMetaDown(msg?: string): void {
  metaDownUntil = Date.now() + 5 * 60_000
  if (msg) lastMetaError = msg
}
function markMetaUp(): void {
  metaDownUntil = 0
  lastMetaError = null
}
function downReason(): string {
  return lastMetaError ?? 'meta_down'
}
async function metaFetch(url: string): Promise<Response> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), META_TIMEOUT_MS)
  try {
    return await fetch(url, { signal: ctrl.signal })
  } finally {
    clearTimeout(t)
  }
}

// ---- Câmbio: converte o gasto de contas em moeda estrangeira para BRL ----
// (ex.: contas em USD). Usa a COTAÇÃO DO DIA persistida no banco (fx_rates),
// via AwesomeAPI (comercial) → PTAX → fontes globais — igual à UTMify, em vez
// de um valor fixo. Ver src/lib/fx-daily.ts.
async function fxToBrl(currency?: string): Promise<number> {
  return getDailyRateToBrl(currency)
}

export type AdInsightRow = {
  campaign_id: string
  campaign_name: string
  adset_id: string
  adset_name: string
  ad_id: string
  ad_name: string
  spend: number
  impressions: number
  clicks: number
  reach: number
  video_views_3s: number
  thruplay: number
  // Retenção de vídeo (contagens absolutas) + tempo médio (segundos).
  video_plays: number
  video_p25: number
  video_p50: number
  video_p75: number
  video_p95: number
  video_p100: number
  video_avg_time: number
  // Checkouts iniciados (ação initiate_checkout reportada pela Meta) — igual UTMify.
  ic: number
}

// Soma o valor de uma action_type específica dentro de um array de actions.
function extractActionType(actions: unknown, type: string): number {
  if (!Array.isArray(actions)) return 0
  const item = actions.find(
    (a: Record<string, unknown>) => a.action_type === type
  )
  return Number(item?.value ?? 0)
}

function extractActionValue(actions: unknown): number {
  if (!Array.isArray(actions)) return 0
  const item = actions.find((a: Record<string, unknown>) => a.action_type === 'video_view')
  return Number(item?.value ?? 0)
}

// Alguns campos de vídeo vêm como [{ value }] sem action_type útil → soma tudo.
function extractValueSum(actions: unknown): number {
  if (!Array.isArray(actions)) return 0
  return actions.reduce(
    (s: number, a: Record<string, unknown>) => s + Number(a?.value ?? 0),
    0
  )
}

type CacheEntry = {
  rows: AdInsightRow[]
  fetchedAt: number
  error: string | null
}

const cache = new Map<string, CacheEntry>()

export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'last_7d'
  | 'last_14d'
  | 'last_30d'
  | 'this_month'
  | 'last_month'

function normalizeAccountId(id: string): string {
  return id.startsWith('act_') ? id : `act_${id}`
}

export type InsightsResult = {
  rows: AdInsightRow[]
  fetchedAt: number
  cached: boolean
  throttled: boolean
  error: string | null
}

export async function fetchAdInsights(
  account: { id: string; ad_account_id: string; token: string },
  datePreset: DatePreset = 'last_30d',
  force = false
): Promise<InsightsResult> {
  return insightsCore(account, `date_preset=${datePreset}`, `${account.id}:${datePreset}`, force)
}

// Igual ao fetchAdInsights, mas delimita por intervalo de datas (YYYY-MM-DD)
// via time_range. Usado para alinhar o gasto ao dia de São Paulo, já que
// date_preset=today segue o fuso DA CONTA (que pode diferir de SP).
export async function fetchAdInsightsRange(
  account: { id: string; ad_account_id: string; token: string },
  since: string,
  until: string,
  force = false
): Promise<InsightsResult> {
  const timeRange = encodeURIComponent(JSON.stringify({ since, until }))
  return insightsCore(
    account,
    `time_range=${timeRange}`,
    `${account.id}:${since}:${until}`,
    force
  )
}

async function insightsCore(
  account: { id: string; ad_account_id: string; token: string },
  rangeParam: string,
  key: string,
  force = false
): Promise<InsightsResult> {
  const now = Date.now()
  const entry = cache.get(key)

  // Dentro do TTL e sem forçar → serve cache.
  if (entry && !force && now - entry.fetchedAt < AD_INSIGHTS_TTL_MS) {
    return {
      rows: entry.rows,
      fetchedAt: entry.fetchedAt,
      cached: true,
      throttled: false,
      error: entry.error,
    }
  }
  // Refresh forçado, mas dentro do piso → serve cache (protege a cota).
  if (entry && force && now - entry.fetchedAt < MIN_REFRESH_MS) {
    return {
      rows: entry.rows,
      fetchedAt: entry.fetchedAt,
      cached: true,
      throttled: true,
      error: entry.error,
    }
  }

  // Meta fora do ar recentemente → não chama (resposta instantânea).
  if (metaIsDown()) {
    return {
      rows: entry?.rows ?? [],
      fetchedAt: entry?.fetchedAt ?? now,
      cached: true,
      throttled: false,
      error: entry?.error ?? downReason(),
    }
  }

  const fields =
    'campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,spend,impressions,inline_link_clicks,reach,account_currency,actions,video_play_actions,video_thruplay_watched_actions,video_p25_watched_actions,video_p50_watched_actions,video_p75_watched_actions,video_p95_watched_actions,video_p100_watched_actions,video_avg_time_watched_actions'
  const url =
    `${GRAPH_API_BASE}/${GRAPH_API_VERSION}/${normalizeAccountId(
      account.ad_account_id
    )}/insights` +
    `?level=ad&fields=${fields}&${rangeParam}&limit=500` +
    `&access_token=${encodeURIComponent(account.token)}`

  try {
    const res = await metaFetch(url)
    const body = await res.json().catch(() => null)
    if (!res.ok) {
      // Erro rápido (ex.: conta bloqueada) → NÃO trava o breaker (é por-conta).
      const msg = body?.error?.message || `HTTP ${res.status}`
      lastMetaError = msg
      const fallback = entry?.rows ?? []
      const result: CacheEntry = {
        rows: fallback,
        fetchedAt: now,
        error: msg,
      }
      cache.set(key, result)
      return { ...result, cached: false, throttled: false }
    }
    markMetaUp()

    const data: Record<string, unknown>[] = body?.data ?? []
    const rate = await fxToBrl(data[0]?.account_currency as string)
    const rows: AdInsightRow[] = data.map((r) => ({
      campaign_id: String(r.campaign_id ?? ''),
      campaign_name: String(r.campaign_name ?? '—'),
      adset_id: String(r.adset_id ?? ''),
      adset_name: String(r.adset_name ?? '—'),
      ad_id: String(r.ad_id ?? ''),
      ad_name: String(r.ad_name ?? '—'),
      spend: Number(r.spend ?? 0) * rate,
      impressions: Number(r.impressions ?? 0),
      clicks: Number(r.inline_link_clicks ?? 0),
      reach: Number(r.reach ?? 0),
      // Hook = views de 3s ÷ impressões. Os views de 3s vêm do array `actions`
      // (action_type 'video_view'), NÃO de video_play_actions (que são
      // reproduções ≈ impressões e davam hook ~94%).
      video_views_3s: extractActionValue(r.actions),
      thruplay: extractActionValue(r.video_thruplay_watched_actions),
      video_plays: extractValueSum(r.video_play_actions),
      video_p25: extractValueSum(r.video_p25_watched_actions),
      video_p50: extractValueSum(r.video_p50_watched_actions),
      video_p75: extractValueSum(r.video_p75_watched_actions),
      video_p95: extractValueSum(r.video_p95_watched_actions),
      video_p100: extractValueSum(r.video_p100_watched_actions),
      video_avg_time: extractValueSum(r.video_avg_time_watched_actions),
      ic: extractActionType(r.actions, 'initiate_checkout'),
    }))
    const result: CacheEntry = { rows, fetchedAt: now, error: null }
    cache.set(key, result)
    return { ...result, cached: false, throttled: false }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    markMetaDown(msg)
    const fallback = entry?.rows ?? []
    const result: CacheEntry = { rows: fallback, fetchedAt: now, error: msg }
    cache.set(key, result)
    return { ...result, cached: false, throttled: false }
  }
}

// ---- Totais (cliques + gasto) por período arbitrário ----
// Usa time_range (since/until em YYYY-MM-DD) e cacheia por conta+período.
// Uma chamada serve o funil (cliques) e o faturamento (gasto).
const totalsCache = new Map<
  string,
  { clicks: number; spend: number; fetchedAt: number; error: string | null }
>()

export async function fetchAdTotals(
  account: { id: string; ad_account_id: string; token: string },
  since: string,
  until: string
): Promise<{ clicks: number; spend: number; error: string | null }> {
  const key = `${account.id}:${since}:${until}`
  const now = Date.now()
  const entry = totalsCache.get(key)
  if (entry && now - entry.fetchedAt < AD_INSIGHTS_TTL_MS) {
    return { clicks: entry.clicks, spend: entry.spend, error: entry.error }
  }
  // Meta fora do ar recentemente → não chama (resposta instantânea).
  if (metaIsDown()) {
    return {
      clicks: entry?.clicks ?? 0,
      spend: entry?.spend ?? 0,
      error: downReason(),
    }
  }

  const timeRange = encodeURIComponent(JSON.stringify({ since, until }))
  const url =
    `${GRAPH_API_BASE}/${GRAPH_API_VERSION}/${normalizeAccountId(
      account.ad_account_id
    )}/insights` +
    `?level=account&fields=inline_link_clicks,spend,account_currency&time_range=${timeRange}` +
    `&access_token=${encodeURIComponent(account.token)}`

  try {
    const res = await metaFetch(url)
    const body = await res.json().catch(() => null)
    if (!res.ok) {
      // Erro rápido por-conta (ex.: bloqueada) → não trava o breaker global.
      const msg = body?.error?.message || `HTTP ${res.status}`
      lastMetaError = msg
      const clicks = entry?.clicks ?? 0
      const spend = entry?.spend ?? 0
      totalsCache.set(key, { clicks, spend, fetchedAt: now, error: msg })
      return { clicks, spend, error: msg }
    }
    markMetaUp()
    const rows: Record<string, unknown>[] = body?.data ?? []
    const rate = await fxToBrl(rows[0]?.account_currency as string)
    const clicks = rows.reduce((s, r) => s + Number(r.inline_link_clicks ?? 0), 0)
    const spend = rows.reduce((s, r) => s + Number(r.spend ?? 0), 0) * rate
    totalsCache.set(key, { clicks, spend, fetchedAt: now, error: null })
    return { clicks, spend, error: null }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    markMetaDown(msg)
    const clicks = entry?.clicks ?? 0
    const spend = entry?.spend ?? 0
    totalsCache.set(key, { clicks, spend, fetchedAt: now, error: msg })
    return { clicks, spend, error: msg }
  }
}

// Horário (ms) do dado em cache dos totais, para exibir "última atualização".
export function getAdTotalsFetchedAt(
  accounts: { id: string }[],
  since: string,
  until: string
): number {
  let t = 0
  for (const a of accounts) {
    const e = totalsCache.get(`${a.id}:${since}:${until}`)
    if (e) t = Math.max(t, e.fetchedAt)
  }
  return t
}

// Soma os cliques de todas as contas ativas no período.
export async function getAdClicksTotal(
  accounts: { id: string; ad_account_id: string; token: string }[],
  since: string,
  until: string
): Promise<number> {
  const results = await Promise.all(
    accounts.map((acc) => fetchAdTotals(acc, since, until))
  )
  return results.reduce((s, r) => s + r.clicks, 0)
}

// Soma o gasto (investimento) de todas as contas ativas no período.
export async function getAdSpendTotal(
  accounts: { id: string; ad_account_id: string; token: string }[],
  since: string,
  until: string
): Promise<number> {
  const results = await Promise.all(
    accounts.map((acc) => fetchAdTotals(acc, since, until))
  )
  return results.reduce((s, r) => s + r.spend, 0)
}

// ---- Gasto por hora do dia (0..23) via breakdown da Meta ----
const hourlyCache = new Map<
  string,
  { hours: number[]; fetchedAt: number }
>()

async function fetchAdSpendByHourAccount(
  account: { id: string; ad_account_id: string; token: string },
  since: string,
  until: string
): Promise<number[]> {
  const key = `${account.id}:${since}:${until}:hourly`
  const now = Date.now()
  const entry = hourlyCache.get(key)
  if (entry && now - entry.fetchedAt < AD_INSIGHTS_TTL_MS) return entry.hours

  const hours = new Array(24).fill(0)
  if (metaIsDown()) return entry?.hours ?? hours

  const timeRange = encodeURIComponent(JSON.stringify({ since, until }))
  const url =
    `${GRAPH_API_BASE}/${GRAPH_API_VERSION}/${normalizeAccountId(
      account.ad_account_id
    )}/insights` +
    `?level=account&fields=spend,account_currency` +
    `&breakdowns=hourly_stats_aggregated_by_advertiser_time_zone` +
    `&time_range=${timeRange}&access_token=${encodeURIComponent(account.token)}`

  try {
    const res = await metaFetch(url)
    const body = await res.json().catch(() => null)
    if (!res.ok) {
      // Erro rápido por-conta → não trava o breaker global.
      lastMetaError = body?.error?.message || `HTTP ${res.status}`
      hourlyCache.set(key, { hours, fetchedAt: now }) // cacheia zeros no erro
      return hours
    }
    markMetaUp()
    const rowsH: Record<string, unknown>[] = body?.data ?? []
    const rateH = await fxToBrl(rowsH[0]?.account_currency as string)
    for (const r of rowsH) {
      const slot = String(
        r.hourly_stats_aggregated_by_advertiser_time_zone ?? ''
      )
      const h = parseInt(slot.slice(0, 2), 10)
      if (h >= 0 && h < 24) hours[h] += (Number(r.spend) || 0) * rateH
    }
    hourlyCache.set(key, { hours, fetchedAt: now })
    return hours
  } catch {
    markMetaDown()
    hourlyCache.set(key, { hours, fetchedAt: now })
    return hours
  }
}

export async function getAdSpendByHour(
  accounts: { id: string; ad_account_id: string; token: string }[],
  since: string,
  until: string
): Promise<number[]> {
  const arrs = await Promise.all(
    accounts.map((acc) => fetchAdSpendByHourAccount(acc, since, until))
  )
  const total = new Array(24).fill(0)
  for (const h of arrs) for (let i = 0; i < 24; i++) total[i] += h[i]
  return total
}

// ---- Metadados (status + orçamento) de campanhas, conjuntos e anúncios ----
export type CampaignMeta = {
  // Status CONFIGURADO (ACTIVE/PAUSED) — o liga/desliga do usuário. É o que o
  // toggle reflete. NÃO usar effective_status aqui: ele vira IN_PROCESS/em
  // revisão ao mexer no orçamento e assume ADSET_PAUSED/WITH_ISSUES nos ads,
  // o que faria a entidade parecer "desativada" sem ter sido.
  status: string
  effectiveStatus: string // status efetivo (entrega real) — para diagnóstico
  budget: number | null // em BRL (convertido) — só para exibição
  budgetNative: number | null // na moeda da conta — para editar na Meta
  currency: string // moeda da conta (BRL, EUR, …)
  budgetType: 'daily' | 'lifetime' | null
}
// TTL curto e próprio: status/orçamento precisam refletir rápido após uma
// alteração (pausar, mudar budget). É uma chamada leve, então não reusa o TTL
// de 20 min dos insights (que existe por causa de rate limit do gasto).
const CAMP_META_TTL_MS = 45_000
const campMetaCache = new Map<
  string,
  { map: Record<string, CampaignMeta>; fetchedAt: number }
>()

async function fetchCampaignMetaAccount(account: {
  id: string
  ad_account_id: string
  token: string
}): Promise<Record<string, CampaignMeta>> {
  const key = account.id + ':campmeta'
  const now = Date.now()
  const cached = campMetaCache.get(key)
  if (cached && now - cached.fetchedAt < CAMP_META_TTL_MS) return cached.map
  const empty: Record<string, CampaignMeta> = {}
  if (metaIsDown()) return cached?.map ?? empty

  const url =
    `${GRAPH_API_BASE}/${GRAPH_API_VERSION}/${normalizeAccountId(
      account.ad_account_id
    )}` +
    `?fields=currency,campaigns.limit(500){id,status,effective_status,daily_budget,lifetime_budget,adsets.limit(500){id,status,effective_status,ads.limit(500){id,status,effective_status}}}` +
    `&access_token=${encodeURIComponent(account.token)}`

  try {
    const res = await metaFetch(url)
    const body = await res.json().catch(() => null)
    if (!res.ok) {
      lastMetaError = body?.error?.message || `HTTP ${res.status}`
      return cached?.map ?? empty
    }
    markMetaUp()
    const currency = String(body?.currency || 'BRL').toUpperCase()
    const rate = await fxToBrl(currency)
    const map: Record<string, CampaignMeta> = {}
    for (const c of body?.campaigns?.data ?? []) {
      const dailyCents = Number(c.daily_budget ?? 0)
      const lifeCents = Number(c.lifetime_budget ?? 0)
      const cents = dailyCents || lifeCents
      map[String(c.id)] = {
        status: String(c.status ?? c.effective_status ?? ''),
        effectiveStatus: String(c.effective_status ?? ''),
        budget: cents > 0 ? (cents / 100) * rate : null,
        budgetNative: cents > 0 ? cents / 100 : null,
        currency,
        budgetType: dailyCents > 0 ? 'daily' : lifeCents > 0 ? 'lifetime' : null,
      }
      for (const as of c.adsets?.data ?? []) {
        map[String(as.id)] = {
          status: String(as.status ?? as.effective_status ?? ''),
          effectiveStatus: String(as.effective_status ?? ''),
          budget: null,
          budgetNative: null,
          currency,
          budgetType: null,
        }
        for (const ad of as.ads?.data ?? []) {
          map[String(ad.id)] = {
            status: String(ad.status ?? ad.effective_status ?? ''),
            effectiveStatus: String(ad.effective_status ?? ''),
            budget: null,
            budgetNative: null,
            currency,
            budgetType: null,
          }
        }
      }
    }
    campMetaCache.set(key, { map, fetchedAt: now })
    return map
  } catch {
    return cached?.map ?? empty
  }
}

export async function getCampaignMeta(
  accounts: { id: string; ad_account_id: string; token: string }[]
): Promise<Record<string, CampaignMeta>> {
  const maps = await Promise.all(
    accounts.map((a) => fetchCampaignMetaAccount(a))
  )
  return Object.assign({}, ...maps)
}

export function clearCampMetaCache(accountId: string): void {
  campMetaCache.delete(accountId + ':campmeta')
}

export async function toggleEntityStatus(
  entityId: string,
  token: string,
  newStatus: 'ACTIVE' | 'PAUSED'
): Promise<{ ok: boolean; error?: string }> {
  const url =
    `${GRAPH_API_BASE}/${GRAPH_API_VERSION}/${entityId}` +
    `?status=${newStatus}&access_token=${encodeURIComponent(token)}`
  try {
    const res = await fetch(url, { method: 'POST' })
    const body = await res.json().catch(() => null)
    if (!res.ok) {
      return { ok: false, error: body?.error?.message || `HTTP ${res.status}` }
    }
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

// Atualiza o orçamento da campanha na Meta (valor em centavos da moeda da conta).
export async function updateCampaignBudget(
  campaignId: string,
  token: string,
  budgetCents: number,
  budgetType: 'daily' | 'lifetime'
): Promise<{ ok: boolean; error?: string }> {
  const field = budgetType === 'lifetime' ? 'lifetime_budget' : 'daily_budget'
  const url =
    `${GRAPH_API_BASE}/${GRAPH_API_VERSION}/${campaignId}` +
    `?${field}=${budgetCents}&access_token=${encodeURIComponent(token)}`
  try {
    const res = await fetch(url, { method: 'POST' })
    const body = await res.json().catch(() => null)
    if (!res.ok) {
      return { ok: false, error: body?.error?.message || `HTTP ${res.status}` }
    }
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

// ---- Thumbnails dos criativos (aba Criativos) ----
// Mapa ad_id → URL da miniatura. Cache de 1h. Falha é silenciosa (sem thumb).
type CreativeEntry = { thumbs: Record<string, string>; fetchedAt: number }
const creativeCache = new Map<string, CreativeEntry>()
const CREATIVE_TTL_MS = 60 * 60_000

export async function fetchAdCreatives(account: {
  id: string
  ad_account_id: string
  token: string
}): Promise<Record<string, string>> {
  const key = account.id
  const now = Date.now()
  const cached = creativeCache.get(key)
  if (cached && now - cached.fetchedAt < CREATIVE_TTL_MS) return cached.thumbs
  if (metaIsDown()) return cached?.thumbs ?? {}

  const url =
    `${GRAPH_API_BASE}/${GRAPH_API_VERSION}/${normalizeAccountId(
      account.ad_account_id
    )}/ads` +
    `?fields=id,creative{thumbnail_url,image_url}&limit=500` +
    `&access_token=${encodeURIComponent(account.token)}`
  try {
    const res = await metaFetch(url)
    const body = await res.json().catch(() => null)
    if (!res.ok) return cached?.thumbs ?? {}
    const thumbs: Record<string, string> = {}
    for (const ad of (body?.data ?? []) as Record<string, unknown>[]) {
      const id = String(ad.id ?? '')
      const cr = ad.creative as Record<string, unknown> | undefined
      const t =
        (cr?.thumbnail_url as string) || (cr?.image_url as string) || ''
      if (id && t) thumbs[id] = t
    }
    creativeCache.set(key, { thumbs, fetchedAt: now })
    return thumbs
  } catch {
    return cached?.thumbs ?? {}
  }
}

// ---- Agregação em árvore campanha → conjunto → anúncio ----
export type AdNode = {
  id: string
  name: string
  spend: number
  impressions: number
  clicks: number
}
export type AdsetNode = AdNode & { ads: AdNode[] }
export type CampaignNode = AdNode & {
  adsets: AdsetNode[]
  // cruzamento com receita (por utm_campaign)
  revenue: number
  purchases: number
  roas: number | null
  cpa: number | null
}

export function buildCampaignTree(
  rows: AdInsightRow[],
  revenueByCampaign: Map<string, { revenue: number; count: number }>
): CampaignNode[] {
  const campaigns = new Map<string, CampaignNode>()

  for (const r of rows) {
    let camp = campaigns.get(r.campaign_id)
    if (!camp) {
      camp = {
        id: r.campaign_id,
        name: r.campaign_name,
        spend: 0,
        impressions: 0,
        clicks: 0,
        adsets: [],
        revenue: 0,
        purchases: 0,
        roas: null,
        cpa: null,
      }
      campaigns.set(r.campaign_id, camp)
    }
    camp.spend += r.spend
    camp.impressions += r.impressions
    camp.clicks += r.clicks

    let adset = camp.adsets.find((a) => a.id === r.adset_id)
    if (!adset) {
      adset = {
        id: r.adset_id,
        name: r.adset_name,
        spend: 0,
        impressions: 0,
        clicks: 0,
        ads: [],
      }
      camp.adsets.push(adset)
    }
    adset.spend += r.spend
    adset.impressions += r.impressions
    adset.clicks += r.clicks

    adset.ads.push({
      id: r.ad_id,
      name: r.ad_name,
      spend: r.spend,
      impressions: r.impressions,
      clicks: r.clicks,
    })
  }

  // Cruzar receita por nome de campanha (= utm_campaign, case-insensitive).
  for (const camp of campaigns.values()) {
    const rev = revenueByCampaign.get(camp.name.toLowerCase())
    if (rev) {
      camp.revenue = rev.revenue
      camp.purchases = rev.count
    }
    camp.roas = camp.spend > 0 ? camp.revenue / camp.spend : null
    camp.cpa = camp.purchases > 0 ? camp.spend / camp.purchases : null
  }

  return Array.from(campaigns.values()).sort((a, b) => b.spend - a.spend)
}
