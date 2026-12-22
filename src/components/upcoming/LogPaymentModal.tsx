'use client'

import { Fragment, useState, useEffect } from 'react'
import { Dialog, Transition } from '@headlessui/react'
import { X, IndianRupee } from 'lucide-react'
import { IconAlertOctagon } from '@tabler/icons-react'
import { format } from 'date-fns'
import { addUpcomingPayment, addTransaction, updateUpcomingPayment, setEmergencyFund } from '@/lib/firestore'
import { useAuth } from '@/context/AuthContext'
import { useAppStore } from '@/store/appStore'
import { useRefreshData } from '@/hooks/useData'
import { EMERGENCY_FUND_VEHICLE, formatCurrencyFull as formatForSaving } from '@/lib/utils'
// ₹ figures here follow the app-wide "Hide amounts" switch (the amount boxes you type into stay readable)
import { formatCurrencyFullOrMask as formatCurrencyFull } from '@/lib/maskedMoney'
import { usePrivacy } from '@/store/privacyStore'
import CategoryPicker from '@/components/transactions/CategoryPicker'
import type { UpcomingExpense, UpcomingPayment } from '@/types'
import toast from 'react-hot-toast'
import { EF_NOT_READY, emergencyFundReady } from '@/store/liveDataStore'

interface Props {
  open: boolean
  onClose: () => void
  item: UpcomingExpense | null
  alreadyPaid: number
  editPayment?: UpcomingPayment | null
}

