import { addDays, format, parseISO } from 'date-fns'
import { getCycleMonthForDate, getCycleRange } from '@/lib/cycle'
import { countsTowardProject, isSavingsTransfer } from '@/lib/utils'
import type { BudgetPlan, PlanRow } from '@/lib/budgetPlan'
import type { AheadEvent, AheadKind, AheadOption, AheadStage, Project, Subtask, Task, Transaction, UserSettings } from '@/types'

// Plans (Planning → Plans; built as "Ahead"): what you might buy, book or do. Pure helpers: reading
// items (old tasks included), their money (spent / booked / estimated), how it sits against budgets
// you've set, what Upcoming shows from it, and the reasons to look again.
//
// Money is honest about how real it is:
//   spent    = payments linked from Activity (and, for a trip's pocket money, spends with the trip's tag)
//   booked   = committed but not paid yet
//   estimate = a guess: the option you lean towards, else your rough cost
// Each rupee is counted once: a linked transaction is never also counted as pocket money.

/** The day Ahead replaced Tasks. Old tasks count their age from here, so they don't fade on day one. */
export const AHEAD_LAUNCH = '2026-12-10'
/** A thought left in the inbox this long moves to Faded */
export const FADE_DAYS = 60
/** An open plan untouched this long asks once if you still want it */
export const STALE_DAYS = 30
/** A trip this close shows in Worth a look */
export const SOON_DAYS = 14

export const today = () => format(new Date(), 'yyyy-MM-dd')

export function daysBetween(from: string, to: string): number {
  return Math.round((parseISO(to).getTime() - parseISO(from).getTime()) / 864e5)
}

// ── Reading items ─────────────────────────────────────────────────────────────

export const kindOf = (t: Task): AheadKind => t.kind ?? 'thought'
export const isLegacy = (t: Task) => !t.kind

export function stageOf(t: Task): AheadStage {
  // the old middle stages: Deciding was still thinking, Ready was committed
  if (t.stage === 'deciding') return 'thinking'
  if (t.stage === 'ready') return 'doing'
  if (t.stage) return t.stage
  return t.status === 'done' ? 'done' : 'thinking'
}

export const isClosed = (t: Task) => { const s = stageOf(t); return s === 'done' || s === 'dropped' }
export const isOpen = (t: Task) => !isClosed(t)
export const isThought = (t: Task) => kindOf(t) === 'thought'
export const isGroupish = (t: Task) => kindOf(t) === 'group' || kindOf(t) === 'trip'
/** One thing (not a group, trip or thought) */
export const isSingle = (t: Pick<Task, 'kind'>) => t.kind === 'buy' || t.kind === 'save' || t.kind === 'do' || t.kind === 'get'
/** Save plans move money into savings: they never count as spending */
export const isSave = (t: Task) => kindOf(t) === 'save'
/** Money-in plans (a sale, a refund, a claim): a Do with money coming in, or an older Money in plan.
 *  They never count as spending. */
export const isGet = (t: Task) => kindOf(t) === 'get' || (kindOf(t) === 'do' && t.flow === 'in')
/** Plans whose money isn't spending: kept out of spending totals and group budgets */
export const offSpending = (t: Task) => isSave(t) || isGet(t)

/** The note under a title: Ahead's note, or an old task's next action */
export const noteOf = (t: Task): string | undefined => t.note || t.nextAction || undefined

export const revisitOf = (t: Task): string | undefined => t.revisitOn

/** When it has to be sorted by: Ahead's date, or an old task's due date if it's on or after Ahead's
 *  launch (old due dates that had already passed would otherwise all come back at once) */
export const neededOf = (t: Task): string | undefined =>
  t.neededBy ?? (isLegacy(t) && t.dueDate && t.dueDate >= AHEAD_LAUNCH ? t.dueDate : undefined)

// ── Steps ────────────────────────────────────────────────────────────────────

export const stepsOf = (t: Task): Subtask[] => t.subtasks ?? []

/** A step's date: the one set on it, else one written in its title ("Day 3 : 14/12/2026"), which is
 *  then left out of the label. Steps written before steps had dates keep working. */
export function stepView(x: Subtask, on = today()): { label: string; date?: string } {
  if (x.on) return { label: x.title, date: x.on }
  const f = findDate(x.title, on)
  if (!f) return { label: x.title }
  const label = (x.title.slice(0, f.start) + ' ' + x.title.slice(f.end)).replace(/\s+(?:on|by|at)\s*$/i, '').replace(/\s*[:\-–—,|@]\s*$/, '').replace(/^\s*[:\-–—,|@]\s*/, '').replace(/\s+/g, ' ').trim()
  return { label: label || x.title, date: f.date }
}

/** Steps in the order they happen: by date once any has one (undated ones after), else as added */
export function orderedSteps(t: Task, on = today()): Subtask[] {
  const s = stepsOf(t)
  if (!s.some(x => stepView(x, on).date)) return s
  return [...s].sort((a, b) => (stepView(a, on).date ?? '9999').localeCompare(stepView(b, on).date ?? '9999'))
}

export const nextStep = (t: Task, on = today()): Subtask | undefined => orderedSteps(t, on).find(s => !s.done)

/** The item's steps with one ticked or unticked */
export const toggleStepIn = (t: Task, id: string): Subtask[] => stepsOf(t).map(x => x.id === id ? { ...x, done: !x.done } : x)

/** "Day 3 · today", "Day 3 · 14 Dec", "Day 3 · was due 14 Dec" */
export function stepLine(x: Subtask, on = today()): string {
  const v = stepView(x, on)
  if (!v.date) return v.label
  const d = daysBetween(on, v.date)
  return `${v.label} · ${x.done ? dayLabel(v.date) : d < 0 ? `was due ${dayLabel(v.date)}` : d === 0 ? 'today' : d === 1 ? 'tomorrow' : dayLabel(v.date)}`
}

