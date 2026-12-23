'use client'

export const dynamic = 'force-dynamic'

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '@/context/AuthContext'
import LandingPage from '@/components/LandingPage'
import LoadingScreen from '@/components/ui/LoadingScreen'
import AppShell from '@/components/layout/AppShell'
import CardErrorBoundary from '@/components/ui/CardErrorBoundary'
import { useAppStore } from '@/store/appStore'
import { usePrivacy } from '@/store/privacyStore'
import { usePulse } from '@/hooks/usePulse'
import { resolveCardOrder } from '@/lib/dashboardConstants'
import { LOCAL_AI } from '@/lib/ai/local/flag'

import MonthCard from '@/components/overview/MonthCard'
import AttentionCard from '@/components/overview/AttentionCard'
import TodayCard from '@/components/overview/TodayCard'
import WeekCard from '@/components/overview/WeekCard'
import StreakCard, { RESTORE_EVENT } from '@/components/overview/StreakCard'
import UpcomingCard, { relevantUpcoming } from '@/components/overview/UpcomingCard'
import EmergencyCard, { type EmergencyHandle } from '@/components/overview/EmergencyCard'
import SavingsCard, { useSavingsHistory } from '@/components/overview/SavingsCard'
import LoansCard, { useLoans } from '@/components/overview/LoansCard'
import GoalsCard from '@/components/overview/GoalsCard'
import TrendsCard from '@/components/overview/TrendsCard'
import NewsCard from '@/components/overview/NewsCard'
import CatNoticed from '@/components/overview/CatNoticed'
import { OverviewSkeleton, PrivacyBar, SetupTray, type TrayChip } from '@/components/overview/Extras'
import { OverviewCtx, scrollToBlock, useMediaQuery, type OverviewActions } from '@/components/overview/ui'

import EfPaybackBanner from '@/components/emergency/EfPayback'
import SmartInsightsLocal from '@/components/ai/SmartInsightsLocal'
import PulseSheet from '@/components/pulse/PulseSheet'
import MonthlyRecap from '@/components/dashboard/MonthlyRecap'
import RecurringPromptModal from '@/components/dashboard/RecurringPromptModal'
import { useMonthNav } from '@/hooks/useMonthNav'
import { NoCarryNote } from '@/components/layout/MonthPicker'
import Sheet from '@/components/ui/Sheet'
import QuickPaySheet from '@/components/upcoming/QuickPaySheet'
import { useAddEntry } from '@/store/addEntryStore'

export default function RootPage() {
  const { user, loading: authLoading } = useAuth()
  const [mounted, setMounted] = useState(false)

  useEffect(() => setMounted(true), [])

  // Guard: server and client must render the same thing during hydration.
  // Firebase can resolve auth from IndexedDB as a microtask before React
  // finishes hydrating, causing a server/client mismatch if we switch to
  // DashboardPage mid-hydration. The mounted flag defers the switch until
  // after hydration is complete.
  // Show a loader (not LandingPage) while waiting — this prevents a flash of
  // the landing page for users who are already logged in.
  if (!mounted || authLoading) return <LoadingScreen />
  if (user) return <DashboardPage />
  return <LandingPage />
}

// Starting desktop (≥1280) and tablet (≥768) spans on the 12-column grid; packRows widens them to fill each row
const NAME: Record<string, string> = {
  month: 'Month', attention: 'Needs attention', spend: 'Today', week: 'This week', streak: 'Streak',
  upcoming: 'Upcoming', news: 'News', emergency: 'Emergency fund', savings: 'Savings', loans: 'Loans', goals: 'Goals', trends: 'Trends',
}
const SPAN: Record<string, [number, number]> = {
  month: [8, 12], attention: [4, 6], spend: [4, 6], week: [5, 8], streak: [3, 4],
  upcoming: [4, 6], news: [4, 6], emergency: [4, 6], savings: [7, 12], loans: [4, 12], goals: [12, 12], trends: [5, 12],
}

