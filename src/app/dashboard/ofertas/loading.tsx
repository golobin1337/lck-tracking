import { PageSkeleton } from '@/components/dashboard/skeleton'

export default function Loading() {
  return <PageSkeleton title="Ofertas" cards={3} table={false} />
}
