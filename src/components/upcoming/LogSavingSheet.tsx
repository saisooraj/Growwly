'use client'

// Logs a planned saving (a SIP, RD, deposit…) from Upcoming through the app's one savings form:
// the Add transaction popup on its Savings tab, filled in from the item. That form already keeps
// the Emergency Fund, matching savings goal and Net Worth holding in step, so a saving logged
// here is exactly the savings contribution you'd add by hand, counted once. The item is then
// marked paid against the transaction it created.

import { useState } from 'react'
import AddTransactionModal from '@/components/transactions/AddTransactionModal'
import type { UpcomingExpense } from '@/types'
import { todayIso } from './upView'

export type LoggedSaving = { id: string; amount: number; date: string }

export default function LogSavingSheet({ item, remaining, onClose, onLogged }: {
  item: UpcomingExpense
  remaining: number
  onClose: () => void
  /** The savings contribution was saved: record it against the item */
  onLogged: (tx: LoggedSaving) => Promise<void>
}) {
  // Fixed for the life of the popup: a new object would refill the form on every re-render
  const [prefill] = useState(() => ({ amount: remaining > 0 ? remaining : item.amount, date: todayIso(), notes: item.label }))
  const [upcomingSaving] = useState(() => ({ label: item.label, onCreated: onLogged }))
  return (
    <AddTransactionModal
      open onClose={onClose}
      initialTab="savings"
      initialSavingsVehicle={item.savingsVehicle || 'Other Savings'}
      initialHoldingId={item.holdingId}
      initialPrefill={prefill}
      upcomingSaving={upcomingSaving}
    />
  )
}
