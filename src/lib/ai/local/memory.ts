// Groowtt's memory: what the owner told the chat that their records can't show (plans, facts about
// their situation, how they like answers), plus their "About you" note. One JSON file per user on
// this laptop, outside the repo, so it survives clearing the chat or the browser and never gets
// committed. Server-only; reached through local-only routes and the local tool server.

import fs from 'fs'
import os from 'os'
import path from 'path'
import { randomUUID } from 'crypto'

export const MEMORY_KINDS = ['plan', 'fact', 'preference'] as const
export type MemoryKind = typeof MEMORY_KINDS[number]
export const PLAN_STATUSES = ['open', 'kept', 'partly', 'missed', 'dropped'] as const
export type PlanStatus = typeof PLAN_STATUSES[number]

export interface MemoryEntry {
  id: string
  kind: MemoryKind
  text: string
  /** Plans: the budget month (YYYY-MM) the plan is for */
  period?: string
  /** Plans: how it turned out, once that month has been checked */
  status?: PlanStatus
  /** Plans: one line on what actually happened, from the records */
  outcome?: string
  source: 'chat' | 'you'
  createdAt: string
  updatedAt: string
}

export interface Memory {
  about: string
  entries: MemoryEntry[]
  updatedAt: string | null
}

export const MAX_ABOUT_CHARS = 1500
export const MAX_ENTRY_CHARS = 400
export const MAX_ENTRIES = 80
const MONTH_RE = /^\d{4}-\d{2}$/

function memoryDir(): string {
  return path.join(os.homedir(), '.growwly', 'memory')
}

function fileOf(userId: string): string {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(userId)) throw new Error('Bad user id')
  return path.join(memoryDir(), `${userId}.json`)
}

export function readMemory(userId: string): Memory {
  try {
    const raw = JSON.parse(fs.readFileSync(fileOf(userId), 'utf8')) as Partial<Memory>
    return {
      about: typeof raw.about === 'string' ? raw.about : '',
      entries: Array.isArray(raw.entries) ? raw.entries.map(cleanEntry).filter((e): e is MemoryEntry => !!e) : [],
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
    }
  } catch {
    return { about: '', entries: [], updatedAt: null }
  }
}

function writeMemory(userId: string, memory: Memory): Memory {
  const next = { ...memory, updatedAt: new Date().toISOString() }
  fs.mkdirSync(memoryDir(), { recursive: true, mode: 0o700 })
  // Write then rename, so a crash mid-write never leaves a half-written file
  const file = fileOf(userId)
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), { mode: 0o600 })
  fs.renameSync(tmp, file)
  return next
}

function cleanEntry(raw: unknown): MemoryEntry | null {
  if (!raw || typeof raw !== 'object') return null
  const e = raw as Record<string, unknown>
  const kind = MEMORY_KINDS.find(k => k === e.kind)
  const text = typeof e.text === 'string' ? e.text.trim().slice(0, MAX_ENTRY_CHARS) : ''
  if (!kind || !text) return null
  const now = new Date().toISOString()
  return {
    id: typeof e.id === 'string' && e.id ? e.id.slice(0, 64) : randomUUID().slice(0, 8),
    kind,
    text,
    ...(kind === 'plan' && typeof e.period === 'string' && MONTH_RE.test(e.period) ? { period: e.period } : {}),
    ...(kind === 'plan' ? { status: PLAN_STATUSES.find(s => s === e.status) ?? 'open' } : {}),
    ...(kind === 'plan' && typeof e.outcome === 'string' && e.outcome.trim() ? { outcome: e.outcome.trim().slice(0, MAX_ENTRY_CHARS) } : {}),
    source: e.source === 'you' ? 'you' : 'chat',
    createdAt: typeof e.createdAt === 'string' ? e.createdAt : now,
    updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : now,
  }
}

/** Replaces the whole memory with what the owner saved from the app (validated). */
export function saveMemoryFromApp(userId: string, input: { about?: unknown; entries?: unknown }): Memory {
  const current = readMemory(userId)
  const about = typeof input.about === 'string' ? input.about.trim().slice(0, MAX_ABOUT_CHARS) : current.about
  const entries = Array.isArray(input.entries)
    ? input.entries.slice(0, MAX_ENTRIES).map(cleanEntry).filter((e): e is MemoryEntry => !!e)
    : current.entries
  return writeMemory(userId, { about, entries, updatedAt: current.updatedAt })
}

// ── Changes made by Claude through the memory tools ──────────────────────────

export function addEntry(userId: string, input: { kind: unknown; text: unknown; period?: unknown }): MemoryEntry {
  const current = readMemory(userId)
  if (current.entries.length >= MAX_ENTRIES) {
    throw new Error(`Memory is full (${MAX_ENTRIES} entries). Update or forget an old entry first.`)
  }
  const entry = cleanEntry({ ...input, id: randomUUID().slice(0, 8), source: 'chat', status: 'open' })
  if (!entry) throw new Error(`kind must be one of ${MEMORY_KINDS.join(', ')} and text must not be empty`)
  if (entry.kind === 'plan' && !entry.period) throw new Error('A plan needs period: the budget month it is for, as YYYY-MM')
  writeMemory(userId, { ...current, entries: [...current.entries, entry] })
  return entry
}

export function updateEntry(
  userId: string, id: string,
  changes: { text?: unknown; period?: unknown; status?: unknown; outcome?: unknown },
): MemoryEntry {
  const current = readMemory(userId)
  const old = current.entries.find(e => e.id === id)
  if (!old) throw new Error(`No memory entry with id "${id}". Call get_memory to see the ids.`)
  const merged = cleanEntry({
    ...old,
    ...(changes.text !== undefined ? { text: changes.text } : {}),
    ...(changes.period !== undefined ? { period: changes.period } : {}),
    ...(changes.status !== undefined ? { status: changes.status } : {}),
    ...(changes.outcome !== undefined ? { outcome: changes.outcome } : {}),
    updatedAt: new Date().toISOString(),
  })
  if (!merged) throw new Error('That change would leave the entry empty')
  writeMemory(userId, { ...current, entries: current.entries.map(e => (e.id === id ? merged : e)) })
  return merged
}

export function removeEntry(userId: string, id: string): MemoryEntry {
  const current = readMemory(userId)
  const old = current.entries.find(e => e.id === id)
  if (!old) throw new Error(`No memory entry with id "${id}". Call get_memory to see the ids.`)
  writeMemory(userId, { ...current, entries: current.entries.filter(e => e.id !== id) })
  return old
}

/** The memory as Claude sees it at the start of a conversation. Empty string when there is none. */
export function memoryForPrompt(memory: Memory): string {
  if (!memory.entries.length) return ''
  const line = (e: MemoryEntry) => {
    const bits = [`(${e.id})`]
    if (e.kind === 'plan') bits.push(`for ${e.period ?? 'no month set'}`, `status: ${e.status ?? 'open'}`)
    return `- ${bits.join(', ')}: ${e.text}${e.outcome ? ` — outcome: ${e.outcome}` : ''}`
  }
  const group = (kind: MemoryKind, title: string) => {
    const list = memory.entries.filter(e => e.kind === kind)
    return list.length ? `${title}:\n${list.map(line).join('\n')}` : ''
  }
  return [group('plan', 'Plans'), group('fact', 'Facts'), group('preference', 'Preferences')].filter(Boolean).join('\n')
}
