// Conversão de moeda estrangeira → BRL. Cotação cacheada por 1h (AwesomeAPI).
// Usada para somar vendas globais (ex.: Hotmart em USD) no dashboard em BRL.

const fxCache = new Map<string, { rate: number; at: number }>()
const TTL = 60 * 60_000

// Cotações de reserva (aproximadas) usadas SÓ quando a API de câmbio falha e não
// há valor em cache. NUNCA converter moeda estrangeira a 1:1 — isso grava a venda
// subavaliada (ex.: €9,90 viraria R$9,90). Manter estas cotações atualizadas de
// tempos em tempos. Moeda sem fallback conhecido usa um multiplicador conservador.
const FALLBACK_RATES: Record<string, number> = {
  USD: 5.6,
  EUR: 6.1,
  GBP: 7.2,
}
const GENERIC_FALLBACK = 5

export async function fxToBrl(currency?: string | null): Promise<number> {
  const cur = (currency || 'BRL').toUpperCase()
  if (cur === 'BRL') return 1
  const cached = fxCache.get(cur)
  if (cached && Date.now() - cached.at < TTL) return cached.rate
  try {
    const r = await fetch(`https://economia.awesomeapi.com.br/last/${cur}-BRL`)
    const b = await r.json().catch(() => null)
    const rate = Number(b?.[`${cur}BRL`]?.bid)
    if (rate && rate > 0) {
      fxCache.set(cur, { rate, at: Date.now() })
      return rate
    }
  } catch {
    // cai no fallback abaixo se a API falhar
  }
  // API falhou: usa o último valor conhecido ou uma cotação de reserva.
  // Jamais retorna 1 para moeda estrangeira (evita gravar venda sem conversão).
  const fallback = cached?.rate ?? FALLBACK_RATES[cur] ?? GENERIC_FALLBACK
  console.warn(
    `[fx] câmbio ${cur}-BRL indisponível pela API; usando fallback ${fallback}`
  )
  return fallback
}
