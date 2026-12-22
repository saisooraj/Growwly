// The tools Claude gets for the user's money. Read tools answer from Firestore through the same
// calculations the dashboard uses (salary cycle included), so Claude's numbers match the app.
// Proposal tools change nothing: they validate a change and return it for the confirm card.

import { addDays, format, parseISO, subMonths } from 'date-fns'
import {
  buildMonthlySummary, getCycleMonth, computeProjectPaid, getTransactionsForMonth,
  EXPENSE_CATEGORIES, INCOME_CATEGORIES, SAVINGS_VEHICLES, EMERGENCY_FUND_VEHICLE,
} from '@/lib/utils'
import { getCycleRange, getCycleMonthForDate } from '@/lib/cycle'
import { computePulse, HEALTH_MAX } from '@/lib/pulse'
import { buildEfPayback } from '@/lib/efPayback'
import { buildBudgetPlan } from '@/lib/budgetPlan'
import { FUEL_CATEGORY, mileageFor } from '@/lib/fuel'
import { buildCtx, datedPlans, isSave, today as plansToday, type AheadCtx } from '@/lib/ahead'
import type { Transaction, TransactionType } from '@/types'
import type { PendingAction } from '@/lib/ai/types'
import type { LoadUserData, UserData } from './data'

export interface ToolContext {
  userId: string
  load: LoadUserData
  /** This machine's app origin, for the /api/market routes (local tool server only) */
  marketBase?: string
}

export interface ToolDef {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  readOnly: boolean
  destructive?: boolean
  run(args: Record<string, unknown>, ctx: ToolContext): Promise<unknown>
}

// ── Helpers (shared with the phone tools) ────────────────────────────────────

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MONTH_RE = /^\d{4}-\d{2}$/
const MAX_AMOUNT = 10_000_000

export const round = (n: number) => Math.round(n * 100) / 100
const currencyOf = (d: UserData) => d.settings?.currency ?? '₹'
export const money = (d: UserData, n: number) => `${currencyOf(d)}${Math.round(n).toLocaleString('en-IN')}`

// How much has been logged against each Upcoming item, keyed by item id
function paidByUpcoming(d: UserData): Map<string, number> {
  const paid = new Map<string, number>()
  for (const p of d.upcomingPayments) paid.set(p.upcomingId, (paid.get(p.upcomingId) ?? 0) + p.amount)
  return paid
}

/** Plans with their money context, built as the Plans page builds it (components/ahead/useAhead). */
export function plansCtxOf(d: UserData): AheadCtx {
  return buildCtx(d.tasks ?? [], d.transactions, d.projects,
    buildBudgetPlan(d.transactions, d.budgets, d.settings, getCycleMonth(d.settings), d.borrowings))
}

/** Bookings to pay and money expected in that have a date: the Upcoming page's "From Plans" card. */
export function plansInUpcoming(d: UserData, until?: string) {
  const on = plansToday()
  return datedPlans(plansCtxOf(d)).filter(x => !until || x.date <= until).map(x => ({
    plan: x.item.title, direction: x.dir === 'out' ? 'to pay' : 'expected in', amount: round(x.amount), date: x.date,
    ...(x.date < on ? { overdue: true } : {}), ...(isSave(x.item) ? { isSaving: true } : {}),
  }))
}

/** What's jotted in Scribbles but missing from every figure until it's logged. */
function scribblesWaiting(d: UserData) {
  const waiting = (d.scribbles ?? []).filter(s => s.status === 'pending')
  if (!waiting.length) return undefined
  return {
    notes: waiting.length,
    total: round(waiting.reduce((s, x) => s + x.amount, 0)),
    oldest: waiting.reduce((m, s) => (s.date < m ? s.date : m), waiting[0].date),
  }
}

export function str(args: Record<string, unknown>, key: string): string | undefined {
  const v = args[key]
  return typeof v === 'string' && v.trim() ? v.trim() : undefined
}

export function num(args: Record<string, unknown>, key: string): number | undefined {
  const v = args[key]
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}

export function requireDate(value: string | undefined, field: string): string {
  if (!value || !DATE_RE.test(value)) throw new Error(`${field} must be a date as YYYY-MM-DD`)
  return value
}

function requireMonth(value: string | undefined, field: string): string {
  if (!value || !MONTH_RE.test(value)) throw new Error(`${field} must be a month as YYYY-MM`)
  return value
}

export function requireAmount(value: number | undefined, field: string): number {
  if (value === undefined || value <= 0 || value > MAX_AMOUNT) throw new Error(`${field} must be a positive amount`)
  return round(value)
}

export function formatDay(date: string): string {
  return format(parseISO(date), 'd MMM yyyy')
}

export function categoriesOf(d: UserData): string[] {
  const set = new Set<string>([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES, ...(d.settings?.customCategories ?? [])])
  for (const t of d.transactions) if (t.category) set.add(t.category)
  return Array.from(set).sort()
}

/** Savings vehicles the user can move money into: the built-in ones, their own, and goal names. */
export function savingsVehiclesOf(d: UserData): string[] {
  return Array.from(new Set([
    ...SAVINGS_VEHICLES, ...(d.settings?.customSavingsVehicles ?? []), ...d.savingsGoals.map(g => g.name),
  ]))
}

function sortedCategories(byCategory: Record<string, number>) {
  return Object.entries(byCategory)
    .filter(([, amount]) => Math.abs(amount) >= 0.01)
    .sort((a, b) => b[1] - a[1])
    .map(([category, amount]) => ({ category, amount: round(amount) }))
}

/** The app's Pulse for a budget month: cash position, health and the rest, as the dashboard has it. */
export function pulseOf(d: UserData, month?: string) {
  return computePulse({
    transactions: d.transactions,
    settings: d.settings,
    budgets: d.budgets,
    emergencyFund: d.emergencyFund,
    savingsGoals: d.savingsGoals,
    projects: d.projects,
    borrowings: d.borrowings,
    upcomingExpenses: d.upcomingExpenses,
    upcomingPayments: d.upcomingPayments,
    selectedMonth: month ?? getCycleMonth(d.settings),
  })
}

function savingsByVehicle(d: UserData, start: string, end: string) {
  const byVehicle = new Map<string, { movedIn: number; takenOut: number }>()
  for (const t of d.transactions) {
    if (t.type !== 'transfer' || t.date < start || t.date > end) continue
    const into = t.transferKind === 'savings_contribution' || t.transferKind === 'savings_transfer'
    const outOf = t.transferKind === 'savings_withdrawal' || t.transferKind === 'ef_withdrawal'
    if (!into && !outOf) continue
    const name = t.savingsVehicle || (t.transferKind === 'ef_withdrawal' ? EMERGENCY_FUND_VEHICLE : 'Other Savings')
    const v = byVehicle.get(name) ?? { movedIn: 0, takenOut: 0 }
    if (into) v.movedIn += t.amount
    else v.takenOut += t.amount
    byVehicle.set(name, v)
  }
  return Array.from(byVehicle, ([vehicle, v]) => ({ vehicle, movedIn: round(v.movedIn), takenOut: round(v.takenOut) }))
    .sort((a, b) => b.movedIn - a.movedIn)
}

