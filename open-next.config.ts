import { defineCloudflareConfig } from '@opennextjs/cloudflare'

// Configuração do adaptador OpenNext para Cloudflare Workers.
// Caches ficam em memória (por isolate) por enquanto — mesmo comportamento que
// tínhamos na Vercel. Se precisar de cache compartilhado depois, dá pra plugar
// R2/KV aqui (incrementalCache / tagCache).
export default defineCloudflareConfig({})
