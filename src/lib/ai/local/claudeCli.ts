// Runs the Claude CLI that is signed in on this machine and turns its event stream into ChatEvents.
// Server-only, and only reachable from routes that check LOCAL_AI.
//
// Every run is locked down to Growwly's tools: no shell and no files, only the MCP server we
// pass in (and, for the chat, web search and page reading), only project-level settings (so the owner's personal CLAUDE.md and
// plugins stay out), and an empty working folder outside the repo (so this project's CLAUDE.md,
// hooks and .mcp.json stay out). Never use --bare: it skips the subscription login.

import { spawn } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import readline from 'readline'
import { describeStep, STEP_THINKING, STEP_WRITING, type ChatEvent, type SessionUsage } from './events'
import type { PendingAction } from '../types'
import { PROPOSAL_TOOL_PREFIX } from '../tools/registry'

const CLAUDE_BIN = process.env.CLAUDE_CLI_PATH || 'claude'
const TOOL_PREFIX = 'mcp__growwly__'

export interface ChatRun {
  prompt: string
  sessionId: string
  resume: boolean
  model: string
  systemPrompt: string
  toolServerUrl: string
  toolToken: string
  image?: { mediaType: string; base64: string }   // a photo attached to the message
  effort?: string                                  // thinking effort, e.g. 'high'
  signal?: AbortSignal
}

// Older CLIs find a session to resume by working folder, so every run starts in the same one
function workDir(): string {
  const dir = path.join(os.tmpdir(), 'growwly-ai')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

const SESSION_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Deletes what the CLI saved for these chat sessions on this laptop: the conversation file (which
 * holds every message and tool result) and anything stored beside it. Used when the user clears a
 * chat or starts a new topic, so nothing of it stays behind.
 */
export function deleteChatSessions(ids: string[]): number {
  const configDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')
  // The CLI names each project folder after its working folder, with every other character a dash
  const folder = path.join(configDir, 'projects', fs.realpathSync(workDir()).replace(/[^a-zA-Z0-9]/g, '-'))
  let removed = 0
  for (const id of ids) {
    if (!SESSION_RE.test(id)) continue
    for (const target of [path.join(folder, `${id}.jsonl`), path.join(folder, id)]) {
      if (!fs.existsSync(target)) continue
      fs.rmSync(target, { recursive: true, force: true })
      removed++
    }
  }
  return removed
}

// Cards read the memory as context but never change it; only the chat does, where the user sees it
const MEMORY_WRITE_TOOLS = ['remember', 'update_memory', 'forget'].map(t => `${TOOL_PREFIX}${t}`)

// The only built-in tools the chat gets: reading a web page and searching the web
const WEB_TOOLS = ['WebFetch', 'WebSearch']

// Flags every run shares: the chosen model and prompt, at most Growwly's MCP server (plus the web
// tools when asked for), and none of the owner's personal settings, plugins or slash commands.
function lockedDownArgs(model: string, systemPrompt: string, tools?: { url: string; token: string }, web = false): string[] {
  const args = [
    '--model', model,
    '--system-prompt', systemPrompt,
    '--tools', web ? WEB_TOOLS.join(',') : '',
    '--strict-mcp-config',
    '--setting-sources', 'project',
    '--disable-slash-commands',
  ]
  const allowed = web ? [...WEB_TOOLS] : []
  if (tools) {
    const mcpConfig = JSON.stringify({
      mcpServers: { growwly: { type: 'http', url: tools.url, headers: { 'x-growwly-tool-token': tools.token } } },
    })
    args.push('--mcp-config', mcpConfig)
    allowed.push(`${TOOL_PREFIX}*`)
  }
  if (allowed.length) args.push('--allowedTools', allowed.join(','))
  return args
}

/** "Reading moneycontrol.com" / "Searching the web for …" for the progress list. */
function webStep(name: string, input: Record<string, unknown>): string | null {
  if (name === 'WebFetch') {
    try { return `Reading ${new URL(String(input.url)).hostname.replace(/^www\./, '')}` } catch { return 'Reading the page' }
  }
  if (name === 'WebSearch') {
    const q = typeof input.query === 'string' ? input.query.trim() : ''
    return q ? `Searching the web for “${q.length > 50 ? `${q.slice(0, 49)}…` : q}”` : 'Searching the web'
  }
  return null
}

/**
 * From the CLI's first event: why Growwly's tool server isn't usable, or null if it connected.
 * Without this check Claude would carry on with no tools and say it can't see the data.
 */
function toolServerProblem(ev: Record<string, any>, url: string): string | null {
  if (ev.type !== 'system' || ev.subtype !== 'init') return null
  const server = (ev.mcp_servers ?? []).find((s: { name?: string }) => s.name === 'growwly')
  if (server?.status === 'connected') return null
  return `Claude couldn't connect to Growwly's data tools at ${url} (${server?.status ?? 'not started'}). ` +
    'Another app may be using the same port: stop it or run Growwly on a free port, then try again.'
}

/** stdin for a message with a photo: it can only go in as a stream-json user message. */
function imageMessage(prompt: string, image: { mediaType: string; base64: string }): string {
  return JSON.stringify({
    type: 'user',
    message: {
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.base64 } },
        { type: 'text', text: prompt },
      ],
    },
  }) + '\n'
}