// The field meanings, said once in the tool descriptions rather than in every result
export const CYCLE_FIELDS =
  'Fields: income = income logged (salary and the like; loans and repayments are not income). ' +
  'spent = expenses minus refunds. savings.movedIn / takenOut = cash moved into / out of savings vehicles ' +
  '(emergency fund, SIPs, gold and so on); saving is not spending. ' +
  'lending.lentThisCycle = everything lent this cycle, including amounts already repaid; ' +
  'lending.lentAndNotBack = cash lent this cycle that has not come back (netted per person) — use this for "how much did I lend"; ' +
  'lending.stillOwedFromThisCycle = what is still outstanding today on loans made this cycle; ' +
  'lending.repaidToYouForOlderLoans = repayments this cycle for loans made in earlier cycles (real money in); ' +
  'lending.borrowed / youRepaid = money borrowed / paid back by the user. ' +
  'carryForward = cash left over from earlier cycles that rolled into this one. ' +
  'netCashflow = the app\'s "Net cashflow": carryForward + income + borrowed + repaidToYouForOlderLoans + savings taken out ' +
  '− spent − savings moved in − lentAndNotBack − youRepaid. ' +
  'freeCash (current cycle only) = netCashflow − bills due in the next 30 days, never below 0; this is the app\'s spendable cash, ' +
  'and dailyBudget = freeCash ÷ daysLeft. ' +
  'budgets = each budget exactly as the Planning page shows it: actual counts expenses for spending rows and money moved ' +
  'into that vehicle for savings rows; status is ok, near, met, over, short (savings below plan) or saved. ' +
  'paidBack (Emergency Fund row only) = money put back this cycle to repay an earlier withdrawal: it is in savings.movedIn ' +
  'but not in actual, because it does not count toward the plan.'

/** One budget month (payday to payday when the user has a salary cycle), in the app's own terms. */
function cycleSummary(d: UserData, month: string, { budgets = true }: { budgets?: boolean } = {}) {
  const s = buildMonthlySummary(d.transactions, month, d.settings, d.borrowings)
  const plan = buildBudgetPlan(d.transactions, d.budgets, d.settings, month, d.borrowings)
  const cash = pulseOf(d, month).cashPosition
  const { start, end, phase, days, daysLeft } = plan.cycle
  const live = phase === 'live'
  const rows = plan.groups.flatMap(g => g.rows.concat(g.hidden)).filter(r => r.planned > 0)
  return {
    month,
    cycle: { start, end, phase, days, ...(live ? { daysLeft } : {}) },
    income: round(s.totalIncome),
    spent: round(s.totalExpenses),
    savings: {
      movedIn: round(s.savingsContributed),
      takenOut: round(s.savingsWithdrawn),
      net: round(s.savingsContributed - s.savingsWithdrawn),
      byVehicle: savingsByVehicle(d, start, end),
    },
    lending: {
      lentThisCycle: round(s.totalLent),
      lentAndNotBack: round(s.lentOut),
      stillOwedFromThisCycle: round(s.lentOutstanding),
      repaidToYouForOlderLoans: round(s.repaymentIn),
      borrowed: round(s.totalBorrowed),
      youRepaid: round(s.repaymentPaid),
    },
    carryForward: round(cash.carryForward),
    netCashflow: round(cash.surplusNet),
    ...(live ? { freeCash: round(cash.freeCash), dailyBudget: cash.dailyBudget, billsAndPlannedSavingsDueNext30Days: round(cash.upcomingTotal) } : {}),
    spendByCategory: sortedCategories(s.byCategory),
    ...(budgets ? {
      budgets: rows.map(r => ({
        name: r.name,
        bucket: r.bucket,
        planned: round(r.planned),
        actual: round(r.actual),
        ...(r.paidBack > 0 ? { paidBack: round(r.paidBack) } : {}),
        left: round(r.planned - r.actual),
        status: r.status,
        ...(live && r.forecast > r.actual ? { expectedByCycleEnd: round(r.forecast) } : {}),
      })),
      spentWithoutABudget: round(plan.totals.spendUnbudgeted),
    } : {}),
    transactionCount: getTransactionsForMonth(d.transactions, month, d.settings).length,
  }
}

function txRow(d: UserData, t: Transaction) {
  const project = t.projectId ? d.projects.find(p => p.id === t.projectId)?.name : undefined
  const person = t.loanPerson ?? (t.borrowingId ? d.borrowings.find(b => b.id === t.borrowingId)?.person : undefined)
  const fuel = t.category === FUEL_CATEGORY && t.type === 'expense' && (t.fuelLitres || t.odometerKm)
    ? {
        litres: t.fuelLitres, pricePerLitre: t.fuelPricePerLitre, odometerKm: t.odometerKm,
        discount: t.fuelDiscount, partialFill: t.fuelPartial || undefined,
        kmPerLitre: (() => { const k = mileageFor(d.transactions, d.settings, t.id); return k ? round(k) : undefined })(),
      }
    : undefined
  return {
    id: t.id,
    date: t.date,
    type: t.type,
    category: t.category,
    amount: round(t.amount),
    notes: t.notes || undefined,
    tags: t.tags?.length ? t.tags : undefined,
    transferKind: t.transferKind,
    savingsVehicle: t.savingsVehicle,
    person,
    project,
    refundOf: t.refundOf,
    settledDebtOf: t.settledPerson ? { person: t.settledPerson, amount: t.settledAmount ?? t.amount } : undefined,
    gold: t.goldGrams ? { grams: t.goldGrams, karat: t.goldKarat, pricePerGram: t.goldPricePerGram } : undefined,
    fuel,
  }
}

function findTransaction(d: UserData, id: string | undefined): Transaction {
  const t = id ? d.transactions.find(x => x.id === id) : undefined
  if (!t) throw new Error('No transaction with that id. Find it first with query_transactions.')
  return t
}

function proposal(action: PendingAction) {
  return { proposed: true, action, note: 'Shown to the user as a confirm card. Nothing is saved until they confirm.' }
}

// ── Read tools ───────────────────────────────────────────────────────────────

