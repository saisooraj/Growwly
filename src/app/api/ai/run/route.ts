import { NextRequest, NextResponse } from 'next/server'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { askJson } from '@/lib/ai/local/claudeCli'
import { signToolToken } from '@/lib/ai/local/toolToken'
import { DEFAULT_CLAUDE_MODEL, DEFAULT_QUICK_MODEL, isKnownClaudeModel } from '@/lib/ai/local/models'
import { localOwner, parseImage, toolServerUrl } from '@/lib/ai/local/request'
import { DEFAULT_ANALYSIS_EFFORT, EFFORTS, FEATURES, FEATURE_SYSTEM_PROMPT, type Effort } from '@/lib/ai/features/registry'
import { withProfile } from '@/lib/ai/local/prompts'
import { memoryForPrompt, readMemory } from '@/lib/ai/local/memory'
import type { AiFeatureId } from '@/lib/ai/features/types'
import type { FeatureEvent } from '@/lib/ai/local/events'
import { parseProvidedData, provideUserData } from '@/lib/ai/tools/data'

export const dynamic = 'force-dynamic'

const MAX_INPUT_CHARS = 200_000

// Runs one AI feature (insights, receipt reading, search…) on the Claude CLI and returns its JSON.
// `next dev` only, owner only. See lib/ai/features/registry for what each feature asks.
export async function POST(req: NextRequest) {
  if (!LOCAL_AI) return new NextResponse(null, { status: 404 })

  const userId = await localOwner(req)
  if (!userId) return NextResponse.json({ error: 'Not allowed' }, { status: 403 })

  let body: { feature?: unknown; input?: unknown; data?: unknown; model?: unknown; quickModel?: unknown; image?: unknown; effort?: unknown; profile?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const id = String(body.feature) as AiFeatureId
  const def = Object.hasOwn(FEATURES, id) ? FEATURES[id] : null
  if (!def) return NextResponse.json({ error: 'Unknown feature' }, { status: 400 })

  const input = (body.input && typeof body.input === 'object' ? body.input : {}) as Record<string, unknown>
  if (JSON.stringify(input).length > MAX_INPUT_CHARS) return NextResponse.json({ error: 'Input too large' }, { status: 413 })

  let prompt: string
  try {
    prompt = def.prompt(input)
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Invalid input' }, { status: 400 })
  }

  // Cards that read the user's data also get the chat's memory as context (plans, facts, preferences)
  const memory = readMemory(userId)
  const remembered = def.tools ? memoryForPrompt(memory) : ''
  if (remembered) prompt = `[Memory] What the user told the chat earlier:\n${remembered}\n\n${prompt}`

  let tools: { url: string; token: string } | undefined
  if (def.tools) {
    const data = parseProvidedData(body.data)
    if (!data) return NextResponse.json({ error: 'data is required' }, { status: 400 })
    provideUserData(userId, data)
    try {
      tools = { url: await toolServerUrl(req), token: signToolToken(userId) }
    } catch (err) {
      return NextResponse.json({ error: err instanceof Error ? err.message : 'Tool server not found' }, { status: 503 })
    }
  }

  const image = parseImage(body.image)
  if (def.image && !image) return NextResponse.json({ error: 'A photo is required (JPEG, PNG, WebP or GIF, up to 6 MB)' }, { status: 400 })

  const model = def.quick
    ? (isKnownClaudeModel(body.quickModel) ? body.quickModel : DEFAULT_QUICK_MODEL)
    : (isKnownClaudeModel(body.model) ? body.model : DEFAULT_CLAUDE_MODEL)
  // Main-model analysis gets more thinking time; quick jobs and Haiku keep the CLI default
  const effort = def.quick || model.includes('haiku') ? undefined
    : EFFORTS.includes(body.effort as Effort) ? (body.effort as Effort) : def.effort ?? DEFAULT_ANALYSIS_EFFORT

  const abort = new AbortController()
  req.signal.addEventListener('abort', () => abort.abort(), { once: true })

  // Streamed as server-sent events: progress steps while Claude works, then the result
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (ev: FeatureEvent) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`))
      try {
        const out = await askJson({
          prompt,
          systemPrompt: withProfile(FEATURE_SYSTEM_PROMPT, memory.about || body.profile),
          model,
          schema: def.schema,
          tools,
          image: def.image ? image ?? undefined : undefined,
          onStep: text => send({ type: 'step', text }),
          effort,
          signal: abort.signal,
        })
        send({ type: 'done', ...out })
      } catch (err) {
        console.error(`[ai/run] ${id}:`, err)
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
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' },
  })
}
