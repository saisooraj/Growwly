import type { ChatEvent } from './events'
import type { UserData } from '../tools/data'

interface LocalChatRequest {
  idToken: string
  message: string
  sessionId: string | null
  model: string
  note: string | null
  context?: string | null  // an AI card's content, for questions asked from that card
  data: UserData          // the app's own copy, so the tools never read Firestore
  image?: { mediaType: string; base64: string }
  profile?: string        // the owner's "About you" note
  onEvent: (ev: ChatEvent) => void
}

/** Sends one message to /api/ai/chat and calls onEvent for each streamed event until the reply ends. */
export async function streamLocalChat(req: LocalChatRequest): Promise<void> {
  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${req.idToken}` },
    body: JSON.stringify({ message: req.message, sessionId: req.sessionId, model: req.model, note: req.note, context: req.context, data: req.data, image: req.image, profile: req.profile }),
  })
  await readEventStream<ChatEvent>(res, req.onEvent)
}

/** Reads a server-sent-events response from the local AI routes, one JSON object per event. */
export async function readEventStream<E>(res: Response, onEvent: (ev: E) => void): Promise<void> {
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => null) as { error?: string } | null
    throw new Error(err?.error ?? `HTTP ${res.status}`)
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += value
    let end: number
    while ((end = buffer.indexOf('\n\n')) >= 0) {
      const frame = buffer.slice(0, end)
      buffer = buffer.slice(end + 2)
      for (const line of frame.split('\n')) {
        if (line.startsWith('data: ')) onEvent(JSON.parse(line.slice(6)) as E)
      }
    }
  }
}