const getOverview: ToolDef = {
  name: 'get_overview',
  description:
    "The user's money at a glance, as the app shows it. Returns today's date and currency; how budget months run " +
    '(payday to payday, or calendar months); the current budget month in full (thisCycle: income, spending, savings, ' +
    'lending, carry forward, net cashflow, free cash, daily budget, spend by category and every budget with its status); ' +
    'last budget month in brief (lastCycle, without budgets); the emergency fund; savings goals; totals owed to and by the ' +
    'user; bills and expected income due in the next 30 days with what is still unpaid; dated bookings and money expected ' +
    'from Plans in the same 30 days (fromPlansIn30Days, not part of any bill total or free cash); spends jotted in Scribbles and not logged yet ' +
    '(scribblesNotLogged: missing from every figure here; the total is whole bills, not the user\'s share); the category and savings-vehicle ' +
    'names in use; and how far back the records go. Call it first for any question about the current state of their money. ' +
    CYCLE_FIELDS,
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  readOnly: true,
  async run(_args, ctx) {
    const d = await ctx.load(ctx.userId)
    const month = getCycleMonth(d.settings)
    const prevMonth = format(subMonths(parseISO(`${month}-01`), 1), 'yyyy-MM')
    const today = format(new Date(), 'yyyy-MM-dd')
    const in30 = format(addDays(new Date(), 30), 'yyyy-MM-dd')
    const open = d.borrowings.filter(b => b.status !== 'repaid')
    const paid = paidByUpcoming(d)
    return {
      today,
      currency: currencyOf(d),
      budgetMonths: d.settings?.salaryCycleRule && d.settings.salaryCycleRule !== 'none'
        ? `Payday to payday (${d.settings.salaryCycleRule}); a month is named after the calendar month it mostly covers`
        : 'Calendar months',
      thisCycle: cycleSummary(d, month),
      lastCycle: cycleSummary(d, prevMonth, { budgets: false }),
      monthlyIncomeTarget: d.settings?.monthlyIncomeTarget || undefined,
      emergencyFund: d.emergencyFund
        ? { balance: d.emergencyFund.currentBalance, target: d.emergencyFund.targetAmount }
        : null,
      savingsGoals: d.savingsGoals.map(g => ({ name: g.name, saved: g.currentAmount, target: g.targetAmount, targetDate: g.targetDate })),
      owedToYou: round(open.filter(b => b.type === 'lent').reduce((s, b) => s + b.amount - b.repaidAmount, 0)),
      youOwe: round(open.filter(b => b.type === 'borrowed').reduce((s, b) => s + b.amount - b.repaidAmount, 0)),
      // Only items with money still left; fully paid ones are settled, whatever their due date
      upcomingIn30Days: d.upcomingExpenses
        .map(u => ({ u, remaining: round(Math.max(u.amount - (paid.get(u.id) ?? 0), 0)) }))
        .filter(({ u, remaining }) => remaining > 0 && u.dueDate <= in30)
        .sort((a, b) => a.u.dueDate.localeCompare(b.u.dueDate))
        .map(({ u, remaining }) => ({
          label: u.label, amount: u.amount, remaining, dueDate: u.dueDate,
          flow: u.flowType ?? 'expense', overdue: u.dueDate < today,
          ...(u.flowType === 'savings' ? { savingsVehicle: u.savingsVehicle } : {}),
        })),
      fromPlansIn30Days: plansInUpcoming(d, in30),
      scribblesNotLogged: scribblesWaiting(d),
      categories: categoriesOf(d),
      savingsVehicles: savingsVehiclesOf(d),
      transactionCount: d.transactions.length,
      recordsSince: d.transactions.at(-1)?.date ?? null,
    }
  },
}

const getCycleSummary: ToolDef = {
  name: 'get_cycle_summary',
  description:
    'One budget month in full, as the Planning page and dashboard show it: its date range, income, spending, savings by ' +
    'vehicle, lending, carry forward, net cashflow, spend by category, and every budget with planned, actual, what is left ' +
    'and its status. For the current month it also gives free cash, daily budget and bills due. Use it for any month other ' +
    'than the current one (get_overview already has that). For several months side by side, use get_cycle_history instead. ' +
    CYCLE_FIELDS,
  inputSchema: {
    type: 'object',
    properties: { month: { type: 'string', description: 'Budget month as YYYY-MM' } },
    required: ['month'],
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    return cycleSummary(d, requireMonth(str(args, 'month'), 'month'))
  },
}

const getCycleHistory: ToolDef = {
  name: 'get_cycle_history',
  description:
    'Several budget months side by side, oldest first, with averages: for each month its income, spending, savings moved ' +
    'in and taken out, lending not yet back, older loans repaid to the user, the cash the month itself left over, its net ' +
    'cashflow, its top categories and how many transactions it has. Averages and medians cover only finished months ' +
    'with records (monthsInAverages lists them): the current month is still running, and months before the records ' +
    'begin (beforeRecords) are empty. Use it for trends, "on average", "at this rate", ' +
    'savings rate and projections, instead of fetching months one by one. excludeCategories gives a second spending figure ' +
    'without one-off categories, for example construction. A month with very few transactions is probably not fully ' +
    'recorded; say so rather than averaging it in silently. ' + CYCLE_FIELDS,
  inputSchema: {
    type: 'object',
    properties: {
      months: { type: 'number', description: 'How many budget months, ending with the current one. 1 to 24. Default 6.' },
      endMonth: { type: 'string', description: 'Last budget month to include, YYYY-MM. Default: the current one.' },
      excludeCategories: { type: 'array', items: { type: 'string' }, description: 'Categories to leave out of spentExcluding, e.g. ["Construction"].' },
    },
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    const count = Math.min(Math.max(Math.round(num(args, 'months') ?? 6), 1), 24)
    const endMonth = str(args, 'endMonth') ? requireMonth(str(args, 'endMonth'), 'endMonth') : getCycleMonth(d.settings)
    const exclude = new Set((Array.isArray(args.excludeCategories) ? args.excludeCategories : [])
      .filter((c): c is string => typeof c === 'string').map(c => c.toLowerCase()))
    const months = Array.from({ length: count }, (_, i) => format(subMonths(parseISO(`${endMonth}-01`), count - 1 - i), 'yyyy-MM'))
    const recordsSince = d.transactions.at(-1)?.date ?? null

    const rows = months.map(month => {
      const s = buildMonthlySummary(d.transactions, month, d.settings, d.borrowings)
      const cash = pulseOf(d, month).cashPosition
      const { start, end } = getCycleRange(month, d.settings)
      const today = format(new Date(), 'yyyy-MM-dd')
      const phase = today < start ? 'future' : today > end ? 'past' : 'live'
      const excluded = Object.entries(s.byCategory)
        .filter(([c]) => exclude.has(c.toLowerCase()))
        .reduce((sum, [, v]) => sum + v, 0)
      const transactionCount = getTransactionsForMonth(d.transactions, month, d.settings).length
      return {
        month, start, end, phase,
        ...(recordsSince && end < recordsSince ? { beforeRecords: true } : {}),
        income: round(s.totalIncome),
        spent: round(s.totalExpenses),
        ...(exclude.size ? { spentExcluding: round(s.totalExpenses - excluded) } : {}),
        savingsMovedIn: round(s.savingsContributed),
        savingsTakenOut: round(s.savingsWithdrawn),
        savingsNet: round(s.savingsContributed - s.savingsWithdrawn),
        lentAndNotBack: round(s.lentOut),
        repaidToYouForOlderLoans: round(s.repaymentIn),
        leftFromThisMonth: round(s.cashNet),
        carryForward: round(cash.carryForward),
        netCashflow: round(cash.surplusNet),
        topCategories: sortedCategories(s.byCategory).slice(0, 5),
        transactionCount,
      }
    })

    // Months before the records begin, or with nothing logged, would drag the averages towards zero
    const done = rows.filter(r => r.phase === 'past' && !('beforeRecords' in r) && r.transactionCount > 0)
    const stat = (key: 'income' | 'spent' | 'spentExcluding' | 'savingsNet' | 'lentAndNotBack' | 'leftFromThisMonth') => {
      const vals = done.map(r => (r as Record<string, unknown>)[key]).filter((v): v is number => typeof v === 'number')
      if (!vals.length) return undefined
      const sorted = [...vals].sort((a, b) => a - b)
      const mid = Math.floor(sorted.length / 2)
      return {
        average: round(vals.reduce((a, b) => a + b, 0) / vals.length),
        median: round(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2),
        min: round(sorted[0]),
        max: round(sorted[sorted.length - 1]),
      }
    }
    return {
      months: rows,
      monthsInAverages: done.map(r => r.month),
      averagesOfFinishedMonths: done.length ? {
        income: stat('income'),
        spent: stat('spent'),
        ...(exclude.size ? { spentExcluding: stat('spentExcluding') } : {}),
        savingsNet: stat('savingsNet'),
        lentAndNotBack: stat('lentAndNotBack'),
        leftFromThisMonth: stat('leftFromThisMonth'),
      } : null,
      recordsSince,
    }
  },
}

