// TEMPORÁRIO — diagnóstico de runtime do Worker. Remover depois.
import { createAdminClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'

export async function GET() {
  const out: Record<string, unknown> = {}
  // Presença de envs de runtime (nomes, nunca valores).
  const present = (k: string) => {
    const v = process.env[k]
    return typeof v === 'string' && v.length > 0
  }
  out.env = {
    SUPABASE_SERVICE_ROLE_KEY: present('SUPABASE_SERVICE_ROLE_KEY'),
    ENCRYPTION_KEY: present('ENCRYPTION_KEY'),
  }
  // Valores "assados" no build (acesso estático → webpack inlina).
  out.baked = {
    url: (process.env.NEXT_PUBLIC_SUPABASE_URL || '').slice(0, 24),
    anonLen: (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').length,
  }
  // Tenta criar o client admin e fazer uma query trivial — captura o erro real.
  try {
    const admin = createAdminClient()
    const { error } = await admin.from('settings').select('id').limit(1)
    out.adminQuery = error ? { ok: false, error: error.message } : { ok: true }
  } catch (e) {
    out.adminQuery = {
      ok: false,
      threw: e instanceof Error ? e.message : String(e),
    }
  }
  return new Response(JSON.stringify(out), {
    headers: { 'content-type': 'application/json' },
  })
}