/** Undone dated steps of open plans, earliest first */
export function datedSteps(ctx: AheadCtx, on = today()): { item: Task; step: Subtask; label: string; date: string }[] {
  const out: { item: Task; step: Subtask; label: string; date: string }[] = []
  for (const t of ctx.all) {
    if (!isOpen(t)) continue
    const parent = t.parentId ? ctx.byId.get(t.parentId) : undefined
    if (parent && isClosed(parent)) continue
    for (const x of stepsOf(t)) {
      if (x.done) continue
      const v = stepView(x, on)
      if (v.date) out.push({ item: t, step: x, label: v.label, date: v.date })
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}
export function stepCount(t: Task): { done: number; total: number } {
  const s = stepsOf(t)
  return { done: s.filter(x => x.done).length, total: s.length }
}

/** Last time the item was touched, as YYYY-MM-DD (old tasks: never before Ahead's launch) */
export function touchedOf(t: Task): string {
  const raw = (t.touchedAt ?? t.createdAt ?? '').slice(0, 10) || AHEAD_LAUNCH
  return isLegacy(t) && raw < AHEAD_LAUNCH ? AHEAD_LAUNCH : raw
}

export function childrenOf(id: string, all: Task[]): Task[] {
  return all.filter(t => t.parentId === id).sort(byCreated)
}

export const byCreated = (a: Task, b: Task) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '')

export function leaningOption(t: Task): AheadOption | undefined {
  const opts = t.options ?? []
  return opts.find(o => o.id === t.leaningId)
}

/** An option at or under the target price */
export function underTarget(t: Task, o: AheadOption): boolean {
  return t.target != null && t.target > 0 && o.price <= t.target
}

/** The option flagged in Worth a look: the leaning one if it's under target, else the cheapest under target */
export function targetHit(t: Task): AheadOption | undefined {
  if (kindOf(t) !== 'buy' || !t.target) return undefined
  const lean = leaningOption(t)
  if (lean && underTarget(t, lean)) return lean
  return [...(t.options ?? [])].filter(o => underTarget(t, o)).sort((a, b) => a.price - b.price)[0]
}

/** What it's expected to cost: the leaning option, else your rough cost, else the cheapest option */
export function expectedPrice(t: Task): number {
  const lean = leaningOption(t)
  if (lean) return lean.price
  if (t.estimate) return t.estimate
  const opts = t.options ?? []
  return opts.length ? Math.min(...opts.map(o => o.price)) : 0
}

// ── Money ────────────────────────────────────────────────────────────────────

export interface Money { spent: number; booked: number; estimate: number }
export const ZERO: Money = { spent: 0, booked: 0, estimate: 0 }
export const totalOf = (m: Money) => m.spent + m.booked + m.estimate
const add = (a: Money, b: Money): Money => ({ spent: a.spent + b.spent, booked: a.booked + b.booked, estimate: a.estimate + b.estimate })

export interface AheadCtx {
  all: Task[]
  byId: Map<string, Task>
  projects: Map<string, Project>
  budgetPlan?: BudgetPlan   // this month's Planning, for category budgets
  txById: Map<string, Transaction>
  transactions: Transaction[]
  /** Every transaction linked to some item: never also counted as pocket money */
  linked: Set<string>
}

export function buildCtx(all: Task[], transactions: Transaction[], projects: Project[] = [], budgetPlan?: BudgetPlan): AheadCtx {
  const linked = new Set<string>()
  for (const t of all) for (const id of t.linkedTxnIds ?? []) linked.add(id)
  return {
    all,
    byId: new Map(all.map(t => [t.id, t])),
    projects: new Map(projects.map(p => [p.id, p])),
    budgetPlan,
    txById: new Map(transactions.map(x => [x.id, x])),
    transactions,
    linked,
  }
}

/** Payments linked to an item that still exist in Activity */
export function linkedTxns(t: Task, ctx: AheadCtx): Transaction[] {
  return (t.linkedTxnIds ?? []).map(id => ctx.txById.get(id)).filter((x): x is Transaction => !!x)
}

/** What's been paid (or, for money in, received) through the linked transactions */
export function linkedSpent(t: Task, ctx: AheadCtx): number {
  return linkedTxns(t, ctx).reduce((s, x) => s + (x.type === 'refund' && !isGet(t) ? -x.amount : x.amount), 0)
}

/** Spends with the trip's tag during the trip's dates, not linked to any item */
export function pocketTxns(trip: Task, ctx: AheadCtx): Transaction[] {
  const tag = trip.tripTag?.toLowerCase()
  if (!tag || !trip.startDate) return []
  const end = trip.endDate ?? trip.startDate
  return ctx.transactions.filter(x =>
    x.type === 'expense' && !ctx.linked.has(x.id) && x.date >= trip.startDate! && x.date <= end &&
    (x.tags ?? []).some(g => g.toLowerCase() === tag))
}

/** A single item's money (a buy, a booking, a pocket, or a group with nothing in it yet) */
export function leafMoney(t: Task, ctx: AheadCtx): Money {
  const stage = stageOf(t)
  let spent = linkedSpent(t, ctx)
  const parent = t.parentId ? ctx.byId.get(t.parentId) : undefined
  if (t.pocket && parent) spent += pocketTxns(parent, ctx).reduce((s, x) => s + x.amount, 0)
  if (stage === 'dropped') return { spent, booked: 0, estimate: 0 }
  if (stage === 'done') return { spent, booked: 0, estimate: 0 }
  if (t.pocket) return { spent, booked: 0, estimate: Math.max(0, (t.estimate ?? 0) - spent) }
  // While it's open, linked payments are part payments: booked is what's still due, and without a
  // booking the estimate is whatever the expected price leaves after what's been paid
  const booked = t.bookedAmount ?? 0
  const expected = isGroupish(t) ? (t.estimate ?? 0) : expectedPrice(t)
  const estimate = booked > 0 ? 0 : Math.max(0, expected - spent)
  return { spent, booked, estimate }
}

/** An item's money; groups and trips add up their items (dropped ones keep only what was spent).
 *  Save items are savings, not spending, so a group leaves them out. A group linked to a Project
 *  counts the Project's payments as spent too, each payment once. */
export function moneyOf(t: Task, ctx: AheadCtx, opts: { project?: boolean } = {}): Money {
  if (!isGroupish(t)) return leafMoney(t, ctx)
  const kids = childrenOf(t.id, ctx.all).filter(k => !offSpending(k))
  const project = opts.project === false ? undefined : projectOf(t, ctx)
  if (kids.length === 0 && !project) return leafMoney(t, ctx)
  let m: Money = { ...ZERO, spent: linkedSpent(t, ctx) }
  for (const k of kids) m = add(m, moneyOf(k, ctx))
  if (project) m = { ...m, spent: groupSpent(t, ctx) }
  if (isClosed(t)) m = { ...m, booked: 0, estimate: 0 }
  return m
}

export function projectOf(t: Task, ctx: AheadCtx): Project | undefined {
  return t.projectId ? ctx.projects.get(t.projectId) : undefined
}

/** The Project's payments (counted as the app counts project spend) */
export function projectTxns(project: Project, ctx: AheadCtx): Transaction[] {
  return ctx.transactions.filter(x => x.projectId === project.id && countsTowardProject(x))
}

/** A group's spent: payments linked to it or its items, plus its Project's payments, each once.
 *  `override` swaps one item's links (for previewing a link before it's saved). */
export function groupSpent(g: Task, ctx: AheadCtx, override?: { id: string; links: string[] }): number {
  const ids = new Set<string>(g.linkedTxnIds ?? [])
  const pocketSum = (k: Task) => k.pocket ? pocketTxns(g, ctx).reduce((s, x) => s + x.amount, 0) : 0
  let pocket = 0
  for (const k of childrenOf(g.id, ctx.all)) {
    if (offSpending(k)) continue
    for (const id of (override?.id === k.id ? override.links : k.linkedTxnIds ?? [])) ids.add(id)
    pocket += pocketSum(k)
  }
  const project = projectOf(g, ctx)
  if (project) for (const x of projectTxns(project, ctx)) ids.add(x.id)
  let sum = pocket
  for (const id of Array.from(ids)) {
    const x = ctx.txById.get(id)
    if (x) sum += x.type === 'refund' ? -x.amount : x.amount
  }
  return sum
}

/** A group's budget: its own, else its Project's */
export function budgetOf(t: Task, ctx: AheadCtx): number | undefined {
  return t.budget || projectOf(t, ctx)?.totalBudget || undefined
}

/** The money card on Ahead's home: every open plan, plus what's already spent inside open groups.
 *  Thoughts carry no money. A linked Project's own payments stay on the group's screen: its past
 *  spending (often lakhs) would swamp the card. */
export function homeMoney(ctx: AheadCtx): Money {
  let m = ZERO
  for (const t of ctx.all) {
    if (t.parentId || isThought(t) || offSpending(t) || isClosed(t)) continue
    m = add(m, moneyOf(t, ctx, { project: false }))
  }
  return m
}

/** Open Save plans: what you mean to put into savings (shown apart from spending) */
export function saveMoney(ctx: AheadCtx): { amount: number; count: number } {
  const open = ctx.all.filter(t => isSave(t) && isOpen(t))
  return { amount: open.reduce((s, t) => s + leafMoney(t, ctx).estimate + leafMoney(t, ctx).booked, 0), count: open.length }
}

/** Open money-in plans: what you expect to come in, still to arrive */
export function getMoney(ctx: AheadCtx): { amount: number; count: number } {
  const open = ctx.all.filter(t => isGet(t) && isOpen(t))
  return { amount: open.reduce((s, t) => s + leafMoney(t, ctx).estimate, 0), count: open.length }
}

/** Payments a plan can be linked to: money in for money-in plans, savings transfers for Save plans, spends for the rest */
export function linkable(t: Task, x: Transaction): boolean {
  if (isGet(t)) return x.type === 'income' || x.type === 'refund'
  // A Do can be paid as a spend or by moving money into savings (starting a SIP, opening an FD)
  if (kindOf(t) === 'do' && isSavingsTransfer(x) && x.transferKind !== 'savings_withdrawal' && x.transferKind !== 'ef_withdrawal') return true
  return isSave(t)
    ? isSavingsTransfer(x) && x.transferKind !== 'savings_withdrawal' && x.transferKind !== 'ef_withdrawal'
    : x.type === 'expense'
}

/** "1 of 4 done" for a group; "2 of 4 sorted" for a trip (sorted = paid, booked or done). Pocket money doesn't count. */
export function progressOf(t: Task, ctx: AheadCtx): { done: number; total: number } {
  const kids = childrenOf(t.id, ctx.all).filter(k => stageOf(k) !== 'dropped' && !k.pocket)
  const done = kids.filter(k => kindOf(t) === 'trip' ? isSorted(k) : stageOf(k) === 'done').length
  return { done, total: kids.length }
}

export const isSorted = (t: Task) => stageOf(t) === 'done' || !!t.bookedAmount || !!t.linkedTxnIds?.length

// ── Budgets ──────────────────────────────────────────────────────────────────
// A plan's money is checked against budgets you've set, never against a guess at free cash
// (Planning has already given every rupee a job):
//   · its own budget (a Buy's budget, a group's, or the linked Project's)
//   · the Planning budget for its category this month: what's planned, spent so far, and left

/** What a plan still needs: booked plus estimated (what's spent is already in Activity) */
export function stillToSpend(t: Task, ctx: AheadCtx): number {
  const m = moneyOf(t, ctx)
  return m.booked + m.estimate
}

export interface OwnFit { budget: number; total: number; diff: number }  // diff > 0 under, < 0 over

/** The plan's total (spent + booked + estimate) against its own budget */
export function ownFit(t: Task, ctx: AheadCtx): OwnFit | null {
  const budget = isGroupish(t) ? budgetOf(t, ctx) : kindOf(t) === 'buy' ? t.budget : undefined
  if (!budget) return null
  const total = totalOf(moneyOf(t, ctx))
  return { budget, total, diff: budget - total }
}

export interface CategoryFit {
  name: string
  kind: 'expense' | 'savings'
  planned: number   // 0 = no budget for it this month
  actual: number    // spent (or saved) so far this month, as Planning counts it
  left: number      // planned − actual
  amount: number    // what the plan(s) still need
  after: number     // left − amount (< 0: would go over)
}

/** Planning's row for a category this month (savings vehicles for Save plans) */
export function planRow(ctx: AheadCtx, name: string, kind: 'expense' | 'savings'): PlanRow | undefined {
  const plan = ctx.budgetPlan
  if (!plan) return undefined
  for (const g of plan.groups) for (const r of [...g.rows, ...g.hidden]) if (r.name === name && r.kind === kind) return r
  return undefined
}

export function categoryFit(ctx: AheadCtx, name: string, kind: 'expense' | 'savings', amount: number): CategoryFit {
  const r = planRow(ctx, name, kind)
  const planned = r?.planned ?? 0
  const actual = r?.actual ?? 0
  const left = planned - actual
  return { name, kind, planned, actual, left, amount, after: left - amount }
}

/** An open plan's estimate against this month's Planning budget for its category */
export function planCategoryFit(t: Task, ctx: AheadCtx): CategoryFit | null {
  if (!t.category || isClosed(t) || isThought(t) || isGet(t)) return null
  return categoryFit(ctx, t.category, isSave(t) ? 'savings' : 'expense', stillToSpend(t, ctx))
}

/** In progress plans (started or committed) added up per Planning category, for the home card */
export function inProgressByCategory(ctx: AheadCtx): CategoryFit[] {
  const sums = new Map<string, { name: string; kind: 'expense' | 'savings'; amount: number }>()
  for (const t of ctx.all) {
    if (!t.category || isClosed(t) || stageOf(t) !== 'doing' || isGroupish(t) || isGet(t)) continue
    const parent = t.parentId ? ctx.byId.get(t.parentId) : undefined
    if (parent && isClosed(parent)) continue
    const kind = isSave(t) ? 'savings' : 'expense'
    const key = `${kind}:${t.category}`
    const cur = sums.get(key) ?? { name: t.category, kind, amount: 0 }
    cur.amount += stillToSpend(t, ctx)
    sums.set(key, cur)
  }
  return Array.from(sums.values()).filter(x => x.amount > 0).map(x => categoryFit(ctx, x.name, x.kind, x.amount))
    .sort((a, b) => a.after - b.after)
}

/** The home card's "budgets you set" line: open top-level plans that have their own budget */
export function ownBudgets(ctx: AheadCtx): { budget: number; total: number; count: number; over: { item: Task; by: number }[] } {
  let budget = 0, total = 0, count = 0
  const over: { item: Task; by: number }[] = []
  for (const t of ctx.all) {
    if (t.parentId || isThought(t) || isClosed(t)) continue
    const f = ownFit(t, ctx)
    if (!f) continue
    budget += f.budget; total += f.total; count++
    if (f.diff < 0) over.push({ item: t, by: -f.diff })
  }
  return { budget, total, count, over }
}

/** The next payday: the day after this salary cycle ends (1st of next month without a cycle) */
export function nextPayday(settings: UserSettings | null | undefined, on = today()): string {
  const month = getCycleMonthForDate(on, settings)
  const { end } = getCycleRange(month, settings)
  return format(addDays(parseISO(end), 1), 'yyyy-MM-dd')
}

// ── Revisit ──────────────────────────────────────────────────────────────────

export type ReasonKind = 'step' | 'target' | 'needed' | 'soon' | 'due' | 'back' | 'stale'

/** How close "needed by" has to be before it shows in Worth a look */
export const NEEDED_DAYS = 14

export interface Reason {
  key: string
  kind: ReasonKind
  item: Task
  step?: Subtask     // a dated step whose day has come
  head: string       // "Hit your target price", "8 days away"
  line: string
}

/** What needs a look now: a price under target, a trip close by, a booking to pay, a date you set, or
 *  a plan left untouched. One reason per item, most useful first. */
export function reasonsNow(ctx: AheadCtx, fmt: (n: number) => string, on = today()): Reason[] {
  const out: Reason[] = []
  const seen = new Set<string>()
  const push = (r: Reason) => { if (!seen.has(r.item.id)) { seen.add(r.item.id); out.push(r) } }
  const open = ctx.all.filter(t => isOpen(t) && !isThought(t))
  const snoozed = (t: Task) => !!t.snoozedUntil && t.snoozedUntil > on
  // "Not now" (a future bring-back date) quiets nudges too; a needed-by date still shows
  const waiting = (t: Task) => snoozed(t) || (!!revisitOf(t) && revisitOf(t)! > on)

  // A dated step (a shot, an appointment) comes first: tomorrow, today, or missed. Shown whatever the
  // plan's snooze, like a needed-by date: it's a day you set.
  const byItem = new Map<string, { step: Subtask; label: string; date: string }[]>()
  for (const s of datedSteps(ctx, on)) {
    if (daysBetween(on, s.date) > 1) continue
    byItem.set(s.item.id, [...(byItem.get(s.item.id) ?? []), s])
  }
  for (const [id, steps] of Array.from(byItem.entries())) {
    const first = steps[0]
    const d = daysBetween(on, first.date)
    const more = steps.length > 1 ? ` · ${steps.length - 1} more` : ''
    push({
      key: `step-${id}-${first.step.id}`, kind: 'step', item: ctx.byId.get(id)!, step: first.step,
      head: d < 0 ? 'Step missed' : d === 0 ? 'Step today' : 'Step tomorrow',
      line: `${first.label}${d < 0 ? `, was due ${dayLabel(first.date)}` : d === 0 ? ' is today' : ' is tomorrow'}${more}`,
    })
  }

  for (const t of ctx.all) {
    const n = neededOf(t)
    if (!n || !isOpen(t)) continue
    const d = daysBetween(on, n)
    if (d > NEEDED_DAYS) continue
    const step = nextStep(t)
    const head = d < 0 ? `Needed by ${dayLabel(n)}, passed` : d === 0 ? 'Needed today' : d === 1 ? 'Needed tomorrow' : `Needed in ${d} days`
    const left = isThought(t) || isGet(t) ? 0 : leafMoney(t, ctx).booked + leafMoney(t, ctx).estimate
    const line = step ? `Next: ${stepLine(step, on)}`
      : isThought(t) ? 'Still a loose thought'
      : stageOf(t) === 'doing' ? (left ? `In progress · ~${fmt(left)} to pay` : 'In progress')
      : `Still ${STAGE_LABEL[stageOf(t)].toLowerCase()}`
    push({ key: `needed-${t.id}`, kind: 'needed', item: t, head, line })
  }
  for (const t of open) {
    const hit = targetHit(t)
    if (hit && !waiting(t)) push({ key: `target-${t.id}`, kind: 'target', item: t, head: 'Hit your target price', line: `${hit.name} is now ${fmt(hit.price)}, under your ${fmt(t.target!)}` })
  }
  for (const t of open) {
    if (kindOf(t) !== 'trip' || !t.startDate) continue
    const d = daysBetween(on, t.startDate)
    if (d < 0 || d > SOON_DAYS) continue
    const open = childrenOf(t.id, ctx.all).filter(k => isOpen(k) && !k.pocket && !isSorted(k))
    const names = open.map(k => k.title)
    const line = names.length === 0 ? 'Everything is sorted'
      : names.length <= 2 ? `${joinAnd(names)} not sorted` : `${names.length} things not sorted`
    push({ key: `soon-${t.id}`, kind: 'soon', item: t, head: d === 0 ? 'Starts today' : d === 1 ? 'Tomorrow' : `${d} days away`, line })
  }
  for (const t of open) {
    if (!t.bookedAmount || !t.bookedPayOn) continue // bookedAmount is what's still due, part payments or not
    const d = daysBetween(on, t.bookedPayOn)
    if (d > 7) continue
    push({ key: `due-${t.id}`, kind: 'due', item: t, head: d < 0 ? 'Payment date passed' : d === 0 ? 'Pay today' : `Pay in ${d} day${d === 1 ? '' : 's'}`, line: `${fmt(t.bookedAmount)} booked, due ${dayLabel(t.bookedPayOn)}` })
  }
  for (const t of ctx.all) {
    if (!isOpen(t)) continue
    const r = revisitOf(t)
    if (!r || r > on || snoozed(t)) continue
    push({ key: `back-${t.id}`, kind: 'back', item: t, head: t.revisitPayday ? "It's payday" : 'Back as you asked', line: t.revisitPayday ? 'You asked to look again after payday' : `You asked to look again on ${dayLabel(r)}` })
  }
  for (const t of open) {
    if (t.parentId && kindOf(ctx.byId.get(t.parentId) ?? t) === 'trip') continue
    const s = stageOf(t)
    if (s !== 'thinking') continue  // in progress is clearly wanted: no "still want it?"
    if (snoozed(t) || (revisitOf(t) && revisitOf(t)! > on)) continue
    const idle = daysBetween(touchedOf(t), on)
    if (idle < STALE_DAYS) continue
    push({ key: `stale-${t.id}`, kind: 'stale', item: t, head: `Idle ${idle} days`, line: `Untouched for ${idle} days. Still want it?` })
  }
  return out
}

/** Plans waiting for a later date: after payday, then later (a date you set, or snoozed) */
export function reasonsLater(ctx: AheadCtx, payday: string, on = today()): {
  payday: Task[]; later: { item: Task; date: string }[]; needed: { item: Task; date: string }[]
  steps: { item: Task; step: Subtask; label: string; date: string }[]   // dated steps after tomorrow
} {
  const paydayList: Task[] = []
  const later: { item: Task; date: string }[] = []
  const needed: { item: Task; date: string }[] = []
  for (const t of ctx.all) {
    if (!isOpen(t)) continue
    const n = neededOf(t)
    if (n && daysBetween(on, n) > NEEDED_DAYS) needed.push({ item: t, date: n })
    const r = revisitOf(t)
    if (r && r > on) {
      if (t.revisitPayday || r === payday) paydayList.push(t)
      else later.push({ item: t, date: r })
    } else if (t.snoozedUntil && t.snoozedUntil > on) {
      later.push({ item: t, date: t.snoozedUntil })
    }
  }
  later.sort((a, b) => a.date.localeCompare(b.date))
  needed.sort((a, b) => a.date.localeCompare(b.date))
  const steps = datedSteps(ctx, on).filter(s => daysBetween(on, s.date) > 1)
  return { payday: paydayList, later, needed, steps }
}

// ── Inbox ────────────────────────────────────────────────────────────────────

/** Open thoughts, newest first, split into the inbox and those left long enough to fade.
 *  Snoozed ones ("Later") wait in Revisit. */
export function inboxOf(all: Task[], on = today()): { fresh: Task[]; faded: Task[]; snoozed: Task[] } {
  const thoughts = all.filter(t => isThought(t) && isOpen(t))
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  const fresh: Task[] = []
  const faded: Task[] = []
  const snoozed: Task[] = []
  for (const t of thoughts) {
    if ((t.snoozedUntil && t.snoozedUntil > on) || (revisitOf(t) && revisitOf(t)! > on)) snoozed.push(t)
    else if (daysBetween(touchedOf(t), on) > FADE_DAYS) faded.push(t)
    else fresh.push(t)
  }
  return { fresh, faded, snoozed }
}

/** Items on the board and home list: buys, groups and trips; a trip's bookings stay inside the trip */
export function boardItems(ctx: AheadCtx): Task[] {
  return ctx.all.filter(t => {
    if (isThought(t)) return false
    if (!t.parentId) return true
    const p = ctx.byId.get(t.parentId)
    return !p || kindOf(p) !== 'trip'
  })
}

// ── Upcoming ─────────────────────────────────────────────────────────────────

export interface DatedPlan { item: Task; dir: 'out' | 'in'; amount: number; date: string }

/** What Plans has that's dated and committed, for Upcoming's list: bookings still to pay (with a
 *  pay-on date) and money expected in (with an expected-by date). Undated plans stay in Plans. */
export function datedPlans(ctx: AheadCtx): DatedPlan[] {
  const out: DatedPlan[] = []
  for (const t of ctx.all) {
    if (!isOpen(t)) continue
    const parent = t.parentId ? ctx.byId.get(t.parentId) : undefined
    if (parent && isClosed(parent)) continue
    if (t.bookedAmount && t.bookedPayOn && !isGet(t)) out.push({ item: t, dir: 'out', amount: t.bookedAmount, date: t.bookedPayOn })
    else if (isGet(t)) {
      const n = neededOf(t)
      const left = leafMoney(t, ctx).estimate
      if (n && left > 0) out.push({ item: t, dir: 'in', amount: left, date: n })
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}

// ── Words ────────────────────────────────────────────────────────────────────

export function joinAnd(xs: string[]): string {
  if (xs.length <= 1) return xs.join('')
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1].toLowerCase()}`
}

export function dayLabel(d: string): string {
  try { return format(parseISO(d), 'd MMM') } catch { return d }
}

export function ageLabel(iso: string, on = today()): string {
  const d = Math.max(0, daysBetween(iso.slice(0, 10), on))
  if (d === 0) return 'today'
  if (d < 7) return `${d}d`
  if (d < 30) return `${Math.floor(d / 7)}w`
  if (d < 365) return `${Math.floor(d / 30)}mo`
  return `${Math.floor(d / 365)}y`
}

export function checkedLabel(d: string, on = today()): string {
  const n = Math.max(0, daysBetween(d, on))
  if (n === 0) return 'checked today'
  if (n === 1) return 'checked yesterday'
  return `${n} days ago`
}

export function tripDates(t: Task): string {
  if (!t.startDate) return ''
  const s = parseISO(t.startDate)
  if (!t.endDate || t.endDate === t.startDate) return format(s, 'd MMM')
  const e = parseISO(t.endDate)
  return s.getMonth() === e.getMonth() ? `${format(s, 'd')}–${format(e, 'd MMM')}` : `${format(s, 'd MMM')} – ${format(e, 'd MMM')}`
}

export function storeFromUrl(url: string): string | undefined {
  try {
    const host = new URL(/^https?:\/\//.test(url) ? url : `https://${url}`).hostname.replace(/^www\.|^m\./, '')
    const known: Record<string, string> = {
      'amazon.in': 'Amazon', 'amazon.com': 'Amazon', 'amzn.in': 'Amazon', 'amzn.to': 'Amazon', 'flipkart.com': 'Flipkart', 'dl.flipkart.com': 'Flipkart',
      'myntra.com': 'Myntra', 'croma.com': 'Croma', 'reliancedigital.in': 'Reliance Digital', 'tatacliq.com': 'Tata CLiQ', 'ajio.com': 'AJIO',
      'nykaa.com': 'Nykaa', 'meesho.com': 'Meesho', 'ikea.com': 'IKEA', 'decathlon.in': 'Decathlon', 'apple.com': 'Apple', 'jiomart.com': 'JioMart',
      'bigbasket.com': 'BigBasket', 'pepperfry.com': 'Pepperfry', 'urbanladder.com': 'Urban Ladder', 'vijaysales.com': 'Vijay Sales',
    }
    if (known[host]) return known[host]
    const base = host.split('.').slice(-2, -1)[0] ?? host
    return base.charAt(0).toUpperCase() + base.slice(1)
  } catch { return undefined }
}