const TRANSFER_KINDS = [
  'savings_contribution', 'savings_transfer', 'savings_withdrawal', 'ef_withdrawal',
  'loan_given', 'loan_repayment_received', 'loan_repayment_paid',
] as const

const queryTransactions: ToolDef = {
  name: 'query_transactions',
  description:
    'Search the transaction list and total it. Filters: a budget month or a date range, type, transfer kind, category, ' +
    'savings vehicle, project, words in the notes or tags, and amount. Each row carries what the app stores with it: notes, ' +
    'tags, the person on a loan, the project, what a refund refunds, gold grams and karat, and for fuel fill-ups the litres, ' +
    'price per litre, odometer and mileage. Totals are always over every match; rows are newest first and capped by limit, ' +
    'with truncated: true when there were more. groupBy returns totals per group instead of rows: "cycle" groups by budget ' +
    'month (payday to payday, matching the app), "month" by calendar month, and "day", "category", "vehicle", ' +
    '"transferKind" or "person" as named. Use groupBy "cycle", not "month", when comparing with budget months. ' +
    'Refunds count as negative in group totals. type "transfer" covers savings moves and loans, which are not spending.',
  inputSchema: {
    type: 'object',
    properties: {
      month: { type: 'string', description: 'Budget month as YYYY-MM (payday to payday when the user has a salary cycle). Overrides from/to.' },
      from: { type: 'string', description: 'First date, YYYY-MM-DD, inclusive' },
      to: { type: 'string', description: 'Last date, YYYY-MM-DD, inclusive' },
      type: { type: 'string', enum: ['expense', 'income', 'transfer', 'refund'] },
      transferKind: { type: 'string', enum: [...TRANSFER_KINDS], description: 'Only transfers of this kind' },
      category: { type: 'string', description: 'Exact category name, case-insensitive' },
      vehicle: { type: 'string', description: 'Savings vehicle name, e.g. "Emergency Fund", case-insensitive' },
      project: { type: 'string', description: 'Project name, case-insensitive' },
      text: { type: 'string', description: 'Words to find in notes, category, tags or the loan person, case-insensitive' },
      minAmount: { type: 'number' },
      maxAmount: { type: 'number' },
      groupBy: { type: 'string', enum: ['cycle', 'month', 'day', 'category', 'vehicle', 'transferKind', 'person'] },
      limit: { type: 'number', description: 'Rows to return, 1 to 300. Default 50.' },
    },
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    let from = str(args, 'from')
    let to = str(args, 'to')
    const month = str(args, 'month')
    if (month) ({ start: from, end: to } = getCycleRange(requireMonth(month, 'month'), d.settings))
    if (from) requireDate(from, 'from')
    if (to) requireDate(to, 'to')

    const type = str(args, 'type') as TransactionType | undefined
    const kind = str(args, 'transferKind')
    const category = str(args, 'category')?.toLowerCase()
    const vehicle = str(args, 'vehicle')?.toLowerCase()
    const projectName = str(args, 'project')?.toLowerCase()
    const projectIds = projectName
      ? new Set(d.projects.filter(p => p.name.toLowerCase() === projectName).map(p => p.id))
      : null
    if (projectIds && !projectIds.size) throw new Error(`No project named "${str(args, 'project')}". Projects: ${d.projects.map(p => p.name).join(', ') || 'none'}`)
    const text = str(args, 'text')?.toLowerCase()
    const min = num(args, 'minAmount')
    const max = num(args, 'maxAmount')
    const personOf = (t: Transaction) =>
      t.loanPerson ?? (t.borrowingId ? d.borrowings.find(b => b.id === t.borrowingId)?.person : undefined) ?? t.settledPerson

    const matches = d.transactions.filter(t =>
      (!from || t.date >= from) &&
      (!to || t.date <= to) &&
      (!type || t.type === type) &&
      (!kind || t.transferKind === kind) &&
      (!category || t.category?.toLowerCase() === category) &&
      (!vehicle || t.savingsVehicle?.toLowerCase() === vehicle) &&
      (!projectIds || (!!t.projectId && projectIds.has(t.projectId))) &&
      (!text || [t.notes, t.category, personOf(t), ...(t.tags ?? [])].some(s => s?.toLowerCase().includes(text))) &&
      (min === undefined || t.amount >= min) &&
      (max === undefined || t.amount <= max),
    )

    const totalsByType: Record<string, number> = {}
    for (const t of matches) totalsByType[t.type] = round((totalsByType[t.type] ?? 0) + t.amount)

    const groupBy = str(args, 'groupBy')
    if (groupBy) {
      const keyOf = (t: Transaction): string =>
        groupBy === 'cycle' ? getCycleMonthForDate(t.date, d.settings)
        : groupBy === 'month' ? t.date.slice(0, 7)
        : groupBy === 'day' ? t.date
        : groupBy === 'category' ? t.category
        : groupBy === 'vehicle' ? t.savingsVehicle ?? '(none)'
        : groupBy === 'transferKind' ? t.transferKind ?? t.type
        : personOf(t) ?? '(none)'
      const groups = new Map<string, { count: number; total: number }>()
      for (const t of matches) {
        const g = groups.get(keyOf(t)) ?? { count: 0, total: 0 }
        g.count++
        g.total += t.type === 'refund' ? -t.amount : t.amount
        groups.set(keyOf(t), g)
      }
      const chronological = groupBy === 'cycle' || groupBy === 'month' || groupBy === 'day'
      const rows = Array.from(groups, ([key, g]) => ({ [groupBy]: key, count: g.count, total: round(g.total) }))
      rows.sort((a, b) => (chronological ? String(a[groupBy]).localeCompare(String(b[groupBy])) : b.total - a.total))
      return { from, to, count: matches.length, totalsByType, groups: rows }
    }

    const limit = Math.min(Math.max(Math.round(num(args, 'limit') ?? 50), 1), 300)
    return {
      from, to,
      count: matches.length,
      totalsByType,
      rows: matches.slice(0, limit).map(t => txRow(d, t)),
      truncated: matches.length > limit,
    }
  },
}

