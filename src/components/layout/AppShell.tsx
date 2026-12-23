'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { noteVisit } from '@/lib/navHistory'
import Sidebar from './Sidebar'
import Header from './Header'
import MobileNav from './MobileNav'
import FloatingActions from './FloatingActions'
import CatCheers from './CatCheers'
import AuthGuard from '@/components/ui/AuthGuard'
import AddTransactionModal from '@/components/transactions/AddTransactionModal'
import BillScannerModal from '@/components/transactions/BillScannerModal'
import ScribbleCaptureSheet from '@/components/scribbles/CaptureSheet'
import BadgeCelebrationModal from '@/components/ui/BadgeCelebrationModal'
import OnboardingTourModal from '@/components/onboarding/OnboardingTourModal'
import SpotlightModal from '@/components/announcements/SpotlightModal'
import { EfPaybackPrompt } from '@/components/emergency/EfPayback'
import { useAppStore } from '@/store/appStore'
import { useAddEntry } from '@/store/addEntryStore'
import { PullToRefreshContext } from './PullToRefresh'
import LoadingDrop from '@/components/ui/LoadingDrop'
import { computeLongestMoneyStreak } from '@/lib/utils'
import { BADGES, getBadgeEarnedDate, SEEN_BADGES_KEY, type BadgeDef } from '@/lib/badges'
import { Leaf, AlertTriangle, X } from 'lucide-react'
import { parseISO, differenceInCalendarDays } from 'date-fns'
import toast from 'react-hot-toast'
import { useAuth } from '@/context/AuthContext'
import { getUnreadAuthAlerts, markAllAlertsRead, type AuthAlertRecord } from '@/lib/authErrorLogger'
import { setUserSettings } from '@/lib/firestore'
import { ACCENT_KEY, loadCatFonts } from '@/lib/catTheme'
import { CatOr } from '@/components/ui/Cat'
import {
  FALLBACK_TOUR, FALLBACK_SALARY_CYCLE_TIP, PRIVACY_NOTICE, PRIVACY_UPDATED_AT, fetchActiveAnnouncements, getPlatform,
  isAnnouncementDue, trackAnnouncementEvent,
} from '@/lib/announcements'
import type { Announcement } from '@/types'

// ⌘K command bar on every page, laptop only (`next dev` with the local AI on). Never loaded in production.
// Not next/dynamic: its shared lazy chunk is rebuilt for whichever pages `next dev` has compiled,
// so a page compiled later could load a chunk missing modules only those pages had, and crash.
// The condition is written out (not LOCAL_AI) so webpack sees a constant and drops the require in
// production builds.
const AiCommandBar: typeof import('@/components/ai/AiCommandBar').default | null =
  process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_AI_LOCAL === '1'
    ? require('@/components/ai/AiCommandBar').default
    : null

interface Props {
  title?: string
  children: React.ReactNode
  fillPage?: boolean
}

