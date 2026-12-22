import type { FinancialSnapshot } from './types'
import type { Transaction, Budget, SavingsGoal, EmergencyFund, Borrowing, UserSettings } from '@/types'
import { format, parseISO, subDays, subMonths, differenceInCalendarDays } from 'date-fns'
import { isSavingsPlan } from '@/lib/budgetPlan'
import { getCycleRange } from '@/lib/cycle'
import { getCycleMonth } from '@/lib/utils'

interface StoreSnapshot {
  userId: string
  transactions: Transaction[]
  budgets: Budget[]
  savingsGoals: SavingsGoal[]
  emergencyFund: EmergencyFund | null
  borrowings: Borrowing[]
  settings: UserSettings | null
}

// Local dates, not UTC: in IST, toISOString() still reports yesterday until 5:30 AM
function getToday(): string {
  return format(new Date(), 'yyyy-MM-dd')
}

function get90DaysAgo(): string {
  return format(subDays(new Date(), 90), 'yyyy-MM-dd')
}

function inRange(t: Transaction, range: { start: string; end: string }): boolean {
  return t.date >= range.start && t.date <= range.end
}

function summarizeTxns(txns: Transaction[]) {
  const income = txns.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  let expenses = 0
  const byCategory: Record<string, number> = {}
  for (const t of txns) {
    if (t.type === 'expense') {
      expenses += t.amount
      byCategory[t.category] = (byCategory[t.category] ?? 0) + t.amount
    } else if (t.type === 'refund') {
      expenses -= t.amount
      byCategory[t.category] = (byCategory[t.category] ?? 0) - t.amount
    }
  }
  return { income, expenses, net: income - expenses, byCategory }
}

export function buildFinancialSnapshot(store: StoreSnapshot): FinancialSnapshot {
  const today = getToday()
  // "This month" is the salary cycle today falls in, same as the dashboard
  const currentMonth = getCycleMonth(store.settings)
  const lastMonth = format(subMonths(parseISO(`${currentMonth}-01`), 1), 'yyyy-MM')
  const thisRange = getCycleRange(currentMonth, store.settings)
  const lastRange = getCycleRange(lastMonth, store.settings)
  const cutoff = get90DaysAgo()

  const thisMonthTxns = store.transactions.filter(t => inRange(t, thisRange))
  const lastMonthTxns = store.transactions.filter(t => inRange(t, lastRange))
  const recentTxns = store.transactions
    .filter(t => t.date >= cutoff)
    .slice(0, 200)

  const thisMonthSummary = summarizeTxns(thisMonthTxns)
  const lastMonthSummary = summarizeTxns(lastMonthTxns)

  const thisMonthBudgets = store.budgets.filter(b => b.month === currentMonth && !isSavingsPlan(b))
  const budgetsWithSpent = thisMonthBudgets.map(b => ({
    category: b.category,
    month: b.month,
    planned: b.planned,
    spent: thisMonthSummary.byCategory[b.category] ?? 0,
  }))

  const goals = store.savingsGoals.map(g => ({
    name: g.name,
    emoji: g.emoji,
    target: g.targetAmount,
    current: g.currentAmount,
    pct: Math.round((g.currentAmount / (g.targetAmount || 1)) * 100),
  }))

  const ef = store.emergencyFund
    ? {
        target: store.emergencyFund.targetAmount,
        current: store.emergencyFund.currentBalance,
        pct: Math.round((store.emergencyFund.currentBalance / (store.emergencyFund.targetAmount || 1)) * 100),
      }
    : null

  const activeBorrowings = store.borrowings
    .filter(b => b.status !== 'repaid')
    .map(b => ({
      type: b.type,
      person: b.person,
      amount: b.amount,
      outstanding: b.amount - b.repaidAmount,
      dueDate: b.dueDate,
    }))

  // Collect unique categories from all transactions for the LLM
  const categorySet = new Set<string>()
  for (const t of store.transactions) {
    if (t.category) categorySet.add(t.category)
  }
  if (store.settings?.customCategories) {
    for (const c of store.settings.customCategories) categorySet.add(c)
  }
  const availableCategories = Array.from(categorySet).sort()

  return {
    userId: store.userId,
    currency: store.settings?.currency ?? '₹',
    today,
    currentMonth,
    settings: {
      monthlyIncomeTarget: store.settings?.monthlyIncomeTarget ?? 0,
      weeklyBudget: store.settings?.weeklyBudget ?? 0,
      emergencyFundTarget: store.settings?.emergencyFundTarget ?? 0,
    },
    thisMonth: {
      ...thisMonthSummary,
      start: thisRange.start,
      end: thisRange.end,
      daysLeft: Math.max(differenceInCalendarDays(parseISO(thisRange.end), parseISO(today)), 0),
    },
    lastMonth: { ...lastMonthSummary, start: lastRange.start, end: lastRange.end },
    recentTransactions: recentTxns.map(t => ({
      id: t.id,
      type: t.type,
      amount: t.amount,
      category: t.category,
      date: t.date,
      notes: t.notes ?? '',
    })),
    budgets: budgetsWithSpent,
    savingsGoals: goals,
    emergencyFund: ef,
    activeBorrowings,
    availableCategories,
  }
}
