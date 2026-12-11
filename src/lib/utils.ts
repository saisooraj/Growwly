import { type ClassValue, clsx } from 'clsx'
import { format, subDays, startOfWeek, endOfWeek, parseISO, isWithinInterval } from 'date-fns'
import type { Transaction, MonthlySummary, Category, UserSettings, Borrowing } from '@/types'
import { getCycleRange, getCycleMonthForDate } from './cycle'

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs)
}

// Compact amounts for tight spots: ₹950, ₹12.5K, ₹4.8L, ₹2.35Cr. Negatives get a leading minus
// ("−₹1.8L"). A value that would round up to the next tier's threshold moves up a tier, so
// 99,999 reads "₹1L", not "₹100K".
const COMPACT_TIERS = [
  { div: 1e7, suffix: 'Cr', dp: 2 },
  { div: 1e5, suffix: 'L', dp: 1 },
  { div: 1e3, suffix: 'K', dp: 1 },
] as const

function roundTo(n: number, dp: number) {
  const f = 10 ** dp
  return Math.round(n * f) / f
}

export function formatCurrency(amount: number, currency = '₹'): string {
  if (!Number.isFinite(amount)) amount = 0
  const sign = amount < 0 && roundTo(Math.abs(amount), 0) !== 0 ? '−' : ''
  const a = Math.abs(amount)
  let i: number = COMPACT_TIERS.findIndex(t => a >= t.div)
  if (i === -1) {
    if (roundTo(a, 0) < 1000) return `${sign}${currency}${roundTo(a, 0)}`
    i = COMPACT_TIERS.length - 1
  }
  while (i > 0 && roundTo(a / COMPACT_TIERS[i].div, COMPACT_TIERS[i].dp) * COMPACT_TIERS[i].div >= COMPACT_TIERS[i - 1].div) i--
  const t = COMPACT_TIERS[i]
  return `${sign}${currency}${roundTo(a / t.div, t.dp)}${t.suffix}`
}

// Exact amounts: whole rupees show no decimals (₹500), anything else shows exactly two (₹1,234.50).
// Float noise like 0.1 + 0.2 is rounded away first.
export function formatCurrencyFull(amount: number, currency = '₹'): string {
  if (!Number.isFinite(amount)) amount = 0
  const a = roundTo(Math.abs(amount), 2)
  const sign = amount < 0 && a !== 0 ? '−' : ''
  const whole = Number.isInteger(a)
  return `${sign}${currency}${a.toLocaleString('en-IN', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  })}`
}

export function getCurrentMonth(): string {
  return format(new Date(), 'yyyy-MM')
}

// Returns the budget-month label that today actually falls in, respecting the
// salary cycle. e.g. on June 30 with a fixed-day-30 cycle, returns "2026-07".
export function getCycleMonth(settings?: UserSettings | null): string {
  return getCycleMonthForDate(format(new Date(), 'yyyy-MM-dd'), settings)
}

export function getMonthLabel(month: string): string {
  return format(parseISO(`${month}-01`), 'MMMM yyyy')
}

export function getTransactionsForMonth(
  transactions: Transaction[],
  month: string,
  settings?: UserSettings | null
): Transaction[] {
  const { start, end } = getCycleRange(month, settings)
  return transactions.filter((t) =>
    isWithinInterval(parseISO(t.date), { start: parseISO(start), end: parseISO(end) })
  )
}

export function getTransactionsForWeek(
  transactions: Transaction[],
  date: Date = new Date()
): Transaction[] {
  const start = startOfWeek(date, { weekStartsOn: 1 })
  const end = endOfWeek(date, { weekStartsOn: 1 })
  return transactions.filter((t) => {
    const d = parseISO(t.date)
    return isWithinInterval(d, { start, end })
  })
}

