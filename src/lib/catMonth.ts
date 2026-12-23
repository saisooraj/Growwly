// The last finished month, for the Cat theme's celebration and share card.

import type { Borrowing, Budget, Transaction, UserSettings } from '@/types'
import { buildBudgetPlan } from './budgetPlan'
import { getMonthsEndingAt } from './spendingAnalytics'
import { buildMonthlySummary, getCycleMonth, getTransactionsForMonth } from './utils'

export interface FinishedMonth {
  month: string               // YYYY-MM
  underBy: number | null      // ₹ left of the spending budget with everything counted; null if there was no budget or it went over
  savedPct: number | null     // share of that month's income moved into savings (the Savings card's "Saved")
}

export function finishedMonth(
  transactions: Transaction[], budgets: Budget[], settings: UserSettings | null, borrowings: Borrowing[],
): FinishedMonth {
  const month = getMonthsEndingAt(getCycleMonth(settings), 2)[0]
  const { totals } = buildBudgetPlan(transactions, budgets, settings, month, borrowings)
  // Spending outside any budget counts too, or a month could look better than it was
  const left = totals.spendPlanned - totals.spendBudgeted - totals.spendUnbudgeted
  // A month hardly logged isn't a month under budget
  const entries = getTransactionsForMonth(transactions, month, settings).filter(t => t.type === 'expense').length

  const s = buildMonthlySummary(transactions, month, settings, borrowings)
  const saved = s.savingsContributed - s.savingsWithdrawn
  const pct = s.totalIncome > 0 ? Math.round((saved / s.totalIncome) * 100) : 0
  return {
    month,
    underBy: totals.spendPlanned > 0 && entries >= 10 && left >= 1 ? left : null,
    // Over 100% means older money was moved, which isn't a share of the month's income
    savedPct: pct >= 1 && pct <= 100 ? pct : null,
  }
}
