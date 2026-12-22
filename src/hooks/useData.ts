'use client'

import { useEffect } from 'react'
import { collection, doc, onSnapshot, query, where, type Unsubscribe } from 'firebase/firestore'
import { db, onBeforeClear } from '@/lib/firebase'
import { useAuth } from '@/context/AuthContext'
import { useAppStore } from '@/store/appStore'
import { useLiveData } from '@/store/liveDataStore'
import { canTrustCached, noteLoaded } from '@/lib/deviceCache'
import { getCurrentMonth, getCycleMonth } from '@/lib/utils'
import type {
  Transaction, Budget, Project, Borrowing, Contact, EmergencyFund, UserSettings, SavingsGoal,
  UpcomingExpense, UpcomingPayment, Task, Asset, Liability, HealthRoutine, HealthLog, Scribble,
} from '@/types'

// ── Live data ────────────────────────────────────────────────────────────────
// One listener per collection for the signed-in user, kept open for the whole session.
// Firestore pushes every change as it happens — saves from this tab, another device, the iPhone
// shortcut or Claude — and bills only the documents that changed. With the on-device cache
// (lib/firebase), a page reload within 30 minutes also bills only what changed.
// Before this, every page load and every save re-read every document the user owns.

let live: { uid: string; db: unknown; stop: () => void } | null = null
let shownUid: string | null = null   // whose data the store holds

// Without these six there is no usable picture of the user's money, so the app waits for them.
// If any other collection is refused, the app opens without it and says so (LiveDataStatus).
export const REQUIRED = new Set(['transactions', 'budgets', 'projects', 'borrowings', 'emergencyFunds', 'userSettings'])
const STREAMS = 16
const SLOW_AFTER_MS = 10_000
const RETRY_MS = [3_000, 10_000, 30_000, 60_000]

interface Session {
  uid: string
  stopped: boolean
  /** Called once per collection, when it has its first answer */
  answered: (name: string) => void
  timers: Set<ReturnType<typeof setTimeout>>
}

// Opens a listener and keeps it open: Firestore ends a listener for good after an error, so it is
// opened again after a pause. `open` returns the unsubscribe function.
function keepOpen(ses: Session, name: string, open: (
  onError: (err: unknown) => void,
  onWorking: () => void,   // the server answered, so the pauses start over
) => Unsubscribe): Unsubscribe {
  let unsub: Unsubscribe = () => {}
  let tries = 0
  const onError = (err: unknown) => {
    if (ses.stopped) return
    console.error(`[live data] ${name}:`, err)
    useLiveData.getState().markFailed(name)
    if (!REQUIRED.has(name)) ses.answered(name)
    const t = setTimeout(() => { ses.timers.delete(t); if (!ses.stopped) start() }, RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)])
    ses.timers.add(t)
  }
  const onWorking = () => { tries = 0; useLiveData.getState().markWorking(name) }
  const start = () => {
    try {
      unsub = open(onError, onWorking)
    } catch (err) {
      onError(err) // the database is being replaced
    }
  }
  start()
  return () => unsub()
}

// An answer counts once the server has confirmed it, or when it comes from the device and this
// collection is known to be fully there. An empty result while offline is not an answer.
// Metadata changes are included because that confirmation can arrive without any change in the data.
function accept(ses: Session, name: string, fromCache: boolean, empty: boolean, shown: boolean, onWorking: () => void): boolean {
  if (ses.stopped) return false
  if (!fromCache) {
    useLiveData.getState().markConfirmed(name)
    onWorking()
  }
  if (fromCache && !shown && !canTrustCached(ses.uid, name, empty)) return false
  if (!fromCache || shown) noteLoaded(ses.uid, name, empty)
  return true
}

function listenList<T>(ses: Session, name: string, onRows: (rows: T[]) => void): Unsubscribe {
  return keepOpen(ses, name, (onError, onWorking) => {
    let shown = false
    return onSnapshot(
      query(collection(db, name), where('userId', '==', ses.uid)),
      { includeMetadataChanges: true },
      snap => {
        if (!accept(ses, name, snap.metadata.fromCache, snap.empty, shown, onWorking)) return
        if (!shown || snap.docChanges().length > 0) onRows(snap.docs.map(d => ({ id: d.id, ...d.data() }) as T))
        shown = true
        ses.answered(name)
      },
      onError,
    )
  })
}

function listenOwnDoc<T>(ses: Session, name: string, onRow: (row: T | null) => void): Unsubscribe {
  return keepOpen(ses, name, (onError, onWorking) => {
    let shown: string | null = null
    return onSnapshot(
      doc(db, name, ses.uid),
      { includeMetadataChanges: true },
      snap => {
        if (!accept(ses, name, snap.metadata.fromCache, !snap.exists(), shown !== null, onWorking)) return
        const row = snap.exists() ? ({ id: snap.id, ...snap.data() } as T) : null
        const now = JSON.stringify(row)
        if (now !== shown) onRow(row)
        shown = now
        ses.answered(name)
      },
      onError,
    )
  })
}

