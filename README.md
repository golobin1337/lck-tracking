This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy (Cloudflare Workers)

Este projeto roda na **Cloudflare Workers** via [OpenNext](https://opennext.js.org/cloudflare).

- Build local do Worker: `npm run cf-build`
- Preview local (workerd): `npm run preview`
- Deploy manual: `npm run deploy`

O deploy de produção é automático: o **Cloudflare Workers Builds** está conectado
ao GitHub (branch `main`), rodando `npm run cf-build` e `npx wrangler deploy`.
Config em `open-next.config.ts` e `wrangler.jsonc`. Variáveis `NEXT_PUBLIC_*` ficam
nas **variáveis de build**; secrets (`SUPABASE_SERVICE_ROLE_KEY`, `ENCRYPTION_KEY`)
nos **secrets de runtime** do Worker. Ver `CLAUDE.md` para detalhes.
