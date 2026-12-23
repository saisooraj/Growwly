// What the live chat (/chat, Groq) is told about the user's money. Every figure comes from the
// calculations the app's own screens use, so the chat and the dashboard never disagree.

import type { FinancialSnapshot, MonthFlows } from './types'
import type {
  Transaction, Budget, SavingsGoal, EmergencyFund, Borrowing, UserSettings, Project, UpcomingExpense, UpcomingPayment, Scribble,
} from '@/types'
import { addDays, format, isBefore, parseISO, subDays, subMonths, differenceInCalendarDays } from 'date-fns'
import { buildBudgetPlan } from '@/lib/budgetPlan'
import { computePulse } from '@/lib/pulse'
import { getCycleRange } from '@/lib/cycle'
import { buildMonthlySummary, computeProjectPaid, getCycleMonth, getTransactionsForMonth } from '@/lib/utils'

interface StoreSnapshot {
  userId: string
  transactions: Transaction[]
  budgets: Budget[]
  savingsGoals: SavingsGoal[]
  emergencyFund: EmergencyFund | null
  borrowings: Borrowing[]
  settings: UserSettings | null
  projects: Project[]
  upcomingExpenses: UpcomingExpense[]
  upcomingPayments: UpcomingPayment[]
  scribbles: Scribble[]
}

const EARLIER_MONTHS = 4

// A transfer's category is always "Other", so say what it was instead
function categoryOf(t: Transaction): string {
  if (t.type !== 'transfer') return t.category
  const who = t.loanPerson ? ` ${t.loanPerson}` : ''
  switch (t.transferKind) {
    case 'savings_contribution':
    case 'savings_transfer':         return `into ${t.savingsVehicle || 'savings'}`
    case 'savings_withdrawal':       return `out of ${t.savingsVehicle || 'savings'}`
    case 'ef_withdrawal':            return 'out of Emergency Fund'
    case 'loan_given':               return `lent${who}`
    case 'loan_repayment_received':  return `got back${who}`
    case 'loan_repayment_paid':      return `repaid${who}`
    default:                         return t.category
  }
}

