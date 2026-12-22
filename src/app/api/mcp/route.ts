import { NextRequest, NextResponse } from 'next/server'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { verifyToolToken } from '@/lib/ai/local/toolToken'
import { handleMcpRequest } from '@/lib/ai/tools/mcp'
import { LOCAL_TOOLS } from '@/lib/ai/tools/registry'
import { WEALTH_TOOLS } from '@/lib/ai/tools/wealth'
import { ANALYSIS_TOOLS } from '@/lib/ai/tools/analysis'
import { MEMORY_TOOLS } from '@/lib/ai/tools/memoryTools'
import { NOTES_TOOLS } from '@/lib/ai/tools/notes'
import { loadProvidedUserData } from '@/lib/ai/tools/data'
import { localAppOrigin, TOOL_SERVER_MARK } from '@/lib/ai/local/request'

export const dynamic = 'force-dynamic'

// Growwly's tool server for the Claude CLI started by /api/ai/* on this machine, which sends a
// short-lived signed token naming the user. Does not exist outside `next dev`. The phone
// connector is a separate route with a smaller tool set: /api/mcp/[token].
export async function POST(req: NextRequest) {
  if (!LOCAL_AI) return new NextResponse(null, { status: 404 })

  const userId = verifyToolToken(req.headers.get('x-growwly-tool-token'))
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, { status: 400 })
  }

  // Answers from the copy of the user's data the browser sent with the chat message: no Firestore reads
  // Prices and news come from this same app's /api/market routes, at the address it really answers on
  const marketBase = await localAppOrigin(req).catch(() => `http://127.0.0.1:${req.nextUrl.port || '3000'}`)
  const reply = await handleMcpRequest(body, { tools: [...LOCAL_TOOLS, ...NOTES_TOOLS, ...WEALTH_TOOLS, ...ANALYSIS_TOOLS, ...MEMORY_TOOLS] }, { userId, load: loadProvidedUserData, marketBase })
  return reply ? NextResponse.json(reply) : new NextResponse(null, { status: 202 })
}

// Stateless server: no event stream to open and no session to end
export async function GET() {
  if (!LOCAL_AI) return new NextResponse(null, { status: 404 })
  // The mark lets /api/ai/* find this app among others on the same port (see localAppOrigin)
  return new NextResponse(null, { status: 405, headers: { Allow: 'POST', [TOOL_SERVER_MARK]: '1' } })
}
