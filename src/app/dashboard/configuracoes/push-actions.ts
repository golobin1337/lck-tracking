'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendPushToUser } from '@/lib/push'

async function requireUserId(): Promise<string> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('não autenticado')
  return user.id
}

// Salva (ou atualiza) a inscrição de push de um dispositivo do usuário.
export async function savePushSubscription(sub: {
  endpoint: string
  p256dh: string
  auth: string
  userAgent?: string
}): Promise<void> {
  const userId = await requireUserId()
  const admin = createAdminClient()
  await admin.from('push_subscriptions').upsert(
    {
      user_id: userId,
      endpoint: sub.endpoint,
      p256dh: sub.p256dh,
      auth: sub.auth,
      user_agent: sub.userAgent ?? null,
    },
    { onConflict: 'endpoint' }
  )
}

// Remove a inscrição (ao desativar as notificações no dispositivo).
export async function removePushSubscription(endpoint: string): Promise<void> {
  const userId = await requireUserId()
  const admin = createAdminClient()
  await admin
    .from('push_subscriptions')
    .delete()
    .eq('endpoint', endpoint)
    .eq('user_id', userId)
}

// Envia uma notificação de teste para todos os dispositivos do usuário.
export async function sendTestPush(): Promise<{ sent: number; total: number }> {
  const userId = await requireUserId()
  return sendPushToUser(userId, {
    title: 'LCK Tracking',
    body: 'Notificação de teste ✅ está funcionando!',
    url: '/dashboard',
    tag: 'teste',
  })
}
