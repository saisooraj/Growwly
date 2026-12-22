import { NextRequest, NextResponse } from 'next/server'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { localOwner } from '@/lib/ai/local/request'
import { readMemory, saveMemoryFromApp } from '@/lib/ai/local/memory'

export const dynamic = 'force-dynamic'

// Groowtt's memory and the "About you" note, for the app to show and edit. `next dev` only,
// owner only; the file lives on this laptop (see lib/ai/local/memory).
export async function GET(req: NextRequest) {
  if (!LOCAL_AI) return new NextResponse(null, { status: 404 })
  const userId = await localOwner(req)
  if (!userId) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  return NextResponse.json(readMemory(userId))
}

export async function PUT(req: NextRequest) {
  if (!LOCAL_AI) return new NextResponse(null, { status: 404 })
  const userId = await localOwner(req)
  if (!userId) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  const body = await req.json().catch(() => null) as { about?: unknown; entries?: unknown } | null
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  try {
    return NextResponse.json(saveMemoryFromApp(userId, body))
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Could not save' }, { status: 500 })
  }
}
