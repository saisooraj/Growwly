import { accrueEpfBalance, computePpfBalance, EPF_DEFAULT_RATE } from '@/lib/retirement'
import { goldPricesFrom22k, legacyGoldPurchases, priceForKarat } from '@/lib/gold'
import { calcOutstanding } from '@/lib/loans'
import { efMoveOf } from '@/lib/efBalance'
import { getTransferDisplay } from '@/lib/utils'
import type { AssetWithValue } from '@/lib/assetValuation'
import type { AssetKind, Liability, Transaction } from '@/types'

// The net worth chart: what you were worth on each past day, rebuilt from what the app records.
//
//   • Market holdings: units / shares / grams held on that day × that day's price. Units bought
//     or sold later (linked transactions, gold lots and sales) are taken back out; units entered
//     without a date are treated as held all along.
//   • EPF accrues by month from its dated balance, backwards too; PPF replays deposits to that day.
//   • Balances with no price (FD, cash, property…) sit at today's value, less linked money that
//     arrived after that day. The Emergency Fund and unlinked savings replay their transactions.
//   • Loans follow their EMI schedule; cards stay at their balance.
//
// Today's point is always today's live figure, so the line ends on the hero number.

export interface PriceSeries { dates: string[]; values: number[] } // oldest first

export interface PriceHistory {
  mf: Record<string, PriceSeries>
  nps: Record<string, PriceSeries>
  stocks: Record<string, PriceSeries>
  gold22k: PriceSeries | null
}

export interface WealthInputs {
  assets: AssetWithValue[]
  liabilities: Liability[]
  efBalance: number | null           // null when there is no Emergency Fund
  transactions: Transaction[]        // all of them; filtered here
  savings: { name: string; balance: number }[]   // unlinked savings rows shown on the page
  linkedIds: { has(id: string): boolean }  // transactions already inside a holding
}

/** 'all' = net worth; a type, one holding, the Emergency Fund or unlinked savings */
export type WealthTarget = 'all' | 'ef' | 'savings' | `kind:${AssetKind}` | `h:${string}`

// ── Dates (ISO days, worked in UTC so no time zone can shift a day) ───────────

const toUtc = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10)
export const addDays = (iso: string, n: number) => fromUtc(toUtc(iso) + n * 86400000)
export const daysBetween = (a: string, b: string) => Math.round((toUtc(b) - toUtc(a)) / 86400000)
export function minusMonths(iso: string, k: number): string {
  const y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1, d = +iso.slice(8, 10)
  const last = new Date(Date.UTC(y, m - k + 1, 0)).getUTCDate() // days in the target month
  return fromUtc(Date.UTC(y, m - k, Math.min(d, last)))
}
const day = (s: string | undefined | null) => (s ? s.slice(0, 10) : '')
const after = (date: string | undefined | null, d: string) => !!date && day(date) > d
const noonOf = (d: string) => new Date(`${d}T12:00:00`)

function wholeMonths(from: string, to: string): number {
  return Math.max(0, (+to.slice(0, 4) - +from.slice(0, 4)) * 12 + (+to.slice(5, 7) - +from.slice(5, 7)))
}

/** Last price on or before `d`; the earliest one when `d` is before the series starts. */
function priceOn(s: PriceSeries | undefined | null, d: string): number | null {
  if (!s?.dates.length) return null
  let lo = 0, hi = s.dates.length - 1, best = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (s.dates[mid] <= d) { best = mid; lo = mid + 1 } else hi = mid - 1
  }
  return s.values[best < 0 ? 0 : best]
}

// ── How far back "All" goes ───────────────────────────────────────────────────

/**
 * The first day the app knows anything dated about your money: a holding being added, a
 * linked buy, a gold lot, a PPF deposit, an EPF balance date or a savings transaction. Never
 * less than a week back, never more than 15 years.
 */
export function historyStart(inputs: WealthInputs, today: string): string {
  let first = addDays(today, -7)
  const see = (d: string | undefined | null) => { const x = day(d); if (/^\d{4}-\d{2}-\d{2}$/.test(x) && x < first) first = x }
  for (const a of inputs.assets) {
    see(a.createdAt)
    see(a.balanceAsOf)
    see(a.ppfStartDate)
    a.contributions?.forEach(c => see(c.date))
    a.ppfDeposits?.forEach(p => see(p.date))
    a.goldPurchases?.forEach(g => see(g.date))
  }
  for (const t of inputs.transactions) if (efMoveOf(t).balance || isUnlinkedSaving(t, inputs)) see(t.date)
  const floor = minusMonths(today, 180)
  return first < floor ? floor : first
}

// ── Values on a day ───────────────────────────────────────────────────────────

type Cache = Map<string, number>

