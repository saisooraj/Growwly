import { NextRequest, NextResponse } from 'next/server'
import { rateLimit } from '@/lib/rateLimit'
import { resolveConnectorToken, touchConnectorToken } from '@/lib/ai/connector/token'
import { handleMcpRequest } from '@/lib/ai/tools/mcp'
import { PHONE_INSTRUCTIONS, PHONE_TOOLS } from '@/lib/ai/tools/phone'
import { loadUserData } from '@/lib/ai/tools/data'

export const dynamic = 'force-dynamic'

// The Claude phone connector: the URL the user adds in claude.ai under Connectors.
// The token in the path is the credential (Claude's "No sign-in" connector mode), checked
// against its stored hash on every request. Runs in production; calls no model.
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const resolved = await resolveConnectorToken((await params).token)
  if (!resolved) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const rl = await rateLimit(`connector:${resolved.tokenHash}`, 120, 60 * 1000)
  if (rl.limited) return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, { status: 400 })
  }

  touchConnectorToken(resolved.tokenHash)
  const reply = await handleMcpRequest(
    body,
    { tools: PHONE_TOOLS, instructions: PHONE_INSTRUCTIONS },
    { userId: resolved.userId, load: loadUserData },
  )
  return reply ? NextResponse.json(reply) : new NextResponse(null, { status: 202 })
}

// Stateless server: no event stream to open and no session to end
export async function GET() {
  return new NextResponse(null, { status: 405, headers: { Allow: 'POST' } })
}