// Lays blocks out row by row on the 12-column grid. When the next block doesn't fit, a later one
// that does is pulled up (as dense packing would); whatever is still left is shared across the
// row's blocks in proportion to their width, so any order or set of hidden blocks ends flush.
function packRows(items: { id: string; span: number }[]): { id: string; span: number }[] {
  const queue = [...items]
  const out: { id: string; span: number }[] = []
  while (queue.length) {
    const row = [queue.shift()!]
    let used = row[0].span
    for (let k = 0; k < queue.length && used < 12;) {
      if (used + queue[k].span <= 12) { used += queue[k].span; row.push(...queue.splice(k, 1)) }
      else k++
    }
    const left = 12 - used
    let given = 0
    row.forEach((b, k) => {
      const add = k === row.length - 1 ? left - given : Math.min(left - given, Math.round((left * b.span) / used))
      out.push({ id: b.id, span: b.span + add })
      given += add
    })
  }
  return out
}

function DashboardPage() {
  const loading = useAppStore(s => s.loading)
  const settings = useAppStore(s => s.settings)
  const transactions = useAppStore(s => s.transactions)
  const upcoming = useAppStore(s => s.upcomingExpenses)
  const goals = useAppStore(s => s.savingsGoals)
  const masked = usePrivacy(s => s.masked)
  const hydratePrivacy = usePrivacy(s => s.hydrate)
  const pulse = usePulse()
  const wide = useMediaQuery('(min-width: 1280px)')
  const mid = useMediaQuery('(min-width: 768px)')
  const savingsHist = useSavingsHistory()
  const loans = useLoans()
  useEffect(() => { hydratePrivacy() }, [hydratePrivacy])

  const [details, setDetails] = useState<{ open: boolean; focus?: 'cash' }>({ open: false })
  const { noCarry } = useMonthNav()
  const [recapOpen, setRecapOpen] = useState(false)
  const [recurringOpen, setRecurringOpen] = useState(false)
  const [payId, setPayId] = useState<string | null>(null)
  const [streakOpen, setStreakOpen] = useState(false)
  const [tick, setTick] = useState(0)
  const emergency = useRef<EmergencyHandle>(null)
  const bump = useCallback(() => setTick(t => t + 1), [])

  const actions: OverviewActions = useMemo(() => ({
    openAdd: () => useAddEntry.getState().openAdd(),
    openDetails: focus => setDetails({ open: true, focus }),
    openRecap: () => setRecapOpen(true),
    openRecurring: () => setRecurringOpen(true),
    openPay: id => setPayId(id),
    restoreStreak: () => {
      // With the Streak card hidden there's nothing to scroll to: its restore panel opens in a sheet
      if (useAppStore.getState().settings?.dashboardHiddenCards?.includes('streak')) { setStreakOpen(true); return }
      scrollToBlock('streak'); window.dispatchEvent(new Event(RESTORE_EVENT)) },
    setupEmergency: () => { scrollToBlock('emergency'); emergency.current?.setup() },
    tick,
  }), [tick])

  const isNew = transactions.length === 0
  const order = resolveCardOrder(settings?.dashboardCardOrder)
  const hidden = new Set(settings?.dashboardHiddenCards ?? [])

  // Blocks with nothing to show hide on their own (and offer a chip in the setup tray)
  const has: Record<string, boolean> = {
    month: true, spend: true, week: true, streak: true, emergency: true, news: true,
    attention: !isNew,
    upcoming: relevantUpcoming(upcoming).length > 0,
    savings: savingsHist.some(h => h.contributed > 0 || h.withdrawn > 0),
    loans: loans.owed > 0 || loans.owe > 0,
    goals: goals.length > 0,
    trends: transactions.filter(t => t.type === 'expense').length >= 3,
  }
  const chips: TrayChip[] = []
  if (!has.upcoming) chips.push({ label: 'Upcoming bill', href: '/upcoming' })
  if (!has.goals || !has.savings) chips.push({ label: 'Savings goal', href: '/goals' })
  if (!has.loans) chips.push({ label: 'Money lent or borrowed', href: '/borrowings' })
  if (!transactions.some(t => t.isRecurring)) chips.push({ label: 'Recurring payment', onClick: () => useAddEntry.getState().openAdd() })

  const BLOCKS: Record<string, React.ReactNode> = {
    month: <MonthCard isNew={isNew} />,
    attention: LOCAL_AI ? <SmartInsightsLocal Card={AttentionCard} /> : <AttentionCard />,
    spend: <TodayCard />,
    week: <WeekCard isNew={isNew} />,
    streak: <StreakCard isNew={isNew} />,
    upcoming: <UpcomingCard />,
    news: <NewsCard />,
    emergency: <EmergencyCard ref={emergency} />,
    savings: <SavingsCard />,
    loans: <LoansCard />,
    goals: <GoalsCard />,
    trends: <TrendsCard />,
  }
  const visible = order.filter(id => BLOCKS[id] && has[id] && !hidden.has(id))
  // Phones stack every block full width in the saved order
  const layout = mid ? packRows(visible.map(id => ({ id, span: SPAN[id][wide ? 0 : 1] }))) : visible.map(id => ({ id, span: 12 }))
  // Cat theme's fact goes full width under the Month card's row (first, if Month is hidden)
  let noticedAfter = -1
  for (let i = 0, used = 0, seen = false; i < layout.length && noticedAfter < 0; i++) {
    used += layout[i].span
    seen = seen || layout[i].id === 'month'
    if (used % 12 === 0 && seen) noticedAfter = i
  }
  const noticed = !isNew && !hidden.has('noticed') && (
    <div className="ov-in"><CardErrorBoundary label="The cat noticed"><CatNoticed /></CardErrorBoundary></div>
  )

  return (
    <AppShell title="Overview">
      <OverviewCtx.Provider value={actions}>
        <div className="ov">
          {loading ? <OverviewSkeleton /> : (
            <div className="ov-grid">
              {masked && <div className="ov-in"><PrivacyBar /></div>}
              {noCarry && <div className="ov-in"><NoCarryNote /></div>}
              <div className="ov-in"><CardErrorBoundary label="Emergency fund payback"><EfPaybackBanner /></CardErrorBoundary></div>
              {noticedAfter < 0 && noticed}
              {layout.map(({ id, span }, i) => (
                <Fragment key={id}>
                  <div
                    id={`ov-${id}`}
                    className="ov-in" style={{ gridColumn: `span ${span}`, animationDelay: `${(i + 1) * 40}ms`, scrollMarginTop: 96 }}
                  >
                    <CardErrorBoundary label={NAME[id]}>{BLOCKS[id]}</CardErrorBoundary>
                  </div>
                  {i === noticedAfter && noticed}
                </Fragment>
              ))}
              {chips.length > 0 && !hidden.has('tray') && (
                <div className="ov-in" style={{ animationDelay: `${(visible.length + 1) * 40}ms` }}><SetupTray chips={chips} /></div>
              )}
            </div>
          )}
        </div>

        <PulseSheet open={details.open} focus={details.focus} onClose={() => setDetails({ open: false })} pulse={pulse} />
        <MonthlyRecap open={recapOpen} onClose={() => { setRecapOpen(false); bump() }} />
        <RecurringPromptModal open={recurringOpen} onClose={() => { setRecurringOpen(false); bump() }} />
        {/* Same Pay sheet and save as the Upcoming page */}
        <QuickPaySheet itemId={payId} onClose={() => setPayId(null)} />
        {streakOpen && (
          <Sheet onClose={() => setStreakOpen(false)} label="Restore your streak" className="ov" maxWidth={420}>
            <StreakCard isNew={false} restoring onDone={() => setStreakOpen(false)} />
          </Sheet>
        )}
      </OverviewCtx.Provider>
    </AppShell>
  )
}
