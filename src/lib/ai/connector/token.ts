// Tokens for the Claude phone connector. The token is part of the connector URL the user pastes
// into claude.ai, so it works like the iPhone shortcut's token: long, random, stored only as a
// SHA-256 hash (the document id), revocable from Settings.

import crypto from 'crypto'
import { adminDb } from '@/lib/firebaseAdmin'

export const CONNECTOR_COLLECTION = 'connectorTokens'
export const CONNECTOR_TOKEN_PREFIX = 'gwc_'
const TOKEN_RE = /^gwc_[A-Za-z0-9_-]{43}$/

export interface ConnectorTokenDoc {
  userId: string
  createdAt: string
  lastUsedAt?: string
}

export function generateConnectorToken(): string {
  return CONNECTOR_TOKEN_PREFIX + crypto.randomBytes(32).toString('base64url')
}

export function hashConnectorToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

/** Resolves a token to its owner, or null if it is malformed, unknown or revoked. */
export async function resolveConnectorToken(token: string | undefined): Promise<{ userId: string; tokenHash: string } | null> {
  if (!token || !TOKEN_RE.test(token)) return null
  const tokenHash = hashConnectorToken(token)
  const snap = await adminDb.collection(CONNECTOR_COLLECTION).doc(tokenHash).get()
  if (!snap.exists) return null
  return { userId: (snap.data() as ConnectorTokenDoc).userId, tokenHash }
}

export function touchConnectorToken(tokenHash: string): void {
  adminDb.collection(CONNECTOR_COLLECTION).doc(tokenHash)
    .set({ lastUsedAt: new Date().toISOString() }, { merge: true })
    .catch(() => {})
}

/** The user's current tokens (normally at most one). */
export async function findUserConnectorTokens(userId: string) {
  const snap = await adminDb.collection(CONNECTOR_COLLECTION).where('userId', '==', userId).get()
  return snap.docs.map(d => ({ tokenHash: d.id, ...(d.data() as ConnectorTokenDoc) }))
}
