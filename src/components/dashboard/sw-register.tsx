'use client'

import { useEffect } from 'react'

// Registra o service worker do painel (para push). Não faz mais nada:
// o SW não intercepta rede. Só roda no cliente, dentro do dashboard.
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return
    }
    const onLoad = () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Falha ao registrar não afeta o painel em nada.
      })
    }
    if (document.readyState === 'complete') onLoad()
    else window.addEventListener('load', onLoad, { once: true })
    return () => window.removeEventListener('load', onLoad)
  }, [])

  return null
}
