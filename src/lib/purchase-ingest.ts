// ============================================================
// Ingestão de compra — lógica compartilhada entre plataformas
// (Wiapy, Hotmart, …). Cada rota de webhook normaliza o payload
// para NormalizedPurchase e chama processPurchase().
// ============================================================

import { createAdminClient } from '@/lib/supabase/admin'
import { extractMetaId } from '@/lib/analytics'
import { getActivePixels, getActiveGa4Accounts } from '@/lib/destinations'
import { hashEmail, hashPhone, hashText, digitsOnly } from '@/lib/hash'
import { sendMetaEvent, type MetaUserData, type MetaCustomData } from '@/lib/meta'
import { sendGA4Event } from '@/lib/ga4'
import { splitName } from '@/lib/wiapy'
import { geoFromIp } from '@/lib/request'
import { sendPushToUser } from '@/lib/push'
import type { Visitor, Geo } from '@/types/database'

export type NormalizedStatus =
  | 'paid'
  | 'unpaid'
  | 'credit_card_declined'
  | 'refunded'
  | 'chargedback'

export type NormalizedPurchase = {
  platform: string
  transactionId: string
  status: NormalizedStatus
  amountBrl: number | null // valor em BRL (dashboard)
  amountOrig: number | null // valor na moeda original
  currencyOrig: string // moeda original (BRL, USD, …)
  paymentMethod: string | null
  installments: number | null
  productTitle: string | null
  contentIds?: string[]
  customer: { name?: string | null; email?: string | null; phone?: string | null }
  // Data real da venda (ISO) para datar a compra. Se ausente, usa-se a hora de
  // chegada do webhook (default do banco).
  saleDate?: string | null
  // Order bumps comprados nesta venda: quantidade, valor somado (BRL) e itens.
  orderbumps?: number
  orderbumpValor?: number
  orderbumpItens?: Array<{ id: string; title: string; valor: number }>
  tracking: {
    utm_content?: string | null
    fbp?: string | null
    fbc?: string | null
    ip?: string | null
    useragent?: string | null
    utm_source?: string | null
    utm_medium?: string | null
    utm_campaign?: string | null
    utm_term?: string | null
  }
  rawPayload: unknown
}

type Settings = { currency?: string | null; test_event_code?: string | null } | null

// fbc = "fb.1.<timestamp>.<fbclid>". O fbclid é constante do anúncio ao
// checkout (o timestamp muda entre domínios), então serve de ponte.
function extractFbclid(fbc?: string | null): string | null {
  if (!fbc) return null
  const parts = fbc.split('.')
  return parts.length >= 4 ? parts.slice(3).join('.') : null
}

