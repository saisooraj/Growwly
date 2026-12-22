// Server-side reads for the AI tool server. Mirrors the queries in lib/firestore.ts, but through
// the Admin SDK: the tool server is called by the Claude CLI (or the Claude app), not by a
// signed-in browser. Read-only — nothing in this file writes.

import { adminDb } from '@/lib/firebaseAdmin'
import type {
  Transaction, Budget, Project, Borrowing, EmergencyFund, UserSettings,
  SavingsGoal, UpcomingExpense, UpcomingPayment, Asset, Liability, Task, Scribble,
} from '@/types'

async function byUser<T>(collection: string, userId: string): Promise<T[]> {
  const snap = await adminDb.collection(collection).where('userId', '==', userId).get()
  return snap.docs.map(d => ({ id: d.id, ...d.data() }) as T)
}

async function ownDoc<T>(collection: string, userId: string): Promise<T | null> {
  const snap = await adminDb.collection(collection).doc(userId).get()
  return snap.exists ? ({ id: snap.id, ...snap.data() } as T) : null
}

export interface UserData {
  transactions: Transaction[]      // newest first
  budgets: Budget[]
  projects: Project[]
  borrowings: Borrowing[]          // newest first
  emergencyFund: EmergencyFund | null
  settings: UserSettings | null
  savingsGoals: SavingsGoal[]
  upcomingExpenses: UpcomingExpense[]
  upcomingPayments: UpcomingPayment[]
  assets?: Asset[]                 // holdings and loans: sent by the local app only (wealth tools)
  liabilities?: Liability[]
  tasks?: Task[]                   // Plans and Scribbles: also local only (see ./notes)
  scribbles?: Scribble[]
}

export type LoadUserData = (userId: string) => Promise<UserData>

const globalCache = globalThis as typeof globalThis & {
  __growwlyToolData?: Map<string, { at: number; data: Promise<UserData> }>
  __growwlyProvidedData?: Map<string, UserData>
}

// ── Local chat: the browser's own copy ──────────────────────────────────────
// The app already holds all of this in its store, so /api/ai/chat receives it with each message
// and the local tool server answers from it. Local AI makes no Firestore reads at all.
// On globalThis so the chat route and the tool route share it even when bundled separately.
const provided = (globalCache.__growwlyProvidedData ??= new Map())

export function provideUserData(userId: string, data: UserData): void {
  provided.set(userId, data)
}

/** Validates the copy of the store the browser sent; null if it isn't one. */
export function parseProvidedData(raw: unknown): UserData | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!Array.isArray(r.transactions)) return null
  const list = <T,>(key: string) => (Array.isArray(r[key]) ? (r[key] as T[]) : [])
  const transactions = [...(r.transactions as Transaction[])]
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  return {
    transactions,
    budgets: list('budgets'),
    projects: list('projects'),
    borrowings: list('borrowings'),
    emergencyFund: (r.emergencyFund ?? null) as EmergencyFund | null,
    settings: (r.settings ?? null) as UserSettings | null,
    savingsGoals: list('savingsGoals'),
    upcomingExpenses: list('upcomingExpenses'),
    upcomingPayments: list('upcomingPayments'),
    assets: list('assets'),
    liabilities: list('liabilities'),
    tasks: list('tasks'),
    scribbles: list('scribbles'),
  }
}

export const loadProvidedUserData: LoadUserData = async userId => {
  const data = provided.get(userId)
  if (!data) throw new Error('No data from the app yet. Send the question again from Growwly.')
  return data
}

// ── Phone connector: Firestore, cached ──────────────────────────────────────
// A full load reads every document the user has (Firestore bills per document), so only the
// phone tools that need everything use it, and repeat calls within a few minutes reuse it.
const CACHE_MS = 5 * 60_000
const cache = (globalCache.__growwlyToolData ??= new Map())

export const loadUserData: LoadUserData = userId => {
  const hit = cache.get(userId)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data
  const data = readUserData(userId)
  cache.set(userId, { at: Date.now(), data })
  data.catch(() => cache.delete(userId))
  return data
}

/** Call after the user's data changed (e.g. a confirmed action) so the next tool call re-reads. */
export function invalidateUserData(userId: string): void {
  cache.delete(userId)
}

async function readUserData(userId: string): Promise<UserData> {
  const [transactions, budgets, projects, borrowings, emergencyFund, settings, savingsGoals, upcomingExpenses, upcomingPayments] =
    await Promise.all([
      byUser<Transaction>('transactions', userId),
      byUser<Budget>('budgets', userId),
      byUser<Project>('projects', userId),
      byUser<Borrowing>('borrowings', userId),
      ownDoc<EmergencyFund>('emergencyFunds', userId),
      ownDoc<UserSettings>('userSettings', userId),
      byUser<SavingsGoal>('savingsGoals', userId),
      byUser<UpcomingExpense>('upcoming', userId),
      byUser<UpcomingPayment>('upcomingPayments', userId),
    ])

  transactions.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
  borrowings.sort((a, b) => b.date.localeCompare(a.date))

  return { transactions, budgets, projects, borrowings, emergencyFund, settings, savingsGoals, upcomingExpenses, upcomingPayments }
}
