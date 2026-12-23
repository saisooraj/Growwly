import { NextRequest, NextResponse } from 'next/server'
import { adminDb, verifyAdminToken } from '@/lib/firebaseAdmin'
import { rateLimit } from '@/lib/rateLimit'
import {
  CONNECTOR_COLLECTION,
  findUserConnectorTokens,
  generateConnectorToken,
  hashConnectorToken,
} from '@/lib/ai/connector/token'

export const dynamic = 'force-dynamic'

// The phone connector is for the app's owner only
async function uidFrom(req: NextRequest): Promise<string | null> {
  try {
    return await verifyAdminToken(req.headers.get('authorization'))
  } catch {
    return null
  }
}

// ── Status: is a connector set up, and when was it made / last used ─────────
export async function GET(req: NextRequest) {
  const uid = await uidFrom(req)
  if (!uid) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const [current] = await findUserConnectorTokens(uid)
    return NextResponse.json(current ? { active: true, createdAt: current.createdAt, lastUsedAt: current.lastUsedAt ?? null } : { active: false })
  } catch (err) {
    console.error('connector/token GET error:', err)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}

// ── Create or rotate. Returns the plaintext token ONCE; older tokens stop working. ──
export async function POST(req: NextRequest) {
  const uid = await uidFrom(req)
  if (!uid) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const rl = await rateLimit(`connector-token:${uid}`, 10, 60 * 60 * 1000)
  if (rl.limited) return NextResponse.json({ error: 'Too many attempts, try again later' }, { status: 429 })

  try {
    const existing = await findUserConnectorTokens(uid)
    const token = generateConnectorToken()
    const createdAt = new Date().toISOString()

    const batch = adminDb.batch()
    for (const t of existing) batch.delete(adminDb.collection(CONNECTOR_COLLECTION).doc(t.tokenHash))
    batch.set(adminDb.collection(CONNECTOR_COLLECTION).doc(hashConnectorToken(token)), { userId: uid, createdAt })
    await batch.commit()

    return NextResponse.json({ token, createdAt })
  } catch (err) {
    console.error('connector/token POST error:', err)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}

// ── Revoke ──────────────────────────────────────────────────────────────────
export async function DELETE(req: NextRequest) {
  const uid = await uidFrom(req)
  if (!uid) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const existing = await findUserConnectorTokens(uid)
    const batch = adminDb.batch()
    for (const t of existing) batch.delete(adminDb.collection(CONNECTOR_COLLECTION).doc(t.tokenHash))
    await batch.commit()
    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('connector/token DELETE error:', err)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}