function startLive(uid: string) {
  if (live?.uid === uid && live.db === db) return
  stopLive()
  if (shownUid !== null && shownUid !== uid) useAppStore.getState().reset()
  shownUid = uid

  const s = useAppStore.getState()
  // Already loaded once (a retry after it was): keep what is on screen while the listeners reopen
  s.setLoading(!s.initialized)

  const seen = new Set<string>()   // collections that have answered
  const timers: Session['timers'] = new Set()
  // The app counts as loaded once every collection has answered once
  const ses: Session = {
    uid, stopped: false, timers,
    answered: name => {
      if (seen.has(name)) return
      seen.add(name)
      if (seen.size < STREAMS) return
      clearTimeout(slowTimer)
      useLiveData.getState().setSlow(false)
      s.setInitialized(true)
      s.setLoading(false)
    },
  }
  const slowTimer = setTimeout(() => useLiveData.getState().setSlow(true), SLOW_AFTER_MS)
  timers.add(slowTimer)

  const from60 = new Date(); from60.setDate(from60.getDate() - 60)
  const from60Str = from60.toISOString().slice(0, 10)
  let settingsSeen = false

  const unsubs: Unsubscribe[] = [
    listenList<Transaction>(ses, 'transactions', rows => s.setTransactions(rows.sort((a, b) =>
      b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)))),
    listenList<Budget>(ses, 'budgets', s.setBudgets),
    listenList<Project>(ses, 'projects', rows => s.setProjects(rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)))),
    listenList<Borrowing>(ses, 'borrowings', rows => s.setBorrowings(rows.sort((a, b) => b.date.localeCompare(a.date)))),
    listenList<Contact>(ses, 'contacts', rows => s.setContacts(rows.sort((a, b) => a.name.localeCompare(b.name)))),
    listenOwnDoc<EmergencyFund>(ses, 'emergencyFunds', s.setEmergencyFund),
    listenOwnDoc<UserSettings>(ses, 'userSettings', settings => {
      s.setSettings(settings)
      // Auto-advance to the correct cycle month if still on the default calendar month
      if (!settingsSeen) {
        settingsSeen = true
        if (useAppStore.getState().selectedMonth === getCurrentMonth()) s.setSelectedMonth(getCycleMonth(settings))
      }
    }),
    listenList<SavingsGoal>(ses, 'savingsGoals', rows => s.setSavingsGoals(rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)))),
    listenList<UpcomingExpense>(ses, 'upcoming', s.setUpcomingExpenses),
    listenList<UpcomingPayment>(ses, 'upcomingPayments', s.setUpcomingPayments),
    listenList<Task>(ses, 'tasks', s.setTasks),
    listenList<Asset>(ses, 'assets', s.setAssets),
    listenList<Liability>(ses, 'liabilities', s.setLiabilities),
    listenList<HealthRoutine>(ses, 'healthRoutines', rows => s.setHealthRoutines(rows.sort((a, b) => a.order - b.order))),
    // Single where clause (no composite index needed); last 60 days filtered in JS
    listenList<HealthLog>(ses, 'healthLogs', rows => s.setHealthLogs(rows.filter(l => l.date >= from60Str))),
    listenList<Scribble>(ses, 'scribbles', rows => s.setScribbles(rows.sort((a, b) =>
      b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)))),
  ]

  live = {
    uid, db,
    stop: () => {
      ses.stopped = true
      timers.forEach(clearTimeout)
      unsubs.forEach(u => u())
    },
  }
}

function stopLive() {
  live?.stop()
  live = null
  useLiveData.getState().reset()
}

onBeforeClear(stopLive)

/** Opens every listener again, e.g. from "Try again" when the data won't load. */
export function restartLive(uid: string) {
  stopLive()
  startLive(uid)
}

export function useData() {
  const { user } = useAuth()

  useEffect(() => {
    if (!user) {
      stopLive()
      useAppStore.getState().reset()
      shownUid = null
      return
    }
    // Not stopped on unmount: the listeners outlive page changes and end only on sign-out
    startLive(user.uid)
  }, [user])
}

/**
 * Kept for the many components that call it after saving. The live listeners already deliver
 * every change, so this only restarts them if they are not running; it reads nothing itself.
 */
export function useRefreshData() {
  const { user } = useAuth()
  return async function refresh() {
    if (user) startLive(user.uid)
  }
}
