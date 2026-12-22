import { NextRequest, NextResponse } from 'next/server'
import { GroqProvider } from '@/lib/ai/groqProvider'
import { FAST_GROQ_MODEL } from '@/lib/ai/chatbotConfig'
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '@/lib/utils'
import { requireUser, MINUTE, DAY } from '@/lib/apiAuth'

export async function POST(req: NextRequest) {
  // Signed-in users only. It fires while typing (debounced), so the limits are generous.
  const guard = await requireUser(req, 'categorize', [
    { max: 60, windowMs: MINUTE },
    { max: 1000, windowMs: DAY },
  ])
  if ('response' in guard) return guard.response

  try {
    const body = await req.json() as { notes?: unknown; type?: unknown }
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : ''
    const type = body.type
    if (!notes) return NextResponse.json({ category: null })

    const key = process.env.GROQ_API_KEY
    if (!key) return NextResponse.json({ category: null })

    const categories = type === 'income'
      ? INCOME_CATEGORIES.join(', ')
      : EXPENSE_CATEGORIES.join(', ')

    const provider = new GroqProvider(key, FAST_GROQ_MODEL)
    const result = await provider.chat([
      {
        role: 'system',
        content: `You are a financial transaction categorizer. Given a transaction description, return the SINGLE most appropriate category from this list: ${categories}. Respond with ONLY the exact category name, nothing else.`,
      },
      {
        role: 'user',
        content: `Transaction description: "${notes}"`,
      },
    ])

    const suggested = result.content?.trim()
    const all = [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES]
    const matched = all.find(c => c.toLowerCase() === suggested?.toLowerCase())

    return NextResponse.json({ category: matched ?? null })
  } catch {
    return NextResponse.json({ category: null })
  }
}
