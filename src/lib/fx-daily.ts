import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'

// Cotação <moeda>→BRL DO DIA, persistida na tabela `fx_rates` (migration 006).
// Objetivo: converter o gasto do Meta Ads (contas em USD/EUR) com a cotação do
// dia, igual à UTMify — e não com um valor fixo. Estratégia:
//   1) cache em memória (por isolate) para o dia corrente;
//   2) linha salva no banco para (moeda, dia);
//   3) busca ao vivo (AwesomeAPI comercial → PTAX → fontes globais), salva no banco;
//   4) fallback: última cotação conhecida no banco → tabela fixa aproximada.
// Tolera a tabela `fx_rates` ainda não existir (cai direto pro fetch ao vivo).

const mem = new Map<string, { rate: number; day: string }>()

// Fallbacks aproximados (só quando TUDO falha e não há nada no banco).
const FALLBACK: Record<string, number> = { USD: 5.6, EUR: 6.1, GBP: 7.2 }
const GENERIC_FALLBACK = 5.5

// Dia no fuso de São Paulo (UTC-3), YYYY-MM-DD.
function spDay(): string {
  return new Date(Date.now() - 180 * 60000).toISOString().slice(0, 10)
}

async function fetchJson(url: string, timeoutMs = 3500): Promise<unknown> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const r = await fetch(url, { signal: ctrl.signal })
    if (!r.ok) return null
    return await r.json()
  } catch {
    return null
  } finally {
    clearTimeout(t)
  }
}

// PTAX (Banco Central) — cotação oficial de venda do dólar, último dia útil.
// Só USD (a API de dólar). Formato de data: MM-DD-YYYY.
async function ptaxUsd(): Promise<number | null> {
  const fmt = (d: Date) => {
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0')
    const dd = String(d.getUTCDate()).padStart(2, '0')
    return `${mm}-${dd}-${d.getUTCFullYear()}`
  }
  const today = new Date(Date.now() - 180 * 60000)
  const start = new Date(today.getTime() - 7 * 864e5)
  const url =
    `https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/` +
    `CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)` +
    `?@dataInicial='${fmt(start)}'&@dataFinalCotacao='${fmt(today)}'` +
    `&$top=1&$orderby=dataHoraCotacao%20desc&$format=json`
  const b = (await fetchJson(url)) as { value?: { cotacaoVenda?: number }[] } | null
  const v = Number(b?.value?.[0]?.cotacaoVenda)
  return v > 0 ? v : null
}

// Fontes ao vivo, em ordem. AwesomeAPI (bid comercial) primeiro para bater com a
// UTMify; PTAX oficial para USD; depois fontes globais (ECB / ExchangeRate-API).
async function fetchLive(
  cur: string
): Promise<{ rate: number; source: string } | null> {
  // AwesomeAPI (comercial brasileiro)
  const a = (await fetchJson(`https://economia.awesomeapi.com.br/last/${cur}-BRL`)) as
    | Record<string, { bid?: string }>
    | null
  const av = Number(a?.[`${cur}BRL`]?.bid)
  if (av > 0) return { rate: av, source: 'awesomeapi' }

  // PTAX (oficial, só USD)
  if (cur === 'USD') {
    const p = await ptaxUsd()
    if (p) return { rate: p, source: 'ptax' }
  }

  // Frankfurter (ECB)
  const f = (await fetchJson(`https://api.frankfurter.app/latest?from=${cur}&to=BRL`)) as
    | { rates?: { BRL?: number } }
    | null
  const fv = Number(f?.rates?.BRL)
  if (fv > 0) return { rate: fv, source: 'frankfurter' }

  // open.er-api.com
  const e = (await fetchJson(`https://open.er-api.com/v6/latest/${cur}`)) as
    | { rates?: { BRL?: number } }
    | null
  const ev = Number(e?.rates?.BRL)
  if (ev > 0) return { rate: ev, source: 'er-api' }

  return null
}

export async function getDailyRateToBrl(currency?: string | null): Promise<number> {
  const cur = (currency || 'BRL').toUpperCase()
  if (cur === 'BRL') return 1

  const day = spDay()
  const key = `${cur}:${day}`
  const cached = mem.get(key)
  if (cached && cached.day === day) return cached.rate

  const admin = createAdminClient()

  // 1) Cotação do dia já salva no banco.
  try {
    const { data } = await admin
      .from('fx_rates')
      .select('rate')
      .eq('currency', cur)
      .eq('rate_date', day)
      .maybeSingle()
    const r = Number((data as { rate?: number } | null)?.rate)
    if (r > 0) {
      mem.set(key, { rate: r, day })
      return r
    }
  } catch {
    // tabela pode não existir ainda — segue pro fetch ao vivo
  }

  // 2) Busca ao vivo e persiste.
  const live = await fetchLive(cur)
  if (live) {
    mem.set(key, { rate: live.rate, day })
    try {
      await admin.from('fx_rates').upsert(
        {
          currency: cur,
          rate_date: day,
          rate: live.rate,
          source: live.source,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'currency,rate_date' }
      )
    } catch {
      // sem tabela ainda: tudo bem, ao menos temos o cache em memória
    }
    return live.rate
  }

  // 3) Fallback: última cotação conhecida no banco (qualquer dia).
  try {
    const { data: last } = await admin
      .from('fx_rates')
      .select('rate')
      .eq('currency', cur)
      .order('rate_date', { ascending: false })
      .limit(1)
      .maybeSingle()
    const r = Number((last as { rate?: number } | null)?.rate)
    if (r > 0) return r
  } catch {
    /* sem tabela */
  }

  // 4) Último recurso: tabela fixa aproximada (nunca 1:1 p/ moeda estrangeira).
  const fb = FALLBACK[cur] ?? GENERIC_FALLBACK
  console.warn(`[fx-daily] ${cur}→BRL indisponível; usando fallback ${fb}`)
  return fb
}