/** A glyph for an item, guessed from its title, else by kind */
export function glyphOf(t: Pick<Task, 'title' | 'kind'>): string {
  const s = t.title.toLowerCase()
  const rules: [RegExp, string][] = [
    [/coffee|espresso/, 'coffee_maker'], [/kitchen|chimney|cookware|mixer|grinder|oven|microwave|fridge|refrigerator/, 'kitchen'],
    [/flight|fly|airport/, 'flight'], [/trip|travel|holiday|vacation|goa|tour|beach/, 'luggage'], [/stay|hotel|resort|airbnb|homestay/, 'hotel'],
    [/scooter|bike|cab|taxi|car\b|rental/, 'two_wheeler'], [/phone|iphone|pixel|mobile/, 'smartphone'], [/laptop|macbook|computer|pc\b/, 'laptop_mac'],
    [/tv|television|monitor/, 'tv'], [/earbud|headphone|airpod|speaker/, 'headphones'], [/watch/, 'watch'], [/shoe|sneaker/, 'steps'],
    [/gift|birthday/, 'redeem'], [/gym|fitness/, 'fitness_center'], [/desk|chair|sofa|bed|furniture|table/, 'chair'],
    [/purifier|air con|\bac\b|fan|heater/, 'air'], [/insurance|policy/, 'health_and_safety'], [/book/, 'menu_book'],
    [/\bsip\b|mutual fund|\bfd\b|ppf|nps|deposit|invest/, 'savings'], [/passport|licen[cs]e|visa|aadhaar|\bpan\b|document/, 'badge'],
    [/\btax|\bitr\b/, 'receipt_long'], [/wedding|outfit|dress|saree|kurta|lehenga/, 'checkroom'],
    [/house|construction|plot|tiles|contractor|architect/, 'construction'], [/renew/, 'autorenew'], [/camera/, 'photo_camera'],
    [/food|fun|pocket/, 'restaurant'],
  ]
  for (const [re, g] of rules) if (re.test(s)) return g
  return t.kind === 'trip' ? 'luggage' : t.kind === 'group' ? 'folder_open' : t.kind === 'buy' ? 'shopping_bag'
    : t.kind === 'save' ? 'savings' : t.kind === 'do' ? 'task_alt' : t.kind === 'get' ? 'payments' : 'lightbulb'
}

