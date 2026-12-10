'use client'

import * as React from 'react'
import { X, ChevronDown, User, Check, AlertCircle, MinusCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { extractMetaId } from '@/lib/analytics'
import { Badge } from '@/components/ui/badge'
import { cn, formatCurrency } from '@/lib/utils'

type Geo = { country?: string | null; state?: string | null; city?: string | null } | null

type Visitor = {
  trck_user_id: string
  email: string | null
  phone: string | null
  geo: Geo
  utm_source: string | null
  utm_medium: string | null
  utm_campaign: string | null
  utm_term: string | null
  utm_content: string | null
  referrer: string | null
  fbp: string | null
  fbc: string | null
  ga_client_id: string | null
  ga_session_id: string | null
  ip: string | null
  user_agent: string | null
  pixel_id: string | null
  created_at: string | null
}

type EventItem = {
  id: string
  event_name: string
  event_id: string | null
  created_at: string
  utm_source: string | null
  utm_campaign: string | null
  payload_meta: unknown
  response_meta: unknown
  payload_ga4: unknown
  response_ga4: unknown
}

type PurchaseItem = {
  id: string
  transaction_id: string
  produto: string | null
  valor: number | null
  moeda: string | null
  status: string | null
  payment_method: string | null
  installments: number | null
  created_at: string
  match_type: string | null
  meta_event_id: string | null
  webhook_raw: unknown
  response_meta: unknown
  response_ga4: unknown
}

// ── helpers ──────────────────────────────────────────────────────────────

function refLabel(ref?: string | null): string | null {
  if (!ref) return null
  try {
    return new URL(ref).hostname.replace(/^www\./, '')
  } catch {
    return ref
  }
}

// Separa "nome|123456" → { name: "nome", id: "123456" }.
function splitNameId(s?: string | null): { name: string | null; id: string | null } {
  if (!s) return { name: null, id: null }
  const id = extractMetaId(s)
  const pipe = s.lastIndexOf('|')
  const name = pipe >= 0 ? s.slice(0, pipe).trim() : s.trim()
  return { name: name || null, id }
}

function eventVariant(name: string): 'secondary' | 'warning' | 'success' {
  if (name === 'Purchase') return 'success'
  if (name === 'InitiateCheckout') return 'warning'
  return 'secondary'
}

function statusVariant(status?: string | null): 'secondary' | 'warning' | 'success' | 'destructive' {
  const s = (status ?? '').toLowerCase()
  if (['paid', 'approved', 'aprovado', 'pago'].includes(s)) return 'success'
  if (['refunded', 'chargedback', 'estornado', 'reembolsado', 'declined', 'credit_card_declined'].includes(s))
    return 'destructive'
  if (['unpaid', 'pending', 'pendente'].includes(s)) return 'warning'
  return 'secondary'
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function fmtLocal(geo: Geo): string | null {
  if (!geo) return null
  const parts = [geo.city, geo.state, geo.country].filter(Boolean)
  return parts.length ? parts.join(', ') : null
}

function hasPayload(e: EventItem): boolean {
  return !!(e.payload_meta || e.response_meta || e.payload_ga4 || e.response_ga4)
}

// Lê o status de envio de uma resposta de destino (Meta/GA4).
function sendStatus(resp: unknown): {
  state: 'ok' | 'error' | 'none'
  detail: string | null
} {
  if (resp == null) return { state: 'none', detail: null }
  if (typeof resp === 'object') {
    const r = resp as Record<string, unknown>
    if (r.error) {
      const err = r.error as Record<string, unknown> | string
      const msg = typeof err === 'string' ? err : String(err?.message ?? 'erro')
      return { state: 'error', detail: msg }
    }
    if (typeof r.events_received === 'number')
      return { state: 'ok', detail: `${r.events_received} evento(s) recebido(s)` }
    if (r.fbtrace_id || r.messages) return { state: 'ok', detail: 'Aceito pelo destino' }
    return { state: 'ok', detail: 'Enviado' }
  }
  return { state: 'ok', detail: 'Enviado' }
}

// ── subcomponentes de UI ─────────────────────────────────────────────────

function Field({
  label,
  value,
  mono,
  muted,
}: {
  label: string
  value: React.ReactNode
  mono?: boolean
  muted?: boolean
}) {
  const empty = value == null || value === ''
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border/60 py-2 text-sm last:border-0">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span
        className={cn(
          'break-all text-right',
          mono && 'font-mono text-xs',
          (empty || muted) && 'text-muted-foreground'
        )}
      >
        {empty ? '—' : value}
      </span>
    </div>
  )
}

// Campanha/Conjunto/Anúncio: nome em destaque + ID do Meta embaixo.
function FieldNameId({ label, raw }: { label: string; raw?: string | null }) {
  const { name, id } = splitNameId(raw)
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border/60 py-2 text-sm last:border-0">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="text-right">
        <span className={cn('break-all', !name && 'text-muted-foreground')}>
          {name ?? '—'}
        </span>
        {id && (
          <span className="mt-0.5 block font-mono text-[11px] text-muted-foreground">
            {id}
          </span>
        )}
      </span>
    </div>
  )
}

