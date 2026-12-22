// Tools for the Claude phone connector (/api/mcp/[token]): log a transaction from a sentence in
// the Claude app, in two steps. preview_transaction validates it and holds it as pending for
// 10 minutes; confirm_transaction saves exactly what was previewed, once. Runs in production.
// The thinking happens in the user's Claude app; nothing here calls a model.

// Reads are kept small on purpose (Firestore bills per document): logging reads one settings
// document and one pending document. Only get_safe_to_spend loads everything, and it is cached.

import { randomUUID } from 'crypto'
import { adminDb } from '@/lib/firebaseAdmin'
import { getCycleMonth, EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '@/lib/utils'
import { computePulse } from '@/lib/pulse'
import type { Transaction, UserSettings } from '@/types'
import { invalidateUserData } from './data'
import { type ToolDef, formatDay, num, requireAmount, requireDate, round, str } from './registry'

const PENDING_COLLECTION = 'pendingActions'
const PENDING_MINUTES = 10
const UNDO_MINUTES = 15
export const CLAUDE_CHAT_SOURCE = 'claude-chat'

interface PendingTransaction {
  userId: string
  kind: 'add_transaction'
  payload: { type: 'income' | 'expense'; amount: number; category: string; date: string; notes: string }
  currency: string
  createdAt: string
  expiresAt: string
}

/** Today in IST as YYYY-MM-DD — the server runs in UTC on Vercel. */
function istToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

async function readSettings(userId: string): Promise<UserSettings | null> {
  const snap = await adminDb.collection('userSettings').doc(userId).get()
  return snap.exists ? (snap.data() as UserSettings) : null
}

function categoriesFor(settings: UserSettings | null): string[] {
  return Array.from(new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES, ...(settings?.customCategories ?? [])])).sort()
}

function describe(p: PendingTransaction['payload'], currency: string): string {
  const amount = `${currency}${Math.round(p.amount).toLocaleString('en-IN')}`
  return `${p.type === 'income' ? 'Income' : 'Expense'} ${amount} · ${p.category} · ${formatDay(p.date)}${p.notes ? ` · ${p.notes}` : ''}`
}

const previewTransaction: ToolDef = {
  name: 'preview_transaction',
  description:
    'Step 1 of logging an expense or income in Growwly. Validates it and returns a preview and a pendingId; saves nothing. ' +
    'Show the preview to the user and ask them to confirm. Call confirm_transaction only after they clearly say yes.',
  inputSchema: {
    type: 'object',
    properties: {
      type: { type: 'string', enum: ['expense', 'income'], description: 'Default expense' },
      amount: { type: 'number', description: 'In rupees' },
      category: { type: 'string', description: 'One of the user\'s categories (get_categories lists them)' },
      date: { type: 'string', description: 'YYYY-MM-DD. Leave out for today.' },
      notes: { type: 'string', description: 'Short description, e.g. the place or what it was' },
    },
    required: ['amount', 'category'],
    additionalProperties: false,
  },
  readOnly: false,
  async run(args, ctx) {
    const settings = await readSettings(ctx.userId)
    const currency = settings?.currency ?? '₹'
    const amount = requireAmount(num(args, 'amount'), 'amount')
    const wanted = str(args, 'category')
    const categories = categoriesFor(settings)
    const category = categories.find(c => c.toLowerCase() === wanted?.toLowerCase())
    if (!category) throw new Error(`Unknown category "${wanted ?? ''}". Use one of: ${categories.join(', ')}`)

    const today = istToday()
    const date = str(args, 'date') ? requireDate(str(args, 'date'), 'date') : today
    if (date > today) throw new Error('The date is in the future')

    const payload: PendingTransaction['payload'] = {
      type: args.type === 'income' ? 'income' : 'expense',
      amount, category, date,
      notes: (str(args, 'notes') ?? '').slice(0, 200),
    }
    const now = Date.now()
    const pendingId = randomUUID()
    const pending: PendingTransaction = {
      userId: ctx.userId,
      kind: 'add_transaction',
      payload,
      currency,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + PENDING_MINUTES * 60_000).toISOString(),
    }
    await adminDb.collection(PENDING_COLLECTION).doc(pendingId).set(pending)

    return {
      pendingId,
      preview: describe(payload, currency),
      expiresInMinutes: PENDING_MINUTES,
      next: 'Show the preview and ask the user to confirm. Nothing is saved yet.',
    }
  },
}

