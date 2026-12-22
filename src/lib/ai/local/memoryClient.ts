// Browser side of Groowtt's memory (the file itself lives on this laptop; see ./memory).

import type { Memory, MemoryEntry } from './memory'
import { loadAiProfile, saveAiProfile } from './profile'

export type { Memory, MemoryEntry }

async function call(idToken: string, init?: { method: 'PUT'; body: unknown }): Promise<Memory> {
  const res = await fetch('/api/ai/memory', {
    method: init?.method ?? 'GET',
    headers: { Authorization: `Bearer ${idToken}`, ...(init ? { 'Content-Type': 'application/json' } : {}) },
    ...(init ? { body: JSON.stringify(init.body) } : {}),
  })
  const json = await res.json().catch(() => null) as (Memory & { error?: string }) | null
  if (!res.ok || !json) throw new Error(json?.error ?? `HTTP ${res.status}`)
  return json
}

/**
 * Reads the memory. An "About you" note still kept only in this browser moves into the file the
 * first time, so it can no longer be lost by clearing site data.
 */
export async function fetchMemory(idToken: string, userId: string): Promise<Memory> {
  const memory = await call(idToken)
  const local = loadAiProfile(userId).trim()
  if (local && !memory.about) {
    const moved = await call(idToken, { method: 'PUT', body: { about: local } })
    saveAiProfile(userId, '')
    return moved
  }
  return memory
}

export function saveMemory(idToken: string, change: { about?: string; entries?: MemoryEntry[] }): Promise<Memory> {
  return call(idToken, { method: 'PUT', body: change })
}

/** Deletes what the Claude CLI saved for these chat sessions on this laptop. */
export async function deleteChatSessions(idToken: string, sessionIds: string[], keepalive = false): Promise<void> {
  if (!sessionIds.length) return
  await fetch('/api/ai/chat', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionIds }),
    keepalive,
  }).catch(() => { /* best effort: the CLI also cleans up old sessions on its own */ })
}
