import { cn } from '@/lib/utils'

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn('animate-pulse rounded-md bg-muted/40', className)}
    />
  )
}

export function CardSkeleton() {
  return (
    <div className="rounded-xl border border-border bg-card/60 p-5">
      <Skeleton className="mb-2 h-3 w-20" />
      <Skeleton className="h-8 w-32" />
    </div>
  )
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="rounded-xl border border-border bg-card/60 p-5">
      <Skeleton className="mb-4 h-4 w-48" />
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    </div>
  )
}

export function PageSkeleton({
  title,
  cards = 4,
  table = true,
}: {
  title: string
  cards?: number
  table?: boolean
}) {
  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <Skeleton className="mt-2 h-4 w-64" />
      </div>
      <div className={cn('grid gap-4', cards <= 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4')}>
        {Array.from({ length: cards }).map((_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
      {table && <TableSkeleton rows={6} />}
    </>
  )
}