/** What the holding was worth at the end of day `d`. */
export function holdingValueOn(a: AssetWithValue, d: string, ph: PriceHistory, cache: Cache = new Map()): number {
  const contribs = a.contributions ?? []
  // Linked money that arrived after `d` wasn't there yet
  const flat = () => Math.max(0, a.currentValue - contribs.filter(c => after(c.date, d)).reduce((s, c) => s + c.amount, 0))
  // Fund money waiting on its units, counted at cost from its date (as computeValue does today)
  const pendingBy = () => contribs.filter(c => c.included === false && !c.units && !after(c.date, d)).reduce((s, c) => s + c.amount, 0)

  switch (a.kind) {
    case 'mutual_fund': {
      const s = a.schemeCode ? ph.mf[a.schemeCode] : undefined
      const nav = priceOn(s, d)
      if (nav === null || !(a.units! > 0)) return flat()
      const later = contribs.filter(c => c.units && after(c.date, d)).reduce((sum, c) => sum + c.units!, 0)
      return Math.max(0, a.units! - later) * nav + pendingBy()
    }

    case 'nps': {
      const holdings = a.npsHoldings ?? []
      if (!holdings.length || holdings.some(h => !ph.nps[h.schemeCode])) return flat()
      let v = 0
      for (const h of holdings) {
        const later = contribs
          .filter(c => c.units && after(c.date, d) && (c.schemeCode === h.schemeCode || (!c.schemeCode && holdings.length === 1)))
          .reduce((sum, c) => sum + c.units!, 0)
        v += Math.max(0, h.units - later) * (priceOn(ph.nps[h.schemeCode], d) ?? 0)
      }
      return v + pendingBy()
    }

    case 'stocks': {
      // Share counts aren't recorded per buy, so every share counts as held all along
      const price = a.ticker ? priceOn(ph.stocks[a.ticker], d) : null
      return price !== null && a.quantity! > 0 ? a.quantity! * price : flat()
    }

    case 'gold_grams': {
      const p22 = priceOn(ph.gold22k, d)
      if (p22 === null) return flat()
      const prices = goldPricesFrom22k(p22)
      let v = 0
      // The legacy single lot carries an edit date, not a buy date, so it counts as held all along
      const lots = legacyGoldPurchases(a)
      const heldFrom = (lot: (typeof lots)[number]) => (lot.id === 'legacy' ? '' : day(lot.date))
      for (const lot of lots) {
        if (heldFrom(lot) <= d) v += lot.grams * priceForKarat(lot.karat, prices)
      }
      // Gold sold after `d` was still held on `d`, if it had been bought by then. Sales come out
      // of the oldest lots of their karat, so they count from the first one's date (always, when
      // none of that karat is left to date them).
      for (const c of contribs) {
        if (!c.grams || c.amount >= 0 || !after(c.date, d)) continue
        const karat = c.karat ?? 22
        const firstLot = lots.filter(l => l.karat === karat).map(heldFrom).sort()[0] ?? ''
        if (firstLot <= d) v += Math.abs(c.grams) * priceForKarat(karat, prices)
      }
      return v
    }

    case 'epf': {
      if (!(a.value > 0)) return 0
      const asOf = day(a.balanceAsOf)
      const input = { balance: a.value, asOf: a.balanceAsOf, monthlyContribution: a.monthlyContribution, annualRate: a.annualRate }
      if (!asOf || d >= asOf) return accrueEpfBalance({ ...input, now: noonOf(d) })
      // Before the balance date: undo each month's credit and interest, the same steps run backwards
      const key = `${a.id}:${d.slice(0, 7)}`
      if (cache.has(key)) return cache.get(key)!
      const r = (a.annualRate ?? EPF_DEFAULT_RATE) / 100 / 12
      let bal = a.value
      for (let i = Math.min(wholeMonths(d, asOf), 600); i > 0 && bal > 0; i--) bal = (bal - (a.monthlyContribution ?? 0)) / (1 + r)
      const v = Math.max(0, Math.round(bal))
      cache.set(key, v)
      return v
    }

    case 'ppf': {
      const all = a.ppfDeposits ?? []
      if (!all.length) return flat()
      const deposits = all.filter(p => !after(p.date, d))
      if (!deposits.length) return 0
      // The balance moves by month and by deposit, so one replay serves every day that shares both
      const key = `${a.id}:${d.slice(0, 7)}:${deposits.length}`
      if (cache.has(key)) return cache.get(key)!
      const v = computePpfBalance({ startDate: a.ppfStartDate, deposits, rateOverride: a.annualRate, now: noonOf(d) }).balance
      cache.set(key, v)
      return v
    }

    default:
      return flat()
  }
}

