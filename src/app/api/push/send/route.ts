import { NextRequest, NextResponse } from 'next/server'
import webpush from 'web-push'
import { adminDb } from '@/lib/firebaseAdmin'
import { catReminder } from '@/lib/catReminder'

/** Something dated today is already in, so there's nothing to remind about */
async function loggedToday(userId: string, today: string, noSpendDays: string[] = []): Promise<boolean> {
  if (noSpendDays.includes(today)) return true
  try {
    const snap = await adminDb.collection('transactions')
      .where('userId', '==', userId).where('date', '==', today).limit(1).get()
    return !snap.empty
  } catch {
    return false   // can't tell: better one reminder too many than none
  }
}

// Called by two Vercel Crons: 03:00 UTC (8:30 AM IST) and 14:00 UTC (7:30 PM IST).
// Sends only to users whose pushReminderHour (IST) maps to the current UTC hour.
// Skips anyone who has already logged today, or marked today as no-spend.
// Vercel sends: Authorization: Bearer <CRON_SECRET>
export async function GET(req: NextRequest) {
  // Without a configured secret, "Bearer undefined" would match — refuse instead
  const auth = req.headers.get('authorization')
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { VAPID_EMAIL, NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = process.env
  if (!VAPID_EMAIL || !NEXT_PUBLIC_VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    return NextResponse.json({ error: 'Push keys not configured' }, { status: 500 })
  }
  webpush.setVapidDetails(VAPID_EMAIL, NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)

  const currentUtcHour = new Date().getUTCHours()
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

  // Admin SDK: the browser SDK has no signed-in user here, so the rules blocked this read
  const subSnaps = await adminDb.collection('pushSubscriptions').get()
  const results = { sent: 0, skipped: 0, errors: 0 }

  await Promise.all(
    subSnaps.docs.map(async (subDoc) => {
      const { userId, subscription } = subDoc.data()

      const settingsSnap = await adminDb.collection('userSettings').doc(userId).get()
      const userSettings = settingsSnap.data()
      if (!userSettings) { results.skipped++; return }
      if (!userSettings.pushReminderEnabled) { results.skipped++; return }

      // Default to 19 IST (7:30 PM IST = 14:00 UTC) if not set
      const istHour = userSettings.pushReminderHour ?? 19
      const expectedUtcHour = (istHour - 5 + 24) % 24
      if (currentUtcHour !== expectedUtcHour) { results.skipped++; return }
      if (await loggedToday(userId, today, userSettings.noSpendDays)) { results.skipped++; return }
      const cat = userSettings.accentColor === 'cat'

      try {
        await webpush.sendNotification(
          subscription,
          JSON.stringify({
            title: 'Growwly',
            body: cat ? catReminder(today, istHour < 12) : "Don't forget to log today's transactions!",
            icon: cat ? '/cats/icon.png' : '/icon.svg',
            url: '/transactions',
          })
        )
        results.sent++
      } catch (err: unknown) {
        // 404 / 410: the browser dropped the subscription, so stop sending to it
        const code = (err as { statusCode?: number }).statusCode
        if (code === 404 || code === 410) {
          await subDoc.ref.delete()
        }
        results.errors++
      }
    })
  )

  return NextResponse.json(results)
}
