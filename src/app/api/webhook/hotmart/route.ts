import { timingSafeEqual } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { getOwnerUserId } from '@/lib/owner'
import { parseHotmart, type HotmartPayload } from '@/lib/hotmart'
import { fxToBrl } from '@/lib/fx'
import {
  processPurchase,
  type NormalizedPurchase,
} from '@/lib/purchase-ingest'
import { respondWithinBudget } from '@/lib/webhook-budget'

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

  // ---- Autenticação: hottok no header identifica a OFERTA ----
  const provided = (request.headers.get('x-hotmart-hottok') || '').trim()
  if (!provided) return json({ error: 'unauthorized' }, 401)

  const { data: offersData } = await admin
    .from('offers')
    .select('id, hotmart_token')
    .eq('user_id', ownerId)

  let offerId: string | null = null
  for (const o of offersData ?? []) {
    if (o.hotmart_token && safeEqual(provided, o.hotmart_token)) {
      offerId = o.id
      break
    }
  }
  if (!offerId) return json({ error: 'unauthorized' }, 401)

  // ---- Parse ----
  let payload: HotmartPayload
  try {
    payload = (await request.json()) as HotmartPayload
  } catch {
    return json({ error: 'invalid_json' }, 400)
  }

  const parsed = parseHotmart(payload)
  // Evento que não é de compra (ex.: subscription) → confirma e ignora.
  if (!parsed) return json({ ok: true, ignored: true, event: payload.event })

  // Converte a moeda original para BRL (dashboard sempre em BRL).
  const rate = await fxToBrl(parsed.currencyOrig)
  const amountBrl =
    parsed.amountOrig != null
      ? Math.round(parsed.amountOrig * rate * 100) / 100
      : null

  const normalized: NormalizedPurchase = {
    platform: 'hotmart',
    transactionId: parsed.transactionId,
    status: parsed.status,
    amountBrl,
    amountOrig: parsed.amountOrig,
    currencyOrig: parsed.currencyOrig,
    paymentMethod: parsed.paymentMethod,
    installments: parsed.installments,
    productTitle: parsed.productTitle,
    contentIds: parsed.contentIds,
    saleDate: parsed.saleDate,
    customer: parsed.customer,
    // A Hotmart não manda fbp/fbc/ip no webhook; o match vem pelo sck (lck.id)
    // → trck_user_id, com fallback por email/telefone.
    tracking: {
      utm_content: parsed.trck,
      fbp: null,
      fbc: null,
      ip: null,
      useragent: null,
      utm_source: null,
      utm_medium: null,
      utm_campaign: null,
      utm_term: null,
    },
    rawPayload: payload,
  }

  // Processa com orçamento de tempo: responde rápido (e termina no fundo se
  // demorar) para a Hotmart não desativar o webhook por timeout.
  return respondWithinBudget(
    processPurchase(ownerId, offerId, settings, normalized)
  )
}
