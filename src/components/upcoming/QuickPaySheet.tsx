'use client'

// Pay (or receive) one upcoming item from outside the Upcoming page — Overview's Upcoming card and
// Needs attention. Same sheet and same save as Upcoming: logPayment (transaction, Emergency Fund
// part, payment record), then, when a recurring item is settled, its next copy the way Upcoming
// does it (a subscription's next renewal is added; a monthly bill offers to add next month's).

import { useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { useAuth } from '@/context/AuthContext'
import { useRefreshData } from '@/hooks/useData'
import { useAppStore } from '@/store/appStore'
import { usePrivacy } from '@/store/privacyStore'
import { useIsDesktop } from '@/components/transactions/TransactionDetailModal'
import type { UpcomingExpense } from '@/types'
import { PaySheet } from './UpcomingSheets'
import { RECURRING_MODE, derive, makeMoney, monthName, nextMonth, r2, sh, todayIso } from './upView'
import { addNextMonth, logPayment, nextDueOf, type NewPayment } from './upActions'

export default function QuickPaySheet({ itemId, onClose }: { itemId: string | null; onClose: () => void }) {
  const { user } = useAuth()
  const refresh = useRefreshData()
  const items = useAppStore(s => s.upcomingExpenses)
  const payments = useAppStore(s => s.upcomingPayments)
  const projects = useAppStore(s => s.projects)
  const emergencyFund = useAppStore(s => s.emergencyFund)
  const masked = usePrivacy(s => s.masked)
  const desktop = useIsDesktop()
  const [saving, setSaving] = useState(false)
  const { money } = useMemo(() => makeMoney(masked), [masked])
  const adding = useRef(false)

  const it = itemId ? items.find(i => i.id === itemId) ?? null : null
  if (!it || !user) return null
  const today = todayIso()
  const x = derive(it, payments, today)
  const uid = user.uid

  // Upcoming's "Add next month's" offer, from a toast button
  async function addNext(item: UpcomingExpense) {
    if (adding.current || item.nextUpcomingId) return
    adding.current = true
    try {
      const next = nextDueOf(item)
      await addNextMonth(uid, item)
      await refresh()
      toast.success(item.isSubscription ? `Next ${item.label} renewal added · ${sh(next)}` : `${monthName(next)}’s ${item.label} added · ${sh(next)}`)
    } catch (e) {
      console.error(e)
      toast.error('Something went wrong')
    } finally {
      adding.current = false
    }
  }

  async function onSave(p: NewPayment) {
    if (saving || !it) return
    setSaving(true)
    try {
      await logPayment(uid, x.it, p, emergencyFund)
      let msg = x.inc ? 'Receipt logged' : 'Payment logged'
      let offer: { label: string; item: UpcomingExpense } | null = null
      const settled = x.it.amount > 0 && r2(x.paid + p.amount) >= x.it.amount
      if (settled && it.isRecurring && !it.nextUpcomingId && !it.cancelledOn) {
        if (it.isSubscription) { await addNextMonth(uid, it); msg += ` · renews ${sh(nextDueOf(it))}` }
        else if (RECURRING_MODE === 'auto') { await addNextMonth(uid, it); msg += ` · ${monthName(nextMonth(it.dueDate))}’s added` }
        else offer = { label: `Add ${monthName(nextMonth(it.dueDate))}’s`, item: it }
      }
      await refresh()
      onClose()
      if (offer) {
        const o = offer
        toast(t => (
          <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span>{msg}</span>
            <button
              onClick={() => { toast.dismiss(t.id); addNext(o.item) }}
              style={{ border: 0, background: 'transparent', color: 'var(--brand)', fontWeight: 700, fontSize: 14, cursor: 'pointer', padding: 0, whiteSpace: 'nowrap', fontFamily: 'inherit' }}
            >{o.label}</button>
          </span>
        ), { duration: 8000 })
      } else {
        toast.success(msg)
      }
    } catch (e) {
      console.error(e)
      toast.error('Something went wrong')
    } finally {
      setSaving(false)
    }
  }

  return (
    <PaySheet
      key={it.id} desktop={desktop} x={x} editPay={null} money={money} today={today} projects={projects}
      efBalance={emergencyFund?.currentBalance ?? 0} saving={saving} onClose={onClose}
      onSave={onSave} onSaveEdit={() => {}}
    />
  )
}
