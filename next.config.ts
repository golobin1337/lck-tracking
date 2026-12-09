import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Painel é todo dinâmico (dados por usuário via RLS); cacheComponents
  // exigiria Suspense em torno de todo acesso a cookies sem ganho real.
  cacheComponents: false,
  // OpenNext/Cloudflare precisa do output standalone (bundle self-contained).
  // Inofensivo pros demais ambientes.
  output: 'standalone',
  // Tailwind v4 agora via PostCSS (postcss.config.mjs), que funciona no dev
  // (Turbopack) e no build com webpack usado no deploy Cloudflare/OpenNext.
};

export default nextConfig;

// OpenNext/Cloudflare: habilita os bindings do Worker no `next dev` local.
// Só roda em desenvolvimento; não afeta o build de produção.
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
initOpenNextCloudflareForDev();