// ── Admin auth alert banner ───────────────────────────────────────────────────
// Shown at the top of the app when the admin has unread sign-in failure alerts.
function AdminAuthAlertBanner() {
  const { user } = useAuth()
  const [alerts, setAlerts] = useState<AuthAlertRecord[]>([])
  const [dismissed, setDismissed] = useState(false)

  const adminEmail = process.env.NEXT_PUBLIC_ADMIN_EMAIL

  useEffect(() => {
    if (!adminEmail || user?.email !== adminEmail) return
    getUnreadAuthAlerts().then(setAlerts).catch(() => {})
  }, [user?.email, adminEmail])

  if (!adminEmail || user?.email !== adminEmail || dismissed || alerts.length === 0) return null

  async function handleDismiss() {
    await markAllAlertsRead()
    setDismissed(true)
  }

  return (
    <div style={{
      background: 'rgba(239,68,68,0.07)',
      borderBottom: '1px solid rgba(239,68,68,0.18)',
      padding: '9px 20px',
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      fontSize: 13,
      flexShrink: 0,
    }}>
      <AlertTriangle size={14} style={{ color: '#f87171', flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <span style={{ color: '#f87171', fontWeight: 700 }}>{alerts.length}</span>
        <span style={{ color: 'var(--text-2)' }}>
          {' '}sign-in failure{alerts.length === 1 ? '' : 's'} since last check —{' '}
        </span>
        <span style={{ color: 'var(--text-4)', fontSize: 11 }}>
          {alerts.slice(0, 2).map(a => a.flow.split(':')[0]).join(', ')}
          {alerts.length > 2 ? ` +${alerts.length - 2} more` : ''}
        </span>
      </div>
      <a
        href="/admin/auth-alerts"
        style={{
          color: '#f87171', fontWeight: 600, fontSize: 12,
          textDecoration: 'none', whiteSpace: 'nowrap', flexShrink: 0,
        }}
      >
        View in Admin →
      </a>
      <button
        onClick={handleDismiss}
        style={{
          background: 'none', border: 'none', cursor: 'pointer',
          color: 'var(--text-4)', padding: 4, display: 'flex',
          alignItems: 'center', flexShrink: 0,
        }}
        title="Dismiss"
      >
        <X size={14} />
      </button>
    </div>
  )
}

const ACCENT_ATTRS: Record<string, string> = {
  green: 'green', purple: 'purple', orange: 'orange', pink: 'pink', blue: 'blue', black: 'black', cat: 'cat',
}

// Approximate hex values for each accent (used for favicon SVG + theme-color meta)
const BRAND_HEX: Record<string, { brand: string; deep: string }> = {
  green:  { brand: '#22c55e', deep: '#16a34a' },
  purple: { brand: '#9333ea', deep: '#7c3aed' },
  orange: { brand: '#f97316', deep: '#ea580c' },
  pink:   { brand: '#ec4899', deep: '#db2777' },
  blue:   { brand: '#0073e5', deep: '#005ab8' },
  black:  { brand: '#111111', deep: '#000000' },
  cat:    { brand: '#E0712F', deep: '#B4501F' },
}

function makeFaviconSvg(brand: string, deep: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${brand}"/>
        <stop offset="100%" stop-color="${deep}"/>
      </linearGradient>
    </defs>
    <rect width="32" height="32" rx="7" fill="url(#g)"/>
    <g transform="translate(6 6) scale(0.833)" fill="none" stroke="white" stroke-opacity="0.95" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/>
      <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>
    </g>
  </svg>`
}

const PULL_THRESHOLD = 58
const PULL_MAX = 96

// ── Pull-to-refresh indicator (matches g-app.jsx Loader) ─────────────────────
function PullIndicator({ pull, busy }: { pull: number; busy: boolean }) {
  const p = Math.min(1, pull / PULL_THRESHOLD)
  const y = Math.max(8, pull - 26)
  if (pull === 0 && !busy) return null
  return (
    <div style={{
      position: 'absolute', top: 0, left: 0, right: 0, height: 0,
      display: 'flex', justifyContent: 'center',
      pointerEvents: 'none', zIndex: 6,
    }}>
      <div style={{
        transform: `translateY(${y}px) scale(${0.6 + p * 0.4})`,
        opacity: p,
        width: 38, height: 38, borderRadius: '50%',
        background: 'var(--surface)', boxShadow: 'var(--elev)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        {busy ? (
          <LoadingDrop size={34} label="Refreshing" style={{ color: 'var(--brand)' }} />
        ) : (
          // Leaf that rotates with pull distance (from design)
          <CatOr mood="head" size={28}>
            <Leaf
              size={18}
              style={{
                color: 'var(--brand)',
                transform: `rotate(${pull * 4}deg)`,
              }}
            />
          </CatOr>
        )}
      </div>
    </div>
  )
}

export default function AppShell({ title, children, fillPage }: Props) {
  const settings     = useAppStore(s => s.settings)
  const initialized  = useAppStore(s => s.initialized)
  const transactions = useAppStore(s => s.transactions)
  const upcomingExpenses  = useAppStore(s => s.upcomingExpenses)
  const upcomingPayments  = useAppStore(s => s.upcomingPayments)

  // Remember the page sequence in this session, so Chat's ← knows if there's a page to go back to
  const pathname = usePathname()
  useEffect(() => { noteVisit(pathname) }, [pathname])

  // ── Badge celebration queue ─────────────────────────────────────────────────
  const [badgeQueue, setBadgeQueue] = useState<BadgeDef[]>([])
  const badgesChecked = useRef(false)
  const { user } = useAuth()
  const setSettings = useAppStore(s => s.setSettings)

  useEffect(() => {
    if (!initialized || badgesChecked.current || !settings) return
    badgesChecked.current = true

    const streak = computeLongestMoneyStreak(transactions, settings.noSpendDays ?? [])

    // Firestore is the source of truth; fall back to localStorage for migration
    let seenThresholds: number[] = settings.seenBadges ?? []
    if (seenThresholds.length === 0) {
      const local = localStorage.getItem(SEEN_BADGES_KEY)
      if (local) {
        try { seenThresholds = JSON.parse(local) } catch { /* ignore */ }
      }
    }

    const seen = new Set<number>(seenThresholds)
    const newBadges = BADGES
      .filter(b => streak >= b.threshold && !seen.has(b.threshold))
      .sort((a, b) => b.threshold - a.threshold)
    if (newBadges.length > 0) setBadgeQueue(newBadges)
  }, [initialized, settings]) // eslint-disable-line react-hooks/exhaustive-deps

  function dismissBadge() {
    const current = badgeQueue[0]
    if (!current || !user || !settings) return

    const seen = new Set<number>(settings.seenBadges ?? [])
    seen.add(current.threshold)
    const seenBadges = Array.from(seen)

    // Optimistically update the store so re-renders don't re-show the badge
    setSettings({ ...settings, seenBadges })

    // Persist to Firestore so all devices see the updated seen list
    setUserSettings(user.uid, { seenBadges }).catch(() => {
      // Revert store on failure so the badge can be retried
      setSettings(settings)
    })

    // Clear the legacy localStorage entry after first successful Firestore write
    localStorage.removeItem(SEEN_BADGES_KEY)

    setBadgeQueue(prev => prev.slice(1))
  }

  // ── Announcements: admin-authored tours & spotlights ────────────────────────
  const [announcementQueue, setAnnouncementQueue] = useState<Announcement[]>([])
  const announcementsChecked = useRef(false)
  const lastImpressionId = useRef<string | null>(null)
  const announcementPool = useRef<Announcement[]>([])   // everything active, for contextual triggers fired later
  const salaryNudgeFired = useRef(false)
  const prevTxIds = useRef<Set<string> | null>(null)     // null until first population, so we don't fire on load
  const router = useRouter()

  function announcementContext() {
    const creationTime = user?.metadata?.creationTime
    return {
      platform: getPlatform(),
      isNewUser: creationTime ? Date.now() - new Date(creationTime).getTime() < 7 * 24 * 60 * 60 * 1000 : false,
      seenAnnouncements: settings?.seenAnnouncements ?? [],
      userId: user?.uid ?? '',
    }
  }

  useEffect(() => {
    if (!initialized || announcementsChecked.current || !settings || !user) return
    announcementsChecked.current = true
    const ctx = announcementContext()
    // The policy notice is built in, so it shows even if the list below can't be fetched
    const joined = user.metadata?.creationTime
    const builtIn = joined && new Date(joined) < new Date(PRIVACY_UPDATED_AT) ? [PRIVACY_NOTICE] : []

    user.getIdToken()
      .then(fetchActiveAnnouncements)
      .then(list => {
        // Nobody's created a real onboarding tour / salary-cycle tip yet — keep the built-ins alive.
        const pool = [...builtIn, ...list]
        if (!pool.some(a => a.type === 'onboarding_tour')) pool.push(FALLBACK_TOUR)
        if (!pool.some(a => a.triggerPoint === 'salary_logged' && a.featureKey === 'salary_cycle')) pool.push(FALLBACK_SALARY_CYCLE_TIP)
        announcementPool.current = pool

        const queue = pool
          .filter(a => (a.triggerPoint ?? 'app_load') === 'app_load' && isAnnouncementDue(a, ctx))
          .sort((a, b) => b.priority - a.priority)
        setAnnouncementQueue(queue)
      })
      .catch(() => {
        // API unreachable — fall back to the built-in tour/tip so nothing here breaks.
        announcementPool.current = [...builtIn, FALLBACK_TOUR, FALLBACK_SALARY_CYCLE_TIP]
        setAnnouncementQueue([...builtIn, FALLBACK_TOUR].filter(a => isAnnouncementDue(a, ctx)))
      })
  }, [initialized, settings, user]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Salary-logged trigger: nudge about salary cycles right after a Salary
  // transaction is added, if the user has never configured one. Works no matter
  // which of the app's several "add transaction" entry points was used, since
  // they all funnel through this same shared transactions list.
  useEffect(() => {
    if (!initialized) return
    const currentIds = new Set(transactions.map(t => t.id))

    if (prevTxIds.current === null) {
      prevTxIds.current = currentIds
      return
    }
    const previousIds = prevTxIds.current
    prevTxIds.current = currentIds

    if (salaryNudgeFired.current || !settings || !user) return
    if ((settings.salaryCycleRule ?? 'none') !== 'none') return

    const newSalaryTx = transactions.find(t => !previousIds.has(t.id) && t.type === 'income' && t.category === 'Salary')
    if (!newSalaryTx) return

    const candidate = announcementPool.current.find(a => a.triggerPoint === 'salary_logged' && a.featureKey === 'salary_cycle')
    if (!candidate || !isAnnouncementDue(candidate, announcementContext())) return

    salaryNudgeFired.current = true
    setAnnouncementQueue(prev => [...prev, candidate])
  }, [transactions, initialized, settings, user]) // eslint-disable-line react-hooks/exhaustive-deps

  const activeAnnouncement = announcementQueue[0] ?? null

  useEffect(() => {
    if (!activeAnnouncement || !user || lastImpressionId.current === activeAnnouncement.id) return
    lastImpressionId.current = activeAnnouncement.id
    trackAnnouncementEvent({ announcementId: activeAnnouncement.id, type: 'impression', userId: user.uid, platform: getPlatform() })
  }, [activeAnnouncement, user])

  function closeAnnouncement(eventType: 'complete' | 'dismiss' | 'click') {
    const current = announcementQueue[0]
    if (!current) return
    setAnnouncementQueue(prev => prev.slice(1))
    if (!user || !settings) return

    const platform = getPlatform()
    const seenKey = current.oncePerPlatform ? `${current.id}:${platform}` : current.id
    const seen = new Set(settings.seenAnnouncements ?? [])
    seen.add(seenKey)
    const seenAnnouncements = Array.from(seen)

    // Optimistically update the store so re-renders don't re-show it
    setSettings({ ...settings, seenAnnouncements })

    // Persist to Firestore so all devices see the updated seen list
    setUserSettings(user.uid, { seenAnnouncements }).catch(() => {
      setSettings(settings)
    })

    trackAnnouncementEvent({ announcementId: current.id, type: eventType, userId: user.uid, platform })

    if (eventType === 'click' && current.ctaHref) {
      if (current.ctaHref.startsWith('http')) window.open(current.ctaHref, '_blank')
      else router.push(current.ctaHref)
    }
  }

  const activeBadge = activeAnnouncement ? null : (badgeQueue[0] ?? null)
  const txDates = transactions.map(t => t.date)
  const noSpendDays = settings?.noSpendDays ?? []
  const activeBadgeEarnedDate = activeBadge
    ? getBadgeEarnedDate(txDates, noSpendDays, activeBadge.threshold)
    : null

  // ── Bill reminder (runs once per day after data loads) ──────────────────────
  useEffect(() => {
    if (!initialized) return
    const today = new Date().toISOString().slice(0, 10)
    const lastShown = localStorage.getItem('gw-bill-reminder-date')
    if (lastShown === today) return

    const paidMap = new Map<string, number>()
    for (const p of upcomingPayments) {
      paidMap.set(p.upcomingId, (paidMap.get(p.upcomingId) ?? 0) + p.amount)
    }

    const due = upcomingExpenses.filter(u => {
      if (u.flowType === 'income') return false
      const remaining = u.amount - (paidMap.get(u.id) ?? 0)
      if (remaining <= 0) return false
      const days = differenceInCalendarDays(parseISO(u.dueDate), new Date())
      return days >= 0 && days <= 3
    })

    if (due.length === 0) return
    localStorage.setItem('gw-bill-reminder-date', today)

    const names = due.slice(0, 2).map(u => u.label).join(', ')
    const extra = due.length > 2 ? ` +${due.length - 2} more` : ''
    // Planned savings (a SIP…) are reminded too, so the word fits both
    const noun = due.some(u => u.flowType === 'savings') ? 'payment' : 'bill'
    toast(`📅 ${due.length} ${noun}${due.length > 1 ? 's' : ''} due soon: ${names}${extra}`, {
      duration: 6000,
      icon: undefined,
    })
  }, [initialized]) // eslint-disable-line react-hooks/exhaustive-deps

  const mainRef = useRef<HTMLElement>(null)
  const [scrollY, setScrollY] = useState(0)
  const [pull, setPull] = useState(0)
  const [busy, setBusy] = useState(false)
  // The app's one Add transaction popup and bill scanner (opened from anywhere via useAddEntry)
  const addOpen = useAddEntry(s => s.addOpen)
  const scanOpen = useAddEntry(s => s.scanOpen)
  const openAdd = useAddEntry(s => s.openAdd)
  const openScan = useAddEntry(s => s.openScan)
  const closeAdd = useAddEntry(s => s.closeAdd)
  const closeScan = useAddEntry(s => s.closeScan)

  // ── N opens Add transaction from any page ───────────────────────────────────
  // Skipped while typing in a field or when another dialog is already open
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      if (document.querySelector('[role="dialog"], [aria-modal="true"]')) return
      e.preventDefault()
      useAddEntry.getState().openAdd()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  // ── Accent color + dynamic favicon + theme-color ────────────────────────────
  const settingsLoaded = !!settings
  useEffect(() => {
    // Wait for settings: until then the accent painted early from this device (layout.tsx) stays
    if (!settings) return
    const accent = settings.accentColor ?? 'green'
    const attr   = ACCENT_ATTRS[accent] ?? 'green'

    // 1. CSS design token, remembered on the device for the next open
    if (attr === 'green') document.documentElement.removeAttribute('data-accent')
    else document.documentElement.setAttribute('data-accent', attr)
    if (attr === 'cat') loadCatFonts()
    try { localStorage.setItem(ACCENT_KEY, attr) } catch {}

    // 2. Favicon — swap to an SVG data URL matching the brand gradient
    const { brand, deep } = BRAND_HEX[accent] ?? BRAND_HEX.green
    const svgUrl = `data:image/svg+xml,${encodeURIComponent(makeFaviconSvg(brand, deep))}`
    let iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (!iconLink) {
      iconLink = document.createElement('link')
      iconLink.rel = 'icon'
      document.head.appendChild(iconLink)
    }
    iconLink.type = attr === 'cat' ? 'image/png' : 'image/svg+xml'
    iconLink.href = attr === 'cat' ? '/cats/icon.png' : svgUrl

    // 3. theme-color meta — controls browser chrome / PWA title bar colour
    let themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (!themeMeta) {
      themeMeta = document.createElement('meta')
      themeMeta.name = 'theme-color'
      document.head.appendChild(themeMeta)
    }
    themeMeta.content = brand
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsLoaded, settings?.accentColor])

  // ── Scroll tracking ─────────────────────────────────────────────────────────
  const onScroll = useCallback((e: React.UIEvent<HTMLElement>) => {
    setScrollY((e.currentTarget).scrollTop)
  }, [])

  // ── Pull-to-refresh ─────────────────────────────────────────────────────────
  // Only on pages that register a refresh (see PullToRefresh). Touch events, not pointer
  // events: once the browser starts handling a touch drag it cancels pointer events, which
  // left the gesture dead on phones. Listeners are native so touchmove can be non-passive and
  // stop the browser's own overscroll / reload while pulling.
  const refreshHandler = useRef<(() => Promise<unknown>) | null>(null)
  const [canPull, setCanPull] = useState(false)
  const registerRefresh = useCallback((fn: () => Promise<unknown>) => {
    refreshHandler.current = fn
    setCanPull(true)
    return () => {
      if (refreshHandler.current !== fn) return
      refreshHandler.current = null
      setCanPull(false)
    }
  }, [])

  useEffect(() => {
    const el = mainRef.current
    if (!el || !canPull) return
    let startY = 0, tracking = false, pulling = false, current = 0, armed = false, busyNow = false

    // A pull only starts with everything above the finger scrolled to the top: the page itself
    // (on most pages the document scrolls, not <main>), <main>, and any list or sheet it's in.
    const scrolledAbove = (target: EventTarget | null) => {
      if (window.scrollY > 0) return true
      for (let n = target as HTMLElement | null; n; n = n.parentElement) {
        if (n.scrollTop > 0) return true
      }
      return false
    }

    async function run() {
      busyNow = true
      setBusy(true)
      setPull(PULL_THRESHOLD)
      // Spin long enough to read as "refreshed", and never hang past 15s
      const minSpin = new Promise(r => setTimeout(r, 700))
      const maxWait = new Promise(r => setTimeout(r, 15000))
      try { await Promise.all([minSpin, Promise.race([refreshHandler.current?.(), maxWait])]) } catch { /* page reports its own errors */ }
      busyNow = false
      setBusy(false)
      setPull(0)
    }

    const onStart = (e: TouchEvent) => {
      if (busyNow || e.touches.length !== 1 || scrolledAbove(e.target)) return
      tracking = true; pulling = false; armed = false
      startY = e.touches[0].clientY
    }
    const onMove = (e: TouchEvent) => {
      if (!tracking) return
      const dy = e.touches[0].clientY - startY
      if (!pulling) {
        if (dy < 0 || scrolledAbove(e.target)) { tracking = false; return } // scrolling down the page
        if (dy < 4) return
        pulling = true
      }
      e.preventDefault()
      current = Math.min(PULL_MAX, Math.max(0, dy) * 0.55)
      setPull(current)
      // A tick when the pull is far enough to refresh (Android; iOS ignores it)
      if (!armed && current > PULL_THRESHOLD) { armed = true; navigator.vibrate?.(8) }
      if (armed && current <= PULL_THRESHOLD) armed = false
    }
    const onEnd = () => {
      if (!tracking) return
      tracking = false
      if (!pulling) return
      pulling = false
      if (current > PULL_THRESHOLD) run()
      else setPull(0)
      current = 0
    }

    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onEnd)
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onEnd)
      setPull(0)
    }
  }, [canPull])

  const scrolled = scrollY > 55

  return (
    <AuthGuard>
      <PullToRefreshContext.Provider value={registerRefresh}>
      <div className="app">
        <Sidebar />
        {/* Full-page screens (chat) are capped at the screen height so their own list scrolls,
            instead of the page growing with every message */}
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, ...(fillPage ? { height: '100dvh', overflow: 'hidden' } : { minHeight: '100dvh' }) }}>
          <Header title={title} scrolled={scrolled} onAdd={openAdd} onScan={openScan} />
          <AdminAuthAlertBanner />
          <main
            ref={mainRef}
            className="main-content"
            style={{
              flex: 1,
              background: 'var(--bg)',
              // The document scrolls, not <main> (it grows with its content). `clip` trims sideways
              // overflow without making <main> a scroll container, so sticky elements in a page
              // stick to the window instead of to a <main> that never scrolls.
              overflowY: fillPage ? 'hidden' : 'visible',
              overflowX: fillPage ? 'hidden' : 'clip',
              position: 'relative',
              WebkitOverflowScrolling: 'touch' as never,
              ...(fillPage ? { padding: 0, display: 'flex', flexDirection: 'column', minHeight: 0 } : {}),
            }}
            onScroll={onScroll}
          >
            {/* Content shifts down with pull, springs back when released.
                Only apply transform when actually pulling — translateY(0px) creates a
                stacking context that breaks position:fixed children even at rest. */}
            <div style={{
              transform: pull > 0 ? `translateY(${pull}px)` : undefined,
              transition: pull > 0 ? 'none' : 'transform .32s cubic-bezier(.22,1,.36,1)',
              minHeight: fillPage ? 0 : '100%',
              ...(fillPage ? { flex: 1, display: 'flex', flexDirection: 'column' } : {}),
            }}>
              {children}
            </div>

            {/* Pull indicator lives outside the shifting div so it stays fixed */}
            <PullIndicator pull={pull} busy={busy} />
          </main>
        </div>
        <MobileNav />
        <FloatingActions />
        {AiCommandBar && <AiCommandBar />}

      {/* Global add-transaction modal — lives outside the scroll/transform tree */}
      <AddTransactionModal open={addOpen} onClose={closeAdd} />
      <BillScannerModal open={scanOpen} onClose={closeScan} />
      <ScribbleCaptureSheet />
      <EfPaybackPrompt />

      {/* Badge celebration — shown once per newly earned badge */}
      <BadgeCelebrationModal
        badge={activeBadge}
        earnedDate={activeBadgeEarnedDate}
        queueLength={badgeQueue.length}
        onClose={dismissBadge}
      />

      <CatCheers hold={!!activeBadge || !!activeAnnouncement} />

      {/* Admin-authored announcements — onboarding tours & feature spotlights */}
      <OnboardingTourModal
        open={activeAnnouncement?.type === 'onboarding_tour'}
        steps={activeAnnouncement?.type === 'onboarding_tour' ? activeAnnouncement.steps ?? [] : []}
        onFinish={() => closeAnnouncement('complete')}
        onSkip={() => closeAnnouncement('dismiss')}
      />
      <SpotlightModal
        announcement={activeAnnouncement?.type === 'feature_spotlight' ? activeAnnouncement : null}
        onDismiss={() => closeAnnouncement('dismiss')}
        onCta={() => closeAnnouncement('click')}
      />
      </div>
      </PullToRefreshContext.Provider>
    </AuthGuard>
  )
}
