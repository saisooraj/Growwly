import { randomUUID } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { deleteChatSessions, streamChat } from '@/lib/ai/local/claudeCli'
import { memoryForPrompt, readMemory } from '@/lib/ai/local/memory'
import { signToolToken } from '@/lib/ai/local/toolToken'
import { DEFAULT_CLAUDE_MODEL, isKnownClaudeModel } from '@/lib/ai/local/models'
import { GROOWTT_SYSTEM_PROMPT, withProfile } from '@/lib/ai/local/prompts'
import { localOwner, parseImage, toolServerUrl } from '@/lib/ai/local/request'
import { parseProvidedData, provideUserData } from '@/lib/ai/tools/data'
import type { ChatEvent } from '@/lib/ai/local/events'

export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_MESSAGE = 4000
const MAX_CONTEXT = 9000   // an AI card's content sent with "Ask about this"

// Groowtt on Claude, for `next dev` only: streams one reply as server-sent events.
// The CLI keeps the conversation, so the browser sends only the new message and the session id.
export async function POST(req: NextRequest) {
  if (!LOCAL_AI) return new NextResponse(null, { status: 404 })

  const userId = await localOwner(req)
  if (!userId) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })

  let body: { message?: unknown; sessionId?: unknown; model?: unknown; note?: unknown; context?: unknown; data?: unknown; image?: unknown; profile?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const message = typeof body.message === 'string' ? body.message.trim().slice(0, MAX_MESSAGE) : ''
  if (!message) return NextResponse.json({ error: 'message is required' }, { status: 400 })
  const model = isKnownClaudeModel(body.model) ? body.model : DEFAULT_CLAUDE_MODEL
  const resume = typeof body.sessionId === 'string' && UUID_RE.test(body.sessionId)
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : ''
  const context = typeof body.context === 'string' ? body.context.trim().slice(0, MAX_CONTEXT) : ''
  const data = parseProvidedData(body.data)
  if (!data) return NextResponse.json({ error: 'data is required' }, { status: 400 })
  const image = parseImage(body.image)
  if (image === null) return NextResponse.json({ error: 'That photo could not be used (JPEG, PNG, WebP or GIF, up to 6 MB)' }, { status: 400 })

  // The tools answer from this copy, so Claude sees exactly what the app shows
  provideUserData(userId, data)

  // A new conversation starts with what Groowtt remembers; a resumed one already has it
  const memory = readMemory(userId)
  const remembered = memoryForPrompt(memory)
  const promptFor = (fresh: boolean) => [
    fresh && `[Memory] What you remember from earlier conversations (ids in brackets):\n${remembered || 'Nothing yet.'}`,
    context && `[Card] ${context}`,
    note && `[App note] ${note}`,
    message,
  ].filter(Boolean).join('\n\n')
  const abort = new AbortController()
  req.signal.addEventListener('abort', () => abort.abort(), { once: true })

  let tools: string
  try {
    tools = await toolServerUrl(req)
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Tool server not found' }, { status: 503 })
  }

  const run = (sessionId: string, resumeIt: boolean) => streamChat({
    prompt: promptFor(!resumeIt),
    sessionId,
    resume: resumeIt,
    model,
    // "About you" lives in the memory file; a note only in this browser still counts until it moves
    systemPrompt: withProfile(GROOWTT_SYSTEM_PROMPT, memory.about || body.profile),
    toolServerUrl: tools,
    toolToken: signToolToken(userId),
    image,
    // Money answers have to be right the first time: give Claude room to look everything up and check it
    effort: 'high',
    signal: abort.signal,
  })

  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (ev: ChatEvent) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`))
      try {
        let sessionId = resume ? (body.sessionId as string) : randomUUID()
        let started = false
        for await (const ev of run(sessionId, resume)) {
          // The CLI's saved session can disappear (temp folder cleaned): carry on in a new one
          if (!started && ev.type === 'error' && resume && /no conversation found/i.test(ev.message)) {
            sessionId = randomUUID()
            send({ type: 'session', sessionId })
            for await (const retry of run(sessionId, false)) send(retry)
            return
          }
          if (!started) send({ type: 'session', sessionId })
          started = true
          send(ev)
        }
      } catch (err) {
        send({ type: 'error', message: err instanceof Error ? err.message : 'Claude failed' })
      } finally {
        controller.close()
      }
    },
    cancel() {
      abort.abort()
    },
  })

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  })
}

// Clearing a chat or starting a new topic: delete what the CLI saved for those sessions on this laptop
export async function DELETE(req: NextRequest) {
  if (!LOCAL_AI) return new NextResponse(null, { status: 404 })
  const userId = await localOwner(req)
  if (!userId) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })
  const body = await req.json().catch(() => null) as { sessionIds?: unknown } | null
  const ids = Array.isArray(body?.sessionIds)
    ? body.sessionIds.filter((s): s is string => typeof s === 'string' && UUID_RE.test(s)).slice(0, 20)
    : []
  return NextResponse.json({ removed: deleteChatSessions(ids) })
}
