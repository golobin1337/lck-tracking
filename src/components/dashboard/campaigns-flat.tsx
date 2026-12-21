'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { Info, Pencil, Check, X, LoaderCircle } from 'lucide-react'
import {
  formatCurrency,
  formatNumber,
  formatDecimal,
  formatPercent,
  cn,
} from '@/lib/utils'
import {
  toggleAdStatus,
  setCampaignBudget,
} from '@/app/dashboard/campanhas/actions'

export type FlatCampaign = {
  id: string
  name: string
  status: string
  budget: number | null
  budgetNative?: number | null
  currency?: string
  budgetType?: 'daily' | 'lifetime' | null
  spend: number
  revenue: number
  sales: number
  bumps?: number
  clicks: number
  impressions: number
  reach: number
  video_views_3s: number
  thruplay: number
  video_p100: number
  ic: number
  accountId: string
}

function StatusToggle({
  entityId,
  accountId,
  initialStatus,
}: {
  entityId: string
  accountId: string
  initialStatus: string
}) {
  const active = initialStatus === 'ACTIVE'
  const [on, setOn] = useState(active)
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  if (!initialStatus) return <span className="text-xs text-muted-foreground">—</span>

  function handleToggle() {
    const next = on ? 'PAUSED' : 'ACTIVE'
    setOn(!on)
    startTransition(async () => {
      const res = await toggleAdStatus(entityId, accountId, next as 'ACTIVE' | 'PAUSED')
      if (!res.ok) {
        setOn(on)
        alert(res.error ?? 'Erro ao alterar status')
      } else {
        router.refresh()
      }
    })
  }

  return (
    <button
      onClick={handleToggle}
      disabled={pending}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        on ? 'bg-primary' : 'bg-muted-foreground/30',
        pending && 'opacity-50'
      )}
    >
      <span
        className={cn(
          'pointer-events-none inline-block size-4 rounded-full bg-white shadow-sm transition-transform duration-200',
          on ? 'translate-x-[18px]' : 'translate-x-[2px]',
          'mt-[2px]'
        )}
      />
    </button>
  )
}

const CURRENCY_SYMBOL: Record<string, string> = {
  BRL: 'R$',
  EUR: '€',
  USD: '$',
  GBP: '£',
}

function BudgetCell({
  campaignId,
  accountId,
  budget,
  budgetNative,
  currency,
  budgetType,
}: {
  campaignId: string
  accountId: string
  budget: number | null
  budgetNative: number | null
  currency: string
  budgetType: 'daily' | 'lifetime' | null
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const editable = !!budget && budget > 0 && !!accountId
  const type: 'daily' | 'lifetime' = budgetType === 'lifetime' ? 'lifetime' : 'daily'
  // Edita-se SEMPRE na moeda da conta (o que a Meta espera). O valor em BRL
  // é só para exibição; nativo é o que vai pra Meta.
  const nativeVal = budgetNative ?? budget
  const cur = (currency || 'BRL').toUpperCase()
  const symbol = CURRENCY_SYMBOL[cur] ?? cur
  const isForeign = cur !== 'BRL'

  if (!editable) {
    return <span className="text-muted-foreground">—</span>
  }

  function open() {
    setValue(String((nativeVal as number).toFixed(2)).replace('.', ','))
    setError(null)
    setEditing(true)
  }

  function save() {
    const amount = parseFloat(value.replace(/\./g, '').replace(',', '.'))
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Valor inválido')
      return
    }
    setError(null)
    startTransition(async () => {
      // amount já está na moeda da conta → a action manda direto pra Meta.
      const res = await setCampaignBudget(campaignId, accountId, amount, type)
      if (!res.ok) {
        setError(res.error ?? 'Erro ao salvar')
      } else {
        setEditing(false)
        router.refresh()
      }
    })
  }

  if (editing) {
    return (
      <div className="flex flex-col items-end gap-1">
        <div className="flex items-center gap-1">
          <span className="text-xs text-muted-foreground">{symbol}</span>
          <input
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') save()
              if (e.key === 'Escape') setEditing(false)
            }}
            disabled={pending}
            inputMode="decimal"
            className="h-8 w-24 rounded-md border border-input bg-background px-2 text-right text-sm tabular focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <button
            onClick={save}
            disabled={pending}
            title="Salvar"
            className="flex size-7 items-center justify-center rounded-md text-success hover:bg-success/10 disabled:opacity-50"
          >
            {pending ? (
              <LoaderCircle className="size-4 animate-spin" />
            ) : (
              <Check className="size-4" />
            )}
          </button>
          <button
            onClick={() => setEditing(false)}
            disabled={pending}
            title="Cancelar"
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary"
          >
            <X className="size-4" />
          </button>
        </div>
        {isForeign && !error && (
          <span className="text-[11px] text-muted-foreground">
            valor em {symbol} ({cur}) — moeda da conta
          </span>
        )}
        {error && <span className="text-[11px] text-destructive">{error}</span>}
      </div>
    )
  }

  return (
    <button
      onClick={open}
      title="Editar orçamento na Meta"
      className="group/bdg ml-auto flex flex-col items-end leading-tight"
    >
      <span className="flex items-center gap-1 tabular">
        <Pencil className="size-3 opacity-0 transition-opacity group-hover/bdg:opacity-60" />
        {formatCurrency(budget!)}
      </span>
      <span className="text-[11px] text-muted-foreground">
        {type === 'lifetime' ? 'Total' : 'Diário'}
      </span>
    </button>
  )
}

