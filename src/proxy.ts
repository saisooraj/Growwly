// Must stay in src/, beside app/. In the project root Next.js ignores it without a word, which is
// how the admin PIN went unchecked until December 2026.
import { NextRequest, NextResponse } from 'next/server'
import { SESSION_COOKIE, verifySession } from '@/lib/adminSession'

// Routes that are allowed without a valid admin session
const PUBLIC_ADMIN_PATHS = new Set(['/admin/login'])
const PUBLIC_API_PATHS = new Set(['/api/admin/session'])

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl

  const isAdminPage = pathname.startsWith('/admin')
  const isAdminApi = pathname.startsWith('/api/admin')

  if (!isAdminPage && !isAdminApi) return NextResponse.next()

  // Allow the login page and session-creation endpoint through
  if (PUBLIC_ADMIN_PATHS.has(pathname) || PUBLIC_API_PATHS.has(pathname)) {
    return NextResponse.next()
  }

  const sessionCookie = req.cookies.get(SESSION_COOKIE)?.value ?? ''
  const session = sessionCookie ? await verifySession(sessionCookie) : null

  // Only signed for the admin account (see /api/admin/session). Every admin API route checks
  // this again along with the caller's own sign-in (verifyAdminRequest), so neither is enough alone.
  if (!session) {
    if (isAdminApi) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        {
          status: 401,
          headers: {
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        }
      )
    }
    const loginUrl = new URL('/admin/login', req.url)
    if (pathname !== '/admin') loginUrl.searchParams.set('next', pathname)
    return NextResponse.redirect(loginUrl)
  }

  const res = NextResponse.next()
  res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate')
  return res
}

export const config = {
  matcher: ['/admin/:path*', '/api/admin/:path*'],
}
