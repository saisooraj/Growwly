import { initializeApp, getApps, getApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import {
  clearIndexedDbPersistence,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  terminate,
  waitForPendingWrites,
  type Firestore,
} from 'firebase/firestore'
import { forgetDeviceCache, readDeviceCache } from './deviceCache'

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY!,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN!,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET!,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID!,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID!,
}

// Avoid instantiating Firebase at build/SSR time when env vars aren't present.
// All firebase callers are inside 'use client' components so this is safe.
const app =
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY
    ? getApps().length > 0
      ? getApp()
      : initializeApp(firebaseConfig)
    : null

// In the browser, keep a copy of the user's data in IndexedDB. The app's live listeners
// (hooks/useData) resume from it after a page reload, and Firestore then bills only the
// documents that changed — if the reload is within 30 minutes — instead of every document again.
function createDb(onDevice = true): Firestore | null {
  if (!app) return null
  if (typeof window === 'undefined') return getFirestore(app)
  try {
    return initializeFirestore(app, {
      localCache: onDevice
        ? persistentLocalCache({ tabManager: persistentMultipleTabManager() })
        : memoryLocalCache(),
    })
  } catch {
    return getFirestore(app) // already initialised, e.g. after a hot reload
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const auth = app ? getAuth(app) : (null as any)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export let db = createDb() ?? (null as any) // replaced by clearDeviceData; importers always see the current one
export const googleProvider = app ? new GoogleAuthProvider() : (null as any)

if (googleProvider) {
  googleProvider.setCustomParameters({ prompt: 'select_account' })
}

// ── Signing out ──────────────────────────────────────────────────────────────

const WAIT_MS = 3000

/** 'late' if the promise is still pending after a few seconds. */
function inTime<T>(p: Promise<T>): Promise<T | 'late'> {
  return Promise.race([p, new Promise<'late'>(resolve => setTimeout(() => resolve('late'), WAIT_MS))])
}

/** One tab at a time, where the browser supports it. */
function oneTabAtATime(fn: () => Promise<void>): Promise<void> {
  return navigator.locks ? navigator.locks.request('gw-device-cache', async () => { await fn() }).then(() => undefined) : fn()
}

/** False if changes made on this device still haven't reached the server after a few seconds. */
export async function changesAreSaved(): Promise<boolean> {
  if (!db || !auth?.currentUser) return true
  try {
    return (await inTime(waitForPendingWrites(db).then(() => true as const))) !== 'late'
  } catch {
    return true // the user changed meanwhile; nothing left to wait for
  }
}

let clearing: Promise<void> | null = null
let beforeClear: () => void = () => {}

/** Closing the database makes open listeners report errors; hooks/useData stops them first. */
export function onBeforeClear(fn: () => void) { beforeClear = fn }

/**
 * Deletes the on-device copy of a user who is no longer signed in here and starts a fresh `db`.
 * Runs in every open tab: the first deletes, the others only replace their closed connection.
 */
export function clearDeviceData(): Promise<void> {
  clearing ??= runClear().finally(() => { clearing = null })
  return clearing
}

/** Resolves once no clearing is under way, so `db` is safe to use. */
export function deviceDataSettled(): Promise<void> {
  return clearing ?? Promise.resolve()
}

async function runClear() {
  if (!app || typeof window === 'undefined') return
  beforeClear()
  // Replies the service worker saved: older versions kept Firestore's here too (see next.config.js)
  if ('caches' in window) await Promise.all(['cross-origin', 'apis'].map(n => caches.delete(n))).catch(() => {})
  const old: Firestore = db
  let deleted = true
  try {
    await inTime(terminate(old).catch(() => { /* another tab's deletion already closed it */ }))
    await oneTabAtATime(async () => {
      const cache = readDeviceCache()
      if (!cache || cache.uid === auth.currentUser?.uid) return
      if ((await inTime(clearIndexedDbPersistence(old))) === 'late') deleted = false
      else forgetDeviceCache()
    })
  } catch (err) {
    console.error('[device data] could not delete the cached data:', err)
    deleted = false
  }
  // Not deleted (e.g. another tab is suspended and holds it open): the marker stays, so the next
  // visit tries again, and until then this tab keeps its data in memory only
  db = createDb(deleted)
}
