// The Claude chat (/ai/chat) kept in this browser, so it survives a reload or a trip to another
// page. Clear removes it. Laptop only, like the rest of the local AI.

import { formatDistanceToNowStrict } from 'date-fns'
import type { ChatMessage, PendingAction } from '@/lib/ai/types'
import type { SessionUsage } from './events'

const savedChatKey = (uid: string) => `growwly-ai-chat-${uid}`
const MAX_SAVED_MESSAGES = 200

export interface SavedChat {
  messages: ChatMessage[]
  pendingAction: PendingAction | null
  sessionId: string | null
  actionNote: string | null
  usage: SessionUsage | null
}

export function readSavedChat(uid: string): SavedChat | null {
  try {
    const raw = localStorage.getItem(savedChatKey(uid))
    const saved = raw ? JSON.parse(raw) as SavedChat : null
    return saved && Array.isArray(saved.messages) && saved.messages.length ? saved : null
  } catch { return null }
}

export function writeSavedChat(uid: string, chat: SavedChat) {
  // Photos are left out: one can be megabytes, and the browser's storage is small
  const messages = chat.messages.slice(-MAX_SAVED_MESSAGES).map(({ imageUrl, ...m }) =>
    imageUrl && m.role === 'user' ? { ...m, content: m.content ? `📷 ${m.content}` : '📷 Photo' } : m)
  try {
    localStorage.setItem(savedChatKey(uid), JSON.stringify({ ...chat, messages }))
  } catch {
    // Storage full or blocked: keep the newer half, or give up quietly
    try { localStorage.setItem(savedChatKey(uid), JSON.stringify({ ...chat, messages: messages.slice(-Math.floor(messages.length / 2)) })) } catch { /* not kept */ }
  }
}

export function forgetSavedChat(uid: string) {
  try { localStorage.removeItem(savedChatKey(uid)) } catch { /* nothing to remove */ }
}

/** For "Continue chat": how big the kept chat is, when it last moved, and what was last asked */
export interface SavedChatSummary { messages: number; lastAt: number; lastQuestion: string | null }

export function savedChatSummary(uid: string): SavedChatSummary | null {
  const saved = readSavedChat(uid)
  if (!saved) return null
  const real = saved.messages.filter(m => !m.divider)
  if (!real.length) return null
  const lastQuestion = [...real].reverse().find(m => m.role === 'user')?.content.trim() || null
  return { messages: real.length, lastAt: saved.messages.at(-1)?.timestamp ?? Date.now(), lastQuestion }
}

/** "12 messages · 2h ago" */
export function describeSavedChat(c: SavedChatSummary): string {
  const ago = Date.now() - c.lastAt < 60_000 ? 'just now' : `${formatDistanceToNowStrict(c.lastAt)} ago`
  return `${c.messages} ${c.messages === 1 ? 'message' : 'messages'} · ${ago}`
}