// Diagnóstico estilo UTMify: classifica a linha pelo ROI (faturamento ÷ gasto).
// Cortes: ≥1,2 lucro · 0,9–1,2 no limite · <0,9 prejuízo · sem gasto/venda = sem dados.
function diagnose(
  spend: number,
  sales: number,
  roi: number | null
): { label: string; cls: string } {
  if (spend === 0 && sales === 0)
    return { label: 'Sem dados', cls: 'bg-secondary text-muted-foreground' }
  // Vendeu sem gasto (ROI "infinito") → lucro.
  if (spend === 0 && sales > 0)
    return { label: 'Dando lucro', cls: 'bg-success/15 text-success' }
  if (roi === null)
    return { label: 'Sem dados', cls: 'bg-secondary text-muted-foreground' }
  if (roi >= 1.2) return { label: 'Dando lucro', cls: 'bg-success/15 text-success' }
  if (roi >= 0.9) return { label: 'No limite', cls: 'bg-amber/15 text-amber' }
  return { label: 'Vendendo no prejuízo', cls: 'bg-destructive/15 text-destructive' }
}

function DiagnosticPill({
  spend,
  sales,
  roi,
}: {
  spend: number
  sales: number
  roi: number | null
}) {
  const d = diagnose(spend, sales, roi)
  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium',
        d.cls
      )}
    >
      {d.label}
    </span>
  )
}

function Money({ v, color }: { v: number; color?: boolean }) {
  return (
    <span
      className={cn(
        'tabular',
        color && (v >= 0 ? 'text-success' : 'text-destructive')
      )}
    >
      {formatCurrency(v)}
    </span>
  )
}