export function buildMonthlySummary(
  transactions: Transaction[],
  month: string,
  settings?: UserSettings | null,
  borrowings?: Borrowing[] | null
): MonthlySummary {
  const { start, end } = getCycleRange(month, settings)
  const monthTxs = getTransactionsForMonth(transactions, month, settings)
  const byCategory: Record<string, number> = {}
  let totalIncome = 0
  let totalExpenses = 0

  let repaymentReceived  = 0  // lent money came back
  let repaymentPaid      = 0  // borrowed money repaid by you
  let savingsContributed = 0  // cash moved into savings vehicles (out of pocket)
  let savingsWithdrawn   = 0  // cash pulled back out of savings (incl. legacy EF withdrawals)

  // Per-person loan flows this cycle, so lending and getting it back in the same
  // cycle can cancel out (see lentOut / repaymentIn below)
  const borrowingPerson = new Map((borrowings ?? []).map(b => [b.id, b.person]))
  const personKey = (name?: string) => name?.trim().toLowerCase() || '\0unknown'
  const receivedByPerson = new Map<string, number>()
  const addReceived = (name: string | undefined, amt: number) => {
    const k = personKey(name)
    receivedByPerson.set(k, (receivedByPerson.get(k) ?? 0) + amt)
  }

  for (const t of monthTxs) {
    if (t.type === 'transfer') {
      if (t.transferKind === 'loan_repayment_received') {
        repaymentReceived += t.amount
        addReceived(t.loanPerson ?? (t.borrowingId ? borrowingPerson.get(t.borrowingId) : undefined), t.amount)
      }
      if (t.transferKind === 'loan_repayment_paid')     repaymentPaid     += t.amount
      if (t.transferKind === 'savings_contribution' || t.transferKind === 'savings_transfer') savingsContributed += t.amount
      if (t.transferKind === 'savings_withdrawal'   || t.transferKind === 'ef_withdrawal')    savingsWithdrawn   += t.amount
      continue
    }
    if (t.type === 'income') {
      totalIncome += t.amount
    } else if (t.type === 'refund') {
      totalExpenses -= t.amount
      byCategory[t.category] = (byCategory[t.category] ?? 0) - t.amount
    } else {
      totalExpenses += t.amount
      byCategory[t.category] = (byCategory[t.category] ?? 0) + t.amount
      if (t.settledBorrowingId || t.settledPerson) {
        // The debt holder paid for this expense (bank unchanged), so also credit the
        // portion that settled debt as repayment received — the two cancel in cashNet,
        // giving a net-zero effect on cashflow. Any remainder stays a plain expense.
        repaymentReceived += t.settledAmount ?? t.amount
        addReceived(t.settledPerson ?? (t.settledBorrowingId ? borrowingPerson.get(t.settledBorrowingId) : undefined), t.settledAmount ?? t.amount)
      }
    }
  }

  let totalLent = 0
  let totalBorrowed = 0
  let lentOutstanding = 0
  let borrowedOutstanding = 0
  const lentByPerson = new Map<string, number>()
  if (borrowings) {
    for (const b of borrowings) {
      if (b.date < start || b.date > end) continue
      if (b.type === 'lent') {
        totalLent += b.amount
        lentOutstanding += (b.amount - b.repaidAmount)
        const k = personKey(b.person)
        lentByPerson.set(k, (lentByPerson.get(k) ?? 0) + b.amount)
      } else {
        totalBorrowed += b.amount
        borrowedOutstanding += (b.amount - b.repaidAmount)
      }
    }
  }

  // Net each person's lending against their repayments within this cycle only, so a
  // loan that came back the same cycle shows nowhere, while a repayment of an older
  // loan shows as money in. lentOut − repaymentIn always equals totalLent − repaymentReceived,
  // so In/Out breakdowns built from these add up to cashNet.
  let lentOut = 0
  let repaymentIn = 0
  const people = Array.from(lentByPerson.keys())
    .concat(Array.from(receivedByPerson.keys()).filter(k => !lentByPerson.has(k)))
  for (const k of people) {
    const lent = lentByPerson.get(k) ?? 0
    const received = receivedByPerson.get(k) ?? 0
    const netted = Math.min(lent, received)
    lentOut += lent - netted
    repaymentIn += received - netted
  }

  const net     = totalIncome - totalExpenses
  const cashNet = net - totalLent + totalBorrowed + repaymentReceived - repaymentPaid
                  + savingsWithdrawn - savingsContributed

  return {
    month,
    totalIncome,
    totalExpenses,
    net,
    cashNet,
    totalLent,
    totalBorrowed,
    lentOutstanding,
    borrowedOutstanding,
    repaymentReceived,
    repaymentPaid,
    lentOut,
    repaymentIn,
    savingsContributed,
    savingsWithdrawn,
    byCategory: byCategory as Record<Category, number>,
  }
}

export function getLast6Months(): string[] {
  const months: string[] = []
  const now = new Date()
  // 5 past months + current + next = always allows navigating into the upcoming cycle
  for (let i = 5; i >= -1; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    months.push(format(d, 'yyyy-MM'))
  }
  return months
}

// Chains carry forward across all months in the list, so that a month's surplus
// includes the carry forward it itself received (e.g. July's real surplus ₹1,766
// carries to August even though July's raw cashNet is negative).
export function computeCarryForward(
  months: string[],
  transactions: Transaction[],
  settings?: UserSettings | null,
  borrowings?: Borrowing[] | null
): number {
  let cf = 0
  for (const month of months) {
    const sum = buildMonthlySummary(transactions, month, settings, borrowings)
    cf = Math.max(0, sum.cashNet + cf)
  }
  return cf
}

