import { useMemo } from 'react'
import { addMonths, format, parseISO } from 'date-fns'
import { useAppStore } from '@/store/appStore'
import { getLast6Months } from '@/lib/utils'
import { getCycleMonthForDate } from '@/lib/cycle'
import type { Transaction, UserSettings } from '@/types'

export const monthBefore = (month: string) => format(addMonths(parseISO(`${month}-01`), -1), 'yyyy-MM')

/** The months the switchers offer: from the first transaction's month (at least the usual 5 back) to next month.
 *  Navigation only. Cash carried over is still counted across getLast6Months(), so months before that have none. */
export function navMonths(transactions: Transaction[], settings?: UserSettings | null): string[] {
  const recent = getLast6Months()
  let first = ''
  // A mistyped year (say 0202) shouldn't stretch the list by centuries
  for (const t of transactions) if (t.date >= '2000-01-01' && (!first || t.date < first)) first = t.date
  const from = first ? getCycleMonthForDate(first, settings) : recent[0]
  const older: string[] = []
  for (let m = monthBefore(recent[0]); m >= from; m = monthBefore(m)) older.unshift(m)
  return [...older, ...recent]
}

/** Up to `count` months before `month`, oldest first. The recent months only look as far back as
 *  getLast6Months() does, so their averages stay as they were; older ones get the full count. */
export function monthsLeadingTo(month: string, count: number): string[] {
  const recent = getLast6Months()
  const i = recent.indexOf(month)
  if (i > 0) return recent.slice(Math.max(0, i - count), i)
  const out: string[] = []
  if (i < 0) for (let m = monthBefore(month); out.length < count; m = monthBefore(m)) out.unshift(m)
  return out
}

/** Steps the app-wide selected month */
export function useMonthNav() {
  const transactions = useAppStore(s => s.transactions)
  const settings = useAppStore(s => s.settings)
  const selected = useAppStore(s => s.selectedMonth)
  const select = useAppStore(s => s.setSelectedMonth)
  const months = useMemo(() => navMonths(transactions, settings), [transactions, settings])
  const index = months.indexOf(selected)
  const canPrev = index > 0
  const canNext = index >= 0 && index < months.length - 1
  return {
    months, index, selected, select, canPrev, canNext,
    prev: () => { if (canPrev) select(months[index - 1]) },
    next: () => { if (canNext) select(months[index + 1]) },
    /** Too far back for cash carried over from earlier months to be counted, though there are earlier months */
    noCarry: index > 0 && getLast6Months().indexOf(selected) <= 0,
  }
}
