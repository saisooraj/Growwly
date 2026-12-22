// Saved AI results. Claude generates them on the laptop (next dev); production only reads them,
// so the phone shows the last result with its date. One document per user per feature.

import { doc, getDoc, setDoc } from 'firebase/firestore'
import { db } from '../firebase'
import type { Transaction, Budget, SavingsGoal, Borrowing, UpcomingExpense, EmergencyFund } from '@/types'
import type { SavedAiFeature as AiFeature } from './features/types'

export interface AiOutput<T> {
  userId: string
  feature: AiFeature
  data: T
  model: string
  fingerprint: string   // the user's data when this was generated; a different value means out of date
  generatedAt: string
}

const docId = (userId: string, feature: AiFeature) => `${userId}_${feature}`

export async function getAiOutput<T>(userId: string, feature: AiFeature): Promise<AiOutput<T> | null> {
  const snap = await getDoc(doc(db, 'aiOutputs', docId(userId, feature)))
  return snap.exists() ? (snap.data() as AiOutput<T>) : null
}

export async function saveAiOutput<T>(
  userId: string,
  feature: AiFeature,
  data: T,
  model: string,
  fingerprint: string,
): Promise<AiOutput<T>> {
  const output: AiOutput<T> = { userId, feature, data, model, fingerprint, generatedAt: new Date().toISOString() }
  await setDoc(doc(db, 'aiOutputs', docId(userId, feature)), output)
  return output
}

interface FingerprintInput {
  transactions: Transaction[]
  budgets: Budget[]
  savingsGoals: SavingsGoal[]
  borrowings: Borrowing[]
  upcomingExpenses: UpcomingExpense[]
  emergencyFund: EmergencyFund | null
}

/** A short string that changes whenever the data an AI result was based on changes. */
export function dataFingerprint(d: FingerprintInput): string {
  const parts = [
    d.transactions.length,
    d.transactions.reduce((sum, t) => sum + t.amount, 0).toFixed(2),
    d.transactions.reduce((max, t) => (t.createdAt > max ? t.createdAt : max), ''),
    d.budgets.map(b => `${b.month}:${b.category}:${b.planned}`).sort().join(','),
    d.savingsGoals.map(g => `${g.id}:${g.currentAmount}:${g.targetAmount}`).sort().join(','),
    d.borrowings.map(b => `${b.id}:${b.repaidAmount}:${b.status}`).sort().join(','),
    d.upcomingExpenses.map(u => `${u.id}:${u.amount}:${u.dueDate}`).sort().join(','),
    d.emergencyFund ? `${d.emergencyFund.currentBalance}:${d.emergencyFund.targetAmount}` : '',
  ].join('|')
  // FNV-1a: enough to tell "changed" from "unchanged", nothing more
  let h = 0x811c9dc5
  for (let i = 0; i < parts.length; i++) {
    h ^= parts.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}