const getGoals: ToolDef = {
  name: 'get_goals',
  description:
    'Savings goals, the emergency fund and projects. Goals: saved, target, target date and the monthly amount still ' +
    'needed to hit the date. Emergency fund: balance, target, how much has been used from it, how much of that withdrawn money still has to be paid back (stillToPayBack; regular top-ups do not reduce it), and how many months of ' +
    'spending it covers (from the average of the last three finished budget months). Projects (one-off budgets such as ' +
    'a house or a wedding): budget, paid so far and what is left, with paid split into money spent (expenses linked to ' +
    'the project, which leave net worth) and money moved into savings (savings transfers linked to it, which stay in net ' +
    'worth as holdings, such as gold bought for a wedding fund).',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  readOnly: true,
  async run(_args, ctx) {
    const d = await ctx.load(ctx.userId)
    const today = new Date()
    const month = getCycleMonth(d.settings)
    const lastThree = [1, 2, 3]
      .map(i => format(subMonths(parseISO(`${month}-01`), i), 'yyyy-MM'))
      .filter(m => getTransactionsForMonth(d.transactions, m, d.settings).length > 0)
    const avgSpend = lastThree.length
      ? lastThree.map(m => buildMonthlySummary(d.transactions, m, d.settings, d.borrowings).totalExpenses)
          .reduce((a, b) => a + b, 0) / lastThree.length
      : 0
    const monthsTo = (date?: string) => {
      if (!date) return null
      const n = (parseISO(date).getFullYear() - today.getFullYear()) * 12 + (parseISO(date).getMonth() - today.getMonth())
      return Math.max(n, 0)
    }
    return {
      savingsGoals: d.savingsGoals.map(g => {
        const left = Math.max(g.targetAmount - g.currentAmount, 0)
        const months = monthsTo(g.targetDate)
        return {
          name: g.name, saved: g.currentAmount, target: g.targetAmount, left: round(left), targetDate: g.targetDate,
          percent: g.targetAmount > 0 ? Math.round((g.currentAmount / g.targetAmount) * 100) : null,
          monthsToTargetDate: months,
          monthlyNeeded: months ? round(left / months) : months === 0 && left > 0 ? round(left) : undefined,
        }
      }),
      emergencyFund: d.emergencyFund
        ? {
            balance: d.emergencyFund.currentBalance,
            target: d.emergencyFund.targetAmount,
            left: round(Math.max(d.emergencyFund.targetAmount - d.emergencyFund.currentBalance, 0)),
            usedSoFar: d.emergencyFund.usedAmount,
            stillToPayBack: round(buildEfPayback(d.transactions).owed),
            monthsOfSpendingCovered: avgSpend > 0 ? round(d.emergencyFund.currentBalance / avgSpend) : null,
            averageMonthlySpendUsed: round(avgSpend),
            averagedOver: lastThree,
          }
        : null,
      projects: d.projects.map(p => {
        const linked = d.transactions.filter(t => t.projectId === p.id)
        const spentOn = linked.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
          - linked.filter(t => t.type === 'refund').reduce((s, t) => s + t.amount, 0)
        const paid = computeProjectPaid(d.transactions, p.id)
        const months = monthsTo(p.endDate)
        return {
          name: p.name, status: p.status, budget: p.totalBudget,
          paid: round(paid), left: round(Math.max(p.totalBudget - paid, 0)),
          paidAsSpending: round(spentOn), paidIntoSavings: round(paid - spentOn),
          startDate: p.startDate, endDate: p.endDate,
          monthlyNeeded: months ? round(Math.max(p.totalBudget - paid, 0) / months) : undefined,
        }
      }),
    }
  },
}

const getBorrowings: ToolDef = {
  name: 'get_borrowings',
  description:
    'Money the user lent to people and borrowed from them, one record per loan: person, what it was for, date, amount, ' +
    'repaid so far, outstanding, due date, whether it is overdue, and loan terms where set. Also totals: owed to the user ' +
    'and owed by the user, overall and per person. Repaid records are left out unless includeRepaid is true.',
  inputSchema: {
    type: 'object',
    properties: {
      includeRepaid: { type: 'boolean', description: 'Include fully repaid records. Default false.' },
      person: { type: 'string', description: 'Only this person, case-insensitive' },
    },
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    const today = format(new Date(), 'yyyy-MM-dd')
    const person = str(args, 'person')?.toLowerCase()
    const records = d.borrowings
      .filter(b => (args.includeRepaid === true || b.status !== 'repaid') && (!person || b.person.toLowerCase() === person))
    const open = d.borrowings.filter(b => b.status !== 'repaid' && (!person || b.person.toLowerCase() === person))
    const byPerson = new Map<string, { owedToYou: number; youOwe: number }>()
    for (const b of open) {
      const p = byPerson.get(b.person) ?? { owedToYou: 0, youOwe: 0 }
      if (b.type === 'lent') p.owedToYou += b.amount - b.repaidAmount
      else p.youOwe += b.amount - b.repaidAmount
      byPerson.set(b.person, p)
    }
    return {
      owedToYou: round(open.filter(b => b.type === 'lent').reduce((s, b) => s + b.amount - b.repaidAmount, 0)),
      youOwe: round(open.filter(b => b.type === 'borrowed').reduce((s, b) => s + b.amount - b.repaidAmount, 0)),
      byPerson: Array.from(byPerson, ([name, p]) => ({ person: name, owedToYou: round(p.owedToYou), youOwe: round(p.youOwe) }))
        .sort((a, b) => b.owedToYou + b.youOwe - (a.owedToYou + a.youOwe)),
      records: records.map(b => ({
        direction: b.type === 'lent' ? 'you lent' : 'you borrowed',
        person: b.person, description: b.description || undefined, date: b.date,
        amount: b.amount, repaid: b.repaidAmount, outstanding: round(b.amount - b.repaidAmount),
        status: b.status,
        dueDate: b.dueDate, overdue: !!b.dueDate && b.dueDate < today && b.status !== 'repaid',
        loan: b.isLoan ? { interestRate: b.interestRate, tenureMonths: b.tenureMonths, emi: b.emiAmount } : undefined,
      })),
    }
  },
}

