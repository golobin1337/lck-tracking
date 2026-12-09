'use client'

import * as React from 'react'
import { ChevronRight } from 'lucide-react'
import type { SourceNode } from '@/lib/analytics'
import { formatCurrency, formatNumber, cn } from '@/lib/utils'

const LEVEL_BADGE = ['FONTE', 'CAMPANHA', 'MÍDIA', 'CONTEÚDO']

export function SourcesTree({ nodes }: { nodes: SourceNode[] }) {
  const [expanded, setExpanded] = React.useState<Set<string>>(new Set())

  function toggle(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  if (nodes.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Sem tráfego de outras fontes no período.
      </p>
    )
  }

  function renderRows(list: SourceNode[], depth: number): React.ReactNode[] {
    return list.flatMap((node) => {
      const hasChildren = node.children.length > 0
      const isOpen = expanded.has(node.key)
      const badge = LEVEL_BADGE[Math.min(depth, LEVEL_BADGE.length - 1)]
      const row = (
        <tr
          key={node.key}
          className="border-b border-border/40 last:border-0 hover:bg-secondary/30"
        >
          <td className="px-3 py-2.5">
            <div
              className="flex items-center gap-2"
              style={{ paddingLeft: `${depth * 18}px` }}
            >
              {hasChildren ? (
                <button
                  type="button"
                  onClick={() => toggle(node.key)}
                  className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-secondary"
                  aria-label={isOpen ? 'Recolher' : 'Expandir'}
                >
                  <ChevronRight
                    className={cn(
                      'size-4 transition-transform',
                      isOpen && 'rotate-90'
                    )}
                  />
                </button>
              ) : (
                <span className="size-5 shrink-0" />
              )}
              <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                {badge}
              </span>
              <span className="truncate font-medium" title={node.label}>
                {node.label}
              </span>
            </div>
          </td>
          <td className="tabular px-3 py-2.5 text-right text-muted-foreground">
            {formatNumber(node.pageviews)}
          </td>
          <td className="tabular px-3 py-2.5 text-right text-muted-foreground">
            {formatNumber(node.checkouts)}
          </td>
          <td className="tabular px-3 py-2.5 text-right font-medium">
            {formatNumber(node.vendas)}
          </td>
          <td className="tabular px-3 py-2.5 text-right font-medium text-success">
            {node.faturamento > 0 ? formatCurrency(node.faturamento) : '—'}
          </td>
        </tr>
      )
      const children =
        hasChildren && isOpen ? renderRows(node.children, depth + 1) : []
      return [row, ...children]
    })
  }

  return (
    <div className="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
            <th className="px-3 py-2.5 font-semibold">
              Fonte / Campanha / Mídia / Conteúdo
            </th>
            <th className="px-3 py-2.5 text-right font-semibold">PageViews</th>
            <th className="px-3 py-2.5 text-right font-semibold">Checkouts</th>
            <th className="px-3 py-2.5 text-right font-semibold">Vendas</th>
            <th className="px-3 py-2.5 text-right font-semibold">Faturamento</th>
          </tr>
        </thead>
        <tbody>{renderRows(nodes, 0)}</tbody>
      </table>
    </div>
  )
}
