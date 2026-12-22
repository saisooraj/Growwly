// The Claude CLI reaches the tool server as a separate process, so the route that starts it
// hands it a short-lived signed token naming the one user it may read for. Nothing is stored:
// the tool server recomputes the signature.

import crypto from 'crypto'

const TTL_MS = 15 * 60 * 1000

function sign(body: string): string {
  const secret = process.env.ADMIN_SESSION_SECRET
  if (!secret) throw new Error('ADMIN_SESSION_SECRET not set')
  return crypto.createHmac('sha256', secret).update(`growwly-tools:${body}`).digest('base64url')
}

export function signToolToken(userId: string): string {
  const body = `${userId}.${Date.now() + TTL_MS}`
  return `${body}.${sign(body)}`
}

/** Returns the user id the token was issued for, or null if it is forged or expired. */
export function verifyToolToken(token: string | null | undefined): string | null {
  if (!token) return null
  const dot = token.lastIndexOf('.')
  if (dot === -1) return null
  const body = token.slice(0, dot)
  const given = Buffer.from(token.slice(dot + 1))
  const expected = Buffer.from(sign(body))
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null

  const sep = body.lastIndexOf('.')
  const userId = body.slice(0, sep)
  const expiresAt = Number(body.slice(sep + 1))
  if (!userId || !(expiresAt > Date.now())) return null
  return userId
}
