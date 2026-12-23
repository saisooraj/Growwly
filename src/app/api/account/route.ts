import { NextRequest, NextResponse } from 'next/server'
import { adminAuth, adminDb } from '@/lib/firebaseAdmin'
import { requireUser, MINUTE } from '@/lib/apiAuth'
import { TOKEN_COLLECTION } from '@/lib/iosToken'
import { CONNECTOR_COLLECTION } from '@/lib/ai/connector/token'

export const dynamic = 'force-dynamic'

// Part of "Delete account": removes the user's data that only the Admin SDK can reach.
// Without this, a deleted user's iPhone shortcut or Claude connector token kept working,
// still able to add transactions under the old uid. The browser then deletes the rest
// (deleteAllUserData in lib/firestore.ts) and calls this again with ?step=login to remove the login.
//
// The login goes through the Admin SDK because the browser's deleteUser refuses unless the user
// signed in within the last few minutes, and by then their data was already gone.
const ADMIN_ONLY_USER_COLLECTIONS = [
  TOKEN_COLLECTION,      // iPhone quick-add tokens
  CONNECTOR_COLLECTION,  // Claude phone connector tokens
  'pendingActions',      // connector previews waiting for confirmation
  'feedback',            // support messages (hold the user's email and name)
  'announcement_events', // tour / nudge analytics
]

async function deleteWhere(col: string, field: string, uid: string): Promise<number> {
  let deleted = 0
  // Loop in pages so a large collection never exceeds the 500-writes-per-batch limit
  for (;;) {
    const snap = await adminDb.collection(col).where(field, '==', uid).limit(400).get()
    if (snap.empty) return deleted
    const batch = adminDb.batch()
    snap.docs.forEach(d => batch.delete(d.ref))
    await batch.commit()
    deleted += snap.size
    if (snap.size < 400) return deleted
  }
}

export async function DELETE(req: NextRequest) {
  const guard = await requireUser(req, 'account-delete', [{ max: 8, windowMs: MINUTE }])
  if ('response' in guard) return guard.response

  try {
    if (req.nextUrl.searchParams.get('step') === 'login') {
      await adminAuth.deleteUser(guard.uid).catch((err: { code?: string }) => {
        // Already gone: an earlier try worked but its answer never arrived
        if (err?.code !== 'auth/user-not-found') throw err
      })
      return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
    }

    let deleted = 0
    for (const col of ADMIN_ONLY_USER_COLLECTIONS) deleted += await deleteWhere(col, 'userId', guard.uid)
    // Replies to this user's feedback, shown only to them
    deleted += await deleteWhere('announcements', 'targetUserId', guard.uid)
    return NextResponse.json({ ok: true, deleted }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    console.error('[account] delete failed:', err)
    return NextResponse.json({ error: 'Could not delete account data' }, { status: 500 })
  }
}
