import { create } from 'zustand'

// How the live data (hooks/useData) is doing, apart from the data itself.
interface LiveDataState {
  /** Still waiting for the first full answer after a while: offline or a very slow connection */
  slow: boolean
  /** Collections whose listener failed and is being retried */
  failed: string[]
  /** Collections the server has confirmed since the app opened (not just read from the device) */
  confirmed: Record<string, true>

  setSlow: (slow: boolean) => void
  markFailed: (name: string) => void
  markWorking: (name: string) => void
  markConfirmed: (name: string) => void
  reset: () => void
}

export const useLiveData = create<LiveDataState>((set, get) => ({
  slow: false,
  failed: [],
  confirmed: {},

  setSlow: slow => { if (get().slow !== slow) set({ slow }) },
  markFailed: name => { if (!get().failed.includes(name)) set({ failed: [...get().failed, name] }) },
  markWorking: name => { if (get().failed.includes(name)) set({ failed: get().failed.filter(n => n !== name) }) },
  markConfirmed: name => { if (!get().confirmed[name]) set({ confirmed: { ...get().confirmed, [name]: true } }) },
  reset: () => set({ slow: false, failed: [], confirmed: {} }),
}))

export const EF_NOT_READY = 'Your Emergency Fund balance hasn’t loaded yet. Check your connection and try again.'

/**
 * Saving the Emergency Fund replaces its whole balance, worked out from the one on screen. Until
 * the server has confirmed that balance it may be missing or out of date, so nothing may save it.
 */
export function emergencyFundReady(): boolean {
  return !!useLiveData.getState().confirmed.emergencyFunds
}
