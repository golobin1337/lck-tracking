import { timingSafeEqual } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { getOwnerUserId } from '@/lib/owner'
import {
  type WiapyPayload,
  centsToAmount,
  isAbandonedCart,
} from '@/lib/wiapy'
import {
  processPurchase,
  type NormalizedPurchase,
} from '@/lib/purchase-ingest'

export const runtime = 'nodejs'

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a)
  const bb = Buffer.from(b)
  if (ba.length !== bb.length) return false
  return timingSafeEqual(ba, bb)
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

export async function POST(request: Request) {
  const ownerId = await getOwnerUserId()
  if (!ownerId) return json({ error: 'owner_not_found' }, 500)

  const admin = createAdminClient()

  const { data: settings } = await admin
    .from('settings')
    .select('currency, test_event_code')
    .eq('user_id', ownerId)
    .maybeSingle()

  // ---- Autenticação: o token identifica a OFERTA (cada oferta tem o seu) ----
  const authHeader = request.headers.get('authorization') || ''
  const provided = authHeader.replace(/^Bearer\s+/i, '').trim()
  if (!provided) return json({ error: 'unauthorized' }, 401)

  const { data: offersData } = await admin
    .from('offers')
    .select('id, webhook_token')
    .eq('user_id', ownerId)

  let offerId: string | null = null
  for (const o of offersData ?? []) {
    if (o.webhook_token && safeEqual(provided, o.webhook_token)) {
      offerId = o.id
      break
    }
  }
  if (!offerId) return json({ error: 'unauthorized' }, 401)

  // ---- Parse ----
  let payload: WiapyPayload
  try {
    payload = (await request.json()) as WiapyPayload
  } catch {
    return json({ error: 'invalid_json' }, 400)
  }

  // Carrinho abandonado: payment null → só confirma recebimento.
  if (isAbandonedCart(payload)) {
    return json({ ok: true, abandoned: true })
  }

  const payment = payload.payment!
  if (!payment.id) return json({ error: 'missing_transaction_id' }, 400)

  const customer = payload.customer ?? {}
  const checkout = payload.checkout ?? {}
  const tracking = payload.tracking ?? null
  const currency = settings?.currency || 'BRL'
  const valor = centsToAmount(payment.amount)

  const contentIds =
    payload.products?.map((p) => p.id) ??
    (checkout.id ? [checkout.id] : undefined)

  // Order bumps comprados: checkout.orderbump[] traz os bumps adquiridos (cada
  // um com amount em centavos). Contamos a quantidade e somamos o valor (BRL).
  const bumps = Array.isArray(checkout.orderbump) ? checkout.orderbump : []
  const orderbumps = bumps.length
  const orderbumpValor =
    centsToAmount(bumps.reduce((s, b) => s + (b.amount || 0), 0)) ?? 0
  const orderbumpItens = bumps.map((b) => ({
    id: b.id,
    title: b.title,
    valor: centsToAmount(b.amount) ?? 0,
  }))

  // Wiapy opera em BRL (centavos BRL) → sem conversão.
  const normalized: NormalizedPurchase = {
    platform: 'wiapy',
    transactionId: payment.id,
    status: payment.status,
    amountBrl: valor,
    amountOrig: valor,
    currencyOrig: currency,
    paymentMethod: payment.payment_method ?? null,
    installments: payment.installments ?? null,
    productTitle: checkout.title ?? null,
    contentIds,
    // Data real da venda: dt_create do pagamento (fallback: chegada do webhook).
    saleDate: (() => {
      const dt = payment.dt_create
      if (!dt) return null
      const d = new Date(dt)
      return Number.isNaN(d.getTime()) ? null : d.toISOString()
    })(),
    orderbumps,
    orderbumpValor,
    orderbumpItens,
    customer: {
      name: customer.name ?? null,
      email: customer.email ?? null,
      phone: customer.mobile_phone ?? null,
    },
    tracking: {
      utm_content: tracking?.utm_content ?? null,
      fbp: tracking?.fbp ?? null,
      fbc: tracking?.fbc ?? null,
      ip: tracking?.ip ?? null,
      useragent: tracking?.useragent ?? null,
      utm_source: tracking?.utm_source ?? null,
      utm_medium: tracking?.utm_medium ?? null,
      utm_campaign: tracking?.utm_campaign ?? null,
      utm_term: tracking?.utm_term ?? null,
    },
    rawPayload: payload,
  }

  try {
    const result = await processPurchase(ownerId, offerId, settings, normalized)
    return json(result)
  } catch (err) {
    // 500 permite que a Wiapy reenvie (não perdemos a compra).
    return json(
      { error: 'db_error', detail: err instanceof Error ? err.message : 'falha' },
      500
    )
  }
}
