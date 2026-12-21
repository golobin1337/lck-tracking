import { createAdminClient } from '@/lib/supabase/admin'

// Busca destinos ativos do dono e descriptografa os segredos NO SERVIDOR
// via RPC decrypt_secret (service_role), usando ENCRYPTION_KEY.

type ActivePixel = { id: string; label: string; pixel_id: string; token: string }
type ActiveGa4 = {
  id: string
  label: string
  measurement_id: string
  api_secret: string
}

function encKey(): string {
  const k = process.env.ENCRYPTION_KEY
  if (!k) throw new Error('ENCRYPTION_KEY ausente no ambiente')
  return k
}

const decryptCache = new Map<string, { value: string; at: number }>()
const DECRYPT_TTL = 5 * 60_000

async function decrypt(
  admin: ReturnType<typeof createAdminClient>,
  ciphertext: string | null
): Promise<string | null> {
  if (!ciphertext) return null
  const cached = decryptCache.get(ciphertext)
  if (cached && Date.now() - cached.at < DECRYPT_TTL) return cached.value
  const { data, error } = await admin.rpc('decrypt_secret', {
    ciphertext,
    enc_key: encKey(),
  })
  if (error) return null
  const val = (data as string) ?? null
  if (val) decryptCache.set(ciphertext, { value: val, at: Date.now() })
  return val
}

export async function getActivePixels(
  userId: string,
  offerId?: string | null
): Promise<ActivePixel[]> {
  const admin = createAdminClient()
  let q = admin
    .from('meta_pixels')
    .select('id, label, pixel_id, capi_token_enc')
    .eq('user_id', userId)
    .eq('active', true)
  if (offerId) q = q.eq('offer_id', offerId)
  const { data, error } = await q
  if (error || !data) return []

  const out: ActivePixel[] = []
  for (const row of data) {
    const token = await decrypt(admin, row.capi_token_enc)
    if (token) {
      out.push({
        id: row.id,
        label: row.label,
        pixel_id: row.pixel_id,
        token,
      })
    }
  }
  return out
}

type ActiveAdAccount = {
  id: string
  label: string
  ad_account_id: string
  token: string
}

const adAccountsCache = new Map<string, { data: ActiveAdAccount[]; at: number }>()
const ACCOUNTS_TTL = 2 * 60_000

export async function getActiveAdAccounts(
  userId: string,
  offerId?: string | null
): Promise<ActiveAdAccount[]> {
  const cacheKey = `${userId}:${offerId ?? 'all'}`
  const cached = adAccountsCache.get(cacheKey)
  if (cached && Date.now() - cached.at < ACCOUNTS_TTL) return cached.data

  const admin = createAdminClient()
  let q = admin
    .from('meta_ad_accounts')
    .select('id, label, ad_account_id, ads_token_enc')
    .eq('user_id', userId)
    .eq('active', true)
  if (offerId) q = q.eq('offer_id', offerId)
  const { data, error } = await q
  if (error || !data) return []

  const out: ActiveAdAccount[] = []
  for (const row of data) {
    const token = await decrypt(admin, row.ads_token_enc)
    if (token) {
      out.push({
        id: row.id,
        label: row.label,
        ad_account_id: row.ad_account_id,
        token,
      })
    }
  }
  adAccountsCache.set(cacheKey, { data: out, at: Date.now() })
  return out
}

export async function getActiveGa4Accounts(
  userId: string,
  offerId?: string | null
): Promise<ActiveGa4[]> {
  const admin = createAdminClient()
  let q = admin
    .from('ga4_accounts')
    .select('id, label, measurement_id, api_secret_enc')
    .eq('user_id', userId)
    .eq('active', true)
  // Uma GA4 sem oferta (offer_id NULL) é GLOBAL: dispara para qualquer oferta.
  // Com oferta definida, filtra pela oferta OU pelas globais.
  if (offerId) q = q.or(`offer_id.eq.${offerId},offer_id.is.null`)
  const { data, error } = await q
  if (error || !data) return []

  const out: ActiveGa4[] = []
  for (const row of data) {
    const api_secret = await decrypt(admin, row.api_secret_enc)
    if (api_secret) {
      out.push({
        id: row.id,
        label: row.label,
        measurement_id: row.measurement_id,
        api_secret,
      })
    }
  }
  return out
}