export function CampaignsFlat({
  rows,
  nameLabel = 'Campanha',
  selectable = false,
  selectParam = 'camp',
  selectedIds = [],
  showBumps = false,
}: {
  rows: FlatCampaign[]
  nameLabel?: string
  selectable?: boolean
  // Param de URL usado pela seleção: 'camp' (campanhas, também drill-down) ou
  // 'sel' (conjuntos/anúncios, só para filtrar).
  selectParam?: 'camp' | 'sel'
  selectedIds?: string[]
  // Coluna "Order bumps" só faz sentido no nível de ANÚNCIO (onde a venda e o
  // bump pertencem ao mesmo criativo). Não aparece em Contas/Campanhas/Conjuntos.
  showBumps?: boolean
}) {
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const isSelected = (id: string) => selectedIds.includes(id)

  // Link de seleção da campanha (drill-down CJs/ADs). Multi-seleção: clicar
  // adiciona/remove da lista (separada por vírgula no param `camp`).
  function selectHref(id: string) {
    const params = new URLSearchParams(searchParams?.toString() ?? '')
    const next = selectedIds.includes(id)
      ? selectedIds.filter((x) => x !== id)
      : [...selectedIds, id]
    if (next.length) params.set(selectParam, next.join(','))
    else params.delete(selectParam)
    // Seleção de campanha também fixa o nível (para o drill-down CJs/ADs).
    if (selectParam === 'camp') params.set('level', 'campaign')
    return `${pathname}?${params.toString()}`
  }

  if (rows.length === 0) {
    return (
      <p className="py-12 text-center text-sm text-muted-foreground">
        Nenhum dado no período.
      </p>
    )
  }

  // Ordena como a UTMify: lucrativas (lucro > 0) primeiro, depois neutras, por
  // último as negativas (prejuízo). Dentro de cada grupo: mais vendas, depois
  // maior gasto.
  const rankLucro = (c: FlatCampaign) => {
    const lucro = c.revenue - c.spend
    return lucro > 0 ? 0 : lucro < 0 ? 2 : 1
  }
  const sorted = [...rows].sort(
    (a, b) =>
      rankLucro(a) - rankLucro(b) || b.sales - a.sales || b.spend - a.spend
  )

  const t = sorted.reduce(
    (acc, r) => {
      acc.spend += r.spend
      acc.revenue += r.revenue
      acc.sales += r.sales
      acc.bumps += r.bumps ?? 0
      acc.clicks += r.clicks
      acc.impressions += r.impressions
      acc.reach += r.reach
      acc.video_views_3s += r.video_views_3s
      acc.thruplay += r.thruplay
      acc.video_p100 += r.video_p100
      acc.ic += r.ic
      acc.budget += r.budget ?? 0
      return acc
    },
    { spend: 0, revenue: 0, sales: 0, bumps: 0, clicks: 0, impressions: 0, reach: 0, video_views_3s: 0, thruplay: 0, video_p100: 0, ic: 0, budget: 0 }
  )

  const roas = (rev: number, sp: number) => (sp > 0 ? rev / sp : null)
  const cpa = (sp: number, s: number) => (s > 0 ? sp / s : null)
  const cpc = (sp: number, c: number) => (c > 0 ? sp / c : null)
  const ctr = (c: number, imp: number) => (imp > 0 ? (c / imp) * 100 : null)
  const cpm = (sp: number, imp: number) => (imp > 0 ? (sp / imp) * 1000 : null)
  const hook = (v3s: number, imp: number) => (imp > 0 && v3s > 0 ? (v3s / imp) * 100 : null)
  // Hold rate = vídeo assistido até 100% ÷ impressões (igual à UTMify).
  const holdRate = (p100: number, imp: number) => (imp > 0 && p100 > 0 ? (p100 / imp) * 100 : null)
  const freq = (imp: number, reach: number) => (reach > 0 ? imp / reach : null)
  const arpu = (rev: number, s: number) => (s > 0 ? rev / s : null)

  const Head = ({
    children,
    right,
    hint,
  }: {
    children: React.ReactNode
    right?: boolean
    hint?: string
  }) => (
    <th
      className={cn(
        'whitespace-nowrap px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground',
        right ? 'text-right' : 'text-left'
      )}
    >
      <span
        className={cn(
          'inline-flex items-center gap-1',
          right && 'flex-row-reverse'
        )}
      >
        {children}
        {hint && (
          <span title={hint} className="inline-flex cursor-help">
            <Info className="size-3 opacity-50" aria-label={hint} />
          </span>
        )}
      </span>
    </th>
  )

  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1480px] text-sm [&_td:not(:first-child)]:border-l [&_td:not(:first-child)]:border-border/20 [&_th:not(:first-child)]:border-l [&_th:not(:first-child)]:border-border/20">
          <thead>
            <tr className="border-b border-border bg-secondary/40">
              {selectable && <th className="w-10 px-3 py-3" />}
              <Head>Status</Head>
              <Head>{nameLabel}</Head>
              <Head hint="Status de lucro pelo ROI: ≥1,2 lucro · 0,9–1,2 no limite · <0,9 prejuízo">
                Diagnóstico
              </Head>
              <Head right hint="Faturamento menos gastos com anúncios">Lucro</Head>
              <Head right hint="Orçamento configurado (diário ou total)">Orçamento</Head>
              <Head right hint="Valor investido em anúncios no período">Gastos</Head>
              <Head right hint="Receita das vendas atribuídas">Faturamento</Head>
              <Head right hint="Número de vendas aprovadas">Vendas</Head>
              {showBumps && (
                <Head right hint="Quantidade total de order bumps comprados nas vendas deste anúncio">
                  Order bumps
                </Head>
              )}
              <Head right hint="Retorno sobre investimento (faturamento ÷ gastos)">ROI</Head>
              <Head right hint="Custo por aquisição (gastos ÷ vendas)">CPA</Head>
              <Head right hint="Initiate Checkout — checkouts iniciados">IC</Head>
              <Head right hint="Cliques no link do anúncio">Cliques</Head>
              <Head right hint="Receita média por venda">ARPU</Head>
              <Head right hint="Custo por clique">CPC</Head>
              <Head right hint="Taxa de cliques (cliques ÷ impressões)">CTR</Head>
              <Head right hint="Custo por mil impressões">CPM</Head>
              <Head right hint="Views de 3s ÷ impressões (retenção inicial)">Hook</Head>
              <Head right hint="Vídeo assistido até 100% ÷ impressões">Hold Rate</Head>
              <Head right hint="Impressões ÷ alcance">Frequência</Head>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const lucro = r.revenue - r.spend
              const ro = roas(r.revenue, r.spend)
              const ca = cpa(r.spend, r.sales)
              const cc = cpc(r.spend, r.clicks)
              const ct = ctr(r.clicks, r.impressions)
              const cm = cpm(r.spend, r.impressions)
              const hk = hook(r.video_views_3s, r.impressions)
              const hr = holdRate(r.video_p100, r.impressions)
              const fr = freq(r.impressions, r.reach)
              const ar = arpu(r.revenue, r.sales)
              return (
                <tr
                  key={r.id}
                  className={cn(
                    'border-b border-border/40 transition-colors last:border-0 hover:bg-secondary/30',
                    selectable && isSelected(r.id) && 'bg-primary/10'
                  )}
                >
                  {selectable && (
                    <td className="px-3 py-4">
                      <Link
                        href={selectHref(r.id)}
                        scroll={false}
                        title={
                          isSelected(r.id)
                            ? 'Desmarcar'
                            : selectParam === 'camp'
                              ? 'Selecionar p/ ver conjuntos e anúncios (pode marcar várias)'
                              : 'Selecionar p/ filtrar (pode marcar vários)'
                        }
                        className={cn(
                          'flex size-4 items-center justify-center rounded border transition-colors',
                          isSelected(r.id)
                            ? 'border-primary bg-primary'
                            : 'border-muted-foreground/40 hover:border-primary'
                        )}
                      >
                        {isSelected(r.id) && <Check className="size-3 text-white" />}
                      </Link>
                    </td>
                  )}
                  <td className="px-4 py-4">
                    <StatusToggle
                      entityId={r.id}
                      accountId={r.accountId}
                      initialStatus={r.status}
                    />
                  </td>
                  <td
                    className="min-w-[180px] max-w-[280px] whitespace-normal break-words px-4 py-4 font-medium"
                    title={r.name}
                  >
                    {r.name}
                  </td>
                  <td className="px-4 py-4">
                    <DiagnosticPill spend={r.spend} sales={r.sales} roi={ro} />
                  </td>
                  <td className="px-4 py-4 text-right font-medium">
                    <Money v={lucro} color />
                  </td>
                  <td className="px-4 py-4 text-right">
                    <BudgetCell
                      campaignId={r.id}
                      accountId={r.accountId}
                      budget={r.budget}
                      budgetNative={r.budgetNative ?? null}
                      currency={r.currency ?? 'BRL'}
                      budgetType={r.budgetType ?? null}
                    />
                  </td>
                  <td className="px-4 py-4 text-right">
                    <Money v={r.spend} />
                  </td>
                  <td className="px-4 py-4 text-right">
                    <Money v={r.revenue} />
                  </td>
                  <td className="tabular px-4 py-4 text-right">{r.sales}</td>
                  {showBumps && (
                    <td className="tabular px-4 py-4 text-right text-muted-foreground">
                      {r.bumps ? r.bumps : '—'}
                    </td>
                  )}
                  <td
                    className={cn(
                      'px-4 py-4 text-right tabular font-semibold',
                      ro === null
                        ? 'text-muted-foreground'
                        : ro >= 1
                          ? 'bg-success/20 text-success'
                          : 'bg-destructive/20 text-destructive'
                    )}
                  >
                    {ro !== null ? formatDecimal(ro) : '—'}
                  </td>
                  <td className="px-4 py-4 text-right">
                    {ca !== null ? <Money v={ca} /> : '—'}
                  </td>
                  <td className="tabular px-4 py-4 text-right text-muted-foreground">
                    {r.ic}
                  </td>
                  <td className="tabular px-4 py-4 text-right text-muted-foreground">
                    {formatNumber(r.clicks)}
                  </td>
                  <td className="px-4 py-4 text-right text-muted-foreground">
                    {ar !== null ? <Money v={ar} /> : '—'}
                  </td>
                  <td className="px-4 py-4 text-right text-muted-foreground">
                    {cc !== null ? <Money v={cc} /> : '—'}
                  </td>
                  <td className="tabular px-4 py-4 text-right text-muted-foreground">
                    {ct !== null ? formatPercent(ct) : '—'}
                  </td>
                  <td className="px-4 py-4 text-right text-muted-foreground">
                    {cm !== null ? <Money v={cm} /> : '—'}
                  </td>
                  <td className="tabular px-4 py-4 text-right text-muted-foreground">
                    {hk !== null ? formatPercent(hk) : 'N/A'}
                  </td>
                  <td className="tabular px-4 py-4 text-right text-muted-foreground">
                    {hr !== null ? formatPercent(hr) : 'N/A'}
                  </td>
                  <td className="tabular px-4 py-4 text-right text-muted-foreground">
                    {fr !== null ? formatDecimal(fr) : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-border bg-secondary/50 font-semibold">
              {selectable && <td className="px-3 py-4" />}
              <td className="px-4 py-4" />
              <td className="px-4 py-4">
                {sorted.length} {nameLabel.toLowerCase()}s
              </td>
              <td className="px-4 py-4">
                <DiagnosticPill
                  spend={t.spend}
                  sales={t.sales}
                  roi={roas(t.revenue, t.spend)}
                />
              </td>
              <td className="px-4 py-4 text-right">
                <Money v={t.revenue - t.spend} color />
              </td>
              <td className="px-4 py-4 text-right">
                {t.budget > 0 ? <Money v={t.budget} /> : '—'}
              </td>
              <td className="px-4 py-4 text-right">
                <Money v={t.spend} />
              </td>
              <td className="px-4 py-4 text-right">
                <Money v={t.revenue} />
              </td>
              <td className="tabular px-4 py-4 text-right">{t.sales}</td>
              {showBumps && (
                <td className="tabular px-4 py-4 text-right">
                  {t.bumps ? t.bumps : '—'}
                </td>
              )}
              <td className="px-4 py-4 text-right">
                {roas(t.revenue, t.spend) !== null ? (
                  <span
                    className={cn(
                      'tabular',
                      roas(t.revenue, t.spend)! >= 1
                        ? 'text-success'
                        : 'text-destructive'
                    )}
                  >
                    {formatDecimal(roas(t.revenue, t.spend)!)}
                  </span>
                ) : (
                  '—'
                )}
              </td>
              <td className="px-4 py-4 text-right">
                {cpa(t.spend, t.sales) !== null ? (
                  <Money v={cpa(t.spend, t.sales)!} />
                ) : (
                  '—'
                )}
              </td>
              <td className="tabular px-4 py-4 text-right">{t.ic}</td>
              <td className="tabular px-4 py-4 text-right">
                {formatNumber(t.clicks)}
              </td>
              <td className="px-4 py-4 text-right">
                {arpu(t.revenue, t.sales) !== null ? (
                  <Money v={arpu(t.revenue, t.sales)!} />
                ) : (
                  '—'
                )}
              </td>
              <td className="px-4 py-4 text-right">
                {cpc(t.spend, t.clicks) !== null ? (
                  <Money v={cpc(t.spend, t.clicks)!} />
                ) : (
                  '—'
                )}
              </td>
              <td className="tabular px-4 py-4 text-right">
                {ctr(t.clicks, t.impressions) !== null
                  ? formatPercent(ctr(t.clicks, t.impressions)!)
                  : '—'}
              </td>
              <td className="px-4 py-4 text-right">
                {cpm(t.spend, t.impressions) !== null ? (
                  <Money v={cpm(t.spend, t.impressions)!} />
                ) : (
                  '—'
                )}
              </td>
              <td className="tabular px-4 py-4 text-right">
                {hook(t.video_views_3s, t.impressions) !== null
                  ? formatPercent(hook(t.video_views_3s, t.impressions)!)
                  : 'N/A'}
              </td>
              <td className="tabular px-4 py-4 text-right">
                {holdRate(t.video_p100, t.impressions) !== null
                  ? formatPercent(holdRate(t.video_p100, t.impressions)!)
                  : 'N/A'}
              </td>
              <td className="tabular px-4 py-4 text-right">
                {freq(t.impressions, t.reach) !== null
                  ? formatDecimal(freq(t.impressions, t.reach)!)
                  : '—'}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}
