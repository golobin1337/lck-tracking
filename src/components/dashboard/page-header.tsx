export function PageHeader({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children?: React.ReactNode
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {/* pr no sm+ reserva espaço pro PrizeBadge fixo (canto sup. direito),
          pra que as ações do cabeçalho nunca fiquem escondidas atrás dele. */}
      {children && (
        <div className="flex items-center gap-2 sm:pr-[15.5rem]">{children}</div>
      )}
    </div>
  )
}