export function buildFinancialSnapshot(store: StoreSnapshot): FinancialSnapshot {
  const { transactions, budgets, settings, borrowings } = store
  const now = new Date()
  const today = format(now, 'yyyy-MM-dd')   // local, not UTC: in IST, toISOString() is still yesterday until 5:30 AM
  // "This month" is the salary cycle today falls in, same as the dashboard
  const currentMonth = getCycleMonth(settings)
  const monthsAgo = (n: number) => format(subMonths(parseISO(`${currentMonth}-01`), n), 'yyyy-MM')

  const pulseOf = (selectedMonth: string) => computePulse({
    transactions, settings, budgets, emergencyFund: store.emergencyFund, savingsGoals: store.savingsGoals, projects: store.projects,
    borrowings, upcomingExpenses: store.upcomingExpenses, upcomingPayments: store.upcomingPayments, selectedMonth,
  })
  const monthOf = (month: string, pulse = pulseOf(month)) => {
    const s = buildMonthlySummary(transactions, month, settings, borrowings)
    const savedInto: Record<string, number> = {}
    for (const t of getTransactionsForMonth(transactions, month, settings)) {
      if (t.transferKind !== 'savings_contribution' && t.transferKind !== 'savings_transfer') continue
      const name = t.savingsVehicle || 'Other savings'
      savedInto[name] = (savedInto[name] ?? 0) + t.amount
    }
    const flows: MonthFlows = {
      savedIn: s.savingsContributed, savedOut: s.savingsWithdrawn, savedInto, lentNotBack: s.lentOut, repaidToYou: s.repaymentIn,
      borrowed: s.totalBorrowed, youRepaid: s.repaymentPaid,
      carryForward: pulse.cashPosition.carryForward, netCashflow: pulse.cashPosition.surplusNet,
    }
    const { start, end } = getCycleRange(month, settings)
    return { income: s.totalIncome, expenses: s.totalExpenses, net: s.totalIncome - s.totalExpenses, byCategory: s.byCategory as Record<string, number>, start, end, flows }
  }

  const pulse = pulseOf(currentMonth)
  const cash = pulse.cashPosition
  const thisMonth = monthOf(currentMonth, pulse)

  // Expected income isn't in Pulse's list, so it's picked with the same rule (due within 30 days, not fully received)
  const paid = new Map<string, number>()
  for (const p of store.upcomingPayments) paid.set(p.upcomingId, (paid.get(p.upcomingId) ?? 0) + p.amount)
  const expected = store.upcomingExpenses
    .filter(u => u.flowType === 'income' && isBefore(parseISO(u.dueDate), addDays(now, 30)))
    .map(u => ({ label: u.label, kind: 'expected in' as const, amount: u.amount - (paid.get(u.id) ?? 0), date: u.dueDate, overdue: u.dueDate < today }))
    .filter(u => u.amount > 0)
  const due = pulse.upcoming.map(u => ({
    label: u.label, kind: u.type === 'savings' ? 'saving' as const : u.type === 'borrowing' ? 'loan' as const : 'bill' as const,
    amount: u.amount, date: u.dueDate, overdue: u.isOverdue,
  }))

  const plan = buildBudgetPlan(transactions, budgets, settings, currentMonth, borrowings)
  const cutoff = format(subDays(now, 90), 'yyyy-MM-dd')
  const waiting = store.scribbles.filter(s => s.status === 'pending')

  const categorySet = new Set<string>(settings?.customCategories ?? [])
  for (const t of transactions) if (t.category) categorySet.add(t.category)

  const pct = (part: number, whole: number) => Math.round((part / (whole || 1)) * 100)

  return {
    userId: store.userId,
    currency: settings?.currency ?? '₹',
    today,
    currentMonth,
    settings: {
      monthlyIncomeTarget: settings?.monthlyIncomeTarget ?? 0,
      weeklyBudget: settings?.weeklyBudget ?? 0,
      emergencyFundTarget: settings?.emergencyFundTarget ?? 0,
    },
    thisMonth: { ...thisMonth, daysLeft: Math.max(differenceInCalendarDays(parseISO(thisMonth.end), parseISO(today)), 0) },
    lastMonth: monthOf(monthsAgo(1)),
    freeCash: {
      amount: cash.freeCash,
      shortBy: Math.max(cash.upcomingTotal - cash.surplusNet, 0),
      perDay: cash.dailyBudget,
      days: cash.daysLeft,
      dueTotal: cash.upcomingTotal,
    },
    due: [...due, ...expected].sort((a, b) => a.date.localeCompare(b.date)),
    earlierMonths: Array.from({ length: EARLIER_MONTHS }, (_, i) => monthsAgo(i + 2))
      .filter(m => getTransactionsForMonth(transactions, m, settings).length > 0)
      .map(m => {
        const s = buildMonthlySummary(transactions, m, settings, borrowings)
        return { month: m, income: s.totalIncome, spent: s.totalExpenses, saved: s.savingsContributed - s.savingsWithdrawn, byCategory: s.byCategory as Record<string, number> }
      }),
    projects: store.projects.filter(p => p.status !== 'completed')
      .map(p => ({ name: p.name, budget: p.totalBudget, paid: computeProjectPaid(transactions, p.id) })),
    ...(waiting.length ? { scribblesWaiting: { count: waiting.length, total: waiting.reduce((s, x) => s + x.amount, 0) } } : {}),
    recentTransactions: transactions.filter(t => t.date >= cutoff).slice(0, 200)
      .map(t => ({ id: t.id, type: t.type, amount: t.amount, category: categoryOf(t), date: t.date, notes: t.notes ?? '' })),
    // Rows as the Planning page has them, savings budgets included
    budgets: plan.groups.flatMap(g => [...g.rows, ...g.hidden]).filter(r => r.planned > 0).map(r => ({
      category: r.name, month: currentMonth, planned: r.planned, spent: r.actual, ...(r.bucket === 'savings' ? { saving: true } : {}),
    })),
    savingsGoals: store.savingsGoals.map(g => ({
      name: g.name, emoji: g.emoji, target: g.targetAmount, current: g.currentAmount, pct: pct(g.currentAmount, g.targetAmount),
    })),
    emergencyFund: store.emergencyFund
      ? { target: store.emergencyFund.targetAmount, current: store.emergencyFund.currentBalance, pct: pct(store.emergencyFund.currentBalance, store.emergencyFund.targetAmount) }
      : null,
    activeBorrowings: borrowings.filter(b => b.status !== 'repaid').map(b => ({
      type: b.type, person: b.person, amount: b.amount, outstanding: b.amount - b.repaidAmount, dueDate: b.dueDate,
    })),
    availableCategories: Array.from(categorySet).sort(),
  }
}
