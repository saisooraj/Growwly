// Scribbles and Plans for the local chat: spends jotted but not logged, and what the user means to
// buy, book or do. Figures come from the same helpers the two screens use (lib/scribbles, lib/ahead).
// Read-only. The phone connector doesn't have these.

import type { Scribble, Task, Transaction } from '@/types'
import {
  daysSince, defaultPeople, groupPads, padBalances, settlePad, sortPadsForInbox, type Pad,
} from '@/lib/scribbles'
import {
  boardItems, budgetOf, childrenOf, daysBetween, deliveriesOf, expectedPrice, getMoney, homeMoney, inboxOf,
  inProgressByCategory, isClosed, isGet, isGroupish, isOpen, isThought, kindOf, leaningOption, linkedTxns,
  moneyOf, neededOf, nextPayday, noteOf, ownBudgets, ownFit, orderedSteps, planCategoryFit, progressOf, projectOf,
  reasonsLater, reasonsNow, revisitOf, saveMoney, stageOf, stepView, today, totalOf, touchedOf, underTarget,
  STAGE_LABEL, type AheadCtx, type CategoryFit, type Money,
} from '@/lib/ahead'
import { money, num, plansCtxOf, plansInUpcoming, round, str, type ToolDef } from './registry'
import type { UserData } from './data'

const lower = (s: string) => s.trim().toLowerCase()

// ── Scribbles ────────────────────────────────────────────────────────────────

const LOGGED_AS = { mine: 'all yours', split: 'split', lent: 'lent', borrowed: 'borrowed cash' } as const

function scribbleRow(s: Scribble) {
  return {
    date: s.date, amount: s.amount, note: s.note || undefined, pad: s.tag,
    paidBy: s.paidByMe ? 'user' : s.payer ?? 'someone else',
    status: s.status,
    ...(s.status === 'pending' ? { daysWaiting: daysSince(s.date) } : {}),
    ...(s.status === 'logged'
      ? { loggedAs: s.loggedAs ? LOGGED_AS[s.loggedAs] : undefined, landedAs: s.loggedSummary, userShare: s.myShare, category: s.category }
      : {}),
  }
}

/** A pad as its page shows it: the total, everyone's equal share and who pays whom. */
function padView(d: UserData, p: Pad) {
  const meta = d.settings?.scribblePads?.[p.tag]
  const people = meta?.people ?? defaultPeople(p.all)
  const b = padBalances(p.all, people)
  const picked = (meta?.settleTxIds ?? [])
    .map(id => d.transactions.find(t => t.id === id)).filter((t): t is Transaction => !!t)
  const s = settlePad(p.all, people, picked)
  const who = (x: { me: boolean; name: string }) => (x.me ? 'user' : x.name)
  return {
    pad: p.tag,
    waitingToBeLogged: { notes: p.pending.length, total: p.pendingTotal, oldest: p.oldestPending, daysWaiting: p.oldestPending ? daysSince(p.oldestPending) : undefined },
    logged: p.logged.length, archived: p.archived.length, closedWithoutLogging: p.settled.length,
    padTotal: b.total,
    people: b.people,
    peopleSetByUser: meta?.people !== undefined,
    equalShare: b.share,
    userPaidOnPad: s.paidOnPad,
    ...(b.people > 1 ? {
      balances: b.rows.map(r => ({ who: who(r), paid: r.paid, share: r.share, getsBack: r.net > 0 ? r.net : undefined, owes: r.net < 0 ? round(-r.net) : undefined })),
      paymentsToSquareUp: b.payments.map(x => ({ from: who(x.from), to: who(x.to), amount: x.amount })),
    } : {}),
    ...(meta?.settledAt
      ? { settled: { on: meta.settledAt.slice(0, 10), paidOut: s.paidOut, receivedBack: s.received, leftOver: s.left, matches: s.settled } }
      : {}),
  }
}

