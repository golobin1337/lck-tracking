import {
  LayoutDashboard,
  Activity,
  DollarSign,
  Target,
  Package,
  Clapperboard,
  Settings,
  type LucideIcon,
} from 'lucide-react'

export type NavItem = {
  label: string
  href: string
  icon: LucideIcon
}

export const navItems: NavItem[] = [
  { label: 'Visão geral', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Ofertas', href: '/dashboard/ofertas', icon: Package },
  { label: 'Eventos', href: '/dashboard/eventos', icon: Activity },
  { label: 'Faturamento', href: '/dashboard/faturamento', icon: DollarSign },
  { label: 'Campanhas', href: '/dashboard/campanhas', icon: Target },
  { label: 'Criativos', href: '/dashboard/criativos', icon: Clapperboard },
  { label: 'Configurações', href: '/dashboard/configuracoes', icon: Settings },
]
