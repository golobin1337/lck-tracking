// ============================================================
// Web Push — envio sem dependências, usando Web Crypto (roda no
// Cloudflare Workers e no Node 20+).
// Padrões: VAPID (RFC 8292) + payload aes128gcm (RFC 8291).
// ============================================================
import { createAdminClient } from '@/lib/supabase/admin'

export type PushPayload = {
  title: string
  body: string
  url?: string
  tag?: string
}

type Subscription = {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

function vapidKeys() {
  const pub = process.env.VAPID_PUBLIC_KEY
  const priv = process.env.VAPID_PRIVATE_KEY
  const sub = process.env.VAPID_SUBJECT || 'mailto:admin@example.com'
  if (!pub || !priv) throw new Error('VAPID keys ausentes no ambiente')
  return { pub, priv, sub }
}

// ---- base64url ----
function b64urlToBytes(s: string): Uint8Array {
  const t = s.replace(/-/g, '+').replace(/_/g, '/')
  const pad = '='.repeat((4 - (t.length % 4)) % 4)
  const bin = atob(t + pad)
  const a = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i)
  return a
}
function bytesToB64url(buf: ArrayBuffer | Uint8Array): string {
  const a = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (const b of a) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function concat(...arrs: Uint8Array[]): Uint8Array {
  let len = 0
  for (const a of arrs) len += a.length
  const out = new Uint8Array(len)
  let o = 0
  for (const a of arrs) {
    out.set(a, o)
    o += a.length
  }
  return out
}
const te = new TextEncoder()
const bs = (a: Uint8Array) => a as unknown as BufferSource

// ---- VAPID JWT (ES256) ----
async function buildVapidAuth(endpoint: string): Promise<string> {
  const { pub, priv, sub } = vapidKeys()
  const pubBytes = b64urlToBytes(pub) // 0x04 || X(32) || Y(32)
  const jwk: JsonWebKey = {
    kty: 'EC',
    crv: 'P-256',
    x: bytesToB64url(pubBytes.slice(1, 33)),
    y: bytesToB64url(pubBytes.slice(33, 65)),
    d: priv,
    ext: true,
  }
  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  )
  const header = { typ: 'JWT', alg: 'ES256' }
  const payload = {
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub,
  }
  const signingInput =
    bytesToB64url(te.encode(JSON.stringify(header))) +
    '.' +
    bytesToB64url(te.encode(JSON.stringify(payload)))
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    bs(te.encode(signingInput))
  )
  const jwt = signingInput + '.' + bytesToB64url(sig)
  return `vapid t=${jwt}, k=${pub}`
}

// ---- HKDF-SHA256 ----
async function hkdf(
  salt: Uint8Array,
  ikm: Uint8Array,
  info: Uint8Array,
  len: number
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', bs(ikm), 'HKDF', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: bs(salt), info: bs(info) },
    key,
    len * 8
  )
  return new Uint8Array(bits)
}

// ---- Criptografa o payload (aes128gcm, RFC 8291) ----
async function encryptPayload(
  sub: Subscription,
  plaintext: Uint8Array
): Promise<Uint8Array> {
  const uaPublic = b64urlToBytes(sub.keys.p256dh) // 65
  const auth = b64urlToBytes(sub.keys.auth) // 16

  const eph = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  )) as CryptoKeyPair
  const asPublic = new Uint8Array(
    await crypto.subtle.exportKey('raw', eph.publicKey)
  ) // 65

  const uaKey = await crypto.subtle.importKey(
    'raw',
    bs(uaPublic),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  )
  const ecdh = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: uaKey },
      eph.privateKey,
      256
    )
  )

  const salt = crypto.getRandomValues(new Uint8Array(16))
  const info1 = concat(te.encode('WebPush: info\x00'), uaPublic, asPublic)
  const ikm = await hkdf(auth, ecdh, info1, 32)
  const cek = await hkdf(
    salt,
    ikm,
    te.encode('Content-Encoding: aes128gcm\x00'),
    16
  )
  const nonce = await hkdf(
    salt,
    ikm,
    te.encode('Content-Encoding: nonce\x00'),
    12
  )

  const aesKey = await crypto.subtle.importKey('raw', bs(cek), 'AES-GCM', false, [
    'encrypt',
  ])
  // delimitador do último (e único) record = 0x02
  const padded = concat(plaintext, new Uint8Array([0x02]))
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: bs(nonce) },
      aesKey,
      bs(padded)
    )
  )

  // header: salt(16) | rs(4, BE) | idlen(1)=65 | as_public(65)
  const head = new Uint8Array(16 + 4 + 1 + 65)
  head.set(salt, 0)
  new DataView(head.buffer).setUint32(16, 4096, false)
  head[20] = 65
  head.set(asPublic, 21)
  return concat(head, ct)
}

// Envia um push para UMA inscrição. Retorna o status HTTP.
async function sendPush(sub: Subscription, payload: PushPayload): Promise<number> {
  const authHeader = await buildVapidAuth(sub.endpoint)
  const body = await encryptPayload(sub, te.encode(JSON.stringify(payload)))
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
    },
    body: bs(body) as BodyInit,
  })
  return res.status
}

// Envia para TODAS as inscrições do usuário; limpa as expiradas (404/410).
export async function sendPushToUser(
  userId: string,
  payload: PushPayload
): Promise<{ sent: number; total: number }> {
  const admin = createAdminClient()
  const { data } = await admin
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth')
    .eq('user_id', userId)
  const subs = data ?? []
  let sent = 0
  for (const s of subs) {
    try {
      const status = await sendPush(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        payload
      )
      if (status >= 200 && status < 300) sent++
      else if (status === 404 || status === 410) {
        await admin
          .from('push_subscriptions')
          .delete()
          .eq('endpoint', s.endpoint)
      }
    } catch {
      // Falha num dispositivo não impede os demais.
    }
  }
  return { sent, total: subs.length }
}
