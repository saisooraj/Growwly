// Tools for Groowtt's memory (lib/ai/local/memory): what the user told the chat that their records
// can't show. Laptop only. Changes are written straight away; the user sees and edits them in the app.

import { addEntry, memoryForPrompt, readMemory, removeEntry, updateEntry, MAX_ENTRY_CHARS } from '@/lib/ai/local/memory'
import { str, type ToolDef } from './registry'

const getMemory: ToolDef = {
  name: 'get_memory',
  description:
    'Everything in Groowtt\'s memory, with each entry\'s id: plans the user made for a budget month (with status open, ' +
    'kept, partly, missed or dropped, and the outcome once checked), facts about their situation that the records ' +
    'don\'t show, and how they like answers. A new conversation already starts with the memory in its first message, ' +
    'so call this only to see the ids or to check for changes the user may have made in the app since.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  readOnly: true,
  async run(_args, ctx) {
    const memory = readMemory(ctx.userId)
    return { entries: memory.entries, text: memoryForPrompt(memory) || 'Memory is empty.' }
  },
}

const remember: ToolDef = {
  name: 'remember',
  description:
    'Saves one thing to Groowtt\'s memory, so later conversations know it after this chat is cleared. kind "plan": ' +
    'something the user intends to do in a given budget month, with period set to that month, written so it can be ' +
    'checked against the records later (who, what, how much), e.g. "Put ₹5,000 into Gold instead of the usual ₹15,000 ' +
    'and the other ₹10,000 into the Emergency Fund, to make up for ₹30,000 extra put into gold in Nov". kind "fact": ' +
    'something true about their situation that the records don\'t show, e.g. "House construction is an expense and is ' +
    'not tracked in net worth". kind "preference": how they want answers, e.g. "Assume 8% returns for projections". ' +
    `One fact per entry, at most ${MAX_ENTRY_CHARS} characters. Before adding, check the memory for an entry on the same ` +
    'thing and update that one instead. Don\'t save figures the records already hold, since they change.',
  inputSchema: {
    type: 'object',
    properties: {
      kind: { type: 'string', enum: ['plan', 'fact', 'preference'] },
      text: { type: 'string', description: 'The thing to remember, in a full sentence the user would recognise' },
      period: { type: 'string', description: 'Plans only: the budget month it is for, YYYY-MM' },
    },
    required: ['kind', 'text'],
    additionalProperties: false,
  },
  readOnly: false,
  async run(args, ctx) {
    const entry = addEntry(ctx.userId, { kind: args.kind, text: args.text, period: args.period })
    return { saved: entry, note: 'Saved. Tell the user in one short line what you remembered.' }
  },
}

const updateMemory: ToolDef = {
  name: 'update_memory',
  description:
    'Changes one memory entry by id: its text, its period, or for a plan its status (open, kept, partly, missed, ' +
    'dropped) and outcome. Use it when the user changes a plan or a fact, and when a plan\'s month has been checked ' +
    'against the records: set status and write the outcome in one line with the real figures, e.g. "Put ₹5,000 into ' +
    'Gold and ₹10,000 into the Emergency Fund on 3 Dec".',
  inputSchema: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      text: { type: 'string' },
      period: { type: 'string', description: 'YYYY-MM' },
      status: { type: 'string', enum: ['open', 'kept', 'partly', 'missed', 'dropped'] },
      outcome: { type: 'string' },
    },
    required: ['id'],
    additionalProperties: false,
  },
  readOnly: false,
  async run(args, ctx) {
    const id = str(args, 'id')
    if (!id) throw new Error('id is required')
    const entry = updateEntry(ctx.userId, id, { text: args.text, period: args.period, status: args.status, outcome: args.outcome })
    return { updated: entry }
  },
}

const forget: ToolDef = {
  name: 'forget',
  description:
    'Removes one memory entry by id. Use it when the user asks you to forget something, or when an entry is no longer ' +
    'true and updating it would not make sense.',
  inputSchema: {
    type: 'object',
    properties: { id: { type: 'string' } },
    required: ['id'],
    additionalProperties: false,
  },
  readOnly: false,
  destructive: true,
  async run(args, ctx) {
    const id = str(args, 'id')
    if (!id) throw new Error('id is required')
    return { removed: removeEntry(ctx.userId, id) }
  },
}

export const MEMORY_TOOLS: ToolDef[] = [getMemory, remember, updateMemory, forget]
