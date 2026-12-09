// TEMPORÁRIO — diagnóstico de env no runtime do Worker. Remover depois.
// Retorna só se as chaves ESTÃO presentes (nunca os valores).
export const runtime = 'nodejs'

export function GET() {
  const present = (k: string) => {
    const v = process.env[k]
    return typeof v === 'string' && v.length > 0
  }
  return new Response(
    JSON.stringify({
      NEXT_PUBLIC_SUPABASE_URL: present('NEXT_PUBLIC_SUPABASE_URL'),
      NEXT_PUBLIC_SUPABASE_ANON_KEY: present('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
      SUPABASE_SERVICE_ROLE_KEY: present('SUPABASE_SERVICE_ROLE_KEY'),
      ENCRYPTION_KEY: present('ENCRYPTION_KEY'),
      // Amostra de nomes disponíveis (sem valores) p/ depurar.
      sampleKeys: Object.keys(process.env)
        .filter((k) => /SUPABASE|ENCRYPTION|NEXT_PUBLIC/i.test(k))
        .sort(),
    }),
    { headers: { 'content-type': 'application/json' } }
  )
}
