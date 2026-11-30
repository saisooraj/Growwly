import { create } from 'zustand'

// The one "add a transaction" popup and the one bill scanner live in AppShell. Anything that wants
// a blank new transaction (header Add, the N key, the phone + button, Overview's cards, Transactions'
// Add and empty states) opens them through here, so there's a single copy of each.
interface AddEntryState {
  addOpen: boolean
  scanOpen: boolean
  openAdd: () => void
  openScan: () => void
  closeAdd: () => void
  closeScan: () => void
}

export const useAddEntry = create<AddEntryState>(set => ({
  addOpen: false,
  scanOpen: false,
  openAdd: () => set({ addOpen: true }),
  openScan: () => set({ scanOpen: true }),
  closeAdd: () => set({ addOpen: false }),
  closeScan: () => set({ scanOpen: false }),
}))
