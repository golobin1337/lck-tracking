import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// Refresh de sessão do Supabase a cada request de rota (não-API).
// Em Next.js 16 isso roda no arquivo proxy.ts (antigo middleware), runtime nodejs.
export async function updateSession(request: NextRequest) {
  const path = request.nextUrl.pathname

  // Requests de PREFETCH do Next (links pré-carregados) NÃO devem disparar o
  // refresh/rotação do token do Supabase. Em paralelo com a navegação real,
  // vários refreshes concorrentes com o mesmo refresh token causam corrida de
  // rotação (o Supabase invalida o token antigo) e deslogam a sessão — bug
  // típico no mobile. Em prefetch só passamos adiante, sem tocar na sessão.
  const isPrefetch =
    request.headers.get('next-router-prefetch') === '1' ||
    request.headers.get('purpose') === 'prefetch' ||
    (request.headers.get('sec-purpose')?.includes('prefetch') ?? false)
  if (isPrefetch) {
    return NextResponse.next({ request })
  }

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // IMPORTANTE: não colocar código entre createServerClient e getUser().
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  // Proteção de rotas do painel (ativada na Fase 2 quando /login existir).
  const isDashboard = path.startsWith('/dashboard')
  const isLogin = path === '/login'

  // Existe algum cookie de sessão do Supabase? (sb-<ref>-auth-token[.0/.1])
  const hasSessionCookie = request.cookies
    .getAll()
    .some((c) => c.name.includes('-auth-token'))

  if (isDashboard && !user) {
    // Só redireciona pro login quando a sessão realmente não existe:
    // - sem cookie de sessão → deslogado de fato; ou
    // - getUser respondeu sem erro e sem usuário → sessão inválida.
    // Se HÁ cookie mas o getUser falhou (timeout/rede no mobile), NÃO desloga:
    // deixa passar e o layout decide — evita logout por blip de rede.
    if (!hasSessionCookie || !error) {
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      return NextResponse.redirect(url)
    }
  }

  if (isLogin && user) {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}
