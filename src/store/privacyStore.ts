import { create } from 'zustand'

// One switch hides every ₹ figure across the app. Amounts start hidden every time the app opens
// (a fresh load); showing them lasts for this visit only and is never remembered. Leaving the app
// in the background (another app, another tab, phone locked) for a minute or more hides them again.
interface PrivacyState {
  masked: boolean
  hydrated: boolean
  setMasked: (v: boolean) => void
  toggle: () => void
  hydrate: () => void
}

// Older builds remembered the choice on the device; clear those so nothing reads them again.
const OLD_KEYS = ['growwly-privacy', 'txn-reveal']

/** Away this long or more and amounts are hidden again on return */
const REHIDE_AFTER_MS = 60_000

export const usePrivacy = create<PrivacyState>((set, get) => ({
  masked: true,
  hydrated: false,
  setMasked: v => set({ masked: v }),
  toggle: () => get().setMasked(!get().masked),
  hydrate: () => {
    if (get().hydrated) return
    try { OLD_KEYS.forEach(k => localStorage.removeItem(k)) } catch { /* storage blocked */ }
    set({ hydrated: true })

    let hiddenAt: number | null = null
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return }
      if (hiddenAt !== null && Date.now() - hiddenAt >= REHIDE_AFTER_MS) set({ masked: true })
      hiddenAt = null
    }
    document.addEventListener('visibilitychange', onVisibility)
  },
}))
