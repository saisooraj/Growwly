// How a transaction moves the Emergency Fund tracker (emergencyFunds/{uid}).
// The balance is a stored running total, so every add, edit, delete and undo of an
// Emergency Fund transaction has to move it by the same amount, or it drifts.

import { setEmergencyFund } from '@/lib/firestore'
import { EMERGENCY_FUND_VEHICLE } from '@/lib/utils'
import type { EmergencyFund, Transaction } from '@/types'

export interface EfMove { balance: number; used: number }

const NONE: EfMove = { balance: 0, used: 0 }

/** What logging this transaction does to the fund: a top-up adds to the balance, a withdrawal takes it out and counts as used */
export function efMoveOf(t: Pick<Transaction, 'type' | 'transferKind' | 'savingsVehicle' | 'amount'> | null | undefined): EfMove {
  if (!t || t.type !== 'transfer') return NONE
  const k = t.transferKind
  if (k === 'ef_withdrawal' && (!t.savingsVehicle || t.savingsVehicle === EMERGENCY_FUND_VEHICLE)) return { balance: -t.amount, used: t.amount }
  if (t.savingsVehicle !== EMERGENCY_FUND_VEHICLE) return NONE
  if (k === 'savings_contribution' || k === 'savings_transfer') return { balance: t.amount, used: 0 }
  if (k === 'savings_withdrawal') return { balance: -t.amount, used: t.amount }
  return NONE
}

export const touchesEf = (t: Parameters<typeof efMoveOf>[0]) => efMoveOf(t).balance !== 0

/** The move that takes `before` out and puts `after` in, for an edit (either may be null) */
export function efDiff(before: Parameters<typeof efMoveOf>[0], after: Parameters<typeof efMoveOf>[0]): EfMove {
  const a = efMoveOf(before), b = efMoveOf(after)
  return { balance: b.balance - a.balance, used: b.used - a.used }
}

/** Saves the fund moved by `move`. Neither figure goes below zero. Does nothing for a zero move. */
export async function applyEfMove(uid: string, fund: EmergencyFund | null, fallbackTarget: number, move: EfMove): Promise<void> {
  if (!move.balance && !move.used) return
  await setEmergencyFund(uid, {
    targetAmount: fund?.targetAmount ?? fallbackTarget,
    currentBalance: Math.max(0, (fund?.currentBalance ?? 0) + move.balance),
    usedAmount: Math.max(0, (fund?.usedAmount ?? 0) + move.used),
    lastUpdated: new Date().toISOString(),
  })
}

export const reverseMove = (m: EfMove): EfMove => ({ balance: -m.balance, used: -m.used })