export default function LogPaymentModal({ open, onClose, item, alreadyPaid, editPayment }: Props) {
  const { user } = useAuth()
  const { emergencyFund, projects } = useAppStore()
  const refresh  = useRefreshData()
  // Redraw when the "Hide amounts" switch flips: every ₹ figure here is masked while it's on
  usePrivacy(s => s.masked)

  const isEditing = !!editPayment
  const isIncome  = item?.flowType === 'income'
  const remaining = item ? Math.max(0, item.amount - alreadyPaid) : 0

  const [amount, setAmount]       = useState('')
  const [date, setDate]           = useState(format(new Date(), 'yyyy-MM-dd'))
  const [category, setCategory]   = useState<string>(
    item?.category ?? (item?.flowType === 'income' ? 'Other Income' : 'Other')
  )
  const [projectId, setProjectId] = useState(item?.projectId ?? '')
  const [notes, setNotes]         = useState('')
  const [alsoLog, setAlsoLog]     = useState(true)
  const [useEF, setUseEF]         = useState(false)
  const [efAmount, setEfAmount]   = useState('')
  const [saving, setSaving]       = useState(false)

  const efBalance = emergencyFund?.currentBalance ?? 0
  const canUseEF  = !isEditing && !isIncome && efBalance > 0

  useEffect(() => {
    if (open && item) {
      const defaultCategory = item.category ?? (item.flowType === 'income' ? 'Other Income' : 'Other')
      if (editPayment) {
        setAmount(String(editPayment.amount))
        setDate(editPayment.date)
        setNotes(editPayment.notes ?? '')
      } else {
        setAmount(remaining > 0 ? String(remaining) : '')
        setDate(format(new Date(), 'yyyy-MM-dd'))
        setNotes('')
        setAlsoLog(true)
        setUseEF(false)
        setEfAmount('')
      }
      setCategory(defaultCategory)
      setProjectId(item.projectId ?? '')
    }
  }, [open, editPayment, remaining, item])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!user || !item || !amount || Number(amount) <= 0) return

    const totalAmt = Number(amount)
    const efAmt = useEF && canUseEF ? Math.min(Number(efAmount) || 0, totalAmt, efBalance) : 0

    if (useEF && efAmt <= 0) {
      toast.error('Enter a valid EF amount')
      return
    }
    if (efAmt > 0 && !emergencyFundReady()) {
      toast.error(EF_NOT_READY)
      return
    }

    setSaving(true)
    try {
      if (isEditing && editPayment) {
        await updateUpcomingPayment(editPayment.id, { amount: totalAmt, date, notes })
      } else {
        let linkedTransactionId: string | undefined

        if (alsoLog) {
          // Saved into the transaction's notes, so always the real figure (never the privacy mask)
          const efNote = efAmt > 0 ? ` (${formatForSaving(efAmt)} from Emergency Fund)` : ''
          linkedTransactionId = await addTransaction(user.uid, {
            type: isIncome ? 'income' : 'expense',
            amount: totalAmt,
            category: category || (isIncome ? 'Other Income' : 'Other'),
            date,
            notes: (notes || (isIncome ? `Received: ${item.label}` : `Payment towards: ${item.label}`)) + efNote,
            isRecurring: false,
            ...(!isIncome && projectId ? { projectId } : {}),
          })
        }

        await addUpcomingPayment(user.uid, {
          upcomingId: item.id,
          amount: totalAmt,
          date,
          notes,
          ...(linkedTransactionId ? { linkedTransactionId } : {}),
        })

        // Deduct from EF + log an ef_withdrawal transfer so it's visible in
        // transactions and offsets cashNet correctly
        if (efAmt > 0 && emergencyFund && user) {
          await Promise.all([
            setEmergencyFund(user.uid, {
              targetAmount: emergencyFund.targetAmount,
              currentBalance: Math.max(0, emergencyFund.currentBalance - efAmt),
              usedAmount: (emergencyFund.usedAmount ?? 0) + efAmt,
              lastUpdated: new Date().toISOString(),
            }),
            addTransaction(user.uid, {
              type: 'transfer',
              transferKind: 'savings_withdrawal',
              savingsVehicle: EMERGENCY_FUND_VEHICLE,
              amount: efAmt,
              category: 'Other',
              date,
              notes: `EF withdrawal for: ${item.label}`,
              isRecurring: false,
            }),
          ])
        }
      }

      await refresh()
      toast.success(isEditing ? 'Updated' : isIncome ? 'Receipt logged' : 'Payment logged')
      onClose()
    } catch (err) {
      console.error(err)
      toast.error('Something went wrong')
    } finally {
      setSaving(false)
    }
  }

  if (!item) return null

  const pct = item.amount > 0 ? Math.min(100, (alreadyPaid / item.amount) * 100) : 0

  return (
    <Transition appear show={open} as={Fragment}>
      <Dialog as="div" style={{ position: 'relative', zIndex: 60 }} onClose={onClose}>
        <Transition.Child
          as={Fragment}
          enter="ease-out-strong duration-200" enterFrom="opacity-0" enterTo="opacity-100"
          leave="ease-out-strong duration-150" leaveFrom="opacity-100" leaveTo="opacity-0"
        >
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)' }} />
        </Transition.Child>

        <div style={{ position: 'fixed', inset: 0, overflowY: 'auto', overscrollBehavior: 'contain' }}>
          <div style={{ display: 'flex', minHeight: '100%', alignItems: 'flex-end', justifyContent: 'center', padding: 16 }}
               className="sm:items-center">
            <Transition.Child
              as={Fragment}
              enter="ease-out-strong duration-200" enterFrom="opacity-0 translate-y-4" enterTo="opacity-100 translate-y-0"
              leave="ease-out-strong duration-150" leaveFrom="opacity-100 translate-y-0" leaveTo="opacity-0 translate-y-4"
            >
              <Dialog.Panel style={{
                width: '100%', maxWidth: 420,
                background: 'var(--surface)', border: '1px solid var(--border)',
                borderRadius: 'var(--radius-xl)', boxShadow: 'var(--shadow-lg)', overflow: 'hidden',
              }}>
                {/* Header */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
                  <div>
                    <Dialog.Title style={{ fontSize: 15, fontWeight: 600, color: 'var(--text)', margin: 0 }}>
                      {isEditing ? (isIncome ? 'Edit receipt' : 'Edit payment') : isIncome ? 'Log receipt' : 'Log payment'}
                    </Dialog.Title>
                    <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>{item.label}</p>
                  </div>
                  <button onClick={onClose} style={{ padding: 6, borderRadius: 8, color: 'var(--text-3)', background: 'none', border: 'none', cursor: 'pointer' }}>
                    <X size={16} />
                  </button>
                </div>

                {/* Progress summary */}
                <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <span style={{ color: 'var(--text-3)' }}>
                      Paid <span style={{ color: 'var(--good-ink)', fontWeight: 600 }}>{formatCurrencyFull(alreadyPaid)}</span>
                    </span>
                    <span style={{ color: 'var(--text-3)' }}>
                      Remaining <span style={{ color: 'var(--text)', fontWeight: 600 }}>{formatCurrencyFull(remaining)}</span>
                    </span>
                  </div>
                  {/* Progress bar */}
                  <div style={{ height: 6, background: 'var(--surface-2)', borderRadius: 999, overflow: 'hidden' }}>
                    <div style={{
                      height: '100%', borderRadius: 999,
                      width: `${pct}%`,
                      background: pct >= 100 ? 'var(--good)' : 'var(--brand)',
                      transition: 'width .3s ease',
                    }} />
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-3)', textAlign: 'right' }}>
                    {Math.round(pct)}% of {formatCurrencyFull(item.amount)}
                  </div>
                </div>

                <form onSubmit={handleSubmit} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>

                  <div>
                    <label className="label">{isIncome ? 'Amount received (₹)' : 'Amount paid (₹)'}</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      className="input input-lg"
                      style={{ fontSize: 18, fontWeight: 600 }}
                      placeholder="0"
                      value={amount}
                      onChange={e => setAmount(e.target.value)}
                      required
                      autoFocus
                    />
                    {remaining > 0 && Number(amount) > 0 && (
                      <p style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 4 }}>
                        After this: {formatCurrencyFull(Math.max(0, remaining - Number(amount)))} remaining
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="label">Date</label>
                    <input
                      type="date"
                      className="input"
                      value={date}
                      onChange={e => setDate(e.target.value)}
                      required
                    />
                  </div>

                  {/* Category — only shown when also logging as a transaction */}
                  {!isEditing && alsoLog && (
                    <div>
                      <label className="label">Category</label>
                      <CategoryPicker
                        value={category}
                        onChange={setCategory}
                        type={isIncome ? 'income' : 'expense'}
                      />
                    </div>
                  )}

                  {/* Project — only for expenses with projects available */}
                  {!isEditing && alsoLog && !isIncome && projects.length > 0 && (
                    <div>
                      <label className="label">Link to Project (optional)</label>
                      <select className="input" value={projectId} onChange={e => setProjectId(e.target.value)}>
                        <option value="">None</option>
                        {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="label">Notes (optional)</label>
                    <input maxLength={200}
                      type="text"
                      className="input"
                      placeholder="e.g. UPI transfer, cheque…"
                      value={notes}
                      onChange={e => setNotes(e.target.value)}
                    />
                  </div>

                  {/* Emergency Fund partial withdrawal */}
                  {canUseEF && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <label style={{
                        display: 'flex', alignItems: 'center', gap: 12,
                        padding: 12, borderRadius: 10, cursor: 'pointer',
                        background: useEF ? 'color-mix(in oklch, var(--warn) 10%, transparent)' : 'var(--surface-2)',
                        border: `1px solid ${useEF ? 'var(--warn)' : 'var(--border)'}`,
                        transition: 'background .15s, border-color .15s',
                      }}>
                        <input type="checkbox" checked={useEF} onChange={e => { setUseEF(e.target.checked); if (!e.target.checked) setEfAmount('') }} style={{ display: 'none' }} />
                        <div style={{
                          width: 36, height: 20, borderRadius: 999, flexShrink: 0,
                          background: useEF ? 'var(--warn)' : 'var(--border-strong)',
                          position: 'relative', transition: 'background .2s',
                        }}>
                          <div style={{
                            position: 'absolute', top: 2, left: useEF ? 18 : 2,
                            width: 16, height: 16, borderRadius: '50%',
                            background: '#fff', transition: 'left .2s',
                            boxShadow: '0 1px 3px rgba(0,0,0,.2)',
                          }} />
                        </div>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 500, color: useEF ? 'var(--warn-ink)' : 'var(--text)', display: 'flex', alignItems: 'center', gap: 6 }}>
                            <IconAlertOctagon size={14} /> Part of this came from Emergency Fund
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 1 }}>
                            Available: {formatCurrencyFull(efBalance)}
                          </div>
                        </div>
                      </label>

                      {useEF && (
                        <div>
                          <label className="label">Amount from Emergency Fund (₹)</label>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0.01"
                            max={Math.min(Number(amount) || 0, efBalance)}
                            step="0.01"
                            className="input"
                            style={{ fontSize: 16, fontWeight: 600 }}
                            placeholder="e.g. 2000"
                            value={efAmount}
                            onChange={e => setEfAmount(e.target.value)}
                            autoFocus
                          />
                          {Number(efAmount) > 0 && (
                            <p style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 4 }}>
                              EF balance after: {formatCurrencyFull(Math.max(0, efBalance - Number(efAmount)))}
                            </p>
                          )}
                          {Number(efAmount) > efBalance && (
                            <p style={{ fontSize: 11.5, color: 'var(--bad-ink)', marginTop: 4 }}>
                              Exceeds EF balance of {formatCurrencyFull(efBalance)}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Also log as transaction toggle — new payments only */}
                  {!isEditing && <label style={{
                    display: 'flex', alignItems: 'center', gap: 12,
                    padding: 12, borderRadius: 10, cursor: 'pointer',
                    background: alsoLog ? 'var(--brand-soft)' : 'var(--surface-2)',
                    border: `1px solid ${alsoLog ? 'var(--brand)' : 'var(--border)'}`,
                    transition: 'background .15s, border-color .15s',
                  }}>
                    <input type="checkbox" checked={alsoLog} onChange={e => setAlsoLog(e.target.checked)} style={{ display: 'none' }} />
                    <div style={{
                      width: 36, height: 20, borderRadius: 999, flexShrink: 0,
                      background: alsoLog ? 'var(--brand)' : 'var(--border-strong)',
                      position: 'relative', transition: 'background .2s',
                    }}>
                      <div style={{
                        position: 'absolute', top: 2, left: alsoLog ? 18 : 2,
                        width: 16, height: 16, borderRadius: '50%',
                        background: '#fff', transition: 'left .2s',
                        boxShadow: '0 1px 3px rgba(0,0,0,.2)',
                      }} />
                    </div>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 500, color: alsoLog ? 'var(--brand-ink)' : 'var(--text)', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <IndianRupee size={12} /> {isIncome ? 'Also log as income transaction' : 'Also log as expense transaction'}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 1 }}>{isIncome ? 'Adds to your monthly income' : 'Adds to your monthly spending'}</div>
                    </div>
                  </label>}

                  <button
                    type="submit"
                    disabled={saving || !amount || Number(amount) <= 0}
                    className="btn-primary"
                    style={{ width: '100%', justifyContent: 'center', padding: '12px', fontSize: 14, opacity: saving ? 0.6 : 1 }}
                  >
                    {saving ? 'Saving…' : isEditing ? 'Save changes' : isIncome ? 'Log receipt' : 'Log payment'}
                  </button>
                </form>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  )
}
