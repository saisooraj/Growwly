// Fixed-window rate limiter for API routes.
//
// Counts live in Upstash Redis when it's connected, so the limit holds across every server
// instance and survives restarts. Without it (local dev, or before it's set up on Vercel) they
// live in this instance's memory, where each of Vercel's instances counts on its own.
//
// Talks to Upstash's REST API directly: two commands don't need a package in a finance app.

import { createHmac } from 'crypto'

// Vercel's Marketplace sets the KV_ names; Upstash's own console uses the UPSTASH_ ones
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || ''
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || ''
const TIMEOUT_MS = 1500

export interface RateLimitResult { limited: boolean; remaining: number }

interface Entry { count: number; resetAt: number }
const store = new Map<string, Entry>()

function inMemory(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now()
  // Drop finished windows once there are many, so made-up keys can't fill the memory
  if (store.size > 5000) store.forEach((e, k) => { if (e.resetAt < now) store.delete(k) })

  const entry = store.get(key)
  if (!entry || entry.resetAt < now) {
    store.set(key, { count: 1, resetAt: now + windowMs })
    return { limited: false, remaining: limit - 1 }
  }
  entry.count++
  return { limited: entry.count > limit, remaining: Math.max(0, limit - entry.count) }
}

/** Keys hold user ids and IP addresses; Upstash only ever sees them scrambled. */
function scrambled(key: string): string {
  return 'rl:' + createHmac('sha256', process.env.ADMIN_SESSION_SECRET || TOKEN).update(key).digest('base64url')
}

async function shared(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  const k = scrambled(key)
  const res = await fetch(`${URL_.replace(/\/$/, '')}/multi-exec`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    // Start the window if none is running (NX keeps a running one's end time), then count this call
    body: JSON.stringify([['SET', k, '0', 'PX', String(windowMs), 'NX'], ['INCR', k]]),
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`Upstash ${res.status}`)
  const count = Number(((await res.json()) as { result?: unknown }[])?.[1]?.result)
  if (!(count > 0)) throw new Error('Upstash sent no count')
  return { limited: count > limit, remaining: Math.max(0, limit - count) }
}

/**
 * Counts one call against `key`. If Upstash is connected but not answering, ordinary routes fall
 * back to this instance's memory; `strict` ones (the admin PIN) refuse until it's back.
 */
export async function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
  { strict = false }: { strict?: boolean } = {},
): Promise<RateLimitResult> {
  if (!URL_ || !TOKEN) return inMemory(key, limit, windowMs)
  try {
    return await shared(key, limit, windowMs)
  } catch (err) {
    console.error('[rateLimit] Upstash not answering:', err instanceof Error ? err.message : err)
    return strict ? { limited: true, remaining: 0 } : inMemory(key, limit, windowMs)
  }
}

/** The caller's address. Vercel sets this header itself, so a caller can't make one up there. */
export function getIp(req: Request): string {
  const forwarded = (req.headers as Headers).get('x-forwarded-for')
  return forwarded?.split(',')[0].trim() || 'unknown'
}