/** Progress lines one CLI event stands for: data lookups, "thinking", and writing the answer. */
function progressSteps(ev: Record<string, any>): string[] {
  if (ev.type === 'system' && ev.subtype === 'thinking_tokens') return [STEP_THINKING]
  if (ev.type === 'stream_event' && ev.event?.type === 'content_block_start'
    && ev.event.content_block?.type === 'tool_use' && ev.event.content_block.name === 'StructuredOutput') {
    return [STEP_WRITING]
  }
  if (ev.type === 'assistant') {
    return (ev.message?.content ?? [])
      .filter((b: any) => b.type === 'tool_use')
      .map((b: any) => String(b.name).startsWith(TOOL_PREFIX)
        ? describeStep(String(b.name).slice(TOOL_PREFIX.length), b.input ?? {})
        : webStep(String(b.name), b.input ?? {}))
      .filter((s: string | null): s is string => !!s)
  }
  return []
}

/** The conversation's running totals from a result event (see SessionUsage). */
function usageOf(ev: Record<string, any>): SessionUsage {
  const models = Object.values(ev.modelUsage ?? {}) as Record<string, number>[]
  const sum = (key: string) => models.reduce((s, m) => s + (m[key] ?? 0), 0)
  return {
    inputTokens: sum('inputTokens') + sum('cacheReadInputTokens') + sum('cacheCreationInputTokens'),
    outputTokens: sum('outputTokens'),
    costUsd: ev.total_cost_usd ?? 0,
  }
}

export interface AskRun {
  prompt: string
  systemPrompt: string
  model: string
  schema: Record<string, unknown>
  tools?: { url: string; token: string }        // omit for a question that needs no data lookups
  image?: { mediaType: string; base64: string } // e.g. a receipt photo
  onStep?: (text: string) => void               // progress as it happens, for the screen
  effort?: string                                // thinking effort for the model, e.g. 'high'
  timeoutMs?: number
  signal?: AbortSignal
}

/** One structured answer: Claude must reply with JSON matching `schema`. */
export async function askJson<T>(run: AskRun): Promise<{ result: T; model: string; usage: SessionUsage }> {
  // Streamed, so progress can be shown while Claude works; the last line is the result
  const args = ['-p', ...lockedDownArgs(run.model, run.systemPrompt, run.tools),
    '--no-session-persistence', '--json-schema', JSON.stringify(run.schema),
    ...(run.tools ? ['--disallowedTools', MEMORY_WRITE_TOOLS.join(',')] : []),
    '--output-format', 'stream-json', '--verbose', '--include-partial-messages']
  if (run.effort) args.push('--effort', run.effort)
  // Text goes on stdin: as an argument, text starting with "-" would read as a flag
  let stdin = run.prompt
  if (run.image) {
    args.push('--input-format', 'stream-json')
    stdin = imageMessage(run.prompt, run.image)
  }

  const child = spawn(CLAUDE_BIN, args, { cwd: workDir(), stdio: ['pipe', 'pipe', 'pipe'] })
  child.stdin.end(stdin)
  const stop = () => child.kill('SIGINT')
  run.signal?.addEventListener('abort', stop, { once: true })
  // Generous: a clean-up pass over 90 days of transactions can take minutes on the main model
  const timer = setTimeout(stop, run.timeoutMs ?? 300_000)

  let stderr = ''
  child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-2000) })
  const exited = new Promise<number | null>(resolve => {
    child.on('close', resolve)
    child.on('error', err => { stderr += String(err); resolve(-1) })
  })

  run.onStep?.(run.image ? 'Reading the photo' : run.tools ? 'Reading your data' : 'Reading what you sent')
  let lastStep = ''
  let out: Record<string, any> | null = null
  for await (const line of readline.createInterface({ input: child.stdout })) {
    let ev: Record<string, any>
    try { ev = JSON.parse(line) } catch { continue }
    if (ev.type === 'result') { out = ev; continue }
    const problem = run.tools ? toolServerProblem(ev, run.tools.url) : null
    if (problem) {
      child.kill('SIGINT')
      clearTimeout(timer)
      run.signal?.removeEventListener('abort', stop)
      throw new Error(problem)
    }
    for (const step of progressSteps(ev)) {
      if (step !== lastStep) run.onStep?.(step)
      lastStep = step
    }
  }
  const code = await exited
  clearTimeout(timer)
  run.signal?.removeEventListener('abort', stop)

  if (!out) {
    const reason = stderr.trim().split('\n').at(-1) || `the Claude CLI exited with code ${code}`
    throw new Error(reason.includes('ENOENT') ? `Claude CLI not found (looked for "${CLAUDE_BIN}")` : reason)
  }
  if (out.is_error || out.subtype !== 'success') throw new Error(String(out.result ?? 'Claude could not finish this request.'))
  if (out.structured_output === undefined) throw new Error('Claude did not return a structured answer.')
  return {
    result: out.structured_output as T,
    model: Object.keys(out.modelUsage ?? {}).at(-1) ?? run.model,
    usage: usageOf(out),
  }
}

