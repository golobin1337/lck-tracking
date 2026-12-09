import type { Geo } from '@/types/database'

// IP real do cliente a partir dos headers de proxy (Cloudflare/Vercel/edge).
export function getClientIp(headers: Headers): string | null {
  // Cloudflare: IP real do visitante, sempre confiável quando atrás da CF.
  const cf = headers.get('cf-connecting-ip')
  if (cf) return cf.trim()
  const xff = headers.get('x-forwarded-for')
  if (xff) {
    // Primeiro IP da lista é o cliente original.
    const first = xff.split(',')[0]?.trim()
    if (first) return first
  }
  return headers.get('x-real-ip') || null
}

export function getUserAgent(headers: Headers): string | null {
  return headers.get('user-agent') || null
}

// Geo a partir dos headers do proxy (sem chamada externa, sem custo).
// Cloudflare: `cf-ipcountry` sempre; cidade/região exigem o managed transform
// "Add visitor location headers" ligado (headers `cf-ipcity`/`cf-region*`).
// Mantém um fallback pros headers `x-vercel-ip-*` por robustez (caso rode noutro host).
export function geoFromHeaders(headers: Headers): Geo {
  // Cloudflare primeiro.
  const cfCountry = headers.get('cf-ipcountry')
  if (cfCountry && cfCountry !== 'XX' && cfCountry !== 'T1') {
    const cityRaw = headers.get('cf-ipcity')
    const region =
      headers.get('cf-region-code') || headers.get('cf-region') || null
    return {
      country: cfCountry,
      state: region,
      city: cityRaw ? safeDecode(cityRaw) : null,
    }
  }
  // Fallback Vercel.
  const country = headers.get('x-vercel-ip-country')
  const vRegion = headers.get('x-vercel-ip-country-region')
  const vCityRaw = headers.get('x-vercel-ip-city')
  const vCity = vCityRaw ? safeDecode(vCityRaw) : null
  if (country || vRegion || vCity) {
    return { country: country || null, state: vRegion || null, city: vCity }
  }
  return null
}

function safeDecode(v: string): string {
  try {
    return decodeURIComponent(v)
  } catch {
    return v
  }
}

// Geo a partir de um IP arbitrário (ex.: IP do comprador vindo do webhook, que
// não está nos headers da Vercel). Best-effort: falha vira null. Usa ipwho.is
// (grátis, https, sem chave) e retorna country_code ISO2 (igual aos headers).
export async function geoFromIp(ip: string | null): Promise<Geo> {
  if (!ip || isPrivateIp(ip)) return null
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 3000)
    const res = await fetch(
      `https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country_code,region,city`,
      { signal: ctrl.signal }
    )
    clearTimeout(timer)
    if (!res.ok) return null
    const b = (await res.json()) as {
      success?: boolean
      country_code?: string
      region?: string
      city?: string
    }
    if (!b?.success) return null
    const country = b.country_code || null
    const state = b.region || null
    const city = b.city || null
    if (!country && !state && !city) return null
    return { country, state, city }
  } catch {
    return null
  }
}

// IPs privados/locais não têm geo útil.
export function isPrivateIp(ip: string | null): boolean {
  if (!ip) return true
  return (
    ip === '::1' ||
    ip.startsWith('127.') ||
    ip.startsWith('10.') ||
    ip.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
    ip.startsWith('fc') ||
    ip.startsWith('fd')
  )
}