// ── Deliveries ───────────────────────────────────────────────────────────────
// Something bought online is done (money moved) but still on its way: it carries the date it's due
// to arrive, and a tick when it has. A group shows its orders by delivery day.

/** Bought and tracked to the door */
export const isOrdered = (t: Task) => !!t.arrivesOn && stageOf(t) === 'done'

export interface DeliveryDay { date: string; items: Task[]; total: number; left: number }
export interface Deliveries {
  items: Task[]
  days: DeliveryDay[]        // every delivery day, earliest first
  total: number              // what the orders cost (each item's price)
  arrived: number
  toCome: number
  late: number               // past their date and not arrived
  next?: DeliveryDay         // the first day with something still to come
  busiest?: DeliveryDay      // the day with the most still to come, when it stands out
}

export function deliveriesOf(g: Task, ctx: AheadCtx, on: string): Deliveries | null {
  const items = childrenOf(g.id, ctx.all).filter(isOrdered)
  if (items.length === 0) return null
  const byDay = new Map<string, Task[]>()
  for (const t of items) byDay.set(t.arrivesOn!, [...(byDay.get(t.arrivesOn!) ?? []), t])
  const days: DeliveryDay[] = Array.from(byDay.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([date, ts]) => ({
    date,
    items: ts,
    total: ts.reduce((s, t) => s + expectedPrice(t), 0),
    left: ts.filter(t => !t.arrivedOn).length,
  }))
  const toCome = items.filter(t => !t.arrivedOn).length
  const open = days.filter(d => d.left > 0)
  const top = [...open].sort((a, b) => b.left - a.left || a.date.localeCompare(b.date))[0]
  return {
    items,
    days,
    total: days.reduce((s, d) => s + d.total, 0),
    arrived: items.length - toCome,
    toCome,
    late: items.filter(t => !t.arrivedOn && t.arrivesOn! < on).length,
    next: open[0],
    // only worth saying when one day stands out from the rest
    busiest: top && open.length > 1 && top.left > 1 && open.filter(d => d.left === top.left).length === 1 ? top : undefined,
  }
}

