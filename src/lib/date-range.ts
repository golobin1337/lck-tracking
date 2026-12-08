import type { DateRange } from '@/lib/analytics'

export type PresetKey =
  | 'max'
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | 'this_month'
  | 'last_month'
  | 'day'
  | 'custom'

export const PRESETS: PresetKey[] = [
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

export type RangeSP = {
  preset?: string
  from?: string
  to?: string
  tz?: string
}

// Fuso fixo de São Paulo (America/Sao_Paulo, UTC-3, sem horário de verão).
const SP = 180 // minutos

// Resolve o período a partir dos query params. Default = hoje em São Paulo
// (UTC-3); o cliente reconfirma via autoToday no OverviewFilter.
export function resolveRange(sp: RangeSP): {
  range: DateRange
  preset: PresetKey
  isDefault: boolean
} {
  if (sp.preset && sp.from && sp.to) {
    const preset = (PRESETS as string[]).includes(sp.preset)
      ? (sp.preset as PresetKey)
      : 'today'
    const tz = Number(sp.tz)
    return {
      range: { from: sp.from, to: sp.to, tz: Number.isFinite(tz) ? tz : SP },
      preset,
      isDefault: false,
    }
  }
  const now = new Date()
  // Início do dia de São Paulo (00:00 SP = 03:00 UTC).
  const spNow = new Date(now.getTime() - SP * 60000)
  const from = new Date(
    Date.UTC(
      spNow.getUTCFullYear(),
      spNow.getUTCMonth(),
      spNow.getUTCDate()
    ) + SP * 60000
  )
  return {
    range: { from: from.toISOString(), to: now.toISOString(), tz: SP },
    preset: 'today',
    isDefault: true,
  }
}

export function fmtRangeLabel(range: DateRange): string {
  const opt: Intl.DateTimeFormatOptions = {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }
  const a = new Date(range.from).toLocaleDateString('pt-BR', opt)
  const b = new Date(range.to).toLocaleDateString('pt-BR', opt)
  return a === b ? a : `${a} – ${b}`
}
