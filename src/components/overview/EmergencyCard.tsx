'use client'

import { forwardRef, useImperativeHandle, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ShieldCheck } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { buildMonthlySummary, getLast6Months, EMERGENCY_FUND_VEHICLE } from '@/lib/utils'
import AddTransactionModal from '@/components/transactions/AddTransactionModal'
import EmergencyFundForm from '@/components/ui/EmergencyFundForm'
import { Amt, inr, useMask } from './ui'
import Cat from '@/components/ui/Cat'

export interface EmergencyHandle { setup: () => void }

const EmergencyCard = forwardRef<EmergencyHandle>(function EmergencyCard(_, ref) {
  const fund = useAppStore(s => s.emergencyFund)
  const transactions = useAppStore(s => s.transactions)
  const settings = useAppStore(s => s.settings)
  const borrowings = useAppStore(s => s.borrowings)
  const month = useAppStore(s => s.selectedMonth)
  const router = useRouter()
  const { M } = useMask()
  const [topUp, setTopUp] = useState(false)
  const [editing, setEditing] = useState(false)

  function startEdit() { setEditing(true) }
  useImperativeHandle(ref, () => ({ setup: startEdit }))

  // Runway: months of average spending (last 3 cycles) the balance covers
  const avgSpend = useMemo(() => {
    const months = getLast6Months()
    const idx = months.indexOf(month)
    const spend = months.slice(Math.max(0, idx - 3), idx).map(m => buildMonthlySummary(transactions, m, settings, borrowings).totalExpenses).filter(v => v > 0)
    return spend.length ? spend.reduce((a, b) => a + b, 0) / spend.length : 0
  }, [transactions, settings, borrowings, month])
  const runway = fund && avgSpend > 0 ? fund.currentBalance / avgSpend : null

  const header = (sub: string, edit: boolean) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ width: 36, height: 36, borderRadius: 12, background: 'var(--info-soft)', color: 'var(--info)', display: 'grid', placeItems: 'center', flex: 'none' }}>
        <ShieldCheck size={17} strokeWidth={2.2} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14.5, fontWeight: 800 }}>Emergency fund</div>
        <div style={{ fontSize: 12, color: 'var(--ink2)' }}>{sub}</div>
      </div>
      {edit && (
        <button onClick={e => { e.stopPropagation(); startEdit() }} className="ov-btn" style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink2)', padding: '6px 8px', background: 'none' }}>Edit</button>
      )}
    </div>
  )

  if (editing) {
    return (
      <div className="ov-card" style={{ gap: 14 }}>
        {header(fund ? 'Edit goal' : 'Set up your safety net', false)}
        {/* The same form as the Net Worth card */}
        <EmergencyFundForm fund={fund ?? null} avgSpend={avgSpend} onDone={() => setEditing(false)} />
      </div>
    )
  }

  if (!fund) {
    return (
      <div className="ov-card" style={{ gap: 12 }}>
        {header('No target set', false)}
        <Cat mood="saving" size={96} />
        <div style={{ fontSize: 13, color: 'var(--ink2)', lineHeight: 1.45 }}>Aim for 6 months of expenses. Growwly tracks your runway and warns you when you draw on it.</div>
        <button onClick={startEdit} className="ov-btn" style={{ alignSelf: 'flex-start', fontSize: 13, fontWeight: 800, padding: '9px 14px', borderRadius: 999, background: 'var(--ink)', color: 'var(--bg)' }}>Set a target</button>
      </div>
    )
  }

  const hasTarget = fund.targetAmount > 0
  const efPct = hasTarget ? Math.max(0, Math.min(100, Math.round((fund.currentBalance / fund.targetAmount) * 100))) : 0
  const color = efPct >= 75 ? 'var(--good)' : efPct >= 40 ? 'var(--warn)' : 'var(--bad)'
  const runwayText = runway === null ? '' : ` · ${runway < 10 ? runway.toFixed(1) : Math.round(runway)} mo runway`

  return (
    <>
      <div className="ov-card" onClick={() => router.push('/networth#emergency-fund')} role="link" style={{ gap: 12, cursor: 'pointer' }}>
        {header(hasTarget ? `Target ${M(inr(fund.targetAmount))}${runwayText}` : `No target set${runwayText}`, true)}
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <Amt value={fund.currentBalance} countUp className="ov-mono" style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.03em', whiteSpace: 'nowrap' }} />
          <button onClick={e => { e.stopPropagation(); setTopUp(true) }} className="ov-btn" style={{ fontSize: 12.5, fontWeight: 800, padding: '7px 12px', borderRadius: 999, background: 'var(--brand-soft)', color: 'var(--brand-ink)' }}>+ Top up</button>
        </div>
        {hasTarget && (
          <div style={{ height: 8, borderRadius: 8, background: 'var(--surface2)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${efPct}%`, background: color, borderRadius: 8, transition: 'width 600ms var(--ease-out)' }} />
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, color: 'var(--ink2)', flexWrap: 'wrap' }}>
          {hasTarget && <span><b style={{ color }}>{efPct}%</b> of target</span>}
          {fund.usedAmount > 0 && <span>Used this year: <Amt value={fund.usedAmount} /></span>}
        </div>
      </div>
      <AddTransactionModal open={topUp} onClose={() => setTopUp(false)} initialTab="savings" initialSavingsVehicle={EMERGENCY_FUND_VEHICLE} />
    </>
  )
})

export default EmergencyCard
