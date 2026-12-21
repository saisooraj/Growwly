// ── Retirement-account valuation helpers (EPF / PPF / NPS) ───────────────────
//
// EPF and PPF have no public balance API, so we derive a current value:
//   • EPF — the balance you last entered from the passbook, as is (see below).
//   • PPF — replay the deposit history against the statutory quarterly rate.
// NPS is valued live from daily scheme NAVs (see /api/market/nps); the helper
// here only turns unit holdings + a NAV map into a corpus.
//
// All amounts in rupees, all rates in percent (8.25 === 8.25% p.a.).

import { addMonths, format, parseISO } from 'date-fns'
import type { Asset, EpfBalanceEntry, NpsHolding, PpfDeposit } from '@/types'

export const PPF_DEFAULT_RATE = 7.1  // unchanged since Q1 FY 2020-21

// Statutory PPF rate history (effective-from date → % p.a.). Best-effort back to
// 2016; anything earlier falls back to the oldest entry.
const PPF_RATE_HISTORY: { from: string; rate: number }[] = [
  { from: '2016-04-01', rate: 8.1 },
  { from: '2016-10-01', rate: 8.0 },
  { from: '2017-04-01', rate: 7.9 },
  { from: '2017-07-01', rate: 7.8 },
  { from: '2018-01-01', rate: 7.6 },
  { from: '2018-10-01', rate: 8.0 },
  { from: '2019-07-01', rate: 7.9 },
  { from: '2020-04-01', rate: 7.1 },
]

function ppfRateFor(d: Date): number {
  const iso = d.toISOString().slice(0, 10)
  let rate = PPF_RATE_HISTORY[0].rate
  for (const r of PPF_RATE_HISTORY) {
    if (iso >= r.from) rate = r.rate
    else break
  }
  return rate
}

// ── EPF ─────────────────────────────────────────────────────────────────────
//
// The passbook shows contributions but not the interest split, so EPF is the balance you
// enter, nothing added on top. Each update is kept with its date so the chart and this
// cycle's growth can step through them, and a month after the last one it asks for another.

/** Today as an ISO day in the device's own time zone */
export function localDay(d: Date = new Date()): string {
  return format(d, 'yyyy-MM-dd')
}

/**
 * Every balance entered, oldest first, one per day. Holdings saved before updates were kept
 * start from their single balance and its date.
 */
export function epfBalanceLog(a: Pick<Asset, 'value' | 'balanceAsOf' | 'balanceHistory' | 'createdAt'>): EpfBalanceEntry[] {
  const byDay = new Map<string, number>()
  for (const e of a.balanceHistory ?? []) if (e?.date) byDay.set(e.date.slice(0, 10), e.balance)
  if (!byDay.size) byDay.set((a.balanceAsOf || a.createdAt || localDay()).slice(0, 10), a.value)
  return Array.from(byDay, ([date, balance]) => ({ date, balance })).sort((x, y) => x.date.localeCompare(y.date))
}

/** The log with `balance` entered on `date` (replacing that day's entry, if any) */
export function withEpfBalance(a: Pick<Asset, 'value' | 'balanceAsOf' | 'balanceHistory' | 'createdAt'>, date: string, balance: number) {
  const log = epfBalanceLog(a).filter(e => e.date !== date)
  log.push({ date, balance })
  log.sort((x, y) => x.date.localeCompare(y.date))
  const last = log[log.length - 1]
  return { value: last.balance, balanceAsOf: last.date, balanceHistory: log }
}

/** The balance on file at the end of `isoDay`; before the first entry, the first entry's. */
export function epfBalanceOn(log: EpfBalanceEntry[], isoDay: string): number {
  let v = log[0]?.balance ?? 0
  for (const e of log) {
    if (e.date > isoDay) break
    v = e.balance
  }
  return v
}

/** When the balance was last entered, and whether a month has passed since */
export function epfUpdateStatus(a: Pick<Asset, 'value' | 'balanceAsOf' | 'balanceHistory' | 'createdAt'>, today = localDay()) {
  const log = epfBalanceLog(a)
  const last = log[log.length - 1].date
  const due = addMonths(parseISO(last), 1)
  return { last, due: localDay(due) <= today, previous: log.length > 1 ? log[log.length - 2] : null }
}

// ── PPF ─────────────────────────────────────────────────────────────────────

export interface PpfComputeInput {
  startDate?: string         // ISO; defaults to earliest deposit
  deposits: PpfDeposit[]
  rateOverride?: number      // if set, used for every month instead of the history table
  now?: Date
}

export interface PpfComputeResult {
  balance: number            // credited balance + interest accrued this FY
  totalDeposited: number
  interestEarned: number     // lifetime interest (credited + accrued this FY)
}

/**
 * Replay PPF month by month. Interest each month is earned on the lowest balance
 * between the 5th and month-end (so deposits after the 5th earn nothing that
 * month), accumulated over the financial year and credited on 31 March.
 */
export function computePpfBalance({
  startDate,
  deposits,
  rateOverride,
  now = new Date(),
}: PpfComputeInput): PpfComputeResult {
  const sorted = [...deposits]
    .filter(d => d.amount > 0 && d.date)
    .sort((a, b) => a.date.localeCompare(b.date))

  const totalDeposited = sorted.reduce((s, d) => s + (d.interest ? 0 : d.amount), 0)
  const creditedInterest = sorted.reduce((s, d) => s + (d.interest ? d.amount : 0), 0)
  if (sorted.length === 0) return { balance: 0, totalDeposited: 0, interestEarned: 0 }

  const first = startDate && !isNaN(new Date(startDate).getTime())
    ? new Date(startDate)
    : new Date(sorted[0].date)

  let cursor = new Date(first.getFullYear(), first.getMonth(), 1)
  const end = new Date(now.getFullYear(), now.getMonth(), 1)

  let balance = 0            // interest credited at each FY end
  let fyInterest = 0         // interest accrued in the running financial year
  let interestEarned = 0
  let guard = 0

  while (cursor <= end && guard++ < 2400) {
    const y = cursor.getFullYear()
    const m = cursor.getMonth()

    let early = 0            // deposits on/before the 5th
    let late = 0             // deposits after the 5th
    for (const d of sorted) {
      const dd = new Date(d.date)
      if (dd.getFullYear() === y && dd.getMonth() === m) {
        if (dd.getDate() <= 5) early += d.amount
        else late += d.amount
      }
    }

    const minBalance = balance + early
    balance += early + late

    const rate = rateOverride ?? ppfRateFor(cursor)
    fyInterest += minBalance * (rate / 100) / 12

    if (m === 2) { // March → credit the financial year's interest
      balance += fyInterest
      interestEarned += fyInterest
      fyInterest = 0
    }

    cursor = new Date(y, m + 1, 1)
  }

  return {
    balance: Math.round(balance + fyInterest),
    totalDeposited,
    interestEarned: Math.round(interestEarned + fyInterest + creditedInterest),
  }
}

// ── NPS ─────────────────────────────────────────────────────────────────────

/** Sum unit holdings against a { schemeCode → NAV } map. */
export function npsCorpus(holdings: NpsHolding[] | undefined, navByCode: Record<string, number>): number {
  if (!holdings?.length) return 0
  return holdings.reduce((s, h) => {
    const nav = navByCode[h.schemeCode]
    return s + (nav > 0 && h.units > 0 ? h.units * nav : 0)
  }, 0)
}
