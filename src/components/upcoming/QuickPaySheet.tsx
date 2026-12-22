'use client'

// Pay (or receive) one upcoming item from outside the Upcoming page — Overview's Upcoming card and
// Needs attention. Same sheet and same save as Upcoming: logPayment (transaction, Emergency Fund
// part, payment record), then, when a recurring item is settled, its next copy the way Upcoming
// does it (a subscription's next renewal is added; a monthly bill offers to add next month's).
// A planned saving is logged through the savings form instead (LogSavingSheet), the way Upcoming does it.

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
import { EF_NOT_READY } from '@/store/liveDataStore'
import { addNextMonth, logPayment, nextDueOf, recordSaving, type NewPayment } from './upActions'
import LogSavingSheet, { type LoggedSaving } from './LogSavingSheet'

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

  // A recurring item just settled: add its next copy now, or offer to from the toast
  async function followUp(item: UpcomingExpense, amount: number, msg: string) {
    let offer: { label: string; item: UpcomingExpense } | null = null
    const settled = item.amount > 0 && r2(x.paid + amount) >= item.amount
    if (settled && item.isRecurring && !item.nextUpcomingId && !item.cancelledOn) {
      if (item.isSubscription) { await addNextMonth(uid, item); msg += ` · renews ${sh(nextDueOf(item))}` }
      else if (RECURRING_MODE === 'auto') { await addNextMonth(uid, item); msg += ` · ${monthName(nextMonth(item.dueDate))}’s added` }
      else offer = { label: `Add ${monthName(nextMonth(item.dueDate))}’s`, item }
    }
    return { msg, offer }
  }

  function announce(msg: string, offer: { label: string; item: UpcomingExpense } | null) {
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
  }

  async function onSave(p: NewPayment) {
    if (saving || !it) return
    setSaving(true)
    try {
      await logPayment(uid, x.it, p, emergencyFund)
      const { msg, offer } = await followUp(it, p.amount, x.inc ? 'Receipt logged' : 'Payment logged')
      await refresh()
      onClose()
      announce(msg, offer)
    } catch (e) {
      console.error(e)
      toast.error(e instanceof Error && e.message === EF_NOT_READY ? EF_NOT_READY : 'Something went wrong')
    } finally {
      setSaving(false)
    }
  }

  // The savings form saves the contribution (and shows its own toast); this marks the item paid
  async function onLogged(tx: LoggedSaving) {
    await recordSaving(uid, it!, tx)
    const { msg, offer } = await followUp(it!, tx.amount, `${it!.label} marked done`)
    if (offer) announce(msg, offer)
  }

  if (x.sav) return <LogSavingSheet key={it.id} item={it} remaining={x.remaining} onClose={onClose} onLogged={onLogged} />

  return (
    <PaySheet
      key={it.id} desktop={desktop} x={x} editPay={null} money={money} today={today} projects={projects}
      efBalance={emergencyFund?.currentBalance ?? 0} saving={saving} onClose={onClose}
      onSave={onSave} onSaveEdit={() => {}}
    />
  )
}
