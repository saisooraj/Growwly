// Shared checks for the local AI routes (/api/ai/*).

import type { NextRequest } from 'next/server'
import { verifyAdminToken } from '@/lib/firebaseAdmin'

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const MAX_IMAGE_BASE64 = 8_000_000   // about 6 MB of image

/** The owner's user id, or null. These routes spend the Claude plan signed in on this machine. */
export async function localOwner(req: NextRequest): Promise<string | null> {
  try {
    return await verifyAdminToken(req.headers.get('Authorization'))
  } catch {
    return null
  }
}

/** Header the tool route answers GET with, so we can tell it apart from another app on the same port. */
export const TOOL_SERVER_MARK = 'x-growwly-mcp'

const originCache = ((globalThis as typeof globalThis & { __growwlyOrigin?: Map<string, string> }).__growwlyOrigin ??= new Map())

async function isThisApp(origin: string): Promise<boolean> {
  try {
    const res = await fetch(`${origin}/api/mcp`, { method: 'GET', signal: AbortSignal.timeout(1500) })
    return res.headers.get(TOOL_SERVER_MARK) === '1'
  } catch {
    return false
  }
}

/**
 * Where this `next dev` answers on this machine. Not always 127.0.0.1: Next listens on IPv6, and
 * another app can hold the same port on IPv4, in which case 127.0.0.1 reaches that app instead.
 * So each address is tried until our own tool route answers. Remembered per port, checked each time.
 */
export async function localAppOrigin(req: NextRequest): Promise<string> {
  const port = req.nextUrl.port || '3000'
  const cached = originCache.get(port)
  if (cached && await isThisApp(cached)) return cached
  for (const origin of [`http://127.0.0.1:${port}`, `http://[::1]:${port}`, `http://localhost:${port}`]) {
    if (await isThisApp(origin)) {
      originCache.set(port, origin)
      return origin
    }
  }
  throw new Error(`Couldn't reach this app's own tool server on port ${port}. Is another app using that port? Stop it, or run Growwly on a free port (npm run dev -- -p 3005).`)
}

/** The local tool server the CLI calls back into. */
export async function toolServerUrl(req: NextRequest): Promise<string> {
  return `${await localAppOrigin(req)}/api/mcp`
}

/** A photo sent as { mediaType, base64 }: undefined if none was sent, null if it is not usable. */
export function parseImage(raw: unknown): { mediaType: string; base64: string } | null | undefined {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'object') return null
  const { mediaType, base64 } = raw as Record<string, unknown>
  if (typeof mediaType !== 'string' || !IMAGE_TYPES.has(mediaType)) return null
  if (typeof base64 !== 'string' || !base64 || base64.length > MAX_IMAGE_BASE64 || !/^[A-Za-z0-9+/=]+$/.test(base64)) return null
  return { mediaType, base64 }
}
