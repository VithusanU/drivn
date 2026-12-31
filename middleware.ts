import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// Routes called by machines with no signed-in user. Each one checks its own
// credential: the cron routes check CRON_SECRET, and the calendar feed checks
// the signed token in its URL (/api/calendar/token checks the session itself),
// Money's Apple Pay capture checks the key the iPhone Shortcut sends, and the
// hub summary for JARVIS checks DRIVN_HUB_KEY.
// Without this, Vercel Cron and calendar apps were redirected to /login.
const machineRoutes = ['/api/cron/', '/api/calendar/', '/api/money/capture', '/api/hub/']

export async function middleware(request: NextRequest) {
  if (machineRoutes.some((route) => request.nextUrl.pathname.startsWith(route))) {
    return NextResponse.next()
  }

  let response = NextResponse.next({
    request: { headers: request.headers },
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value
        },
        set(name: string, value: string, options: CookieOptions) {
          request.cookies.set({ name, value, ...options })
          response = NextResponse.next({ request: { headers: request.headers } })
          response.cookies.set({ name, value, ...options })
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({ name, value: '', ...options })
          response = NextResponse.next({ request: { headers: request.headers } })
          response.cookies.set({ name, value: '', ...options })
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl

  // Public routes — accessible without auth
  const publicRoutes = ['/login', '/auth/callback', '/privacy', '/terms']
  const isPublicRoute = publicRoutes.some((route) => pathname.startsWith(route))

  // Redirect unauthenticated users to login
  if (!user && !isPublicRoute) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  // Redirect authenticated users away from login
  if (user && pathname === '/login') {
    return NextResponse.redirect(new URL('/', request.url))
  }

  return response
}

export const config = {
  // PWA assets (service worker, web app manifest, Workbox runtime chunks) MUST
  // be excluded from the auth check: they're fetched by the browser's service
  // worker / push machinery, often without session cookies, and the auth
  // middleware was redirecting them to /login — which serves an HTML page
  // with the wrong MIME type, causing the browser to silently refuse to
  // register/update the service worker (so push events never reached it).
  matcher: ['/((?!_next/static|_next/image|favicon.ico|sw\\.js|workbox-.*\\.js|manifest\\.(?:json|webmanifest)|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
