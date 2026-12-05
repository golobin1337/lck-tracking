'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  processPurchase,
  type NormalizedPurchase,
  type NormalizedStatus,
} from '@/lib/purchase-ingest'

// Reprocessa uma compra como PAGA a partir dos dados já gravados.
// Usado quando a confirmação de pagamento (ex.: Pix pago) não chegou pelo
// webhook: marca como paga E dispara a conversão (Meta/GA4) do jeito certo.
export async function reprocessPurchaseAsPaid(
  purchaseId: string
): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Não autenticado' }

  const admin = createAdminClient()
  const { data: row } = await admin
    .from('purchases')
    .select('*')
    .eq('id', purchaseId)
    .eq('user_id', user.id)
    .maybeSingle()

  if (!row) return { ok: false, error: 'Compra não encontrada' }
  if (!row.offer_id) return { ok: false, error: 'Compra sem oferta' }
  if (row.status === 'paid') return { ok: false, error: 'Já está paga' }

  const { data: settings } = await admin
    .from('settings')
    .select('currency, test_event_code')
    .eq('user_id', user.id)
    .maybeSingle()

  // Nome do comprador, se estiver no payload bruto (melhora o match no Meta).
  const raw = (row.webhook_raw ?? {}) as Record<string, unknown>
  const rawCustomer = (raw.customer ?? raw.buyer ?? {}) as Record<string, unknown>
  const name =
    (rawCustomer.name as string) ??
    (rawCustomer.full_name as string) ??
    null

  const normalized: NormalizedPurchase = {
    platform: row.plataforma ?? 'wiapy',
    transactionId: row.transaction_id,
    status: 'paid' as NormalizedStatus,
    amountBrl: row.valor != null ? Number(row.valor) : null,
    amountOrig:
      row.valor_orig != null
        ? Number(row.valor_orig)
        : row.valor != null
          ? Number(row.valor)
          : null,
    currencyOrig: row.moeda_orig ?? row.moeda ?? 'BRL',
    paymentMethod: row.payment_method ?? null,
    installments: row.installments ?? null,
    productTitle: row.produto ?? null,
    customer: {
      name,
      email: row.email ?? null,
      phone: row.phone ?? null,
    },
    tracking: {
      utm_content: row.utm_content ?? null,
      fbp: row.fbp ?? null,
      fbc: row.fbc ?? null,
      ip: null,
      useragent: null,
      utm_source: row.utm_source ?? null,
      utm_medium: row.utm_medium ?? null,
      utm_campaign: row.utm_campaign ?? null,
      utm_term: row.utm_term ?? null,
    },
    rawPayload: row.webhook_raw ?? {},
  }

  try {
    await processPurchase(user.id, row.offer_id, settings, normalized)
    revalidatePath('/dashboard/faturamento')
    revalidatePath('/dashboard')
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Falha ao reprocessar',
    }
  }
}
