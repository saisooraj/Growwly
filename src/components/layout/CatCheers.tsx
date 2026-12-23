'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { differenceInCalendarDays, format, parseISO, startOfDay } from 'date-fns'
import { useAppStore } from '@/store/appStore'
import { useLiveData } from '@/store/liveDataStore'
import { usePrivacy } from '@/store/privacyStore'
import { useAuth } from '@/context/AuthContext'
import { setUserSettings } from '@/lib/firestore'
import { finishedMonth } from '@/lib/catMonth'
import { getCycleRange } from '@/lib/cycle'
import { formatCurrencyFull, getCycleMonth } from '@/lib/utils'
import type { Borrowing } from '@/types'
import Sheet from '@/components/ui/Sheet'
import CatShareSheet from '@/components/ui/CatShareSheet'
import Cat, { useIsCat } from '@/components/ui/Cat'

// Paying back a small IOU is everyday; from here on it's worth a cheer
const WORTH_CHEERING = 1000

interface Cheer { id: string; title: string; text: string; month?: string }

const who = (s: string) => s.trim().toLowerCase()
const owing = (b: Borrowing) => b.type === 'borrowed' && b.status !== 'repaid' && b.repaidAmount < b.amount

/**
 * Cat theme: the cat celebrates when a goal is reached, when money you owed is all paid back, and
 * when a month ends under budget. `hold` keeps it waiting while a badge or announcement is up.
 */
export default function CatCheers({ hold }: { hold: boolean }) {
  return useIsCat() ? <Cheers hold={hold} /> : null
}

function Cheers({ hold }: { hold: boolean }) {
  const { user } = useAuth()
  const pathname = usePathname()
  const initialized = useAppStore(s => s.initialized)
  const transactions = useAppStore(s => s.transactions)
  const budgets = useAppStore(s => s.budgets)
  const settings = useAppStore(s => s.settings)
  const borrowings = useAppStore(s => s.borrowings)
  const goals = useAppStore(s => s.savingsGoals)
  const confirmed = useLiveData(s => s.confirmed)
  const masked = usePrivacy(s => s.masked)
  const [queue, setQueue] = useState<Cheer[]>([])
  const [shown, setShown] = useState<Cheer | null>(null)
  const [sharing, setSharing] = useState(false)
  const add = (c: Cheer) => setQueue(q => (q.some(x => x.id === c.id) ? q : [...q, c]))

  // ── Money owed: all paid back while the app is open ──
  // Compared with what the server last said was open, so something settled on another device
  // days ago isn't celebrated again when this one catches up.
  const wasOwing = useRef<Map<string, Borrowing> | null>(null)
  useEffect(() => {
    if (!initialized || !confirmed.borrowings) return
    const before = wasOwing.current
    wasOwing.current = new Map(borrowings.filter(owing).map(b => [b.id, b]))
    if (!before) return
    for (const b of borrowings) {
      if (!before.has(b.id) || owing(b) || b.type !== 'borrowed' || b.amount < WORTH_CHEERING) continue
      const name = b.person.trim()
      if (b.isLoan) add({ id: `loan-${b.id}`, title: 'Loan paid off!', text: `Your loan from ${name} is fully paid back.` })
      else if (!borrowings.some(x => owing(x) && who(x.person) === who(name))) add({ id: `loan-${b.id}`, title: 'All paid back!', text: `You don’t owe ${name} anything now.` })
    }
  }, [borrowings, initialized, confirmed.borrowings])

  // ── Goals: the Goals page has its own celebration, this covers money added from anywhere else ──
  const wasShort = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!initialized || !confirmed.savingsGoals) return
    const before = wasShort.current
    wasShort.current = new Set(goals.filter(g => g.currentAmount < g.targetAmount).map(g => g.id))
    if (!before || pathname.startsWith('/goals')) return
    for (const g of goals) {
      if (before.has(g.id) && g.targetAmount > 0 && g.currentAmount >= g.targetAmount) add({ id: `goal-${g.id}`, title: 'Goal reached!', text: `You’ve saved everything you planned for ${g.name}.` })
    }
  }, [goals, initialized, confirmed.savingsGoals, pathname])

  // ── A month that ended under budget: once, from day 2 (late entries come in on day 1) to day 7 ──
  const monthChecked = useRef(false)
  useEffect(() => {
    if (monthChecked.current || !initialized || !settings || !confirmed.transactions || !confirmed.budgets || !confirmed.userSettings) return
    monthChecked.current = true
    const day = differenceInCalendarDays(startOfDay(new Date()), parseISO(getCycleRange(getCycleMonth(settings), settings).start)) + 1
    if (day < 2 || day > 7) return
    const { month, underBy } = finishedMonth(transactions, budgets, settings, borrowings)
    if (underBy === null || (settings.cheeredMonth ?? '') >= month) return
    add({ id: `month-${month}`, month, title: 'Under budget!', text: format(parseISO(`${month}-01`), 'MMMM') })
  }, [initialized, settings, confirmed, transactions, budgets, borrowings])

  // Waits its turn: never on top of a sheet that's still open, and never the instant a page loads
  useEffect(() => {
    if (!queue.length || shown || hold) return
    const t = setInterval(() => {
      if (document.visibilityState !== 'visible' || document.querySelector('[role="dialog"], [aria-modal="true"]')) return
      const c = queue[0]
      setQueue(q => q.slice(1))
      setShown(c)
    }, 1200)
    return () => clearInterval(t)
  }, [queue, shown, hold])

  function done(share = false) {
    const month = shown?.month
    setShown(null)
    if (share) setSharing(true)
    if (!month || !user) return
    const s = useAppStore.getState()
    if (s.settings) s.setSettings({ ...s.settings, cheeredMonth: month })
    // If it can't be saved, the worst case is one more celebration
    setUserSettings(user.uid, { cheeredMonth: month }).catch(() => {})
  }

  if (sharing) return <CatShareSheet start="budget" onClose={() => setSharing(false)} />
  if (!shown) return null
  let text = shown.text
  if (shown.month) {
    const { underBy } = finishedMonth(transactions, budgets, settings, borrowings)
    text = `You finished ${shown.text} ${masked || underBy === null ? 'under budget' : `${formatCurrencyFull(Math.round(underBy))} under budget`}.`
  }
  const btn = (main: boolean): React.CSSProperties => ({
    flex: 1, height: 48, borderRadius: 14, border: main ? 0 : '1px solid var(--border-strong)', background: main ? 'var(--brand)' : 'transparent',
    color: main ? '#fff' : 'var(--text)', fontSize: 14.5, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer',
  })
  return (
    <Sheet onClose={() => done()} label={shown.title} maxWidth={400}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 10, padding: '18px 0 6px' }}>
        <Cat mood="celebrate" size={168} />
        <div style={{ fontFamily: 'var(--font-serif)', fontSize: 34, lineHeight: 1.05, marginTop: 6 }}>{shown.title}</div>
        <div style={{ fontSize: 15, lineHeight: 1.45, color: 'var(--text-2)', maxWidth: 300, overflowWrap: 'anywhere' }}>{text}</div>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        {shown.month && <button onClick={() => done(true)} style={btn(false)}>Share</button>}
        <button onClick={() => done()} style={btn(true)}>Nice</button>
      </div>
    </Sheet>
  )
}
