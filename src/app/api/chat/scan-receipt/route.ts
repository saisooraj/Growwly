import { NextRequest, NextResponse } from 'next/server'
import { requireUser, MINUTE, DAY } from '@/lib/apiAuth'
import { BillReadError, readBill } from '@/lib/ocr/readBill'

// Trying several free models can take a while (readBill gives up after 40 s)
export const maxDuration = 45

const MAX_UPLOAD_SIZE = 4_000_000

const STATUS = { busy: 503, unreadable: 422, 'not-configured': 500 } as const

export async function POST(req: NextRequest) {
  // Signed-in users only. The free tiers are shared by the whole app (about 100 scans a day on
  // Groq and 50 on OpenRouter), so one person can't use them all up.
  const guard = await requireUser(req, 'scan-receipt', [
    { max: 5, windowMs: MINUTE },
    { max: 20, windowMs: DAY },
  ])
  if ('response' in guard) return guard.response

  try {
    const formData = await req.formData()
    const file = formData.get('image')
    if (!(file instanceof File) || !file.type.startsWith('image/') || file.size > MAX_UPLOAD_SIZE) {
      return NextResponse.json({ error: 'Invalid image' }, { status: 400 })
    }
    const buffer = Buffer.from(await file.arrayBuffer())
    return NextResponse.json(await readBill(`data:${file.type};base64,${buffer.toString('base64')}`))
  } catch (err) {
    if (err instanceof BillReadError) {
      if (err.reason !== 'unreadable') console.error(`[scan-receipt] ${err.message}`)
      return NextResponse.json({ error: err.message, reason: err.reason }, { status: STATUS[err.reason] })
    }
    console.error('[scan-receipt] Scan failed:', err)
    return NextResponse.json({ error: 'Scan failed' }, { status: 500 })
  }
}
