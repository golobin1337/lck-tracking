// ============================================================
// Orçamento de tempo para webhooks de venda.
//
// Plataformas (Wiapy, Hotmart) desativam a integração se o nosso endpoint
// demora demais a responder. Mas o processamento de uma venda paga faz várias
// chamadas externas (geo, Meta CAPI, GA4, push) que podem passar do limite.
//
// Estratégia: deixamos o processamento rodar normalmente. Se ele terminar
// dentro do orçamento, respondemos com o resultado real (e a plataforma ainda
// pode reenviar em caso de erro 5xx). Se estourar o orçamento, respondemos 200
// na hora e deixamos o resto terminar em segundo plano (ctx.waitUntil), para
// nunca mais tomar timeout nem perder a venda já em processamento.
// ============================================================

import { getCloudflareContext } from '@opennextjs/cloudflare'

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

// Resolve o processamento da venda com orçamento de tempo.
// - work: a promise do processamento completo (processPurchase).
// - budgetMs: tempo máximo antes de responder e mandar o resto pro fundo.
export async function respondWithinBudget(
  work: Promise<unknown>,
  budgetMs = 2500
): Promise<Response> {
  // Evita "unhandled rejection" caso a work rejeite depois de respondermos.
  const guarded = work.catch((err) => {
    console.error('[webhook] falha no processamento da venda', err)
    return { __error: err instanceof Error ? err.message : 'falha' }
  })

  const TIMEOUT = Symbol('timeout')
  const timer = new Promise<typeof TIMEOUT>((resolve) =>
    setTimeout(() => resolve(TIMEOUT), budgetMs)
  )

  const outcome = await Promise.race([guarded, timer])

  if (outcome === TIMEOUT) {
    // Ainda processando: responde já e deixa terminar no fundo.
    try {
      getCloudflareContext().ctx.waitUntil(guarded)
    } catch {
      // Sem contexto Cloudflare (ex.: dev local): a promise continua no mesmo
      // processo, então não precisamos fazer nada.
    }
    return jsonResponse({ ok: true, queued: true })
  }

  // Terminou dentro do orçamento.
  if (
    outcome &&
    typeof outcome === 'object' &&
    '__error' in (outcome as Record<string, unknown>)
  ) {
    // 5xx permite que a plataforma reenvie (não perdemos a compra).
    return jsonResponse(
      { error: 'db_error', detail: (outcome as { __error: string }).__error },
      500
    )
  }

  return jsonResponse(outcome)
}