const confirmTransaction: ToolDef = {
  name: 'confirm_transaction',
  description:
    'Step 2: saves the transaction from preview_transaction. Call only after the user clearly confirmed that preview. ' +
    'A pendingId works once and expires after 10 minutes.',
  inputSchema: {
    type: 'object',
    properties: { pendingId: { type: 'string' } },
    required: ['pendingId'],
    additionalProperties: false,
  },
  readOnly: false,
  async run(args, ctx) {
    const pendingId = str(args, 'pendingId')
    if (!pendingId) throw new Error('pendingId is required')
    const pendingRef = adminDb.collection(PENDING_COLLECTION).doc(pendingId)
    const txRef = adminDb.collection('transactions').doc()

    // In a transaction so a repeated confirm can never save twice
    const saved = await adminDb.runTransaction(async tx => {
      const snap = await tx.get(pendingRef)
      const pending = snap.exists ? (snap.data() as PendingTransaction) : null
      if (!pending || pending.userId !== ctx.userId) throw new Error('That preview was not found or was already saved. Preview it again.')
      if (pending.expiresAt < new Date().toISOString()) {
        tx.delete(pendingRef)
        throw new Error(`That preview expired after ${PENDING_MINUTES} minutes. Preview it again.`)
      }
      tx.set(txRef, { ...pending.payload, userId: ctx.userId, createdAt: new Date().toISOString(), source: CLAUDE_CHAT_SOURCE })
      tx.delete(pendingRef)
      return pending
    })
    invalidateUserData(ctx.userId)

    return { saved: true, transactionId: txRef.id, summary: describe(saved.payload, saved.currency) }
  },
}

const undoLast: ToolDef = {
  name: 'undo_last',
  description: `Deletes the most recent transaction logged through Claude, if it was saved in the last ${UNDO_MINUTES} minutes. Use only when the user asks to undo.`,
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  readOnly: false,
  destructive: true,
  async run(_args, ctx) {
    // Reads only the transactions logged through Claude, not the user's whole history
    const snap = await adminDb.collection('transactions')
      .where('userId', '==', ctx.userId)
      .where('source', '==', CLAUDE_CHAT_SOURCE)
      .get()
    const cutoff = new Date(Date.now() - UNDO_MINUTES * 60_000).toISOString()
    const last = snap.docs
      .map(doc => ({ id: doc.id, ...doc.data() }) as Transaction)
      .filter(t => t.createdAt >= cutoff)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
    if (!last) throw new Error(`Nothing logged through Claude in the last ${UNDO_MINUTES} minutes`)
    await adminDb.collection('transactions').doc(last.id).delete()
    invalidateUserData(ctx.userId)
    const currency = (await readSettings(ctx.userId))?.currency ?? '₹'
    return {
      deleted: true,
      summary: describe({ type: last.type === 'income' ? 'income' : 'expense', amount: last.amount, category: last.category, date: last.date, notes: last.notes }, currency),
    }
  },
}

const getSafeToSpend: ToolDef = {
  name: 'get_safe_to_spend',
  description: "How much the user can still spend: today's spend, this cycle's spend, free cash, the daily budget and days left.",
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  readOnly: true,
  async run(_args, ctx) {
    // The one phone tool that needs everything: a full load, reused for a few minutes
    const d = await ctx.load(ctx.userId)
    const month = getCycleMonth(d.settings)
    const pulse = computePulse({
      transactions: d.transactions,
      settings: d.settings,
      budgets: d.budgets,
      emergencyFund: d.emergencyFund,
      savingsGoals: d.savingsGoals,
      projects: d.projects,
      borrowings: d.borrowings,
      upcomingExpenses: d.upcomingExpenses,
      upcomingPayments: d.upcomingPayments,
      selectedMonth: month,
    })
    const today = istToday()
    const spentToday = d.transactions
      .filter(t => t.date === today && t.type === 'expense')
      .reduce((s, t) => s + t.amount, 0)
    const c = pulse.cashPosition
    return {
      today,
      spentToday: round(spentToday),
      cycleMonth: month,
      spentThisCycle: round(c.monthExpenses),
      freeCash: round(c.freeCash),
      dailyBudget: round(c.dailyBudget),
      daysLeft: c.daysLeft,
      upcomingBillsAndSavingsNext30Days: round(c.upcomingTotal),
    }
  },
}

const getCategories: ToolDef = {
  name: 'get_categories',
  description: 'The category names the user can log against.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  readOnly: true,
  async run(_args, ctx) {
    return { categories: categoriesFor(await readSettings(ctx.userId)) }
  },
}

export const PHONE_TOOLS: ToolDef[] = [previewTransaction, confirmTransaction, undoLast, getSafeToSpend, getCategories]

export const PHONE_INSTRUCTIONS =
  'Growwly is the user\'s personal finance app (amounts in rupees). To log money: call preview_transaction, ' +
  'show the preview, and call confirm_transaction only after the user says yes. Never confirm without a yes. ' +
  'Pick the closest existing category; call get_categories if unsure.'
