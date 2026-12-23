'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { Eye, EyeOff, Copy, RefreshCw, LoaderCircle, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  saveSettings,
  generateOfferWebhookToken,
  saveOfferHotmartToken,
} from '@/app/dashboard/configuracoes/actions'

function TokenRow({
  title,
  description,
  token,
  onGenerate,
  url,
  pending,
  note,
}: {
  title: string
  description: React.ReactNode
  token: string | null
  onGenerate: () => void
  url: string
  pending: boolean
  note?: React.ReactNode
}) {
  const [reveal, setReveal] = React.useState(false)
  const [copied, setCopied] = React.useState<string | null>(null)

  function copy(text: string, which: string) {
    navigator.clipboard?.writeText(text)
    setCopied(which)
    setTimeout(() => setCopied(null), 1500)
  }

  const masked = token
    ? token.slice(0, 6) + '••••••••••••' + token.slice(-4)
    : null

  return (
    <div>
      <Label>{title}</Label>
      <p className="mb-2 text-xs text-muted-foreground">{description}</p>
      {token ? (
        <div className="flex flex-wrap items-center gap-2">
          <code className="rounded-md border border-border bg-background/60 px-3 py-2 font-mono text-xs">
            {reveal ? token : masked}
          </code>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setReveal((v) => !v)}
            title={reveal ? 'Ocultar' : 'Revelar'}
          >
            {reveal ? <EyeOff /> : <Eye />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => copy(token, 'token')}
            title="Copiar token"
          >
            {copied === 'token' ? <Check className="text-success" /> : <Copy />}
          </Button>
          <Button variant="outline" size="sm" onClick={onGenerate} disabled={pending}>
            {pending ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
            Gerar novo
          </Button>
        </div>
      ) : (
        <Button onClick={onGenerate} disabled={pending}>
          {pending && <LoaderCircle className="animate-spin" />}
          Gerar token
        </Button>
      )}

      {url && (
        <div className="mt-3 flex items-center gap-2">
          <span className="shrink-0 text-xs text-muted-foreground">URL:</span>
          <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-md border border-border bg-background/60 px-2 py-1 font-mono text-xs">
            {url}
          </code>
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0"
            onClick={() => copy(url, 'url')}
            title="Copiar URL"
          >
            {copied === 'url' ? <Check className="text-success" /> : <Copy />}
          </Button>
        </div>
      )}

      {note && <div className="mt-2 text-xs text-muted-foreground">{note}</div>}
    </div>
  )
}

