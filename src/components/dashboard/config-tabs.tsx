'use client'

import { useState, type ReactNode } from 'react'
import {
  Share2,
  Code2,
  BarChart3,
  Webhook,
  FileCode2,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'

const ICONS: Record<string, LucideIcon> = {
  anuncios: Share2,
  pixel: Code2,
  ga4: BarChart3,
  webhook: Webhook,
  instalacao: FileCode2,
}

export type ConfigTab = { key: string; label: string; content: ReactNode }

export function ConfigTabs({ tabs }: { tabs: ConfigTab[] }) {
  const [active, setActive] = useState(tabs[0]?.key ?? '')

  return (
    <div>
      <div className="mb-5 flex flex-wrap gap-1 border-b border-border">
        {tabs.map((t) => {
          const Icon = ICONS[t.key] ?? Share2
          const on = t.key === active
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActive(t.key)}
              className={cn(
                '-mb-px flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
                on
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              )}
            >
              <Icon className="size-4" />
              {t.label}
            </button>
          )
        })}
      </div>

      {tabs.map((t) => (
        <div key={t.key} className={t.key === active ? 'block' : 'hidden'}>
          {t.content}
        </div>
      ))}
    </div>
  )
}
