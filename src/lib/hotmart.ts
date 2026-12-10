// ============================================================
// Hotmart — Webhook (Postback) 2.0
// Doc: https://developers.hotmart.com/docs/en/2.0.0/webhook/purchase-webhook/
// Auth: header X-HOTMART-HOTTOK (o body também pode trazer hottok, mas não
// confiamos nele). Valores vêm na moeda original (não em centavos).
// ============================================================

import type { NormalizedStatus } from '@/lib/purchase-ingest'

export type HotmartPayload = {
  id?: string
  event?: string
  version?: string
  data?: {
    product?: { id?: number | string; name?: string; external_id?: string }
    buyer?: {
      email?: string
      name?: string
      checkout_phone?: string
      checkout_phone_code?: string
    }
    purchase?: {
      transaction?: string
      status?: string
      approved_date?: number
      order_date?: number
      price?: { value?: number; currency_value?: string; currency_code?: string }
      full_price?: { value?: number; currency_value?: string }
      payment?: { type?: string; installments_number?: number }
      offer?: { code?: string }
      origin?: { src?: string; sck?: string; xcod?: string }
    }
  }
}

// Eventos de compra que mapeamos para um status interno. Os demais
// (subscription, delayed, out_of_cart, …) são ignorados.
const EVENT_STATUS: Record<string, NormalizedStatus> = {
  PURCHASE_APPROVED: 'paid',
  PURCHASE_COMPLETE: 'paid',
  PURCHASE_REFUNDED: 'refunded',
  PURCHASE_CHARGEBACK: 'chargedback',
  PURCHASE_CANCELED: 'unpaid',
  PURCHASE_EXPIRED: 'unpaid',
  PURCHASE_BILLET_PRINTED: 'unpaid',
  PURCHASE_WAITING_PAYMENT: 'unpaid',
  PURCHASE_PROTEST: 'chargedback',
}

// Confirma 'paid' também pelo status da compra (o evento sozinho não basta:
// a doc pareia PURCHASE_APPROVED com status variados).
const PAID_STATUS = new Set(['APPROVED', 'COMPLETE', 'COMPLETED'])

function mapPaymentMethod(type?: string): string | null {
  if (!type) return null
  const t = type.toUpperCase()
  if (t === 'CREDIT_CARD') return 'credit_card'
  if (t === 'BILLET' || t === 'BOLETO') return 'boleto'
  if (t === 'PIX') return 'pix'
  return type.toLowerCase()
}

export type ParsedHotmart = {
  transactionId: string
  status: NormalizedStatus
  amountOrig: number | null
  currencyOrig: string
  paymentMethod: string | null
  installments: number | null
  productTitle: string | null
  contentIds?: string[]
  customer: { name?: string | null; email?: string | null; phone?: string | null }
  // trck vindo do checkout: convenção é pôr lck.id no sck.
  trck: string | null
  // Data real da venda (ISO). Vem do order_date (ou approved_date) em epoch ms.
  // Usada para datar a compra pela venda, não pela chegada do webhook.
  saleDate: string | null
}

// Retorna null se o evento não for de compra (deve ser ignorado com 200).
export function parseHotmart(payload: HotmartPayload): ParsedHotmart | null {
  const event = (payload.event || '').toUpperCase()
  const mapped = EVENT_STATUS[event]
  if (!mapped) return null

  const purchase = payload.data?.purchase
  const transactionId = purchase?.transaction
  if (!transactionId) return null

  // 'paid' só se o status da compra também confirmar.
  let status = mapped
  if (
    mapped === 'paid' &&
    purchase?.status &&
    !PAID_STATUS.has(purchase.status.toUpperCase())
  ) {
    status = 'unpaid'
  }

  const price = purchase?.price
  const amountOrig =
    typeof price?.value === 'number' ? price.value : null
  const currencyOrig = (
    price?.currency_value ||
    price?.currency_code ||
    'BRL'
  ).toUpperCase()

  const buyer = payload.data?.buyer ?? {}
  const phone = buyer.checkout_phone
    ? `${buyer.checkout_phone_code ?? ''}${buyer.checkout_phone}`
    : null

  const product = payload.data?.product
  const origin = purchase?.origin ?? {}
  const trck = (origin.sck || origin.src || origin.xcod || '').trim() || null

  // Data real da venda: order_date (data do PEDIDO) — é como o Hotmart e a
  // UTMify contam a venda (um pedido feito no dia X e aprovado no dia X+1 conta
  // em X). Fallback para approved_date se não houver order_date.
  const saleEpoch = purchase?.order_date ?? purchase?.approved_date ?? null
  const saleDate =
    typeof saleEpoch === 'number' && saleEpoch > 0
      ? new Date(saleEpoch).toISOString()
      : null

  return {
    transactionId,
    status,
    amountOrig,
    currencyOrig,
    paymentMethod: mapPaymentMethod(purchase?.payment?.type),
    installments: purchase?.payment?.installments_number ?? null,
    productTitle: product?.name ?? null,
    contentIds: product?.id != null ? [String(product.id)] : undefined,
    customer: {
      name: buyer.name ?? null,
      email: buyer.email ?? null,
      phone,
    },
    trck,
    saleDate,
  }
}
