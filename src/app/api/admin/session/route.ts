import { NextRequest, NextResponse } from 'next/server'
import { createHash, timingSafeEqual } from 'crypto'
import type { DecodedIdToken } from 'firebase-admin/auth'
import { adminAuth, adminDb } from '@/lib/firebaseAdmin'
import { signSession, SESSION_COOKIE, SESSION_MAX_AGE } from '@/lib/adminSession'
import { rateLimit, getIp } from '@/lib/rateLimit'

function cookieHeader(value: string, maxAge: number): string {
  return [
    `${SESSION_COOKIE}=${value}`,
    `Max-Age=${maxAge}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    process.env.NODE_ENV === 'production' ? 'Secure' : '',
  ].filter(Boolean).join('; ')
}

const digest = (s: string) => createHash('sha256').update(s).digest()

// POST /api/admin/session — verify Firebase token + PIN, issue session cookie
export async function POST(req: NextRequest) {
  const tooMany = () => NextResponse.json({ error: 'Too many attempts. Try again in 15 minutes.' }, { status: 429 })
  // 5 attempts per address per 15 minutes
  if ((await rateLimit(`admin:session:${getIp(req)}`, 5, 15 * 60_000, { strict: true })).limited) return tooMany()

  try {
    const { idToken, pin } = await req.json() as { idToken?: unknown; pin?: unknown }
    if (typeof idToken !== 'string' || typeof pin !== 'string' || !idToken || !pin) {
      return NextResponse.json({ error: 'Missing credentials' }, { status: 400 })
    }

    // 1. Verify the sign-in, and that it hasn't been revoked
    let decoded: DecodedIdToken
    try {
      decoded = await adminAuth.verifyIdToken(idToken, true)
    } catch {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 })
    }

    // 2. Must carry the admin role (scripts/set-admin.mjs)
    if (decoded.admin !== true) {
      await audit('admin_login_rejected', `Not an admin account: ${decoded.email ?? decoded.uid}`)
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    // 3. PIN. Also limited per account, so switching address doesn't buy more guesses
    if ((await rateLimit(`admin:pin:${decoded.uid}`, 5, 15 * 60_000, { strict: true })).limited) return tooMany()
    const expectedPin = process.env.ADMIN_PIN ?? ''
    // Digests are the same length whatever was typed, so the comparison takes the same time
    if (!expectedPin || !timingSafeEqual(digest(pin), digest(expectedPin))) {
      await audit('admin_login_failed', `Wrong PIN (${decoded.email ?? decoded.uid})`)
      return NextResponse.json({ error: 'Invalid PIN' }, { status: 403 })
    }

    // 4. Issue signed session cookie
    const sessionToken = await signSession(decoded.uid)
    await audit('admin_login', 'Successful login')

    const res = NextResponse.json({ ok: true })
    res.headers.set('Set-Cookie', cookieHeader(sessionToken, SESSION_MAX_AGE))
    return res
  } catch {
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}

// DELETE /api/admin/session — revoke session cookie
export async function DELETE() {
  const res = NextResponse.json({ ok: true })
  res.headers.set('Set-Cookie', cookieHeader('', 0))
  return res
}

async function audit(action: string, details: string) {
  await adminDb.collection('admin_audit_log').add({
    action,
    details,
    performedAt: new Date().toISOString(),
  }).catch(() => {})
}
