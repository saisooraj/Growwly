import { NextRequest, NextResponse } from 'next/server'
import { adminDb } from '@/lib/firebaseAdmin'
import { requireUser, MINUTE } from '@/lib/apiAuth'

// Saves / removes the signed-in user's push subscription (doc id = uid).
// Runs with the Admin SDK: the browser SDK on the server has no signed-in user, so
// Firestore rules rejected every write and reminders never reached anyone.
// The uid always comes from the verified token, never from the request body.

function isValidSubscription(sub: unknown): sub is { endpoint: string; keys: { p256dh: string; auth: string } } {
  if (!sub || typeof sub !== 'object') return false
  const s = sub as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
  return typeof s.endpoint === 'string'
    && s.endpoint.startsWith('https://')
    && s.endpoint.length <= 1000
    && typeof s.keys?.p256dh === 'string' && s.keys.p256dh.length <= 200
    && typeof s.keys?.auth === 'string' && s.keys.auth.length <= 100
}

export async function POST(req: NextRequest) {
  const guard = await requireUser(req, 'push-subscribe', [{ max: 10, windowMs: MINUTE }])
  if ('response' in guard) return guard.response

  try {
    const { subscription } = await req.json() as { subscription?: unknown }
    if (!isValidSubscription(subscription)) {
      return NextResponse.json({ error: 'Invalid subscription' }, { status: 400 })
    }
    await adminDb.collection('pushSubscriptions').doc(guard.uid).set({
      userId: guard.uid,
      subscription: {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
      },
      updatedAt: new Date().toISOString(),
    })
    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('push/subscribe error:', err)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  const guard = await requireUser(req, 'push-subscribe', [{ max: 10, windowMs: MINUTE }])
  if ('response' in guard) return guard.response

  try {
    await adminDb.collection('pushSubscriptions').doc(guard.uid).delete()
    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('push/unsubscribe error:', err)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}
