import type { Borrowing, Scribble, Transaction } from '@/types'
import { suggestCategoryFromText } from '@/lib/ocr/categoryKeywordMap'

// Scribbles: rough notes of a spend on a tag's pad, logged later as real records.
// This file holds the rules for what logging a scribble creates, so the convert sheet's
// "This will create" receipt and the records written are always the same thing.

export type ConvertKind = 'mine' | 'split' | 'lent' | 'borrowed'
export type SplitMode = 'equal' | 'custom'

/** Key for "your share" in a custom split someone else paid for */
export const ME_KEY = '__me'

export interface ConvertDraft {
  amount: number
  paidByMe: boolean
  payer: string            // who paid, when it wasn't you
  kind: ConvertKind
  mode: SplitMode
  includeMe: boolean       // split: are you one of the people sharing it
  others: string[]         // split: everyone sharing it apart from you (the payer included, when they ate too)
  custom: Record<string, string> // custom split: you paid → each person's share; they paid → your share under ME_KEY
  lentTo: string           // lent: who you paid for
  category: string
}

export interface PlanRow { kind: 'expense' | 'lent' | 'borrowed'; person?: string; amount: number }

export interface Plan {
  rows: PlanRow[]
  myShare: number                          // what lands as your spend
  shares: { name: string; amount: number }[] // split: each person's share (you as ME_KEY)
  skippedTotal: number                     // split someone else paid: the shares that stay between them
  skippedCount: number
  error: string | null
  summary: string                          // "Split · 3 ways" — shown on the logged row
}

const r2 = (n: number) => Math.round(n * 100) / 100
const amt = (s: string | undefined) => { const n = Number(s); return Number.isFinite(n) && n > 0 ? r2(n) : 0 }
export const firstName = (n: string) => (n || '').trim().split(/\s+/)[0] || n
const uniq = (names: string[]) => {
  const seen = new Set<string>()
  return names.map(n => n.trim()).filter(n => {
    const k = n.toLowerCase()
    if (!n || seen.has(k)) return false
    seen.add(k)
    return true
  })
}

/** Which "how does it land" choices make sense for who paid */
export function kindAllowed(kind: ConvertKind, paidByMe: boolean): boolean {
  if (kind === 'lent') return paidByMe
  if (kind === 'borrowed') return !paidByMe
  return true
}

export function planConversion(d: ConvertDraft): Plan {
  const total = r2(d.amount)
  const payer = d.payer.trim()
  const plan: Plan = { rows: [], myShare: 0, shares: [], skippedTotal: 0, skippedCount: 0, error: null, summary: '' }
  const fail = (error: string) => ({ ...plan, error })

  if (!(total > 0)) return fail('Amount is missing')
  if (!d.paidByMe && !payer) return fail('Pick who paid')
  if (!kindAllowed(d.kind, d.paidByMe)) {
    return fail(d.kind === 'lent' ? 'Lent needs you to be the payer' : 'Borrowed cash needs someone else to have paid')
  }

  if (d.kind === 'mine') {
    plan.myShare = total
    plan.rows = d.paidByMe
      ? [{ kind: 'expense', amount: total }]
      : [{ kind: 'expense', amount: total }, { kind: 'borrowed', person: payer, amount: total }]
    plan.summary = d.paidByMe ? 'Mine' : `Mine · you owe ${firstName(payer)}`
    return plan
  }

  if (d.kind === 'lent') {
    const who = d.lentTo.trim()
    if (!who) return fail('Pick who you paid for')
    plan.rows = [{ kind: 'lent', person: who, amount: total }]
    plan.summary = `Lent to ${firstName(who)}`
    return plan
  }

  if (d.kind === 'borrowed') {
    plan.rows = [{ kind: 'borrowed', person: payer, amount: total }]
    plan.summary = `Borrowed cash from ${firstName(payer)}`
    return plan
  }

  // ── Split ──
  const others = uniq(d.others).filter(n => n.toLowerCase() !== 'me')
  const n = others.length + (d.includeMe ? 1 : 0)
  if (others.length === 0) return fail('Add who you split it with')
  if (!d.paidByMe && !d.includeMe) return fail("You're not in this split. Archive it if none of it was yours.")

  let me = 0
  let otherShares: number[] = []

  if (d.mode === 'equal') {
    // Same rule as the transaction form's split: others get the rounded-down share, you take what's left
    const each = Math.floor(total / n)
    otherShares = others.map(() => each)
    if (d.includeMe) me = r2(total - each * others.length)
    else otherShares[0] = r2(total - each * (others.length - 1)) // nobody's share is lost
  } else if (d.paidByMe) {
    otherShares = others.map(p => amt(d.custom[p]))
    const sum = r2(otherShares.reduce((a, b) => a + b, 0))
    if (d.includeMe) {
      me = r2(total - sum)
      if (me < 0) return fail(`Shares are ₹${r2(-me).toLocaleString('en-IN')} over the total`)
      if (me === 0) return fail('Your share is ₹0. Leave yourself out of the split, or lower a share.')
    } else if (Math.abs(sum - total) >= 0.5) {
      return fail(sum < total ? `Shares are ₹${r2(total - sum).toLocaleString('en-IN')} short` : `Shares are ₹${r2(sum - total).toLocaleString('en-IN')} over`)
    }
  } else {
    me = amt(d.custom[ME_KEY])
    if (me <= 0) return fail('Enter your share')
    if (me > total) return fail("Your share can't be more than the total")
  }

  plan.shares = [
    ...(d.includeMe ? [{ name: ME_KEY, amount: me }] : []),
    ...(d.mode === 'equal' || d.paidByMe ? others.map((p, i) => ({ name: p, amount: otherShares[i] })) : []),
  ]
  plan.myShare = me
  const ways = d.mode === 'equal' ? `${n} ways` : 'custom'

  if (d.paidByMe) {
    if (me > 0) plan.rows.push({ kind: 'expense', amount: me })
    others.forEach((p, i) => { if (otherShares[i] > 0) plan.rows.push({ kind: 'lent', person: p, amount: otherShares[i] }) })
    plan.summary = d.includeMe ? `Split · ${ways}` : `Lent · ${others.length} people`
  } else {
    plan.rows = [{ kind: 'expense', amount: me }, { kind: 'borrowed', person: payer, amount: me }]
    plan.skippedTotal = r2(total - me)
    plan.skippedCount = d.mode === 'equal' ? others.length : 0
    plan.summary = `Split · ${ways} · you owe ${firstName(payer)}`
  }
  return plan
}

