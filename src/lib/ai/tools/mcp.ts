// A stateless MCP server over plain HTTP: every request is a JSON-RPC message (or a batch) and
// every response is JSON — no sessions, no event stream. That is enough for Claude's MCP client
// (the CLI and claude.ai) and keeps the route a single POST handler that runs on Vercel too.

import type { ToolContext, ToolDef } from './registry'

const PROTOCOL_VERSION = '2025-06-18'

interface JsonRpcMessage {
  jsonrpc: '2.0'
  id?: string | number | null
  method?: string
  params?: Record<string, unknown>
}

type JsonRpcResponse = Record<string, unknown>

export interface McpServer {
  tools: ToolDef[]
  instructions?: string   // shown to the client at initialize: how to use these tools together
}

async function handleOne(msg: JsonRpcMessage, server: McpServer, ctx: ToolContext): Promise<JsonRpcResponse | null> {
  const { id, method, params } = msg
  const { tools } = server
  const reply = (result: unknown) => ({ jsonrpc: '2.0', id, result })

  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: typeof params?.protocolVersion === 'string' ? params.protocolVersion : PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: 'growwly', version: '1.0.0' },
        ...(server.instructions ? { instructions: server.instructions } : {}),
      })

    case 'ping':
      return reply({})

    case 'tools/list':
      return reply({
        tools: tools.map(t => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: { readOnlyHint: t.readOnly, destructiveHint: !!t.destructive, openWorldHint: false },
        })),
      })

    case 'tools/call': {
      const tool = tools.find(t => t.name === params?.name)
      if (!tool) return { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool: ${String(params?.name)}` } }
      try {
        const args = (params?.arguments ?? {}) as Record<string, unknown>
        const result = await tool.run(args, ctx)
        return reply({ content: [{ type: 'text', text: JSON.stringify(result) }] })
      } catch (err) {
        // A failed tool is a result Claude can read and recover from, not a protocol error
        const message = err instanceof Error ? err.message : 'Tool failed'
        return reply({ content: [{ type: 'text', text: message }], isError: true })
      }
    }

    default:
      if (id === undefined || id === null) return null   // notifications get no reply
      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } }
  }
}

/** Returns the body to send back, or null when the request held only notifications (reply 202). */
export async function handleMcpRequest(
  body: unknown,
  server: McpServer,
  ctx: ToolContext,
): Promise<JsonRpcResponse | JsonRpcResponse[] | null> {
  if (Array.isArray(body)) {
    const replies = (await Promise.all(body.map(m => handleOne(m as JsonRpcMessage, server, ctx))))
      .filter((r): r is JsonRpcResponse => r !== null)
    return replies.length ? replies : null
  }
  return handleOne(body as JsonRpcMessage, server, ctx)
}
