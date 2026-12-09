// Tailwind CSS v4 via PostCSS. Funciona tanto no `next dev` (Turbopack) quanto
// no `next build --webpack` (usado pelo deploy na Cloudflare via OpenNext).
const config = {
  plugins: {
    '@tailwindcss/postcss': {},
  },
}

export default config