const getUpcoming: ToolDef = {
  name: 'get_upcoming',
  description:
    'Bills, planned savings (flow "savings": a SIP or deposit into savingsVehicle, logged as a savings contribution, not ' +
    'spending) and expected income on the Upcoming page, soonest first: label, flow, amount, due date, what has ' +
    'been paid against it, what remains, and whether it is settled, overdue or repeats monthly. Overdue items with money ' +
    'still left are always included, whatever the window. Returned as items; fromPlans is the page\'s separate "From Plans" ' +
    'card: dated bookings still to pay and money expected in, which the page keeps out of its own totals. See get_plans for the plans themselves.',
  inputSchema: {
    type: 'object',
    properties: {
      days: { type: 'number', description: 'Look ahead this many days, 1 to 366. Default 30.' },
      includeSettled: { type: 'boolean', description: 'Include fully paid items. Default false.' },
    },
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    const days = Math.min(Math.max(Math.round(num(args, 'days') ?? 30), 1), 366)
    const today = format(new Date(), 'yyyy-MM-dd')
    const until = format(addDays(new Date(), days), 'yyyy-MM-dd')
    const paid = paidByUpcoming(d)
    const items = d.upcomingExpenses
      .filter(u => u.dueDate <= until)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .map(u => {
        const remaining = round(Math.max(u.amount - (paid.get(u.id) ?? 0), 0))
        return {
          label: u.label, flow: u.flowType ?? 'expense', amount: u.amount, dueDate: u.dueDate,
          paid: round(paid.get(u.id) ?? 0), remaining,
          settled: remaining === 0, overdue: remaining > 0 && u.dueDate < today,
          recurring: !!u.isRecurring,
          ...(u.flowType === 'savings' ? { savingsVehicle: u.savingsVehicle } : { category: u.category }),
        }
      })
      .filter(u => args.includeSettled === true || !u.settled)
    return { items, fromPlans: plansInUpcoming(d, until) }
  },
}

const getPulse: ToolDef = {
  name: 'get_pulse',
  description:
    "The dashboard's Pulse for a budget month: the health score out of 100 with each part's score, maximum and reason; " +
    'the cash position (income, spending, savings, lending, carry forward, net cashflow, bills due, free cash, days left ' +
    'and daily budget, the same figures get_overview gives); the rule-based split of free cash; categories that changed ' +
    'most against last month; goal progress; and overdue borrowings. Use it when the user asks about their health score, ' +
    'how to split free cash, or what the dashboard says.',
  inputSchema: {
    type: 'object',
    properties: { month: { type: 'string', description: 'Budget month as YYYY-MM. Default: the current cycle.' } },
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    const month = str(args, 'month')
    const pulse = pulseOf(d, month ? requireMonth(month, 'month') : undefined)
    const { generatedAt: _generatedAt, triggerType: _triggerType, ...rest } = pulse
    // Each part has its own maximum, so send it with the score rather than a bare number
    const breakdown = Object.fromEntries(
      (Object.keys(HEALTH_MAX) as (keyof typeof HEALTH_MAX)[]).map(k => [
        k, { score: pulse.health.breakdown[k], max: HEALTH_MAX[k], note: pulse.health.notes[k] },
      ]),
    )
    return {
      ...rest,
      health: { score: pulse.health.score, max: 100, label: pulse.health.label, breakdown },
    }
  },
}

// ── Proposal tools ───────────────────────────────────────────────────────────

const proposeAddTransaction: ToolDef = {
  name: 'propose_add_transaction',
  description:
    'Propose recording one income or expense. Shows the user a confirm card with the details; saves nothing until they ' +
    'confirm. Not for money moved into or out of savings (propose_savings_transfer), money lent or borrowed ' +
    '(propose_add_borrowing) or a refund of an earlier expense (propose_refund). Use a category the user already has ' +
    'when one fits; ask when the category or amount is unclear rather than guessing.',
  inputSchema: {
    type: 'object',
    properties: {
      type: { type: 'string', enum: ['income', 'expense'] },
      amount: { type: 'number' },
      category: { type: 'string', description: 'Prefer a category already in use (get_overview lists them)' },
      date: { type: 'string', description: 'YYYY-MM-DD. Today unless the user said otherwise.' },
      notes: { type: 'string', description: 'Short description, e.g. the place or what it was' },
    },
    required: ['type', 'amount', 'category', 'date'],
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    const type = args.type === 'income' ? 'income' : 'expense'
    const amount = requireAmount(num(args, 'amount'), 'amount')
    const category = str(args, 'category')
    if (!category) throw new Error('category is required')
    const date = requireDate(str(args, 'date'), 'date')
    const notes = str(args, 'notes')
    return proposal({
      type: 'add_transaction',
      payload: { type, amount, category, date, ...(notes ? { notes } : {}) },
      preview: `Please confirm this transaction:\n\nType: ${type === 'income' ? 'Income' : 'Expense'}\nCategory: ${category}\nAmount: ${money(d, amount)}\nDate: ${formatDay(date)}${notes ? `\nNotes: ${notes}` : ''}`,
    })
  },
}

const proposeUpdateTransaction: ToolDef = {
  name: 'propose_update_transaction',
  description:
    'Propose changing the amount, category, date or notes of one existing transaction, found first with ' +
    'query_transactions. Shows a confirm card listing each change as old → new; saves nothing until confirmed. If more ' +
    'than one transaction could be the one meant, ask which before proposing.',
  inputSchema: {
    type: 'object',
    properties: {
      id: { type: 'string', description: 'Transaction id from query_transactions' },
      amount: { type: 'number' },
      category: { type: 'string' },
      date: { type: 'string', description: 'YYYY-MM-DD' },
      notes: { type: 'string' },
    },
    required: ['id'],
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    const t = findTransaction(d, str(args, 'id'))
    const changes: { amount?: number; category?: string; date?: string; notes?: string } = {}
    const lines: string[] = []
    const amount = num(args, 'amount')
    if (amount !== undefined) { changes.amount = requireAmount(amount, 'amount'); lines.push(`Amount: ${money(d, t.amount)} → ${money(d, changes.amount)}`) }
    const category = str(args, 'category')
    if (category) { changes.category = category; lines.push(`Category: ${t.category} → ${category}`) }
    const date = str(args, 'date')
    if (date) { changes.date = requireDate(date, 'date'); lines.push(`Date: ${formatDay(t.date)} → ${formatDay(changes.date)}`) }
    if (typeof args.notes === 'string') { changes.notes = args.notes.trim(); lines.push(`Notes: ${t.notes || '(none)'} → ${changes.notes || '(none)'}`) }
    if (!lines.length) throw new Error('Nothing to change: pass at least one of amount, category, date, notes')
    const description = `${money(d, t.amount)} ${t.category} ${t.type} on ${formatDay(t.date)}\n${lines.join('\n')}`
    return proposal({
      type: 'update_transaction',
      payload: { id: t.id, ...changes, description },
      preview: `Please confirm this update:\n\n${description}`,
    })
  },
}