function JsonBlock({ title, data }: { title: string; data: unknown }) {
  const [open, setOpen] = React.useState(false)
  if (data == null) return null
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card/40">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-secondary/40"
      >
        <span className="text-muted-foreground">{title}</span>
        <ChevronDown
          className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && (
        <pre className="max-h-72 overflow-auto border-t border-border bg-background/60 p-2.5 font-mono text-[11px] leading-relaxed">
          {JSON.stringify(data, null, 2)}
        </pre>
      )}
    </div>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 text-sm font-semibold">{children}</h3>
}

function EmptyTab({ children }: { children: React.ReactNode }) {
  return <p className="py-10 text-center text-sm text-muted-foreground">{children}</p>
}

// Status de envio por plataforma (Meta / GA4).
function PlatformSend({
  name,
  resp,
}: {
  name: string
  resp: unknown
}) {
  const { state, detail } = sendStatus(resp)
  const Icon = state === 'ok' ? Check : state === 'error' ? AlertCircle : MinusCircle
  const color =
    state === 'ok' ? 'text-success' : state === 'error' ? 'text-destructive' : 'text-muted-foreground'
  const label =
    state === 'ok' ? 'Aceito pelo destino' : state === 'error' ? 'Falhou' : 'Sem envio'
  return (
    <div className="rounded-lg border border-border bg-card/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">{name}</span>
        <span className={cn('inline-flex items-center gap-1 text-xs', color)}>
          <Icon className="size-3.5" />
          {label}
        </span>
      </div>
      {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
      <div className="mt-2">
        <JsonBlock title="Resposta do destino" data={resp} />
      </div>
    </div>
  )
}

// ── painel ───────────────────────────────────────────────────────────────

type Tab = 'dados' | 'compras' | 'recebidos' | 'envios' | 'eventos' | 'tecnico'

export function VisitorPanel({
  trckUserId,
  onClose,
}: {
  trckUserId: string
  onClose: () => void
}) {
  const [shown, setShown] = React.useState(false)
  const [loading, setLoading] = React.useState(true)
  const [visitor, setVisitor] = React.useState<Visitor | null>(null)
  const [events, setEvents] = React.useState<EventItem[]>([])
  const [purchases, setPurchases] = React.useState<PurchaseItem[]>([])
  const [tab, setTab] = React.useState<Tab>('dados')
  const [openJson, setOpenJson] = React.useState<string | null>(null)

  React.useEffect(() => {
    const r = requestAnimationFrame(() => setShown(true))
    return () => cancelAnimationFrame(r)
  }, [])

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  React.useEffect(() => {
    let active = true
    setLoading(true)
    const supabase = createClient()
    ;(async () => {
      const [v, e, p] = await Promise.all([
        supabase
          .from('visitors')
          .select(
            'trck_user_id, email, phone, geo, utm_source, utm_medium, utm_campaign, utm_term, utm_content, referrer, fbp, fbc, ga_client_id, ga_session_id, ip, user_agent, pixel_id, created_at'
          )
          .eq('trck_user_id', trckUserId)
          .maybeSingle(),
        supabase
          .from('events_log')
          .select(
            'id, event_name, event_id, created_at, utm_source, utm_campaign, payload_meta, response_meta, payload_ga4, response_ga4'
          )
          .eq('trck_user_id', trckUserId)
          .order('created_at', { ascending: false })
          .limit(100),
        supabase
          .from('purchases')
          .select(
            'id, transaction_id, produto, valor, moeda, status, payment_method, installments, created_at, match_type, meta_event_id, webhook_raw, response_meta, response_ga4'
          )
          .eq('trck_user_id', trckUserId)
          .order('created_at', { ascending: false })
          .limit(50),
      ])
      if (!active) return
      setVisitor((v.data as Visitor) ?? null)
      setEvents((e.data as EventItem[]) ?? [])
      setPurchases((p.data as PurchaseItem[]) ?? [])
      setLoading(false)
    })()
    return () => {
      active = false
    }
  }, [trckUserId])

  const origem =
    visitor && (visitor.utm_source || visitor.utm_medium)
      ? [visitor.utm_source, visitor.utm_medium].filter(Boolean).join(' / ')
      : null

  // Status do topo: compra paga > último evento.
  const paid = purchases.find((p) => statusVariant(p.status) === 'success')
  const headerBadge = paid
    ? { label: 'Purchase', variant: 'success' as const }
    : events[0]
      ? { label: events[0].event_name, variant: eventVariant(events[0].event_name) }
      : null

  const TABS: { value: Tab; label: string; count?: number }[] = [
    { value: 'dados', label: 'Dados' },
    { value: 'compras', label: 'Compras', count: purchases.length },
    { value: 'recebidos', label: 'Recebidos', count: purchases.length },
    { value: 'envios', label: 'Envios' },
    { value: 'eventos', label: 'Eventos', count: events.length },
    { value: 'tecnico', label: 'Técnico' },
  ]

  return (
    <div className="fixed inset-0 z-50">
      <div
        className={cn(
          'absolute inset-0 bg-black/50 transition-opacity duration-300',
          shown ? 'opacity-100' : 'opacity-0'
        )}
        onClick={onClose}
      />
      <aside
        className={cn(
          'absolute right-0 top-0 flex h-full w-full max-w-md flex-col overflow-hidden border-l border-border bg-card shadow-2xl transition-transform duration-300',
          shown ? 'translate-x-0' : 'translate-x-full'
        )}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-border px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <User className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-semibold">Perfil do usuário</h2>
                {headerBadge && (
                  <Badge variant={headerBadge.variant}>{headerBadge.label}</Badge>
                )}
              </div>
              <p className="truncate font-mono text-xs text-muted-foreground">
                {trckUserId}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 overflow-x-auto border-b border-border px-2 py-2">
          {TABS.map((t) => {
            const active = tab === t.value
            return (
              <button
                key={t.value}
                onClick={() => setTab(t.value)}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                  active
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:bg-secondary/50 hover:text-foreground'
                )}
              >
                {t.label}
                {t.count != null && t.count > 0 && (
                  <span
                    className={cn(
                      'rounded px-1 text-[11px]',
                      active ? 'bg-primary/20 text-primary' : 'bg-secondary text-muted-foreground'
                    )}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-4 py-4">
          {loading ? (
            <EmptyTab>Carregando…</EmptyTab>
          ) : (
            <>
              {/* ── DADOS ── */}
              {tab === 'dados' &&
                (visitor ? (
                  <div>
                    <Field label="E-mail" value={visitor.email} />
                    <Field label="Telefone" value={visitor.phone} />
                    <Field label="Local" value={fmtLocal(visitor.geo)} />
                    <Field label="Origem" value={origem} />
                    <FieldNameId label="Campanha" raw={visitor.utm_campaign} />
                    <FieldNameId label="Conjunto" raw={visitor.utm_term} />
                    <FieldNameId label="Anúncio" raw={visitor.utm_content} />
                    <Field
                      label="Referrer"
                      value={refLabel(visitor.referrer)}
                    />
                    <Field
                      label="Primeiro acesso"
                      value={visitor.created_at ? fmtDate(visitor.created_at) : null}
                    />
                    <Field label="fbp" value={visitor.fbp} mono />
                    <Field label="fbc" value={visitor.fbc} mono />
                    <Field label="ga_client_id" value={visitor.ga_client_id} mono />
                    <Field label="ip" value={visitor.ip} mono />
                  </div>
                ) : (
                  <EmptyTab>
                    Visitante não encontrado (evento sem identificação).
                  </EmptyTab>
                ))}

              {/* ── COMPRAS ── */}
              {tab === 'compras' &&
                (purchases.length === 0 ? (
                  <EmptyTab>Sem compras.</EmptyTab>
                ) : (
                  <div className="flex flex-col gap-3">
                    {purchases.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-lg border border-border bg-card/40 p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-medium">
                            {p.produto || 'Compra'}
                          </span>
                          <Badge variant={statusVariant(p.status)}>
                            {p.status || '—'}
                          </Badge>
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                          <Field
                            label="Valor"
                            value={
                              p.valor != null
                                ? formatCurrency(p.valor, p.moeda || 'BRL')
                                : null
                            }
                          />
                          <Field
                            label="Pagamento"
                            value={
                              p.payment_method
                                ? p.installments && p.installments > 1
                                  ? `${p.payment_method} ${p.installments}x`
                                  : p.payment_method
                                : null
                            }
                          />
                          <Field label="Quando" value={fmtDate(p.created_at)} />
                          <Field label="Transação" value={p.transaction_id} mono />
                        </div>
                      </div>
                    ))}
                  </div>
                ))}

              {/* ── RECEBIDOS (webhooks) ── */}
              {tab === 'recebidos' &&
                (purchases.length === 0 ? (
                  <EmptyTab>Nenhum webhook recebido.</EmptyTab>
                ) : (
                  <div className="flex flex-col gap-3">
                    <p className="text-xs text-muted-foreground">
                      Cada webhook de checkout recebido para este visitante. Os
                      corpos saem no fim do prazo de retenção.
                    </p>
                    {purchases.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-lg border border-border bg-card/40 p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-sm">
                            <Check className="size-3.5 text-success" />
                            Gravado na venda
                          </span>
                          <span className="tabular text-xs text-muted-foreground">
                            {fmtDate(p.created_at)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Transação:{' '}
                          <span className="font-mono">{p.transaction_id}</span>
                          {p.status && ` · ${p.status}`}
                        </p>
                        <div className="mt-2">
                          <JsonBlock title="Corpo recebido" data={p.webhook_raw} />
                        </div>
                      </div>
                    ))}
                  </div>
                ))}

              {/* ── ENVIOS por plataforma ── */}
              {tab === 'envios' &&
                (purchases.length === 0 ? (
                  <EmptyTab>Sem conversões enviadas.</EmptyTab>
                ) : (
                  <div className="flex flex-col gap-4">
                    <p className="text-xs text-muted-foreground">
                      Resultado do envio de cada conversão aos destinos. Payload e
                      resposta completos (só credenciais ocultas).
                    </p>
                    {purchases.map((p) => (
                      <div key={p.id} className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium">
                            {p.produto || 'Compra'}
                          </span>
                          <span className="tabular text-xs text-muted-foreground">
                            {fmtDate(p.created_at)}
                          </span>
                        </div>
                        <PlatformSend name="Meta" resp={p.response_meta} />
                        <PlatformSend name="GA4" resp={p.response_ga4} />
                      </div>
                    ))}
                  </div>
                ))}

              {/* ── EVENTOS ── */}
              {tab === 'eventos' &&
                (events.length === 0 ? (
                  <EmptyTab>Sem eventos.</EmptyTab>
                ) : (
                  <div className="flex flex-col gap-2">
                    {events.map((e) => {
                      const ref = refLabel(visitor?.referrer)
                      const utm =
                        e.utm_campaign || e.utm_source
                          ? [e.utm_source, e.utm_campaign].filter(Boolean).join(' · ')
                          : ref
                            ? `via ${ref}`
                            : 'direto / sem UTMs'
                      const isOpen = openJson === e.id
                      const clickable = hasPayload(e)
                      return (
                        <div
                          key={e.id}
                          className={cn(
                            'overflow-hidden rounded-lg border bg-card/40 transition-colors',
                            isOpen ? 'border-primary/50' : 'border-border',
                            clickable && !isOpen && 'hover:border-primary/40'
                          )}
                        >
                          <div
                            role={clickable ? 'button' : undefined}
                            onClick={() => clickable && setOpenJson(isOpen ? null : e.id)}
                            className={cn(
                              'flex items-start justify-between gap-2 p-2.5',
                              clickable && 'cursor-pointer hover:bg-secondary/40'
                            )}
                          >
                            <div className="min-w-0">
                              <Badge variant={eventVariant(e.event_name)}>
                                {e.event_name}
                              </Badge>
                              <p className="mt-1.5 truncate text-xs text-muted-foreground">
                                {utm}
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-1">
                              <span className="tabular text-xs text-muted-foreground">
                                {fmtDate(e.created_at)}
                              </span>
                              {clickable && (
                                <span className="flex items-center gap-0.5 text-[11px] text-primary">
                                  detalhes
                                  <ChevronDown
                                    className={cn(
                                      'size-3.5 transition-transform',
                                      isOpen && 'rotate-180'
                                    )}
                                  />
                                </span>
                              )}
                            </div>
                          </div>
                          {isOpen && (
                            <pre
                              onClick={(ev) => ev.stopPropagation()}
                              className="max-h-72 overflow-auto border-t border-border bg-background/60 p-2.5 font-mono text-[11px] leading-relaxed"
                            >
                              {JSON.stringify(
                                {
                                  event_id: e.event_id,
                                  payload_meta: e.payload_meta,
                                  response_meta: e.response_meta,
                                  payload_ga4: e.payload_ga4,
                                  response_ga4: e.response_ga4,
                                },
                                null,
                                2
                              )}
                            </pre>
                          )}
                        </div>
                      )
                    })}
                  </div>
                ))}

              {/* ── TÉCNICO ── */}
              {tab === 'tecnico' && (
                <div className="flex flex-col gap-4">
                  {visitor ? (
                    <div>
                      <Field label="trck_user_id" value={visitor.trck_user_id} mono />
                      <Field label="ga_session_id" value={visitor.ga_session_id} mono />
                      <Field label="pixel_id" value={visitor.pixel_id} mono />
                      <Field label="user_agent" value={visitor.user_agent} mono />
                      <Field label="ip" value={visitor.ip} mono />
                    </div>
                  ) : (
                    <EmptyTab>Sem dados técnicos.</EmptyTab>
                  )}
                  {purchases.map((p) => (
                    <div key={p.id} className="flex flex-col gap-2">
                      <SectionTitle>
                        Compra · {p.transaction_id}
                      </SectionTitle>
                      <Field label="match_type" value={p.match_type} mono />
                      <Field label="meta_event_id" value={p.meta_event_id} mono />
                      <JsonBlock title="Webhook recebido" data={p.webhook_raw} />
                      <JsonBlock title="Resposta Meta" data={p.response_meta} />
                      <JsonBlock title="Resposta GA4" data={p.response_ga4} />
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  )
}