const getScribbles: ToolDef = {
  name: 'get_scribbles',
  description:
    'Scribbles: spends the user jotted down in a hurry (amount, who paid, a note) on a pad named after a tag, to log ' +
    'properly later. Use it for what is still waiting to be logged, a trip or shared pad, who paid what, or who owes whom ' +
    'on a pad. A pending scribble is NOT in transactions, so spending, budgets, borrowings and net worth do not include it ' +
    'yet; a logged one already is (as an expense and, when shared, money lent or borrowed), so never add the two together. ' +
    'Amounts are the whole bill, not the user\'s part. Per pad: waitingToBeLogged; padTotal (every note except archived ' +
    'ones and borrowed cash); people sharing it; equalShare; what each person paid and whether they get money back or owe; ' +
    'paymentsToSquareUp, the fewest payments that settle everyone; and settled, when the user closed the pad against real ' +
    'payments. The split is an equal one between people, as the app shows it: when peopleSetByUser is false the count is ' +
    'only the user plus everyone named on the pad, so say so. "Other 1" is a person counted but not named. ' +
    'Without pad: every pad, those with something waiting first, and the waiting notes. With pad: that pad and its notes.',
  inputSchema: {
    type: 'object',
    properties: {
      pad: { type: 'string', description: 'Pad (tag) name without the #, case-insensitive; part of the name works' },
      status: { type: 'string', enum: ['pending', 'logged', 'settled', 'archived', 'all'], description: 'Which notes to list. Default: pending, or all when pad is given. "settled" are notes closed unlogged when their pad was settled.' },
      limit: { type: 'number', description: 'Notes to list, 1 to 200. Default 60.' },
    },
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    const all = d.scribbles ?? []
    if (!all.length) return { scribbles: 'None: the user has no scribbles.' }
    const pads = groupPads(all)
    const want = str(args, 'pad')?.replace(/^#+/, '')
    const exact = want ? pads.filter(p => lower(p.tag) === lower(want)) : []
    const chosen = !want ? pads : exact.length ? exact : pads.filter(p => lower(p.tag).includes(lower(want)))
    if (want && !chosen.length) throw new Error(`No pad called "${want}". Pads: ${pads.map(p => p.tag).join(', ')}`)

    const status = str(args, 'status') ?? (want ? 'all' : 'pending')
    const limit = Math.min(Math.max(Math.round(num(args, 'limit') ?? 60), 1), 200)
    const notes = chosen.flatMap(p => p.all).filter(s => status === 'all' || s.status === status)
      .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
    const waiting = chosen.flatMap(p => p.pending)
    const { open, settled } = sortPadsForInbox(chosen)
    return {
      waitingToBeLogged: {
        notes: waiting.length,
        total: round(waiting.reduce((s, x) => s + x.amount, 0)),
        paidByUser: round(waiting.filter(x => x.paidByMe).reduce((s, x) => s + x.amount, 0)),
        paidByOthers: round(waiting.filter(x => !x.paidByMe).reduce((s, x) => s + x.amount, 0)),
      },
      pads: [...open, ...settled].map(p => padView(d, p)),
      notes: notes.slice(0, limit).map(scribbleRow),
      notesShown: status,
      ...(notes.length > limit ? { truncated: true, matchingNotes: notes.length } : {}),
    }
  },
}

// ── Plans ────────────────────────────────────────────────────────────────────

const KIND: Record<string, string> = { thought: 'thought', buy: 'buy', save: 'save', do: 'do', get: 'money in', trip: 'trip', group: 'group' }

const moneyView = (m: Money) => ({ spent: round(m.spent), bookedStillToPay: round(m.booked), estimated: round(m.estimate), total: round(totalOf(m)) })
const catView = (f: CategoryFit) => ({
  category: f.name, thisMonthBudget: f.planned || 'none set', spentOrSavedSoFar: round(f.actual),
  leftNow: f.planned ? round(f.left) : undefined, planNeeds: round(f.amount), leftAfterPlan: f.planned ? round(f.after) : undefined,
})

const MAX_CHILDREN = 60

function planView(t: Task, c: AheadCtx, on: string, full: boolean): Record<string, unknown> {
  const stage = stageOf(t)
  const group = isGroupish(t)
  const m = moneyOf(t, c)
  const steps = orderedSteps(t, on)
  const own = ownFit(t, c)
  const cat = planCategoryFit(t, c)
  const lean = leaningOption(t)
  const project = projectOf(t, c)
  const parent = t.parentId ? c.byId.get(t.parentId) : undefined
  const kids = group ? childrenOf(t.id, c.all) : []
  const shown = full ? kids : kids.filter(isOpen)
  const deliveries = group ? deliveriesOf(t, c, on) : null
  const parts = linkedTxns(t, c)
  return {
    title: t.title,
    kind: isGet(t) ? 'money in' : KIND[kindOf(t)],
    stage: STAGE_LABEL[stage],
    ...(parent ? { inside: parent.title } : {}),
    money: moneyView(m),
    ...(t.pocket ? { pocketMoney: 'spends with the trip\'s tag during its dates' } : {}),
    ...(own ? { ownBudget: { budget: own.budget, planTotal: round(own.total), [own.diff >= 0 ? 'under' : 'over']: round(Math.abs(own.diff)) } } : group && budgetOf(t, c) ? { budget: budgetOf(t, c) } : {}),
    ...(cat ? { againstThisMonthsPlanning: catView(cat) } : {}),
    ...(project ? { linkedProject: project.name } : {}),
    ...(t.startDate ? { from: t.startDate, to: t.endDate, people: t.people, tag: t.tripTag } : {}),
    neededBy: neededOf(t),
    bringBackOn: revisitOf(t),
    snoozedUntil: t.snoozedUntil && t.snoozedUntil > on ? t.snoozedUntil : undefined,
    ...(t.bookedAmount && isOpen(t) ? { booking: { stillToPay: t.bookedAmount, payOn: t.bookedPayOn, reference: t.bookedRef } } : {}),
    ...(t.repeats ? { repeats: t.repeats } : {}),
    ...(t.arrivesOn ? { arrivesOn: t.arrivesOn, arrivedOn: t.arrivedOn } : {}),
    ...(t.target ? { targetPrice: t.target } : {}),
    ...(t.options?.length ? {
      options: t.options.map(o => ({
        name: o.name, price: o.price, previousPrice: o.prevPrice, store: o.store, priceCheckedOn: o.checkedAt,
        leaningTowards: o.id === lean?.id || undefined, underTarget: underTarget(t, o) || undefined,
        ...(full ? { pros: o.pros?.length ? o.pros : undefined, cons: o.cons?.length ? o.cons : undefined, note: o.note } : {}),
      })),
    } : {}),
    ...(steps.length ? {
      steps: steps.map(x => { const v = stepView(x, on); return { step: v.label, on: v.date, done: x.done, missed: (!x.done && !!v.date && v.date < on) || undefined } }),
    } : {}),
    note: noteOf(t),
    ...(isOpen(t) ? { daysSinceTouched: Math.max(0, daysBetween(touchedOf(t), on)) } : { closedOn: (t.completedAt ?? t.stageAt)?.slice(0, 10), droppedBecause: t.droppedReason }),
    ...(full && parts.length ? { payments: parts.map(x => ({ date: x.date, amount: x.amount, type: x.type, category: x.category, notes: x.notes || undefined })) } : {}),
    ...(full && t.history?.length ? { history: t.history.slice(-12) } : {}),
    ...(deliveries ? { deliveries: { ordered: deliveries.items.length, arrived: deliveries.arrived, toCome: deliveries.toCome, late: deliveries.late, next: deliveries.next?.date } } : {}),
    ...(group ? {
      progress: progressOf(t, c),
      items: shown.slice(0, MAX_CHILDREN).map(k => planView(k, c, on, false)),
      ...(shown.length > MAX_CHILDREN ? { itemsNotShown: shown.length - MAX_CHILDREN } : {}),
      ...(!full && kids.length > shown.length ? { closedItems: kids.length - shown.length } : {}),
    } : {}),
  }
}

const thoughtView = (t: Task) => ({ title: t.title, note: noteOf(t), addedOn: t.createdAt?.slice(0, 10), neededBy: neededOf(t), bringBackOn: revisitOf(t) })

const getPlans: ToolDef = {
  name: 'get_plans',
  description:
    'Plans (Planning → Plans): what the user might buy, book or do, with its money, dates and decisions. Use it for what ' +
    'they are planning, thinking of buying, comparing, waiting on, or what a trip or project still needs. Not the same as ' +
    'budgets (get_cycle_summary) or bills (get_upcoming), and separate from plans they told you in chat, which are in memory. ' +
    'Stages: Thinking (not started), In progress (started or committed), Done, Dropped. Money of a plan: spent = payments ' +
    'already in transactions, so never add it to spending again; bookedStillToPay = committed, not paid; estimated = a ' +
    'guess at the rest. A group or trip adds up its items. totalsOfOpenPlans is the page\'s own total: it leaves out ' +
    'thoughts, save plans, money coming in and past payments of a linked project, so it can be less than the plans added ' +
    'up. A plan is checked against ownBudget (the budget set on the plan) and againstThisMonthsPlanning (what is left this ' +
    'month in its Planning category). Plans never reserve money: free cash doesn\'t subtract them. Prices are typed in by ' +
    'the user, so give priceCheckedOn when you quote one. worthALook is what the app says needs attention now. ' +
    'Without arguments: everything open. plan: one plan in full, closed items, payments and history included. ' +
    'closed: finished or dropped plans.',
  inputSchema: {
    type: 'object',
    properties: {
      plan: { type: 'string', description: 'Words from a plan\'s title, case-insensitive. Returns every match in full.' },
      closed: { type: 'boolean', description: 'List done and dropped plans instead of open ones, newest first. Default false.' },
    },
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    const c = plansCtxOf(d)
    const on = today()
    if (!c.all.length) return { plans: 'None: the user has nothing in Plans.' }

    const want = str(args, 'plan')
    if (want) {
      const words = lower(want).split(/\s+/)
      const hits = c.all.filter(t => words.every(w => lower(t.title).includes(w)))
      if (!hits.length) throw new Error(`No plan matches "${want}". Titles: ${c.all.filter(t => !t.parentId).slice(0, 60).map(t => t.title).join('; ')}`)
      // An item shown inside a matching group isn't repeated on its own
      const ids = new Set(hits.map(t => t.id))
      const tops = hits.filter(t => !t.parentId || !ids.has(t.parentId))
      return { today: on, matches: tops.length, plans: tops.slice(0, 10).map(t => planView(t, c, on, true)), ...(tops.length > 10 ? { truncated: true } : {}) }
    }

    if (args.closed === true) {
      const closed = c.all.filter(t => isClosed(t) && !isThought(t))
        .sort((a, b) => (b.completedAt ?? b.stageAt ?? '').localeCompare(a.completedAt ?? a.stageAt ?? ''))
      return {
        today: on, count: closed.length,
        plans: closed.slice(0, 60).map(t => ({
          title: t.title, kind: isGet(t) ? 'money in' : KIND[kindOf(t)], stage: STAGE_LABEL[stageOf(t)],
          inside: t.parentId ? c.byId.get(t.parentId)?.title : undefined,
          closedOn: (t.completedAt ?? t.stageAt)?.slice(0, 10), spent: round(moneyOf(t, c).spent),
          expectedPrice: expectedPrice(t) || undefined, arrivesOn: t.arrivesOn, arrivedOn: t.arrivedOn, droppedBecause: t.droppedReason,
        })),
        ...(closed.length > 60 ? { truncated: true } : {}),
      }
    }

    const payday = nextPayday(d.settings, on)
    const fmt = (n: number) => money(d, n)
    const later = reasonsLater(c, payday, on)
    const own = ownBudgets(c)
    const save = saveMoney(c)
    const incoming = getMoney(c)
    const inbox = inboxOf(c.all, on)
    // A group's items are listed inside it, so only the top level here
    const open = boardItems(c).filter(t => {
      const parent = t.parentId ? c.byId.get(t.parentId) : undefined
      return isOpen(t) && !(parent && isOpen(parent))
    })
    const order = { doing: 0, thinking: 1, done: 2, dropped: 3 }
    open.sort((a, b) => order[stageOf(a)] - order[stageOf(b)] || touchedOf(b).localeCompare(touchedOf(a)))
    return {
      today: on,
      nextPayday: payday,
      totalsOfOpenPlans: moneyView(homeMoney(c)),
      ...(save.count ? { openSavePlans: { count: save.count, amount: round(save.amount) } } : {}),
      ...(incoming.count ? { moneyExpectedIn: { count: incoming.count, amount: round(incoming.amount) } } : {}),
      ...(own.count ? { plansWithTheirOwnBudget: { count: own.count, budget: round(own.budget), planTotal: round(own.total), over: own.over.map(o => ({ plan: o.item.title, by: round(o.by) })) } } : {}),
      inProgressAgainstThisMonthsPlanning: inProgressByCategory(c).map(catView),
      worthALook: reasonsNow(c, fmt, on).map(r => ({ plan: r.item.title, why: r.head, detail: r.line })),
      comingUp: {
        afterPayday: later.payday.map(t => t.title),
        bringBack: later.later.map(x => ({ plan: x.item.title, on: x.date })),
        neededBy: later.needed.map(x => ({ plan: x.item.title, by: x.date })),
        steps: later.steps.map(x => ({ plan: x.item.title, step: x.label, on: x.date })),
      },
      datedInUpcoming: plansInUpcoming(d),
      plans: open.slice(0, 60).map(t => planView(t, c, on, false)),
      ...(open.length > 60 ? { plansNotShown: open.length - 60 } : {}),
      thoughts: {
        inbox: inbox.fresh.slice(0, 40).map(thoughtView),
        ...(inbox.fresh.length > 40 ? { inboxNotShown: inbox.fresh.length - 40 } : {}),
        waitingForLater: inbox.snoozed.slice(0, 20).map(thoughtView),
        fadedAfter60Days: inbox.faded.length,
      },
      closedPlans: c.all.filter(t => isClosed(t) && !isThought(t)).length,
    }
  },
}

export const NOTES_TOOLS: ToolDef[] = [getScribbles, getPlans]
