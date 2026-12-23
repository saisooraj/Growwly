// "The cat noticed": small true facts from the user's own entries, for the Cat theme's Overview
// card. Every fact is worked out from what is logged, with the app's own summary maths, and is
// left out when there is too little to go on. `text` takes whether amounts are hidden, and then
// says it without them.

import { addDays, differenceInCalendarDays, format, parseISO, subDays } from 'date-fns'
import type { Borrowing, SavingsGoal, Transaction, UserSettings } from '@/types'
import { buildMonthlySummary, computeLongestMoneyStreak, formatCurrencyFull, getCycleMonth } from './utils'
import { getCycleRange } from './cycle'
import { getMonthsEndingAt } from './spendingAnalytics'
import { getCategoryDisplayName } from './categoryIcons'
import { normText } from './subscriptions'
import { OUTFITS, isUnlocked } from './catOutfits'
import type { CatMood } from './catMood'

export interface NoticedFact {
  id: string
  mood: CatMood
  text: (masked: boolean) => string
  href?: string
  cta?: string
}

interface Input {
  transactions: Transaction[]
  settings: UserSettings | null
  borrowings: Borrowing[]
  goals: SavingsGoal[]
}

const iso = (d: Date) => format(d, 'yyyy-MM-dd')
const rs = (n: number) => formatCurrencyFull(Math.round(n))
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function catNoticed({ transactions, settings, borrowings, goals }: Input, now = new Date()): NoticedFact[] {
  const out: NoticedFact[] = []
  const today = iso(now)
  const month = getCycleMonth(settings)
  const prevMonth = getMonthsEndingAt(month, 2)[0]
  const cur = getCycleRange(month, settings)
  const prev = getCycleRange(prevMonth, settings)
  const elapsed = differenceInCalendarDays(parseISO(today), parseISO(cur.start)) + 1
  const salaryCycle = !!settings?.salaryCycleRule && settings.salaryCycleRule !== 'none'
  const thisMonth = salaryCycle ? 'this cycle' : 'this month'
  const lastMonth = salaryCycle ? 'last cycle' : 'last month'
  const first = transactions.reduce((a, t) => (t.date < a ? t.date : a), '9999')

  // ── A category well above or below the same number of days last month ──
  // Only everyday categories (3 or more entries): a rent paid a day later isn't a change in spending.
  // Only when last month was logged from its start, so the two are like for like.
  if (elapsed >= 5 && first <= prev.start) {
    const cut = iso(addDays(parseISO(prev.start), elapsed - 1))
    const prevEnd = cut < prev.end ? cut : prev.end
    const by = new Map<string, { now: number; was: number; nowN: number; wasN: number }>()
    for (const t of transactions) {
      if (t.type !== 'expense' && t.type !== 'refund') continue
      const isNow = t.date >= cur.start && t.date <= today
      const isWas = t.date >= prev.start && t.date <= prevEnd
      if (!isNow && !isWas) continue
      const c = by.get(t.category) ?? { now: 0, was: 0, nowN: 0, wasN: 0 }
      const signed = t.type === 'refund' ? -t.amount : t.amount
      if (isNow) { c.now += signed; if (t.type === 'expense') c.nowN++ } else { c.was += signed; if (t.type === 'expense') c.wasN++ }
      by.set(t.category, c)
    }
    const moved = Array.from(by.entries())
      .map(([cat, c]) => ({ cat, ...c, diff: c.now - c.was }))
      .filter(c => c.was > 0 && c.now >= 0 && Math.abs(c.diff) >= 300 && Math.abs(c.diff) >= 0.2 * c.was)
    const lower = moved.filter(c => c.diff < 0 && c.wasN >= 3).sort((a, b) => a.diff - b.diff)[0]
    const higher = moved.filter(c => c.diff > 0 && c.nowN >= 3 && c.wasN >= 1).sort((a, b) => b.diff - a.diff)[0]
    for (const c of [lower, higher]) {
      if (!c) continue
      const word = c.diff < 0 ? 'lower' : 'higher'
      const share = Math.round((Math.abs(c.diff) / c.was) * 100)
      out.push({
        id: `cat-${word}`, mood: c.diff < 0 ? 'relaxed' : 'look',
        text: m => `${getCategoryDisplayName(c.cat)} is ${m ? `${share}%` : rs(Math.abs(c.diff))} ${word} than this time ${lastMonth}.`,
        href: `/transactions?cat=${encodeURIComponent(c.cat)}`, cta: 'See',
      })
    }
  }

  // ── An outfit a few days away ──
  const noSpend = settings?.noSpendDays ?? []
  const logged = new Set(transactions.map(t => t.date).concat(noSpend))
  let run = 0
  for (let i = logged.has(today) ? 0 : 1; logged.has(iso(subDays(now, i))); i++) run++
  const best = computeLongestMoneyStreak(transactions, noSpend)
  const next = OUTFITS.find(o => !isUnlocked(o, best, settings?.seenBadges))
  const need = next ? next.threshold - run : 0
  if (next && run > 0 && need >= 1 && need <= 3) {
    const outfit = next.name.toLowerCase()
    out.push({
      id: 'outfit', mood: 'peek',
      text: () => need > 1 ? `Log ${need} more days in a row and the ${outfit} outfit is yours.`
        : logged.has(today) ? `Log tomorrow too and the ${outfit} outfit is yours.`
          : `Log something today and the ${outfit} outfit is yours.`,
      href: '/settings?s=ach', cta: 'Outfits',
    })
  }

  // ── More moved into savings than in all of last month ──
  const a = buildMonthlySummary(transactions, month, settings, borrowings)
  const b = buildMonthlySummary(transactions, prevMonth, settings, borrowings)
  const saved = a.savingsContributed - a.savingsWithdrawn
  const savedBefore = b.savingsContributed - b.savingsWithdrawn
  if (savedBefore > 0 && saved > savedBefore) {
    out.push({
      id: 'saved', mood: 'saving',
      text: m => m ? `You’ve already moved more into savings ${thisMonth} than in all of ${lastMonth}.`
        : `You’ve moved ${rs(saved)} into savings ${thisMonth}. All of ${lastMonth} was ${rs(savedBefore)}.`,
    })
  }

  // ── A goal on its last stretch ──
  const close = goals
    .filter(g => g.targetAmount > 0 && g.currentAmount < g.targetAmount && g.currentAmount >= 0.75 * g.targetAmount)
    .sort((x, y) => y.currentAmount / y.targetAmount - x.currentAmount / x.targetAmount)[0]
  if (close) {
    const p = Math.floor((close.currentAmount / close.targetAmount) * 100)
    out.push({
      id: 'goal', mood: 'goal',
      text: m => `${close.name} is ${p}% there${m ? '' : `, with ${rs(close.targetAmount - close.currentAmount)} to go`}.`,
      href: '/goals', cta: 'Goals',
    })
  }

  // ── The same note again and again ──
  const notes = new Map<string, { n: number; sum: number; label: string; at: string }>()
  for (const t of transactions) {
    if (t.type !== 'expense' || t.date < cur.start || t.date > today) continue
    const key = normText(t.notes ?? '')
    if (key.length < 3 || key.length > 28 || key.startsWith('payment towards')) continue
    const x = notes.get(key) ?? { n: 0, sum: 0, label: '', at: '' }
    x.n++; x.sum += t.amount
    if (t.date >= x.at) { x.at = t.date; x.label = (t.notes ?? '').trim() }
    notes.set(key, x)
  }
  const habit = Array.from(notes.values()).filter(x => x.n >= 4).sort((x, y) => y.n - x.n || y.sum - x.sum)[0]
  if (habit) {
    out.push({
      id: 'habit', mood: 'receipt',
      text: m => `You’ve logged “${habit.label}” ${habit.n} times ${thisMonth}${m ? '' : `, ${rs(habit.sum)} in all`}.`,
    })
  }

  // ── No-spend days ──
  const spentOn = new Set(transactions.filter(t => t.type === 'expense').map(t => t.date))
  const quiet = new Set(noSpend.filter(d => d >= cur.start && d <= today && !spentOn.has(d))).size
  if (quiet >= 2) {
    out.push({ id: 'quiet', mood: 'sleeping', text: () => `${quiet} no-spend days so far ${thisMonth}. Best naps I’ve had.` })
  }

  // ── The day they spend on most often ──
  const from = iso(subDays(now, 89))
  const perDay = [0, 0, 0, 0, 0, 0, 0]
  let spends = 0
  if (first <= from) {
    for (const t of transactions) if (t.type === 'expense' && t.date >= from && t.date <= today) { perDay[parseISO(t.date).getDay()]++; spends++ }
  }
  const top = Math.max(...perDay)
  if (spends >= 40 && top >= 0.22 * spends && perDay.filter(n => n === top).length === 1) {
    out.push({
      id: 'weekday', mood: 'calendar',
      text: () => `${DAYS[perDay.indexOf(top)]} is when you spend most often: ${top} of your ${spends} spends in the last 90 days.`,
    })
  }

  return out
}
