// Guard for API routes that only signed-in users may call (the AI routes, push subscribe).
// Verifies the Firebase ID token sent as `Authorization: Bearer <token>` and applies
// per-user rate limits, so nobody can use the app's Groq / OpenRouter keys from outside.

import { NextRequest, NextResponse } from 'next/server'
import { verifyUserToken } from './firebaseAdmin'
import { rateLimit } from './rateLimit'

export interface Limit {
  /** Max calls per window */
  max: number
  /** Window length in ms */
  windowMs: number
}

const json = (error: string, status: number) =>
  NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })

/**
 * Returns the caller's uid, or a ready-to-return 401/429 response.
 * `scope` keeps each route's counters separate; every limit in `limits` must pass.
 */
export async function requireUser(
  req: NextRequest,
  scope: string,
  limits: Limit[] = [],
): Promise<{ uid: string } | { response: NextResponse }> {
  let uid: string
  try {
    uid = await verifyUserToken(req.headers.get('authorization'))
  } catch {
    return { response: json('Please sign in again.', 401) }
  }

  for (const { max, windowMs } of limits) {
    if ((await rateLimit(`${scope}:${uid}:${windowMs}`, max, windowMs)).limited) {
      return { response: json('Too many requests. Please try again in a little while.', 429) }
    }
  }
  return { uid }
}

export const MINUTE = 60_000
export const DAY = 24 * 60 * MINUTE
