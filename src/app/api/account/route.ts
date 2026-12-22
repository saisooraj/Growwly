import { NextRequest, NextResponse } from 'next/server'
import { adminDb } from '@/lib/firebaseAdmin'
import { requireUser, MINUTE } from '@/lib/apiAuth'
import { TOKEN_COLLECTION } from '@/lib/iosToken'
import { CONNECTOR_COLLECTION } from '@/lib/ai/connector/token'

export const dynamic = 'force-dynamic'

// Part of "Delete account": removes the user's data that only the Admin SDK can reach.
// Without this, a deleted user's iPhone shortcut or Claude connector token kept working,
// still able to add transactions under the old uid. The browser deletes the rest
// (deleteAllUserData in lib/firestore.ts), then deletes the Firebase Auth account.
const ADMIN_ONLY_USER_COLLECTIONS = [
  TOKEN_COLLECTION,      // iPhone quick-add tokens
  CONNECTOR_COLLECTION,  // Claude phone connector tokens
  'pendingActions',      // connector previews waiting for confirmation
  'feedback',            // support messages (hold the user's email and name)
  'announcement_events', // tour / nudge analytics
]

export async function DELETE(req: NextRequest) {
  const guard = await requireUser(req, 'account-delete', [{ max: 3, windowMs: MINUTE }])
  if ('response' in guard) return guard.response

  try {
    let deleted = 0
    for (const col of ADMIN_ONLY_USER_COLLECTIONS) {
      // Loop in pages so a large collection never exceeds the 500-writes-per-batch limit
      for (;;) {
        const snap = await adminDb.collection(col).where('userId', '==', guard.uid).limit(400).get()
        if (snap.empty) break
        const batch = adminDb.batch()
        snap.docs.forEach(d => batch.delete(d.ref))
        await batch.commit()
        deleted += snap.size
        if (snap.size < 400) break
      }
    }
    return NextResponse.json({ ok: true, deleted }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[account] delete failed:', err)
    return NextResponse.json({ error: 'Could not delete account data' }, { status: 500 })
  }
}