// Variante onde o usuário COLA um token gerado pela plataforma (ex.: hottok).
function PasteTokenRow({
  title,
  description,
  token,
  onSave,
  url,
  pending,
  note,
}: {
  title: string
  description: React.ReactNode
  token: string | null
  onSave: (value: string) => void
  url: string
  pending: boolean
  note?: React.ReactNode
}) {
  const [editing, setEditing] = React.useState(!token)
  const [value, setValue] = React.useState('')
  const [copied, setCopied] = React.useState(false)

  React.useEffect(() => {
    setEditing(!token)
    setValue('')
  }, [token])

  const masked = token
    ? token.slice(0, 4) + '••••••••••••' + token.slice(-4)
    : null

  function copyUrl() {
    navigator.clipboard?.writeText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div>
      <Label>{title}</Label>
      <p className="mb-2 text-xs text-muted-foreground">{description}</p>

      {url && (
        <div className="mb-3 flex items-center gap-2">
          <span className="shrink-0 text-xs text-muted-foreground">URL:</span>
          <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-md border border-border bg-background/60 px-2 py-1 font-mono text-xs">
            {url}
          </code>
          <Button variant="ghost" size="icon" className="shrink-0" onClick={copyUrl} title="Copiar URL">
            {copied ? <Check className="text-success" /> : <Copy />}
          </Button>
        </div>
      )}

      {editing ? (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Cole aqui o hottok da Hotmart"
            className="max-w-sm font-mono text-xs"
          />
          <Button onClick={() => onSave(value)} disabled={pending || !value.trim()}>
            {pending && <LoaderCircle className="animate-spin" />}
            Salvar
          </Button>
          {token && (
            <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
              Cancelar
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <code className="rounded-md border border-border bg-background/60 px-3 py-2 font-mono text-xs">
            {masked}
          </code>
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            Alterar
          </Button>
        </div>
      )}

      {note && <div className="mt-2 text-xs text-muted-foreground">{note}</div>}
    </div>
  )
}

export function SettingsSection({
  offerId,
  offerName,
  webhookToken,
  hotmartToken,
  currency,
  testEventCode,
}: {
  offerId: string | null
  offerName: string
  webhookToken: string | null
  hotmartToken: string | null
  currency: string
  testEventCode: string | null
}) {
  const router = useRouter()
  const [wToken, setWToken] = React.useState(webhookToken)
  const [hToken, setHToken] = React.useState(hotmartToken)
  const [saved, setSaved] = React.useState(false)
  const [pending, startTransition] = React.useTransition()
  const [origin, setOrigin] = React.useState('')

  React.useEffect(() => {
    setOrigin(window.location.origin)
  }, [])

  React.useEffect(() => {
    setWToken(webhookToken)
    setHToken(hotmartToken)
  }, [webhookToken, hotmartToken, offerId])

  function genWiapy() {
    if (!offerId) return
    startTransition(async () => {
      const t = await generateOfferWebhookToken(offerId)
      setWToken(t)
      router.refresh()
    })
  }

  function saveHotmart(value: string) {
    if (!offerId) return
    startTransition(async () => {
      await saveOfferHotmartToken(offerId, value)
      setHToken(value.trim())
      router.refresh()
    })
  }

  function onSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      await saveSettings(fd)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
      router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <TokenRow
        title={`Wiapy — oferta ${offerName}`}
        description={
          <>
            Cadastre este token + a URL abaixo no checkout Wiapy <b>desta</b>{' '}
            oferta (header <b>Authorization</b>). Valores em BRL.
          </>
        }
        token={wToken}
        onGenerate={genWiapy}
        url={origin ? `${origin}/api/webhook/compra` : ''}
        pending={pending}
      />

      <div className="border-t border-border pt-5">
        <PasteTokenRow
          title={`Hotmart — oferta ${offerName}`}
          description={
            <>
              Na Hotmart → <b>Ferramentas → Webhook (Postback) 2.0</b>, cadastre a
              URL abaixo. A Hotmart gera um <b>hottok</b> e o envia no header{' '}
              <b>X-HOTMART-HOTTOK</b> — copie esse valor da Hotmart e cole aqui.
            </>
          }
          token={hToken}
          onSave={saveHotmart}
          url={origin ? `${origin}/api/webhook/hotmart` : ''}
          pending={pending}
          note={
            <>
              Atribuição: coloque <code className="font-mono">lck.id</code> no
              campo <b>sck</b> da URL do checkout da Hotmart (ex.:{' '}
              <code className="font-mono">?sck=&lt;lck.id&gt;</code>). Vendas em
              moeda estrangeira são convertidas para BRL no dashboard.
            </>
          }
        />
      </div>

      <form
        onSubmit={onSave}
        className="flex flex-wrap items-end gap-3 border-t border-border pt-5"
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="currency">Moeda</Label>
          <Input
            id="currency"
            name="currency"
            defaultValue={currency}
            className="w-28"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="test_event_code">Test event code (Meta)</Label>
          <Input
            id="test_event_code"
            name="test_event_code"
            defaultValue={testEventCode ?? ''}
            placeholder="opcional"
            className="w-56"
          />
        </div>
        <Button type="submit" disabled={pending}>
          {pending && <LoaderCircle className="animate-spin" />}
          {saved ? 'Salvo!' : 'Salvar'}
        </Button>
      </form>
    </div>
  )
}
