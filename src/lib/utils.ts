import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Formata valores monetários (BRL por padrão).
export function formatCurrency(value: number, currency = 'BRL') {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency,
  }).format(value)
}

// Formata números com separador de milhar pt-BR.
export function formatNumber(value: number) {
  return new Intl.NumberFormat('pt-BR').format(value)
}

// Decimal em pt-BR (vírgula), nº fixo de casas. Ex.: 1.06 → "1,06".
export function formatDecimal(value: number, digits = 2) {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)
}

// Percentual em pt-BR (vírgula). Recebe o valor JÁ em %, ex.: 3.09 → "3,09%".
export function formatPercent(value: number, digits = 2) {
  return `${formatDecimal(value, digits)}%`
}