// Atribuição por ORIGEM: quando o rastreio da compra traz um id de anúncio da
// Meta (no utm_content/campaign/medium), descobre a qual oferta esse anúncio
// pertence olhando os eventos (events_log), cujo offer_id é carimbado pela PÁGINA
// que o visitante acessou (data-offer do t.js) — ou seja, a origem real.
// Isso corrige upsells/orderbumps que disparam o webhook com o token de OUTRA
// oferta (ex.: Super Combo vendido no funil do Danone, mas webhook do Picolézão).
// Se não achar nada, mantém a oferta do token.
async function resolveOriginOffer(
  admin: ReturnType<typeof createAdminClient>,
  tracking: NormalizedPurchase['tracking'],
  tokenOfferId: string
): Promise<string> {
  const pairs: { col: 'utm_content' | 'utm_campaign' | 'utm_medium'; id: string }[] = []
  for (const col of ['utm_content', 'utm_campaign', 'utm_medium'] as const) {
    const id = extractMetaId(tracking[col])
    if (id) pairs.push({ col, id })
  }
  for (const { col, id } of pairs) {
    const { data } = await admin
      .from('events_log')
      .select('offer_id')
      .ilike(col, `%${id}%`)
      .not('offer_id', 'is', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (data?.offer_id) return data.offer_id as string
  }
  return tokenOfferId
}

export type ProcessResult = {
  ok: boolean
  transaction_id: string
  status: NormalizedStatus
  match_type: string
  conversion_dispatched: boolean
}

export async function processPurchase(
  ownerId: string,
  offerId: string,
  settings: Settings,
  p: NormalizedPurchase
): Promise<ProcessResult> {
  const admin = createAdminClient()

  const transactionId = p.transactionId
  const t = p.tracking
  const emailHash = hashEmail(p.customer.email)
  const phoneHash = hashPhone(p.customer.phone)

  // ---- Atribuição por origem ----
  // Se o anúncio no rastreio pertence a outra oferta, usa a oferta de origem
  // (não a do token do webhook). Resolve upsell/orderbump cross-funil.
  offerId = await resolveOriginOffer(admin, t, offerId)

  // ---- Vincular visitante / trck_user_id ----
  const utmTrck = t.utm_content?.trim() || null
  const trackFbp = t.fbp?.trim() || null
  const trackFbclid = extractFbclid(t.fbc)
  let visitor: Visitor | null = null
  let matchType:
    | 'trck_user_id'
    | 'fbclid'
    | 'fbp'
    | 'email'
    | 'phone'
    | 'utm_content'
    | 'none' = 'none'

  if (utmTrck) {
    const { data } = await admin
      .from('visitors')
      .select('*')
      .eq('trck_user_id', utmTrck)
      .eq('offer_id', offerId)
      .maybeSingle()
    if (data) {
      visitor = data as Visitor
      matchType = 'trck_user_id'
    }
  }
  if (!visitor && trackFbclid) {
    const { data } = await admin
      .from('visitors')
      .select('*')
      .eq('offer_id', offerId)
      .like('fbc', `%${trackFbclid}`)
      .order('created_at', { ascending: false })
      .limit(20)
    const match = (data as Visitor[] | null)?.find(
      (v) => extractFbclid(v.fbc) === trackFbclid
    )
    if (match) {
      visitor = match
      matchType = 'fbclid'
    }
  }
  if (!visitor && trackFbp) {
    const { data } = await admin
      .from('visitors')
      .select('*')
      .eq('fbp', trackFbp)
      .eq('offer_id', offerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (data) {
      visitor = data as Visitor
      matchType = 'fbp'
    }
  }
  if (!visitor && emailHash) {
    const { data } = await admin
      .from('visitors')
      .select('*')
      .eq('email_hash', emailHash)
      .eq('offer_id', offerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (data) {
      visitor = data as Visitor
      matchType = 'email'
    }
  }
  if (!visitor && phoneHash) {
    const { data } = await admin
      .from('visitors')
      .select('*')
      .eq('phone_hash', phoneHash)
      .eq('offer_id', offerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (data) {
      visitor = data as Visitor
      matchType = 'phone'
    }
  }

  const trckUserId = visitor?.trck_user_id ?? utmTrck
  if (!visitor && utmTrck) matchType = 'utm_content'

  // ---- Idempotência ----
  const { data: existing } = await admin
    .from('purchases')
    .select('id, conversion_sent, status')
    .eq('transaction_id', transactionId)
    .maybeSingle()

  // Proteção contra webhook fora de ordem: a plataforma manda um evento quando
  // o Pix/boleto é GERADO (unpaid) e outro quando é PAGO (paid). Se o 'unpaid'
  // chega atrasado/reenviado DEPOIS do 'paid', não pode rebaixar a venda paga.
  // Ignora qualquer evento pré-pagamento (unpaid/recusado) sobre uma venda já
  // paga — mantém como paga. (refunded/chargedback SÃO transições válidas pós-
  // pagamento e continuam passando.)
  const isPrePayment =
    p.status === 'unpaid' || p.status === 'credit_card_declined'
  if (existing?.status === 'paid' && isPrePayment) {
    return {
      ok: true,
      transaction_id: transactionId,
      status: 'paid',
      match_type: matchType,
      conversion_dispatched: false,
    }
  }

  const shouldDispatch =
    p.status === 'paid' && existing?.conversion_sent !== true

  // Geo: do visitante casado; se não houver, geolocaliza o IP do comprador
  // (vindo do webhook) para a venda aparecer no mapa mesmo sem visitante.
  let geo: Geo = visitor?.geo ?? null
  if (!geo && t.ip) {
    geo = await geoFromIp(t.ip)
  }
  const currencyBrl = 'BRL'

  const purchaseRow: Record<string, unknown> = {
    user_id: ownerId,
    offer_id: offerId,
    plataforma: p.platform,
    transaction_id: transactionId,
    trck_user_id: trckUserId,
    email: p.customer.email ?? null,
    email_hash: emailHash ?? null,
    phone: digitsOnly(p.customer.phone),
    phone_hash: phoneHash ?? null,
    produto: p.productTitle ?? null,
    valor: p.amountBrl,
    moeda: currencyBrl,
    valor_orig: p.amountOrig,
    moeda_orig: p.currencyOrig,
    status: p.status,
    payment_method: p.paymentMethod ?? null,
    installments: p.installments ?? null,
    // Atribuição: prioriza o utm_* do VISITANTE (origem real do clique, com o
    // id do anúncio no formato "nome|<id>"). O utm_content do tracking do
    // webhook costuma trazer só o trck_user_id (UUID) que injetamos na URL do
    // checkout, o que apagaria o id do anúncio. Igual ao events_log.
    utm_source: visitor?.utm_source ?? t.utm_source ?? null,
    utm_medium: visitor?.utm_medium ?? t.utm_medium ?? null,
    utm_campaign: visitor?.utm_campaign ?? t.utm_campaign ?? null,
    utm_term: visitor?.utm_term ?? t.utm_term ?? null,
    utm_content: visitor?.utm_content ?? t.utm_content ?? null,
    fbp: t.fbp ?? visitor?.fbp ?? null,
    fbc: t.fbc ?? visitor?.fbc ?? null,
    geo,
    match_type: matchType,
    ga_client_id: visitor?.ga_client_id ?? null,
    webhook_raw: p.rawPayload as Record<string, unknown>,
  }

  // Data a compra pela data REAL da venda (não pela chegada do webhook). Evita
  // que reenvios de vendas antigas pela plataforma inflem o "hoje". Se não há
  // data real, o banco usa o default (now()) no insert e mantém no update.
  if (p.saleDate) purchaseRow.created_at = p.saleDate

  // Order bumps (quando a plataforma informa).
  if (p.orderbumps != null) purchaseRow.orderbumps = p.orderbumps
  if (p.orderbumpValor != null) purchaseRow.orderbump_valor = p.orderbumpValor
  if (p.orderbumpItens != null) purchaseRow.orderbump_itens = p.orderbumpItens

  // ---- Disparo da conversão (só em 'paid' e ainda não enviada) ----
  if (shouldDispatch) {
    const { first, last } = splitName(p.customer.name)

    const userData: MetaUserData = {
      em: emailHash ?? undefined,
      ph: phoneHash ?? undefined,
      fn: hashText(first),
      ln: hashText(last),
      ct: hashText(geo?.city ?? null),
      st: hashText(geo?.state ?? null),
      country: hashText(geo?.country ?? null),
      external_id: trckUserId ? hashText(trckUserId) : undefined,
      fbp: t.fbp ?? visitor?.fbp ?? undefined,
      fbc: t.fbc ?? visitor?.fbc ?? undefined,
      client_ip_address: t.ip ?? visitor?.ip ?? undefined,
      client_user_agent: t.useragent ?? visitor?.user_agent ?? undefined,
    }

    const customData: MetaCustomData = {
      value: p.amountBrl ?? undefined,
      currency: currencyBrl,
      ...(p.contentIds?.length ? { content_ids: p.contentIds } : {}),
      ...(p.productTitle ? { content_name: p.productTitle } : {}),
      content_type: 'product',
    }

    const pixels = await getActivePixels(ownerId, offerId)
    const metaResponses: unknown[] = []
    for (const pixel of pixels) {
      const r = await sendMetaEvent(
        { pixel_id: pixel.pixel_id, token: pixel.token },
        {
          event_name: 'Purchase',
          event_id: transactionId,
          event_time: Math.floor(Date.now() / 1000),
          action_source: 'website',
          user_data: userData,
          custom_data: customData,
        },
        settings?.test_event_code ?? undefined
      )
      metaResponses.push({
        pixel_id: pixel.pixel_id,
        label: pixel.label,
        status: r.status,
        ok: r.ok,
        response: r.response,
      })
    }

    const ga4Responses: unknown[] = []
    const clientId = visitor?.ga_client_id
    if (clientId) {
      const accounts = await getActiveGa4Accounts(ownerId, offerId)
      for (const acc of accounts) {
        const r = await sendGA4Event(
          { measurement_id: acc.measurement_id, api_secret: acc.api_secret },
          {
            client_id: clientId,
            events: [
              {
                name: 'purchase',
                params: {
                  transaction_id: transactionId,
                  value: p.amountBrl ?? 0,
                  currency: currencyBrl,
                  items: [
                    {
                      item_name: p.productTitle ?? 'produto',
                      price: p.amountBrl ?? 0,
                      quantity: 1,
                    },
                  ],
                  ...(visitor?.ga_session_id
                    ? { session_id: visitor.ga_session_id }
                    : {}),
                  engagement_time_msec: 1,
                },
              },
            ],
          }
        )
        ga4Responses.push({
          measurement_id: acc.measurement_id,
          label: acc.label,
          status: r.status,
          ok: r.ok,
          response: r.response,
        })
      }
    }

    purchaseRow.conversion_sent = true
    purchaseRow.meta_event_id = transactionId
    purchaseRow.response_meta = pixels.length ? metaResponses : null
    purchaseRow.response_ga4 = clientId && ga4Responses.length ? ga4Responses : null
  }

  // ---- UPSERT idempotente ----
  const { error: upsertError } = await admin
    .from('purchases')
    .upsert(purchaseRow, { onConflict: 'transaction_id' })

  if (upsertError) throw new Error(upsertError.message)

  // Push de "Venda aprovada!" no celular (igual à UTMify), só em venda nova e
  // paga. Nunca pode quebrar a ingestão: isolado em try/catch e não aguardado
  // de forma bloqueante crítica — se falhar, a venda já foi gravada.
  if (shouldDispatch) {
    try {
      const valorFmt = new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      }).format(p.amountBrl ?? 0)
      const produtoFmt = p.productTitle ? ` — ${p.productTitle}` : ''
      await sendPushToUser(ownerId, {
        title: 'Venda aprovada! 🎉',
        body: `${valorFmt}${produtoFmt}`,
        url: '/dashboard',
        tag: `venda-${transactionId}`,
      })
    } catch (err) {
      console.error('[push] falha ao notificar venda', err)
    }
  }

  // Registra o Purchase na timeline de Eventos (só quando pago).
  if (p.status === 'paid') {
    const evPrefix = p.platform === 'wiapy' ? 'wh' : p.platform
    await admin.from('events_log').upsert(
      {
        user_id: ownerId,
        offer_id: offerId,
        trck_user_id: trckUserId,
        event_name: 'Purchase',
        event_id: `${evPrefix}-${transactionId}`,
        utm_source: visitor?.utm_source ?? t.utm_source ?? null,
        utm_medium: visitor?.utm_medium ?? t.utm_medium ?? null,
        utm_campaign: visitor?.utm_campaign ?? t.utm_campaign ?? null,
        utm_term: visitor?.utm_term ?? t.utm_term ?? null,
        utm_content: visitor?.utm_content ?? t.utm_content ?? null,
        ip: visitor?.ip ?? t.ip ?? null,
        geo,
        payload_meta: {
          source: p.platform,
          transaction_id: transactionId,
          value: p.amountBrl,
          currency: currencyBrl,
          produto: p.productTitle ?? null,
          payment_method: p.paymentMethod ?? null,
        },
      },
      { onConflict: 'event_id', ignoreDuplicates: true }
    )
  }

  return {
    ok: true,
    transaction_id: transactionId,
    status: p.status,
    match_type: matchType,
    conversion_dispatched: shouldDispatch,
  }
}