export function getBudgetStatus(actual: number, planned: number): 'on-track' | 'warning' | 'at-limit' | 'over' {
  if (planned === 0) return 'on-track'
  const ratio = actual / planned
  if (ratio <= 0.85) return 'on-track'
  if (ratio < 1.0) return 'warning'
  if (ratio === 1.0) return 'at-limit'
  return 'over'
}

export const STATUS_COLORS = {
  'on-track': { pill: 'good',    bar: 'var(--good)', label: 'On Track' },
  'warning':  { pill: 'warn',    bar: 'var(--warn)', label: 'Near Limit' },
  'at-limit': { pill: 'info',    bar: 'var(--info)', label: 'Limit Touched' },
  'over':     { pill: 'bad',     bar: 'var(--bad)',  label: 'Over Budget' },
} as const

export const TRANSFER_KINDS = [
  {
    id: 'loan_given' as const,
    label: 'Loan Given',
    sub: 'You lent money to someone',
    dir: 'out' as const,
  },
  {
    id: 'loan_repayment_received' as const,
    label: 'Repayment Received',
    sub: 'Someone paid you back',
    dir: 'in' as const,
  },
  {
    id: 'loan_repayment_paid' as const,
    label: 'Loan Repaid',
    sub: 'You repaid money you owed',
    dir: 'out' as const,
  },
] as const

// ── Savings ────────────────────────────────────────────────────────────────
// Savings movements are stored as transfers (so they stay out of income/expense
// totals) but reduce/raise true cash flow. A contribution moves cash into a
// vehicle; a withdrawal pulls it back out.

export const SAVINGS_KINDS = [
  {
    id: 'savings_contribution' as const,
    label: 'Contribution',
    sub: 'Money moved into savings',
    dir: 'out' as const,
  },
  {
    id: 'savings_withdrawal' as const,
    label: 'Withdrawal',
    sub: 'Money pulled back out',
    dir: 'in' as const,
  },
] as const

// Default vehicle names. Names intentionally match the legacy expense categories
// they replace (Emergency Fund, SIP / Investments, Gold) so migration is lossless.
export const SAVINGS_VEHICLES: string[] = [
  'Emergency Fund',
  'SIP / Investments',
  'Stocks',
  'PF / EPF',
  'Gold',
  'Fixed Deposit',
  'Recurring Deposit',
  'Post Office',
  'NPS',
  'Other Savings',
]

export const EMERGENCY_FUND_VEHICLE = 'Emergency Fund'

const SAVINGS_KIND_IDS = new Set<string>(['savings_contribution', 'savings_withdrawal', 'savings_transfer', 'ef_withdrawal'])

export function isSavingsTransfer(t: Pick<Transaction, 'type' | 'transferKind'>): boolean {
  return t.type === 'transfer' && !!t.transferKind && SAVINGS_KIND_IDS.has(t.transferKind)
}

/** Unified display metadata for any transfer row (loan or savings). */
export function getTransferDisplay(tx: Pick<Transaction, 'transferKind' | 'savingsVehicle'>):
  { label: string; dir: 'in' | 'out'; isSavings: boolean } {
  const k = tx.transferKind
  if (k === 'savings_contribution' || k === 'savings_transfer')
    return { label: tx.savingsVehicle || 'Savings', dir: 'out', isSavings: true }
  if (k === 'savings_withdrawal' || k === 'ef_withdrawal')
    return { label: tx.savingsVehicle || EMERGENCY_FUND_VEHICLE, dir: 'in', isSavings: true }
  const loan = TRANSFER_KINDS.find(t => t.id === k)
  return { label: loan?.label ?? 'Transfer', dir: loan?.dir ?? 'out', isSavings: false }
}

/** All-time balance per savings vehicle: opening balance + contributions − withdrawals. */
export function buildSavingsByVehicle(
  transactions: Transaction[],
  openingBalances: Record<string, number> = {},
): Record<string, { opening: number; contributed: number; withdrawn: number; balance: number }> {
  const out: Record<string, { opening: number; contributed: number; withdrawn: number; balance: number }> = {}

  // Seed opening balances first
  for (const [vehicle, opening] of Object.entries(openingBalances)) {
    if (opening > 0) out[vehicle] = { opening, contributed: 0, withdrawn: 0, balance: opening }
  }

  for (const t of transactions) {
    if (!isSavingsTransfer(t)) continue
    const vehicle = t.savingsVehicle
      || (t.transferKind === 'ef_withdrawal' ? EMERGENCY_FUND_VEHICLE : 'Other Savings')
    const opening = openingBalances[vehicle] ?? 0
    const row = out[vehicle] ?? { opening, contributed: 0, withdrawn: 0, balance: opening }
    const { dir } = getTransferDisplay(t)
    if (dir === 'out') row.contributed += t.amount
    else row.withdrawn += t.amount
    row.balance = row.opening + row.contributed - row.withdrawn
    out[vehicle] = row
  }
  return out
}