/** Done items in a group that weren't paid by their own linked payment: an order paid for in one go,
 *  whose payment is linked to the group instead */
export function unlinkedOrdered(g: Task, ctx: AheadCtx): number {
  return childrenOf(g.id, ctx.all)
    .filter(k => stageOf(k) === 'done' && !offSpending(k) && !k.linkedTxnIds?.length && !k.pocket)
    .reduce((s, k) => s + expectedPrice(k), 0)
}

// ── A pasted list ────────────────────────────────────────────────────────────
// One item per line. A line can be a table row ("Dec 15 | Knife set | ₹156", tabs from a
// spreadsheet work too) or plain text ("Chimney 18000", "15 Dec Knife set - ₹156"). The price and a
// date are picked out; what's left is the name.

export interface ListLine { title: string; price?: number; date?: string; likely: boolean }

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MON = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?'
const WEEKDAY = /^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*\.?,?\s+/i
const HEADER = /^(delivery\s*dates?|dates?|products?|items?|names?|prices?|amounts?|costs?|qty|quantity|delivery|arriving|status|s\.?\s*no\.?|#)$/i
// emoji and symbols before the first letter or digit (the build targets ES5, so built at runtime)
const LEADING_JUNK = new RegExp('^[^\\p{L}\\p{N}₹(]+', 'u')
const PRICE_CELL = /^(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:\/-)?$/i

/** A month and day (or today/tomorrow), as the nearest date: a month long past means next year */
function readDate(text: string, on: string): { date: string; rest: string } | null {
  let s = text.replace(WEEKDAY, '')
  const now = parseISO(on)
  const rel = s.match(/^(today|tomorrow)\b/i)
  if (rel) return { date: format(addDays(now, rel[1].toLowerCase() === 'today' ? 0 : 1), 'yyyy-MM-dd'), rest: s.slice(rel[0].length) }
  let m: RegExpMatchArray | null
  let month = -1
  let day = 0
  if ((m = s.match(new RegExp(`^${MON}\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i')))) { month = MONTHS.indexOf(m[1].toLowerCase().slice(0, 3)); day = +m[2] }
  else if ((m = s.match(new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?\\s*${MON}(?![a-z])`, 'i')))) { month = MONTHS.indexOf(m[2].toLowerCase().slice(0, 3)); day = +m[1] }
  else if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/))) { day = +m[1]; month = +m[2] - 1 }
  if (!m || month < 0 || month > 11 || day < 1 || day > 31) return null
  let year = now.getFullYear()
  if (m[3] && /^\d/.test(m[3])) year = +m[3] < 100 ? 2000 + +m[3] : +m[3]
  else if (daysBetween(format(new Date(year, month, day), 'yyyy-MM-dd'), on) > 60) year += 1
  const d = new Date(year, month, day)
  if (d.getMonth() !== month) return null
  s = s.slice(m[0].length)
  return { date: format(d, 'yyyy-MM-dd'), rest: s }
}