function isUnlinkedSaving(t: Transaction, inputs: WealthInputs): boolean {
  return t.type === 'transfer' && !inputs.linkedIds.has(t.id) && efMoveOf(t).balance === 0 &&
    !!t.transferKind && ['savings_contribution', 'savings_withdrawal', 'savings_transfer', 'ef_withdrawal'].includes(t.transferKind)
}

const vehicleOf = (t: Transaction) => t.savingsVehicle || 'Other Savings'

// ── Series ────────────────────────────────────────────────────────────────────

export interface WealthPoint { date: string; value: number }

/**
 * Days to plot from `start` to `today`, ending on today: daily up to a year, weekly up to
 * about six years, sparser beyond so a line never carries more than ~320 points.
 */
export function sampleDays(start: string, today: string): { days: string[]; step: number } {
  const span = Math.max(1, daysBetween(start, today))
  const step = span <= 370 ? 1 : span <= 2300 ? 7 : Math.ceil(span / 320)
  const days: string[] = []
  for (let d = today; d >= start; d = addDays(d, -step)) days.push(d)
  if (days[days.length - 1] > start) days.push(start)
  return { days: days.reverse(), step }
}

/** The value of `target` on each day; the last day (today) is today's live figure. */
export function wealthSeries(target: WealthTarget, days: string[], inputs: WealthInputs, ph: PriceHistory, today: string): WealthPoint[] {
  const cache: Cache = new Map()
  const holdings = target === 'all' ? inputs.assets
    : target.startsWith('kind:') ? inputs.assets.filter(a => a.kind === target.slice(5))
    : target.startsWith('h:') ? inputs.assets.filter(a => a.id === target.slice(2))
    : []
  const withEf = (target === 'all' || target === 'ef') && inputs.efBalance !== null
  const withSavings = target === 'all' || target === 'savings'
  const withLoans = target === 'all'

  // Transaction moves are read once, then replayed backwards from today's balance
  const efMoves = withEf ? inputs.transactions.map(t => ({ date: t.date, amount: efMoveOf(t).balance })).filter(m => m.amount) : []
  const shownVehicles = new Map(inputs.savings.map(v => [v.name, v.balance]))
  const savingMoves = withSavings
    ? inputs.transactions.filter(t => isUnlinkedSaving(t, inputs) && shownVehicles.has(vehicleOf(t)))
        .map(t => ({ date: t.date, vehicle: vehicleOf(t), amount: getTransferDisplay(t).dir === 'out' ? t.amount : -t.amount }))
    : []

  const current = (): number => {
    let v = holdings.reduce((s, a) => s + a.currentValue, 0)
    if (withEf) v += inputs.efBalance ?? 0
    if (withSavings) v += inputs.savings.reduce((s, x) => s + x.balance, 0)
    if (withLoans) v -= inputs.liabilities.reduce((s, l) => s + Math.round(l.tenureMonths > 0 ? calcOutstanding(l.principal, l.interestRate, l.tenureMonths, l.startDate) : l.principal), 0)
    return v
  }

  return days.map(d => {
    if (d >= today) return { date: d, value: current() }
    let v = 0
    for (const a of holdings) v += holdingValueOn(a, d, ph, cache)
    if (withEf) v += Math.max(0, (inputs.efBalance ?? 0) - efMoves.filter(m => m.date > d).reduce((s, m) => s + m.amount, 0))
    if (withSavings) {
      const later = new Map<string, number>()
      for (const m of savingMoves) if (m.date > d) later.set(m.vehicle, (later.get(m.vehicle) ?? 0) + m.amount)
      shownVehicles.forEach((balance, name) => { v += Math.max(0, balance - (later.get(name) ?? 0)) })
    }
    if (withLoans) {
      for (const l of inputs.liabilities) {
        v -= l.tenureMonths > 0 ? calcOutstanding(l.principal, l.interestRate, l.tenureMonths, l.startDate, noonOf(d)) : l.principal
      }
    }
    return { date: d, value: v }
  })
}

/** Which price histories the holdings need */
export function instrumentsOf(assets: AssetWithValue[]): { mf: string[]; nps: string[]; stocks: string[]; gold: boolean } {
  const uniq = (xs: (string | undefined)[]) => Array.from(new Set(xs.filter((x): x is string => !!x))).sort()
  return {
    mf: uniq(assets.filter(a => a.kind === 'mutual_fund').map(a => a.schemeCode)),
    nps: uniq(assets.filter(a => a.kind === 'nps').flatMap(a => (a.npsHoldings ?? []).map(h => h.schemeCode))),
    stocks: uniq(assets.filter(a => a.kind === 'stocks').map(a => a.ticker)),
    gold: assets.some(a => a.kind === 'gold_grams'),
  }
}