export const EXPENSE_CATEGORIES: Category[] = [
  'Food & Dining',
  'Groceries',
  'Transport',
  'Fuel',
  'Entertainment',
  'Shopping',
  'Healthcare',
  'Utilities',
  'Subscriptions',
  'Personal Care',
  'Education',
  'Travel',
  'Trips & Holidays',
  'Fitness',
  'Home & Maintenance',
  'Insurance',
  'Gifts & Donations',
  'Living Expenses',
  'Rent / Deposit',
  'Gold',
  'Construction',
  'Family',
  'Family Events',
  'Pets',
  'Food with Her',
  'Treat',
  'Office Expense',
  'Relationship',
  'Covered for Others',
  'Other',
]

export const INCOME_CATEGORIES: Category[] = [
  'Salary',
  'Freelance',
  'Business',
  'Rental Income',
  'Dividends / Interest',
  'Bonus / Gift',
  'Other Income',
]


export const CATEGORY_COLORS: Record<string, string> = {
  'Food & Dining': '#f97316',
  'Groceries': '#84cc16',
  'Transport': '#6366f1',
  'Fuel': '#f59e0b',
  'Entertainment': '#a855f7',
  'Shopping': '#ec4899',
  'Healthcare': '#14b8a6',
  'Utilities': '#3b82f6',
  'Subscriptions': '#8b5cf6',
  'Personal Care': '#f472b6',
  'Education': '#0ea5e9',
  'Travel': '#06b6d4',
  'Trips & Holidays': '#eab308',
  'Fitness': '#22c55e',
  'Home & Maintenance': '#78716c',
  'Insurance': '#64748b',
  'Gifts & Donations': '#e879f9',
  'Living Expenses': '#6366f1',
  'Rent / Deposit': '#f59e0b',
  'SIP / Investments': '#10b981',
  'Gold': '#f97316',
  'Construction': '#ef4444',
  'Family': '#10b981',
  'Family Events': '#8b5cf6',
  'Pets': '#b45309',
  'Borrowed / Loan': '#ec4899',
  'Emergency Fund': '#14b8a6',
  'Food with Her': '#f43f5e',
  'Treat': '#f59e0b',
  'Office Expense': '#0ea5e9',
  'Relationship': '#e11d48',
  'Covered for Others': '#f97316',
  'Other': '#94a3b8',
  'Salary': '#22c55e',
  'Freelance': '#3b82f6',
  'Business': '#0ea5e9',
  'Rental Income': '#10b981',
  'Dividends / Interest': '#84cc16',
  'Bonus / Gift': '#f97316',
  'Other Income': '#84cc16',
}

export function computeMoneyStreak(transactions: Transaction[], noSpendDays: string[]): number {
  const txDates    = new Set(transactions.map(t => t.date))
  const noSpendSet = new Set(noSpendDays)
  let streak = 0
  for (let i = 1; i <= 365; i++) {
    const d = format(subDays(new Date(), i), 'yyyy-MM-dd')
    if (txDates.has(d) || noSpendSet.has(d)) streak++
    else break
  }
  return streak
}

export function computeLongestMoneyStreak(transactions: Transaction[], noSpendDays: string[]): number {
  const all = Array.from(new Set(transactions.map(t => t.date).concat(noSpendDays))).sort()
  let longest = 0, current = 0
  for (let i = 0; i < all.length; i++) {
    if (i === 0) { current = 1; longest = 1; continue }
    const diff = Math.round((parseISO(all[i]).getTime() - parseISO(all[i - 1]).getTime()) / 86400000)
    current = diff === 1 ? current + 1 : 1
    longest = Math.max(longest, current)
  }
  return longest
}

/** Whether a transaction moves money toward its project: expenses, refunds against them, and
 *  savings contributions. A withdrawal is cash coming back, so it never counts — whatever it's
 *  spent on is its own expense. */
export function countsTowardProject(t: Pick<Transaction, 'type' | 'transferKind'>): boolean {
  return t.type === 'expense' || t.type === 'refund' ||
    (isSavingsTransfer(t) && t.transferKind !== 'savings_withdrawal' && t.transferKind !== 'ef_withdrawal')
}

/** Sum of all expense + savings_contribution amounts for a given project, net of refunds. */
export function computeProjectPaid(transactions: Transaction[], projectId: string): number {
  return transactions
    .filter(t => t.projectId === projectId && countsTowardProject(t))
    .reduce((s, t) => s + (t.type === 'refund' ? -t.amount : t.amount), 0)
}

export function downloadJSON(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