function toolResultText(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content.map(c => (c && typeof c === 'object' && 'text' in c ? String(c.text) : '')).join('')
  }
  return ''
}

export async function* streamChat(run: ChatRun): AsyncGenerator<ChatEvent> {
  const args = [
    '-p',
    run.resume ? '--resume' : '--session-id', run.sessionId,
    ...lockedDownArgs(run.model, run.systemPrompt, { url: run.toolServerUrl, token: run.toolToken }, true),
    '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
  ]
  if (run.effort) args.push('--effort', run.effort)
  // The message goes in on stdin: as an argument, text starting with "-" would read as a flag.
  // With a photo attached it has to be a stream-json message.
  let stdin = run.prompt
  if (run.image) {
    args.push('--input-format', 'stream-json')
    stdin = imageMessage(run.prompt, run.image)
  }

  const child = spawn(CLAUDE_BIN, args, { cwd: workDir(), stdio: ['pipe', 'pipe', 'pipe'] })
  child.stdin.end(stdin)

  // SIGINT ends the turn cleanly; the browser closing the stream should not leave the CLI running
  const stop = () => child.kill('SIGINT')
  run.signal?.addEventListener('abort', stop, { once: true })

  let stderr = ''
  child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-2000) })
  const exited = new Promise<number | null>(resolve => {
    child.on('close', code => resolve(code))
    child.on('error', err => { stderr += String(err); resolve(-1) })
  })

  const proposalIds = new Set<string>()
  let wroteText = false
  let finished = false
  let lastStep = ''

  try {
    for await (const line of readline.createInterface({ input: child.stdout })) {
      if (!line.trim()) continue
      let ev: Record<string, any>
      try { ev = JSON.parse(line) } catch { continue }
      if (ev.parent_tool_use_id) continue

      const problem = toolServerProblem(ev, run.toolServerUrl)
      if (problem) {
        finished = true          // reported here, so the end-of-stream error below stays quiet
        child.kill('SIGINT')
        yield { type: 'error', message: problem }
        return
      }

      // Progress for the "what Claude is doing" line; text that starts streaming replaces it
      for (const step of progressSteps(ev)) {
        if (step !== lastStep) yield { type: 'step', text: step }
        lastStep = step
      }

      if (ev.type === 'stream_event') {
        const e = ev.event
        // Text before and after a tool call arrives as separate blocks: keep them apart
        if (e?.type === 'content_block_start' && e.content_block?.type === 'text' && wroteText) {
          yield { type: 'text', text: '\n\n' }
        }
        if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta' && e.delta.text) {
          wroteText = true
          lastStep = ''
          yield { type: 'text', text: e.delta.text }
        }
        continue
      }

      if (ev.type === 'assistant') {
        for (const block of ev.message?.content ?? []) {
          if (block.type !== 'tool_use' || !String(block.name).startsWith(TOOL_PREFIX)) continue
          const name = String(block.name).slice(TOOL_PREFIX.length)
          if (name.startsWith(PROPOSAL_TOOL_PREFIX)) proposalIds.add(block.id)
        }
        continue
      }

      if (ev.type === 'user') {
        // A proposal reaches the browser only once the tool server has validated it
        for (const block of ev.message?.content ?? []) {
          if (block.type !== 'tool_result' || !proposalIds.has(block.tool_use_id) || block.is_error) continue
          try {
            const result = JSON.parse(toolResultText(block.content)) as { proposed?: boolean; action?: PendingAction }
            if (result.proposed && result.action) yield { type: 'action', action: result.action }
          } catch { /* not a proposal result */ }
        }
        continue
      }

      if (ev.type === 'result') {
        finished = true
        if (ev.is_error || ev.subtype !== 'success') {
          yield { type: 'error', message: String(ev.result ?? ev.errors?.join?.('; ') ?? 'Claude could not finish this reply.') }
        } else {
          yield { type: 'done', model: Object.keys(ev.modelUsage ?? {}).at(-1) ?? run.model, usage: usageOf(ev) }
        }
      }
    }
  } finally {
    run.signal?.removeEventListener('abort', stop)
    if (!finished) child.kill('SIGINT')
  }

  const code = await exited
  if (!finished) {
    const reason = stderr.trim().split('\n').at(-1) || `the Claude CLI exited with code ${code}`
    yield { type: 'error', message: reason.includes('ENOENT') ? `Claude CLI not found (looked for "${CLAUDE_BIN}")` : reason }
  }
}
