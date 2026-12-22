import type { PendingAction } from '../types'

/**
 * Usage as the CLI reports it. For a chat, totals are for the whole conversation so far
 * (a resumed session reports earlier turns too), so one reply's share is the difference from the
 * previous reply. Cost is the API-price estimate; a Claude plan isn't billed per token.
 */
export interface SessionUsage {
  inputTokens: number    // read by the model, cached reads included
  outputTokens: number   // written, thinking included
  costUsd: number
}

// What /api/ai/chat streams to the browser, one JSON object per server-sent event.
export type ChatEvent =
  | { type: 'session'; sessionId: string }
  | { type: 'text'; text: string }
  | { type: 'step'; text: string }                  // what Claude is doing now — see describeStep
  | { type: 'action'; action: PendingAction }       // a validated proposal for the confirm card
  | { type: 'done'; model: string; usage: SessionUsage }
  | { type: 'error'; message: string }

// What /api/ai/run streams for a one-shot feature
export type FeatureEvent =
  | { type: 'step'; text: string }
  | { type: 'done'; result: unknown; model: string; usage: SessionUsage }
  | { type: 'error'; message: string }

// Claude's reasoning stays hidden in the CLI's output, so progress is shown from what it does:
// each data lookup, with its details, then writing the answer.
export const STEP_THINKING = 'Thinking it through'
export const STEP_WRITING = 'Writing it up'
export const STEP_THINKING_AGAIN = 'Working out the answer'   // thinking again after a lookup

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const monthName = (m: unknown) =>
  typeof m === 'string' && /^\d{4}-\d{2}$/.test(m) ? `${MONTHS.at(Number(m.slice(5)) - 1)} ${m.slice(0, 4)}` : 'the month'
// "2026-06-01" → "1 Jun 2026"
const dayName = (d: unknown) =>
  typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
    ? `${Number(d.slice(8))} ${MONTHS.at(Number(d.slice(5, 7)) - 1)?.slice(0, 3)} ${d.slice(0, 4)}`
    : String(d)

/** A short, human line for one tool call, e.g. "Checking Groceries transactions in September 2026". */
export function describeStep(tool: string, input: Record<string, unknown> = {}): string {
  switch (tool) {
    case 'get_overview': return 'Looking at this month'
    case 'get_cycle_summary': return `Adding up ${monthName(input.month)}`
    case 'get_goals': return 'Checking your goals and emergency fund'
    case 'get_borrowings': return 'Checking money owed both ways'
    case 'get_upcoming': return 'Checking bills coming up'
    case 'get_pulse': return 'Reading your Pulse: free cash and daily budget'
    case 'get_cycle_history': {
      const n = typeof input.months === 'number' ? Math.round(input.months) : 6
      return `Comparing your last ${n} months`
    }
    case 'calculate': {
      const list = Array.isArray(input.expressions) ? input.expressions : []
      const first = (list[0] as { label?: unknown } | undefined)?.label
      return typeof first === 'string' && first ? `Working out ${first.length > 48 ? `${first.slice(0, 47)}…` : first}` : 'Doing the maths'
    }
    case 'project_growth':
      return typeof input.endMonth === 'string' ? `Projecting it forward to ${monthName(input.endMonth)}` : 'Projecting it forward'
    case 'get_scribbles':
      return typeof input.pad === 'string' && input.pad ? `Reading your ${input.pad.replace(/^#+/, '')} scribbles` : 'Checking scribbles waiting to be logged'
    case 'get_plans':
      return typeof input.plan === 'string' && input.plan ? `Reading your plan for ${input.plan}` : input.closed ? 'Looking at finished plans' : 'Looking through your Plans'
    case 'get_fuel_log': return 'Reading your fuel log and mileage'
    case 'get_memory': return 'Checking what I remember'
    case 'remember': {
      const t = typeof input.text === 'string' ? input.text.trim() : ''
      return t ? `Remembering: ${t.length > 60 ? `${t.slice(0, 59)}…` : t}` : 'Saving to memory'
    }
    case 'update_memory':
      return input.status && input.status !== 'open' ? `Marking a plan as ${String(input.status)}` : 'Updating my memory'
    case 'forget': return 'Removing something from memory'
    case 'query_transactions': {
      const what = typeof input.category === 'string' ? `${input.category} transactions`
        : typeof input.vehicle === 'string' ? `money moved to ${input.vehicle}`
        : typeof input.project === 'string' ? `${input.project} payments`
        : typeof input.text === 'string' ? `transactions mentioning “${input.text}”`
        : input.type === 'income' ? 'income' : 'transactions'
      const when = input.month ? ` in ${monthName(input.month)}`
        : input.from && input.to ? ` from ${dayName(input.from)} to ${dayName(input.to)}`
        : input.from ? ` since ${dayName(input.from)}` : ''
      const how = input.groupBy ? `, totalled by ${input.groupBy}` : ''
      return `Checking ${what}${when}${how}`
    }
    case 'get_holdings': return 'Valuing your holdings at today’s prices'
    case 'get_market_prices': {
      const extra = Array.isArray(input.symbols) && input.symbols.length ? ` and ${input.symbols.slice(0, 3).join(', ')}` : ''
      return `Checking today’s market prices${extra}`
    }
    case 'get_market_news':
      return typeof input.contains === 'string' && input.contains ? `Reading today’s headlines about “${input.contains}”` : 'Reading today’s market headlines'
    case 'propose_add_transaction': return 'Drafting the transaction for you to confirm'
    case 'propose_update_transaction': return 'Drafting the edit for you to confirm'
    case 'propose_delete_transaction': return 'Preparing the delete for you to confirm'
    case 'propose_set_budget': return `Drafting the ${typeof input.category === 'string' ? `${input.category} ` : ''}budget for you to confirm`
    case 'StructuredOutput': return STEP_WRITING
    default:
      return tool.startsWith('propose_') ? 'Preparing a change for you to confirm' : 'Looking something up'
  }
}
