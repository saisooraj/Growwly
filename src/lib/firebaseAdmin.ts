import type { NextRequest } from 'next/server'
import { SESSION_COOKIE, verifySession } from './adminSession'
import { initializeApp, getApps, cert, type App } from 'firebase-admin/app'
import { getAuth, type Auth, type DecodedIdToken } from 'firebase-admin/auth'
import { getFirestore, FieldValue, type Firestore } from 'firebase-admin/firestore'

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL

// Handle both formats that appear on Vercel:
//   - literal \n characters (from .env.local copy-paste)
//   - actual newlines (if Vercel interpreted them)
// Also strip surrounding quotes if pasted incorrectly
const privateKey = (process.env.FIREBASE_ADMIN_PRIVATE_KEY ?? '')
  .replace(/^["']|["']$/g, '')
  .replace(/\\n/g, '\n')

let _auth: Auth | null = null
let _db: Firestore | null = null
let _initError: string | null = null

function initApp(): App {
  if (getApps().length > 0) return getApps()[0]!

  if (!projectId) throw new Error('FIREBASE_ADMIN_PROJECT_ID not configured')
  if (!clientEmail) throw new Error('FIREBASE_ADMIN_CLIENT_EMAIL not configured')
  if (!privateKey || !privateKey.includes('BEGIN')) throw new Error('FIREBASE_ADMIN_PRIVATE_KEY not configured or malformed')

  return initializeApp({
    credential: cert({ projectId, clientEmail, privateKey }),
  })
}

// Lazy init — errors are caught here so module load never crashes.
// Every API route will get a proper JSON error instead of HTML 500.
try {
  const app = initApp()
  _auth = getAuth(app)
  _db = getFirestore(app)
} catch (e) {
  _initError = e instanceof Error ? e.message : 'Firebase Admin init failed'
  console.error('[firebaseAdmin] Init error:', _initError)
}

function requireAuth(): Auth {
  if (!_auth) throw new Error(`Firebase Admin not ready: ${_initError}`)
  return _auth
}

function requireDb(): Firestore {
  if (!_db) throw new Error(`Firebase Admin not ready: ${_initError}`)
  return _db
}

// Proxy so callers keep the same import syntax (adminAuth.xyz, adminDb.xyz)
// but errors surface as JSON instead of crashing the module.
export const adminAuth = new Proxy({} as Auth, {
  get(_, prop: string) {
    const auth = requireAuth()
    const val = auth[prop as keyof Auth]
    return typeof val === 'function' ? (val as Function).bind(auth) : val
  },
})

export const adminDb = new Proxy({} as Firestore, {
  get(_, prop: string) {
    const db = requireDb()
    const val = db[prop as keyof Firestore]
    return typeof val === 'function' ? (val as Function).bind(db) : val
  },
})

export { FieldValue }

// Who is the admin: the account whose sign-in carries the `admin` role, given once with
// scripts/set-admin.mjs. Only the server's key can grant it. It used to be an email match, but an
// email on a sign-in isn't proof of owning it: password sign-up takes any address, unverified.
export async function verifyAdminToken(authHeader: string | null): Promise<string> {
  // checkRevoked: signing out everywhere or disabling the account ends admin access at once,
  // instead of when the token runs out up to an hour later
  const decoded = await verifyToken(authHeader, true)
  if (decoded.admin !== true) throw new Error('Forbidden')
  return decoded.uid
}

/** For /api/admin/*: the admin's sign-in AND the session their PIN opened, for the same account. */
export async function verifyAdminRequest(req: NextRequest): Promise<string> {
  const uid = await verifyAdminToken(req.headers.get('Authorization'))
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value ?? '')
  if (session?.uid !== uid) throw new Error('Unauthorized')
  return uid
}

// Any signed-in user — used by endpoints that serve the regular app.
export async function verifyUserToken(authHeader: string | null): Promise<string> {
  return (await verifyToken(authHeader)).uid
}

async function verifyToken(authHeader: string | null, checkRevoked = false): Promise<DecodedIdToken> {
  if (!authHeader?.startsWith('Bearer ')) throw new Error('Unauthorized')
  const auth = requireAuth()
  try {
    return await auth.verifyIdToken(authHeader.slice(7), checkRevoked)
  } catch (err) {
    // Expired, forged or revoked: one plain answer. Callers used to pass Firebase's own wording on.
    const code = (err as { code?: string }).code ?? ''
    if (!/^auth\/(argument-error|id-token|invalid-|user-)/.test(code)) console.error('[auth] token check failed:', code || err)
    throw new Error('Unauthorized')
  }
}