// Inside a step's text: "14/12/2026", "14-12-26", "14/12", "14 Dec", "Dec 14". Strict on purpose, so
// "2-3 kg rice" or "Market 5" aren't read as dates: numbers need a slash or a year, months full words.
const MONTH_WORD = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const DATE_IN_TEXT = new RegExp(
  `\\b(?:\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}|\\d{1,2}/\\d{1,2}|\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH_WORD}(?:\\s+\\d{4})?|${MONTH_WORD}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?)\\b`, 'i')

export function findDate(text: string, on = today()): { date: string; start: number; end: number } | null {
  const m = text.match(DATE_IN_TEXT)
  if (!m || m.index == null) return null
  const d = readDate(m[0], on)
  if (!d) return null
  // a written year wins over the nearest-date guess ("Dec 14 2027")
  const y = m[0].match(/\b(\d{4})$/)
  const date = y && !/^\d{1,2}[/.-]/.test(m[0]) ? `${y[1]}${d.date.slice(4)}` : d.date
  return { date, start: m.index, end: m.index + m[0].length }
}

const clean = (s: string) => s
  .replace(/\((?:today|tomorrow)[^)]*\)/gi, ' ')
  .replace(/^[\s\-–—•*·:|,]+|[\s\-–—•*·:|,]+$/g, '')
  .replace(/^["'“”]+|["'“”]+$/g, '')
  .replace(/\s+/g, ' ')
  .trim()

const toNum = (s: string) => Number(s.replace(/,/g, ''))

export function parseList(text: string, on = today()): ListLine[] {
  const out: ListLine[] = []
  for (const raw of text.split(/\r?\n/)) {
    // bullets, numbering and emoji at the start don't belong to the name
    const line = raw.replace(/^\s*(?:[-*•·]|\d{1,3}[.)])\s+/, '').replace(LEADING_JUNK, '').trim()
    if (!line || /^[\s|:\-–]+$/.test(line)) continue
    let title = ''
    let price: number | undefined
    let date: string | undefined
    const cells = line.includes('|') ? line.split('|') : line.includes('\t') ? line.split('\t') : null
    if (cells) {
      const parts = cells.map(c => c.trim()).filter(Boolean)
      if (parts.length && parts.every(c => HEADER.test(c))) continue
      const names: string[] = []
      for (const c of parts) {
        const p = c.match(PRICE_CELL)
        if (p && price == null) { price = toNum(p[1]); continue }
        const d = date ? null : readDate(c, on)
        if (d && !clean(d.rest.replace(/\([^)]*\)/g, ''))) { date = d.date; continue }
        names.push(c)
      }
      title = clean(names.join(' '))
    } else {
      let rest = line
      const d = readDate(rest, on)
      if (d) { date = d.date; rest = d.rest }
      // a price at the end: marked with ₹/Rs, set off with a dash or colon, or a plain 3+ digit number
      const p = rest.match(/(?:\s*[-–—:@]\s*|\s+)(₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)\s*(?:\/-)?\s*$/i)
      if (p && (p[1] || /[-–—:@]/.test(p[0]) || toNum(p[2]) >= 100)) { price = toNum(p[2]); rest = rest.slice(0, p.index) }
      else {
        const q = rest.match(/^(?:₹|rs\.?|inr)\s*(\d[\d,]*(?:\.\d+)?)\s+/i)
        if (q) { price = toNum(q[1]); rest = rest.slice(q[0].length) }
      }
      title = clean(rest)
    }
    if (!title || HEADER.test(title)) continue
    out.push({ title: title.slice(0, 120), price: price && price > 0 ? price : undefined, date, likely: true })
  }
  // In a list that's mostly priced, a line with no price is likely a heading or a note
  const priced = out.filter(l => l.price != null).length
  if (priced >= 2 && priced >= out.length / 2) for (const l of out) l.likely = l.price != null
  return out
}

export function event(text: string): AheadEvent {
  return { at: today(), text }
}

export const STAGES: AheadStage[] = ['thinking', 'doing']
export const STAGE_LABEL: Record<AheadStage, string> = {
  thinking: 'Thinking', doing: 'In progress', done: 'Done', dropped: 'Dropped',
}
