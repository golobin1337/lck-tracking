'use client'

import * as React from 'react'
import { Bell, BellOff, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  savePushSubscription,
  removePushSubscription,
  sendTestPush,
} from '@/app/dashboard/configuracoes/push-actions'

// Chave pública VAPID. É pública por natureza (enviada a todo navegador), então
// fica embutida como fallback — dispensa variável de build. Pode ser sobreposta
// por NEXT_PUBLIC_VAPID_PUBLIC_KEY se um dia for preciso rotacionar.
const VAPID_PUBLIC_KEY =
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||
  'BCxbdiXay0IdiLJ5G6Iwtn8p3XIs2b7gxgGvcKkTLww1xloKL6hxB8qOeXP8UKdHoa6pKID7Fn9Gbt6e9jEqASY'

// Converte a chave VAPID (base64url) para o formato que o PushManager espera.
function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(b64)
  const arr = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i)
  return arr
}

function bufToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return ''
  const bytes = new Uint8Array(buf)
  let str = ''
  for (const b of bytes) str += String.fromCharCode(b)
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

type State =
  | 'loading'
  | 'unsupported'
  | 'need-install' // iPhone fora da Tela de Início
  | 'denied'
  | 'off'
  | 'on'

export function NotificationsCard() {
  const [state, setState] = React.useState<State>('loading')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const isStandalone = React.useCallback(() => {
    if (typeof window === 'undefined') return false
    // iOS usa navigator.standalone; demais usam display-mode.
    const iosStandalone =
      'standalone' in window.navigator &&
      (window.navigator as unknown as { standalone?: boolean }).standalone
    return (
      iosStandalone === true ||
      window.matchMedia?.('(display-mode: standalone)').matches === true
    )
  }, [])

  const refresh = React.useCallback(async () => {
    if (
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window) ||
      !('Notification' in window)
    ) {
      setState('unsupported')
      return
    }
    // iPhone: push só funciona instalado na Tela de Início.
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent)
    if (isIOS && !isStandalone()) {
      setState('need-install')
      return
    }
    if (Notification.permission === 'denied') {
      setState('denied')
      return
    }
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    setState(sub ? 'on' : 'off')
  }, [isStandalone])

  React.useEffect(() => {
    refresh()
  }, [refresh])

  async function enable() {
    setBusy(true)
    setError(null)
    try {
      if (!VAPID_PUBLIC_KEY) {
        throw new Error('Chave VAPID ausente no ambiente.')
      }
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') {
        setState(perm === 'denied' ? 'denied' : 'off')
        return
      }
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(
          VAPID_PUBLIC_KEY
        ) as BufferSource,
      })
      const json = sub.toJSON()
      await savePushSubscription({
        endpoint: sub.endpoint,
        p256dh: json.keys?.p256dh ?? bufToBase64Url(sub.getKey('p256dh')),
        auth: json.keys?.auth ?? bufToBase64Url(sub.getKey('auth')),
        userAgent: navigator.userAgent,
      })
      setState('on')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao ativar')
    } finally {
      setBusy(false)
    }
  }

  const [testMsg, setTestMsg] = React.useState<string | null>(null)
  async function sendTest() {
    setBusy(true)
    setTestMsg(null)
    setError(null)
    try {
      const { sent, total } = await sendTestPush()
      setTestMsg(
        sent > 0
          ? `Enviado para ${sent} dispositivo(s). Deve chegar em instantes.`
          : total === 0
            ? 'Nenhum dispositivo inscrito.'
            : 'Não foi possível enviar (verifique as chaves VAPID).'
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar teste')
    } finally {
      setBusy(false)
    }
  }

  async function disable() {
    setBusy(true)
    setError(null)
    try {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.getSubscription()
      if (sub) {
        await removePushSubscription(sub.endpoint)
        await sub.unsubscribe()
      }
      setState('off')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao desativar')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Receba um push no celular a cada <b>venda aprovada</b>. No iPhone,
        primeiro adicione o app à Tela de Início e abra por ele.
      </p>

      {state === 'loading' && (
        <p className="text-sm text-muted-foreground">Verificando…</p>
      )}

      {state === 'unsupported' && (
        <p className="text-sm text-amber">
          Este navegador não suporta notificações push.
        </p>
      )}

      {state === 'need-install' && (
        <p className="text-sm text-amber">
          No iPhone: toque em <b>Compartilhar → Adicionar à Tela de Início</b> e
          abra o app pelo ícone. Depois volte aqui para ativar.
        </p>
      )}

      {state === 'denied' && (
        <p className="text-sm text-destructive">
          Notificações bloqueadas. Libere nas configurações do navegador/app e
          recarregue.
        </p>
      )}

      {state === 'off' && (
        <div>
          <Button onClick={enable} disabled={busy}>
            {busy ? <LoaderCircle className="animate-spin" /> : <Bell />}
            Ativar notificações
          </Button>
        </div>
      )}

      {state === 'on' && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-sm text-success">
              <Bell className="size-4" /> Notificações ativas neste dispositivo
            </span>
            <Button size="sm" onClick={sendTest} disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : <Bell />}
              Enviar teste
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={disable}
              disabled={busy}
            >
              {busy ? <LoaderCircle className="animate-spin" /> : <BellOff />}
              Desativar
            </Button>
          </div>
          {testMsg && <p className="text-sm text-muted-foreground">{testMsg}</p>}
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}