/** The records a plan writes. Expenses carry the pad's tag; borrowings name it in the description. */
export function buildRecords(plan: Plan, s: Pick<Scribble, 'tag' | 'note' | 'date'>, kind: ConvertKind, category: string): {
  transactions: Omit<Transaction, 'id' | 'userId' | 'createdAt'>[]
  borrowings: Omit<Borrowing, 'id' | 'userId' | 'createdAt'>[]
} {
  const what = s.note.trim() || category || 'Scribble'
  const desc = `${what}${kind === 'split' ? ' (split)' : ''} · #${s.tag}`
  return {
    transactions: plan.rows.filter(r => r.kind === 'expense').map(r => ({
      type: 'expense' as const,
      amount: r.amount,
      category,
      date: s.date,
      notes: s.note.trim(),
      tags: [s.tag],
      isRecurring: false,
      // Already a share of a bigger bill: the form mustn't offer to split it again
      ...(kind === 'split' ? { splitApplied: true } : {}),
    })),
    borrowings: plan.rows.filter(r => r.kind !== 'expense').map(r => ({
      type: r.kind as 'lent' | 'borrowed',
      amount: r.amount,
      person: r.person ?? '',
      description: desc,
      date: s.date,
      repaidAmount: 0,
      status: 'pending' as const,
    })),
  }
}

// ── Pads ──────────────────────────────────────────────────────────────────────

export interface Pad {
  tag: string
  all: Scribble[]
  pending: Scribble[]
  logged: Scribble[]
  archived: Scribble[]
  pendingTotal: number
  oldestPending: string | null  // date of the oldest pending scribble
  lastActivity: string          // newest createdAt / loggedAt
}

export function groupPads(scribbles: Scribble[]): Pad[] {
  const by = new Map<string, Scribble[]>()
  for (const s of scribbles) by.set(s.tag, [...(by.get(s.tag) ?? []), s])
  return Array.from(by.entries()).map(([tag, all]) => {
    const pending = all.filter(s => s.status === 'pending')
    return {
      tag, all, pending,
      logged: all.filter(s => s.status === 'logged'),
      archived: all.filter(s => s.status === 'archived'),
      pendingTotal: r2(pending.reduce((a, s) => a + s.amount, 0)),
      oldestPending: pending.length ? pending.reduce((m, s) => (s.date < m ? s.date : m), pending[0].date) : null,
      lastActivity: all.reduce((m, s) => { const t = s.loggedAt && s.loggedAt > s.createdAt ? s.loggedAt : s.createdAt; return t > m ? t : m }, ''),
    }
  })
}