const proposeDeleteTransaction: ToolDef = {
  name: 'propose_delete_transaction',
  description:
    'Propose deleting one existing transaction, found first with query_transactions. Shows a confirm card describing it; ' +
    'deletes nothing until confirmed. If more than one transaction could be the one meant, ask which before proposing.',
  inputSchema: {
    type: 'object',
    properties: { id: { type: 'string', description: 'Transaction id from query_transactions' } },
    required: ['id'],
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    const t = findTransaction(d, str(args, 'id'))
    const description = `${money(d, t.amount)} ${t.category} ${t.type} on ${formatDay(t.date)}${t.notes ? ` (${t.notes})` : ''}`
    return proposal({
      type: 'delete_transaction',
      payload: { id: t.id, description },
      preview: `Please confirm deletion:\n\n${description}`,
    })
  },
}

const proposeSetBudget: ToolDef = {
  name: 'propose_set_budget',
  description: 'Propose setting or changing the budget for one category in one budget month. Shows a confirm card.',
  inputSchema: {
    type: 'object',
    properties: {
      category: { type: 'string' },
      amount: { type: 'number' },
      month: { type: 'string', description: 'YYYY-MM. The current cycle unless the user said otherwise.' },
    },
    required: ['category', 'amount', 'month'],
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    const category = str(args, 'category')
    if (!category) throw new Error('category is required')
    const amount = requireAmount(num(args, 'amount'), 'amount')
    const month = requireMonth(str(args, 'month'), 'month')
    const current = d.budgets.find(b => b.month === month && b.category === category)
    const description = `${category} budget for ${format(parseISO(`${month}-01`), 'MMMM yyyy')}: ${current ? `${money(d, current.planned)} → ` : ''}${money(d, amount)}`
    return proposal({
      type: 'set_budget',
      payload: { category, amount, month, description },
      preview: `Please confirm:\n\n${description}`,
    })
  },
}

const proposeCreateGoal: ToolDef = {
  name: 'propose_create_goal',
  description: 'Propose a new savings goal. Shows a confirm card.',
  inputSchema: {
    type: 'object',
    properties: {
      name: { type: 'string' },
      targetAmount: { type: 'number' },
      targetDate: { type: 'string', description: 'Optional, YYYY-MM-DD' },
    },
    required: ['name', 'targetAmount'],
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    const name = str(args, 'name')
    if (!name) throw new Error('name is required')
    const targetAmount = requireAmount(num(args, 'targetAmount'), 'targetAmount')
    const targetDate = str(args, 'targetDate')
    if (targetDate) requireDate(targetDate, 'targetDate')
    const description = `New goal "${name}": ${money(d, targetAmount)}${targetDate ? ` by ${formatDay(targetDate)}` : ''}`
    return proposal({
      type: 'create_goal',
      payload: { name, targetAmount, ...(targetDate ? { targetDate } : {}), description },
      preview: `Please confirm:\n\n${description}`,
    })
  },
}

const proposeCreateProject: ToolDef = {
  name: 'propose_create_project',
  description: 'Propose a new project to track a one-off budget, such as a renovation or a wedding. Shows a confirm card.',
  inputSchema: {
    type: 'object',
    properties: {
      name: { type: 'string' },
      totalBudget: { type: 'number' },
      description: { type: 'string' },
      endDate: { type: 'string', description: 'Optional, YYYY-MM-DD' },
    },
    required: ['name', 'totalBudget'],
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    const name = str(args, 'name')
    if (!name) throw new Error('name is required')
    const totalBudget = requireAmount(num(args, 'totalBudget'), 'totalBudget')
    const endDate = str(args, 'endDate')
    if (endDate) requireDate(endDate, 'endDate')
    const description = str(args, 'description')
    const projectDescription = `New project "${name}" with a ${money(d, totalBudget)} budget${endDate ? `, ending ${formatDay(endDate)}` : ''}`
    return proposal({
      type: 'create_project',
      payload: { name, totalBudget, ...(description ? { description } : {}), ...(endDate ? { endDate } : {}), projectDescription },
      preview: `Please confirm:\n\n${projectDescription}`,
    })
  },
}

const today = () => format(new Date(), 'yyyy-MM-dd')

const proposeAddBorrowing: ToolDef = {
  name: 'propose_add_borrowing',
  description: 'Propose recording money lent to someone or borrowed from someone. Shows a confirm card; saves nothing.',
  inputSchema: {
    type: 'object',
    properties: {
      type: { type: 'string', enum: ['lent', 'borrowed'], description: 'lent = the user gave money; borrowed = the user received it' },
      person: { type: 'string' },
      amount: { type: 'number' },
      date: { type: 'string', description: 'YYYY-MM-DD. Today unless said otherwise.' },
      dueDate: { type: 'string', description: 'Optional, YYYY-MM-DD' },
      description: { type: 'string', description: 'What it was for' },
    },
    required: ['type', 'person', 'amount'],
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    const type = args.type === 'borrowed' ? 'borrowed' : 'lent'
    const person = str(args, 'person')
    if (!person) throw new Error('person is required')
    const amount = requireAmount(num(args, 'amount'), 'amount')
    const date = str(args, 'date') ? requireDate(str(args, 'date'), 'date') : today()
    const dueDate = str(args, 'dueDate') ? requireDate(str(args, 'dueDate'), 'dueDate') : undefined
    const description = str(args, 'description') ?? ''
    const line = `${type === 'lent' ? `Lent to ${person}` : `Borrowed from ${person}`}: ${money(d, amount)} on ${formatDay(date)}${dueDate ? `, due ${formatDay(dueDate)}` : ''}${description ? ` (${description})` : ''}`
    return proposal({
      type: 'add_borrowing',
      payload: { type, person, amount, date, ...(dueDate ? { dueDate } : {}), description },
      preview: `Please confirm:\n\n${line}`,
    })
  },
}

