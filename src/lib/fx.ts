// Conversão de moeda estrangeira → BRL. Cotação cacheada por 1h.
// Usada para somar vendas globais (ex.: Hotmart em USD/EUR) no dashboard em BRL.
//
// A conversão é feita NO MOMENTO DA VENDA e congelada no campo `valor`. Tentamos
// várias fontes de câmbio ao vivo em cadeia (algumas APIs são bloqueadas em certos
// servidores/regiões, ex.: Vercel), e só caímos numa cotação de reserva fixa se
// TODAS falharem — nunca convertendo moeda estrangeira a 1:1.

const fxCache = new Map<string, { rate: number; at: number }>()
const TTL = 60 * 60_000

// Cotações de reserva (aproximadas) — só quando todas as APIs falham e não há cache.
// Manter atualizadas de tempos em tempos. Moeda sem fallback usa multiplicador conservador.
const FALLBACK_RATES: Record<string, number> = {
  USD: 5.6,
  EUR: 6.1,
  GBP: 7.2,
}
const GENERIC_FALLBACK = 5

// Busca com timeout para não travar a ingestão se uma fonte estiver lenta.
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

// Fontes de câmbio ao vivo, tentadas em ordem. Cada uma extrai a cotação cur→BRL.
const SOURCES: ((cur: string) => Promise<number | null>)[] = [
  // Frankfurter (dados do BCE, sem chave, aceso globalmente)
  async (cur) => {
    const b = (await fetchJson(
      `https://api.frankfurter.app/latest?from=${cur}&to=BRL`
    )) as { rates?: { BRL?: number } } | null
    const v = Number(b?.rates?.BRL)
    return v > 0 ? v : null
  },
  // open.er-api.com (ExchangeRate-API grátis, sem chave)
  async (cur) => {
    const b = (await fetchJson(`https://open.er-api.com/v6/latest/${cur}`)) as {
      rates?: { BRL?: number }
    } | null
    const v = Number(b?.rates?.BRL)
    return v > 0 ? v : null
  },
  // AwesomeAPI (brasileira; pode ser bloqueada fora do BR)
  async (cur) => {
    const b = (await fetchJson(
      `https://economia.awesomeapi.com.br/last/${cur}-BRL`
    )) as Record<string, { bid?: string }> | null
    const v = Number(b?.[`${cur}BRL`]?.bid)
    return v > 0 ? v : null
  },
]

export async function fxToBrl(currency?: string | null): Promise<number> {
  const cur = (currency || 'BRL').toUpperCase()
  if (cur === 'BRL') return 1
  const cached = fxCache.get(cur)
  if (cached && Date.now() - cached.at < TTL) return cached.rate

  for (const source of SOURCES) {
    const rate = await source(cur)
    if (rate && rate > 0) {
      fxCache.set(cur, { rate, at: Date.now() })
      return rate
    }
  }

  // Todas as fontes falharam: último valor conhecido ou cotação de reserva.
  // Jamais retorna 1 para moeda estrangeira (evita gravar venda sem conversão).
  const fallback = cached?.rate ?? FALLBACK_RATES[cur] ?? GENERIC_FALLBACK
  console.warn(
    `[fx] câmbio ${cur}-BRL indisponível em todas as fontes; usando fallback ${fallback}`
  )
  return fallback
}
