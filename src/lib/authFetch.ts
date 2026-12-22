'use client'

import { auth } from './firebase'

/**
 * Headers for calling the app's own signed-in-only API routes.
 * Throws when nobody is signed in, so callers fail fast instead of getting a 401.
 */
export async function authHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const user = auth?.currentUser
  if (!user) throw new Error('Not signed in')
  return { ...extra, Authorization: `Bearer ${await user.getIdToken()}` }
}