const proposeAddUpcoming: ToolDef = {
  name: 'propose_add_upcoming',
  description:
    'Propose adding a bill, a planned saving (a SIP, RD or deposit, flowType "savings" with a savingsVehicle) or expected ' +
    'income to the Upcoming list. Shows a confirm card; saves nothing.',
  inputSchema: {
    type: 'object',
    properties: {
      flowType: { type: 'string', enum: ['expense', 'income', 'savings'], description: 'Default expense' },
      savingsVehicle: { type: 'string', description: 'Savings only: one of the user\'s savings vehicles, e.g. "SIP / Investments"' },
      label: { type: 'string', description: 'e.g. "Car insurance"' },
      amount: { type: 'number' },
      dueDate: { type: 'string', description: 'YYYY-MM-DD' },
      category: { type: 'string' },
      recurring: { type: 'boolean', description: 'Repeats every month' },
    },
    required: ['label', 'amount', 'dueDate'],
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    const label = str(args, 'label')
    if (!label) throw new Error('label is required')
    const amount = requireAmount(num(args, 'amount'), 'amount')
    const dueDate = requireDate(str(args, 'dueDate'), 'dueDate')
    const flowType = args.flowType === 'income' ? 'income' : args.flowType === 'savings' ? 'savings' : 'expense'
    const isRecurring = args.recurring === true
    if (flowType === 'savings') {
      const wanted = str(args, 'savingsVehicle') ?? ''
      const known = savingsVehiclesOf(d)
      const savingsVehicle = known.find(v => v.toLowerCase() === wanted.toLowerCase())
      if (!savingsVehicle) throw new Error(`A planned saving needs a savingsVehicle, one of: ${known.join(', ')}`)
      return proposal({
        type: 'add_upcoming',
        payload: { flowType, label, amount, dueDate, isRecurring, savingsVehicle },
        preview: `Please confirm:\n\nPlanned saving: ${label}, ${money(d, amount)} into ${savingsVehicle} on ${formatDay(dueDate)}${isRecurring ? ', every month' : ''}\nA Net Worth holding can be picked for it on the Upcoming page.`,
      })
    }
    const category = str(args, 'category')
    return proposal({
      type: 'add_upcoming',
      payload: { flowType, label, amount, dueDate, isRecurring, ...(category ? { category } : {}) },
      preview: `Please confirm:\n\n${flowType === 'income' ? 'Expected income' : 'Bill'}: ${label}, ${money(d, amount)} on ${formatDay(dueDate)}${isRecurring ? ', every month' : ''}`,
    })
  },
}

const proposeSavingsTransfer: ToolDef = {
  name: 'propose_savings_transfer',
  description:
    'Propose moving cash into a savings vehicle (emergency fund, investments, a goal) or taking it back out. ' +
    'Shows a confirm card; saves nothing. Gold needs grams, so send the user to the app\'s Savings form for gold.',
  inputSchema: {
    type: 'object',
    properties: {
      direction: { type: 'string', enum: ['contribution', 'withdrawal'] },
      vehicle: { type: 'string', description: 'A savings vehicle the user has, or the name of one of their goals' },
      amount: { type: 'number' },
      date: { type: 'string', description: 'YYYY-MM-DD. Today unless said otherwise.' },
      notes: { type: 'string' },
    },
    required: ['direction', 'vehicle', 'amount'],
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    const wanted = str(args, 'vehicle') ?? ''
    const known = savingsVehiclesOf(d)
    const vehicle = known.find(v => v.toLowerCase() === wanted.toLowerCase())
    if (!vehicle) throw new Error(`Unknown savings vehicle "${wanted}". Use one of: ${known.join(', ')}`)
    if (vehicle === 'Gold') throw new Error('Gold is logged in grams: ask the user to use the Savings tab of the add form.')
    const direction = args.direction === 'withdrawal' ? 'withdrawal' : 'contribution'
    const amount = requireAmount(num(args, 'amount'), 'amount')
    const date = str(args, 'date') ? requireDate(str(args, 'date'), 'date') : today()
    const notes = str(args, 'notes')
    return proposal({
      type: 'savings_transfer',
      payload: { direction, vehicle, amount, date, ...(notes ? { notes } : {}) },
      preview: `Please confirm:\n\n${direction === 'contribution' ? 'Move' : 'Withdraw'} ${money(d, amount)} ${direction === 'contribution' ? 'into' : 'from'} ${vehicle} on ${formatDay(date)}`,
    })
  },
}

const proposeRefund: ToolDef = {
  name: 'propose_refund',
  description: 'Propose logging a refund against an expense (find it with query_transactions). Shows a confirm card; saves nothing.',
  inputSchema: {
    type: 'object',
    properties: {
      expenseId: { type: 'string' },
      amount: { type: 'number' },
      date: { type: 'string', description: 'YYYY-MM-DD. Today unless said otherwise.' },
      notes: { type: 'string' },
    },
    required: ['expenseId', 'amount'],
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    const expense = findTransaction(d, str(args, 'expenseId'))
    if (expense.type !== 'expense') throw new Error('Refunds go against an expense')
    const refunded = d.transactions.filter(t => t.type === 'refund' && t.refundOf === expense.id).reduce((s, t) => s + t.amount, 0)
    const amount = requireAmount(num(args, 'amount'), 'amount')
    if (amount > expense.amount - refunded) throw new Error(`Only ${money(d, expense.amount - refunded)} of that expense is left to refund`)
    const date = str(args, 'date') ? requireDate(str(args, 'date'), 'date') : today()
    const notes = str(args, 'notes')
    const description = `Refund of ${money(d, amount)} on ${formatDay(date)} for ${money(d, expense.amount)} ${expense.category} on ${formatDay(expense.date)}${expense.notes ? ` (${expense.notes})` : ''}`
    return proposal({
      type: 'add_refund',
      payload: { expenseId: expense.id, amount, date, ...(notes ? { notes } : {}), description },
      preview: `Please confirm:\n\n${description}`,
    })
  },
}

const proposeAddTask: ToolDef = {
  name: 'propose_add_task',
  description: 'Propose noting a thought in Plans (Planning → Plans, which replaced Tasks): something the user might buy, book or do later, e.g. "renew car insurance" or "air purifier before winter". It lands in the Plans inbox, unsorted. Shows a confirm card; saves nothing.',
  inputSchema: {
    type: 'object',
    properties: {
      title: { type: 'string' },
      note: { type: 'string', description: 'Optional detail or link' },
      bringBackOn: { type: 'string', description: 'Optional, YYYY-MM-DD: when Plans should bring it back for a look' },
    },
    required: ['title'],
    additionalProperties: false,
  },
  readOnly: true,
  async run(args) {
    const title = str(args, 'title')
    if (!title) throw new Error('title is required')
    const bringBackOn = str(args, 'bringBackOn') ? requireDate(str(args, 'bringBackOn'), 'bringBackOn') : undefined
    const note = str(args, 'note')
    return proposal({
      type: 'add_task',
      payload: { title, ...(note ? { note } : {}), ...(bringBackOn ? { bringBackOn } : {}) },
      preview: `Please confirm:\n\nNote in Plans: ${title}${bringBackOn ? `, back on ${formatDay(bringBackOn)}` : ''}`,
    })
  },
}

// ── Tool sets ────────────────────────────────────────────────────────────────

export const PROPOSAL_TOOL_PREFIX = 'propose_'

/** Everything Groowtt gets on the laptop. */
export const LOCAL_TOOLS: ToolDef[] = [
  getOverview, getCycleSummary, getCycleHistory, queryTransactions, getGoals, getBorrowings, getUpcoming, getPulse,
  proposeAddTransaction, proposeUpdateTransaction, proposeDeleteTransaction,
  proposeSetBudget, proposeCreateGoal, proposeCreateProject,
  proposeAddBorrowing, proposeAddUpcoming, proposeSavingsTransfer, proposeRefund, proposeAddTask,
]
