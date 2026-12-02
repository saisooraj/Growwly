import { create } from 'zustand'
import type { Scribble } from '@/types'

// The one "add a transaction" popup and the one bill scanner live in AppShell. Anything that wants
// a blank new transaction (header Add, the N key, the phone + button, Overview's cards, Transactions'
// Add and empty states) opens them through here, so there's a single copy of each.
// The scribble capture sheet lives there too: opened blank (optionally on a pad) or to edit one.
interface AddEntryState {
  addOpen: boolean
  scanOpen: boolean
  scribbleOpen: boolean
  scribbleTag: string | null
  scribbleEdit: Scribble | null
  openAdd: () => void
  openScan: () => void
  openScribble: (opts?: { tag?: string; edit?: Scribble }) => void
  closeAdd: () => void
  closeScan: () => void
  closeScribble: () => void
}

export const useAddEntry = create<AddEntryState>(set => ({
  addOpen: false,
  scanOpen: false,
  scribbleOpen: false,
  scribbleTag: null,
  scribbleEdit: null,
  openAdd: () => set({ addOpen: true }),
  openScan: () => set({ scanOpen: true }),
  openScribble: opts => set({ scribbleOpen: true, scribbleTag: opts?.tag ?? opts?.edit?.tag ?? null, scribbleEdit: opts?.edit ?? null }),
  closeAdd: () => set({ addOpen: false }),
  closeScan: () => set({ scanOpen: false }),
  closeScribble: () => set({ scribbleOpen: false, scribbleEdit: null }),
}))