/** Pads with something to log, oldest first (old scribbles are the ones that get forgotten) */
export function sortPadsForInbox(pads: Pad[]) {
  const open = pads.filter(p => p.pending.length > 0).sort((a, b) => (a.oldestPending ?? '').localeCompare(b.oldestPending ?? ''))
  const settled = pads.filter(p => p.pending.length === 0).sort((a, b) => b.lastActivity.localeCompare(a.lastActivity))
  return { open, settled }
}

/** The pad's regulars, most frequent first: who paid, and who was in its splits */
export function padPeople(scribbles: Scribble[]): string[] {
  const count = new Map<string, { name: string; n: number }>()
  const add = (name?: string) => {
    const t = (name ?? '').trim()
    if (!t) return
    const k = t.toLowerCase()
    const c = count.get(k)
    count.set(k, { name: c?.name ?? t, n: (c?.n ?? 0) + 1 })
  }
  for (const s of scribbles) {
    if (!s.paidByMe) add(s.payer)
    s.splitWith?.forEach(add)
  }
  return Array.from(count.values()).sort((a, b) => b.n - a.n).map(c => c.name)
}

/** The group used in the pad's most recent split, so a trip's split defaults to the same people */
export function lastSplitGroup(scribbles: Scribble[]): string[] | null {
  const last = scribbles
    .filter(s => s.loggedAs === 'split' && s.splitWith?.length)
    .sort((a, b) => (b.loggedAt ?? '').localeCompare(a.loggedAt ?? ''))[0]
  return last?.splitWith ?? null
}

/** Whole days since a YYYY-MM-DD date */
export function daysSince(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  const then = new Date(y, m - 1, d).getTime()
  const t = new Date(); t.setHours(0, 0, 0, 0)
  return Math.max(0, Math.round((t.getTime() - then) / 864e5))
}

/** All the tags a pad can be: saved tags plus any used on transactions or scribbles */
export function allTags(customTags: string[], transactions: Transaction[], scribbles: Scribble[]): string[] {
  return uniq([...customTags, ...transactions.flatMap(t => t.tags ?? []), ...scribbles.map(s => s.tag)])
}

/** Tags are stored without the #, and trimmed */
export const cleanTag = (t: string) => t.trim().replace(/^#+/, '').trim()

// ── Category guess ────────────────────────────────────────────────────────────

// Words people jot on a bill that the bill scanner's merchant list doesn't know
const SCRIBBLE_WORDS: [string, string[]][] = [
  ['Food & Dining', ['dinner', 'lunch', 'breakfast', 'brunch', 'snack', 'snacks', 'tea', 'chai', 'coffee', 'food', 'meal', 'meals', 'biryani', 'pizza', 'burger', 'drinks', 'beer', 'bar', 'shack', 'dessert', 'ice cream', 'juice', 'restaurant', 'cafe', 'dhaba', 'swiggy', 'zomato']],
  ['Fuel', ['petrol', 'diesel', 'fuel']],
  ['Transport', ['cab', 'taxi', 'auto', 'uber', 'ola', 'rapido', 'bus', 'train', 'metro', 'scooty', 'scooter', 'bike', 'rental', 'toll', 'parking', 'ferry']],
  ['Travel', ['hotel', 'stay', 'resort', 'homestay', 'hostel', 'airbnb', 'flight', 'oyo']],
  ['Entertainment', ['movie', 'movies', 'parasailing', 'water sports', 'adventure', 'club', 'concert', 'show', 'entry', 'tickets', 'museum', 'park', 'bowling', 'game']],
  ['Groceries', ['grocery', 'groceries', 'vegetables', 'veggies', 'milk', 'fruits', 'supermarket']],
  ['Shopping', ['shopping', 'clothes', 'souvenir', 'souvenirs', 'shoes']],
  ['Gifts & Donations', ['gift', 'gifts', 'donation']],
  ['Healthcare', ['medicine', 'medicines', 'pharmacy', 'doctor', 'clinic']],
]

/** A local guess from the note: the category and the word that gave it away */
export function guessCategory(note: string): { category: string; word: string | null } | null {
  const text = ` ${note.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ')} `
  for (const [category, words] of SCRIBBLE_WORDS) {
    const word = words.find(w => text.includes(` ${w} `))
    if (word) return { category, word }
  }
  const fromScanner = suggestCategoryFromText(null, note, 'expense')
  return fromScanner && fromScanner !== 'Other' ? { category: fromScanner, word: null } : null
}
