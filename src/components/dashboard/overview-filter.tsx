'use client'

import * as React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ChevronDown, Check, Calendar } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { type PresetKey } from '@/lib/date-range'

const LABELS: Record<PresetKey, string> = {
  max: 'Máximo',
  today: 'Hoje',
  yesterday: 'Ontem',
  '7d': 'Últimos 7 dias',
  '30d': 'Últimos 30 dias',
  this_month: 'Esse mês',
  last_month: 'Mês passado',
  day: 'Dia específico',
  custom: 'Personalizado',
}

// Ordem no menu.
const MENU: PresetKey[] = [
  'max',
  'today',
  'yesterday',
  '7d',
  '30d',
  'this_month',
  'last_month',
  'day',
  'custom',
]

// Fuso fixo de São Paulo (America/Sao_Paulo, UTC-3, sem horário de verão).
const SP = 180 // minutos

// Componentes de calendário (ano/mês/dia) de "agora" no fuso de São Paulo.
function spParts(now = new Date()) {
  const t = new Date(now.getTime() - SP * 60000)
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate() }
}
// Início (00:00) e fim (23:59:59.999) de um dia de SP, como instante UTC.
function spStart(y: number, m: number, d: number) {
  return new Date(Date.UTC(y, m, d) + SP * 60000)
}
function spEnd(y: number, m: number, d: number) {
  return new Date(Date.UTC(y, m, d, 23, 59, 59, 999) + SP * 60000)
}
function parseDay(v: string) {
  const [y, m, d] = v.split('-').map(Number)
  return { y, m: (m || 1) - 1, d: d || 1 }
}

export function OverviewFilter({
  preset,
  from,
  to,
  basePath = '/dashboard',
  autoToday = false,
}: {
  preset: PresetKey
  from?: string
  to?: string
  basePath?: string
  autoToday?: boolean
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [open, setOpen] = React.useState(false)
  const [mode, setMode] = React.useState<PresetKey>(preset)
  const [specificDay, setSpecificDay] = React.useState('')
  const [customFrom, setCustomFrom] = React.useState('')
  const [customTo, setCustomTo] = React.useState('')
  const wrapRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => setMode(preset), [preset])

  // Inicializa inputs com o range vindo da URL.
  React.useEffect(() => {
    if (!from || !to) return
    // Mostra a data no calendário de São Paulo (UTC-3), não no fuso do aparelho.
    const iso = (d: Date) =>
      new Date(d.getTime() - SP * 60000).toISOString().slice(0, 10)
    if (preset === 'day') setSpecificDay(iso(new Date(from)))
    if (preset === 'custom') {
      setCustomFrom(iso(new Date(from)))
      setCustomTo(iso(new Date(to)))
    }
  }, [preset, from, to])

  // Fecha o menu ao clicar fora.
  React.useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  function push(p: PresetKey, fromD: Date, toD: Date, replace = false) {
    const tz = SP // sempre São Paulo (UTC-3)
    // Preserva outros params (ex.: status) e reseta a paginação.
    const params = new URLSearchParams(searchParams?.toString() ?? '')
    params.set('preset', p)
    params.set('from', fromD.toISOString())
    params.set('to', toD.toISOString())
    params.set('tz', String(tz))
    params.delete('page')
    const url = `${basePath}?${params.toString()}`
    if (replace) router.replace(url)
    else router.push(url)
  }

  function applyPreset(p: PresetKey, replace = false) {
    const now = new Date()
    const { y, m, d } = spParts(now)
    if (p === 'max') {
      return push(p, new Date(Date.UTC(2020, 0, 1)), now, replace)
    }
    if (p === 'today') return push(p, spStart(y, m, d), now, replace)
    if (p === 'yesterday') {
      return push(p, spStart(y, m, d - 1), spEnd(y, m, d - 1), replace)
    }
    if (p === '7d') {
      return push(p, spStart(y, m, d - 6), now, replace)
    }
    if (p === '30d') {
      return push(p, spStart(y, m, d - 29), now, replace)
    }
    if (p === 'this_month') {
      return push(p, spStart(y, m, 1), now, replace)
    }
    // last_month: do dia 1 do mês passado até o último dia dele (dia 0 do mês atual).
    return push(p, spStart(y, m - 1, 1), spEnd(y, m, 0), replace)
  }

  // Ao entrar sem período na URL, aplica "Hoje" no fuso local (corrige o
  // default UTC do servidor) via replace (sem poluir o histórico).
  const didAuto = React.useRef(false)
  React.useEffect(() => {
    if (autoToday && !didAuto.current) {
      didAuto.current = true
      applyPreset('today', true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoToday])

  function onSelect(p: PresetKey) {
    setOpen(false)
    if (p === 'day' || p === 'custom') {
      setMode(p) // mostra os inputs; aplica depois
    } else {
      setMode(p)
      applyPreset(p)
    }
  }

  function applySpecific() {
    if (!specificDay) return
    const { y, m, d } = parseDay(specificDay)
    push('day', spStart(y, m, d), spEnd(y, m, d))
  }

  function applyCustom() {
    if (!customFrom || !customTo) return
    let a = parseDay(customFrom)
    let b = parseDay(customTo)
    const av = Date.UTC(a.y, a.m, a.d)
    const bv = Date.UTC(b.y, b.m, b.d)
    if (av > bv) [a, b] = [b, a]
    push('custom', spStart(a.y, a.m, a.d), spEnd(b.y, b.m, b.d))
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
      {/* Dropdown */}
      <div className="relative" ref={wrapRef}>
        <Label className="mb-1 block text-xs text-muted-foreground">
          Período de visualização
        </Label>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex h-10 w-56 items-center justify-between gap-2 rounded-lg border border-border bg-card/60 px-3 text-sm transition-colors hover:bg-secondary/50"
        >
          <span className="flex items-center gap-2">
            <Calendar className="size-4 text-muted-foreground" />
            {LABELS[mode]}
          </span>
          <ChevronDown
            className={`size-4 text-muted-foreground transition-transform ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>

        {open && (
          <div className="absolute left-0 top-full z-20 mt-1.5 w-56 overflow-hidden rounded-lg border border-border bg-popover p-1 shadow-xl">
            {MENU.map((key) => {
              const active = mode === key
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSelect(key)}
                  className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-sm transition-colors ${
                    active
                      ? 'bg-primary/15 text-primary'
                      : 'hover:bg-secondary'
                  }`}
                >
                  {LABELS[key]}
                  {active && <Check className="size-4" />}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* Dia específico */}
      {mode === 'day' && (
        <div className="flex items-end gap-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="specific" className="text-xs">
              Dia
            </Label>
            <Input
              id="specific"
              type="date"
              value={specificDay}
              onChange={(e) => setSpecificDay(e.target.value)}
              className="h-10 w-40"
            />
          </div>
          <Button onClick={applySpecific} disabled={!specificDay}>
            Ver
          </Button>
        </div>
      )}

      {/* Personalizado */}
      {mode === 'custom' && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="cfrom" className="text-xs">
              De
            </Label>
            <Input
              id="cfrom"
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="h-10 w-40"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="cto" className="text-xs">
              Até
            </Label>
            <Input
              id="cto"
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="h-10 w-40"
            />
          </div>
          <Button onClick={applyCustom} disabled={!customFrom || !customTo}>
            Aplicar
          </Button>
        </div>
      )}
    </div>
  )
}
