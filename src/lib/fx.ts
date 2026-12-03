// Conversão de moeda estrangeira → BRL. Cotação cacheada por 1h (AwesomeAPI).
// Usada para somar vendas globais (ex.: Hotmart em USD) no dashboard em BRL.

const fxCache = new Map<string, { rate: number; at: number }>()
const TTL = 60 * 60_000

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
    // mantém o último valor conhecido se a API falhar
  }
  return cached?.rate ?? 1
}
