'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import {
  Plus,
  Pencil,
  Trash2,
  LoaderCircle,
  Check,
  X,
  Package,
  ChevronUp,
  ChevronDown,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  createOffer,
  renameOffer,
  setOfferSlug,
  reorderOffers,
  deleteOffer,
} from '@/app/dashboard/configuracoes/actions'

export type OfferRow = { id: string; name: string; slug: string }

export function OffersManager({
  offers,
  currentOfferId,
}: {
  offers: OfferRow[]
  currentOfferId: string | null
}) {
  const router = useRouter()
  const [pending, startTransition] = React.useTransition()
  // Ordem local (otimista): reflete a reordenação na hora, antes do refresh.
  const [list, setList] = React.useState(offers)
  React.useEffect(() => setList(offers), [offers])
  const [newName, setNewName] = React.useState('')
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [editName, setEditName] = React.useState('')
  const [editSlug, setEditSlug] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)

  function create(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const fd = new FormData()
    fd.set('name', newName)
    startTransition(async () => {
      try {
        await createOffer(fd)
        setNewName('')
        router.refresh()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao criar')
      }
    })
  }

  function saveEdit(id: string, originalSlug: string) {
    setError(null)
    startTransition(async () => {
      try {
        await renameOffer(id, editName)
        // Só mexe no slug se o usuário realmente mudou.
        if (editSlug.trim() && editSlug.trim() !== originalSlug) {
          await setOfferSlug(id, editSlug)
        }
        setEditingId(null)
        router.refresh()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao salvar')
      }
    })
  }

  function move(index: number, dir: 'up' | 'down') {
    const j = dir === 'up' ? index - 1 : index + 1
    if (j < 0 || j >= list.length) return
    const next = [...list]
    ;[next[index], next[j]] = [next[j], next[index]]
    setList(next) // otimista
    setError(null)
    startTransition(async () => {
      try {
        await reorderOffers(next.map((o) => o.id))
        router.refresh()
      } catch (err) {
        setList(offers) // desfaz em caso de erro
        setError(err instanceof Error ? err.message : 'Erro ao reordenar')
      }
    })
  }

  function remove(id: string) {
    if (!confirm('Apagar esta oferta?')) return
    setError(null)
    startTransition(async () => {
      try {
        await deleteOffer(id)
        router.refresh()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao apagar')
      }
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Cada oferta é uma dashboard com seus próprios dados, pixels, GA4, contas
        de anúncio, token de webhook e snippet. Troque a oferta ativa no menu
        lateral.
      </p>

      <form onSubmit={create} className="flex items-end gap-2">
        <Input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Nome da nova oferta (ex.: Picolé)"
          className="max-w-xs"
        />
        <Button type="submit" disabled={pending || !newName.trim()}>
          {pending ? <LoaderCircle className="animate-spin" /> : <Plus />}
          Criar
        </Button>
      </form>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex flex-col gap-2">
        {list.map((o, index) => {
          const active = o.id === currentOfferId
          return (
            <div
              key={o.id}
              className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card/40 p-3"
            >
              {editingId !== o.id && (
                <div className="flex shrink-0 flex-col">
                  <button
                    type="button"
                    title="Mover para cima"
                    disabled={pending || index === 0}
                    onClick={() => move(index, 'up')}
                    className="text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30"
                  >
                    <ChevronUp className="size-4" />
                  </button>
                  <button
                    type="button"
                    title="Mover para baixo"
                    disabled={pending || index === list.length - 1}
                    onClick={() => move(index, 'down')}
                    className="text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30"
                  >
                    <ChevronDown className="size-4" />
                  </button>
                </div>
              )}
              <Package className="size-4 shrink-0 text-muted-foreground" />
              {editingId === o.id ? (
                <div className="flex w-full flex-col gap-2">
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-muted-foreground">
                        Nome
                      </label>
                      <Input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="h-9 max-w-xs"
                        autoFocus
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-muted-foreground">
                        Slug (chave do snippet)
                      </label>
                      <Input
                        value={editSlug}
                        onChange={(e) => setEditSlug(e.target.value)}
                        className="h-9 max-w-xs font-mono text-xs"
                        placeholder="ex.: picolezao-grosso"
                      />
                    </div>
                    <Button
                      size="sm"
                      onClick={() => saveEdit(o.id, o.slug)}
                      disabled={pending}
                    >
                      {pending ? (
                        <LoaderCircle className="animate-spin" />
                      ) : (
                        <Check />
                      )}{' '}
                      Salvar
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditingId(null)}
                    >
                      <X />
                    </Button>
                  </div>
                  {editSlug.trim() !== o.slug && (
                    <p className="text-[11px] text-amber">
                      ⚠ Ao mudar o slug, atualize o snippet nas páginas de venda
                      desta oferta para{' '}
                      <span className="font-mono">
                        data-offer=&quot;{editSlug.trim() || 'novo-slug'}&quot;
                      </span>
                      . Páginas que continuarem com o slug antigo deixam de
                      atribuir vendas.
                    </p>
                  )}
                </div>
              ) : (
                <>
                  <div className="min-w-0 flex-1 overflow-hidden">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-medium">{o.name}</span>
                      {active && (
                        <span className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 text-[11px] text-primary">
                          ativa
                        </span>
                      )}
                    </div>
                    <span className="block truncate font-mono text-xs text-muted-foreground">
                      {o.slug}
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="shrink-0"
                    title="Editar nome e slug"
                    onClick={() => {
                      setEditingId(o.id)
                      setEditName(o.name)
                      setEditSlug(o.slug)
                      setError(null)
                    }}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="shrink-0"
                    title="Apagar"
                    onClick={() => remove(o.id)}
                  >
                    <Trash2 className="text-destructive" />
                  </Button>
                </>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
