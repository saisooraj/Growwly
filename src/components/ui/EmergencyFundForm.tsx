'use client'

// The one Emergency Fund form, used by the Overview card and the Net Worth card.
// Rules: the target can always change; the balance is entered when the fund is first set up.
// After that it moves through Top up and withdrawal transactions. If it has gone wrong (say a top-up
// logged twice), Correct balance sets it to the right figure, after a confirm showing old and new.

import { useState, type CSSProperties } from 'react'
import toast from 'react-hot-toast'
import { useAuth } from '@/context/AuthContext'
import { useRefreshData } from '@/hooks/useData'
import { setEmergencyFund } from '@/lib/firestore'
import { formatCurrencyFull } from '@/lib/utils'
import type { EmergencyFund } from '@/types'
import { EF_NOT_READY, emergencyFundReady } from '@/store/liveDataStore'

const label: CSSProperties = { fontSize: 12, fontWeight: 600, color: 'var(--text-2)' }
const input: CSSProperties = {
  height: 44, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)',
  padding: '0 12px', fontSize: 16, fontFamily: 'inherit', outline: 'none', width: '100%', boxSizing: 'border-box',
}
const hint: CSSProperties = { fontSize: 12, color: 'var(--text-3)', lineHeight: 1.4 }
const box: CSSProperties = { borderRadius: 14, background: 'var(--surface-2)', padding: '10px 14px' }
const btn = (primary: boolean, enabled = true): CSSProperties => ({
  height: 40, padding: '0 18px', borderRadius: 999, border: primary ? 'none' : '1px solid var(--border)', fontFamily: 'inherit',
  background: primary ? 'var(--brand)' : 'var(--surface)', color: primary ? '#fff' : 'var(--text)',
  fontSize: 13.5, fontWeight: 700, cursor: enabled ? 'pointer' : 'not-allowed', opacity: enabled ? 1 : 0.45,
})
const row: CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', fontSize: 13 }
const linkBtn: CSSProperties = {
  background: 'none', border: 'none', padding: '2px 0', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700,
  color: 'var(--brand-ink, var(--brand))', cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0,
}
const mono: CSSProperties = { fontFamily: "var(--font-mono)", fontWeight: 600 }

export default function EmergencyFundForm({ fund, avgSpend = 0, onDone }: {
  fund: EmergencyFund | null
  /** Average monthly spending, for the "covers N months" hint */
  avgSpend?: number
  onDone: () => void
}) {
  const { user } = useAuth()
  const refresh = useRefreshData()
  const isSetup = !fund
  const [balance, setBalance] = useState('')
  const [target, setTarget] = useState(fund?.targetAmount ? String(fund.targetAmount) : '')
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)
  // Correcting the balance of a fund that's already set up
  const [fixing, setFixing] = useState(false)
  const [fixed, setFixed] = useState('')
  const targetNum = Number(target) || 0
  const fixedNum = Number(fixed)
  const fixValid = fixed.trim() !== '' && Number.isFinite(fixedNum) && fixedNum >= 0
  const balanceChanges = !!fund && fixing && fixValid && fixedNum !== fund.currentBalance
  // A fund saved without a target can still have its balance corrected
  const canSave = (targetNum > 0 || balanceChanges) && (!fixing || fixValid)
  const suggestion = avgSpend > 0 ? Math.round(avgSpend * 6) : 0

  async function save() {
    if (!user || saving) return
    if (!emergencyFundReady()) { toast.error(EF_NOT_READY); return }
    setSaving(true)
    try {
      await setEmergencyFund(user.uid, {
        currentBalance: fund ? (balanceChanges ? fixedNum : fund.currentBalance) : (Number(balance) || 0),
        targetAmount: targetNum || fund?.targetAmount || 0,
        usedAmount: fund?.usedAmount ?? 0,   // derived from withdrawal transactions, never edited here
        lastUpdated: new Date().toISOString(),
      })
      await refresh()
      toast.success(isSetup ? 'Emergency fund set up' : balanceChanges ? 'Balance corrected' : 'Goal updated')
      onDone()
    } catch {
      toast.error('Failed to save')
    } finally {
      setSaving(false)
    }
  }

  if (confirming) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ ...box, padding: '2px 14px' }}>
          {isSetup && (
            <div style={{ ...row, borderBottom: '1px solid var(--border)' }}>
              <span style={{ color: 'var(--text-2)' }}>Starting balance</span><span style={mono}>{formatCurrencyFull(Number(balance) || 0)}</span>
            </div>
          )}
          {balanceChanges && fund && (
            <div style={{ ...row, borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--text-2)' }}>Balance</span>
              <span style={{ ...mono, display: 'flex', gap: 6, alignItems: 'baseline', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <span style={{ color: 'var(--text-3)', textDecoration: 'line-through', fontWeight: 500 }}>{formatCurrencyFull(fund.currentBalance)}</span>
                <span aria-hidden style={{ color: 'var(--text-3)' }}>→</span>
                <span>{formatCurrencyFull(fixedNum)}</span>
              </span>
            </div>
          )}
          <div style={row}>
            <span style={{ color: 'var(--text-2)' }}>Target</span><span style={mono}>{formatCurrencyFull(targetNum)}</span>
          </div>
        </div>
        {!isSetup && (
          <div style={hint}>
            {balanceChanges
              ? 'The balance is set to this figure. Your transactions stay as they are, and from here Top ups and withdrawals move it as usual.'
              : 'Only the target is changing. The balance moves with Top up and withdrawal transactions.'}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={save} disabled={saving} style={btn(true, !saving)}>{saving ? 'Saving…' : 'Confirm'}</button>
          <button type="button" onClick={() => setConfirming(false)} disabled={saving} style={btn(false)}>Back</button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={e => { e.preventDefault(); if (canSave) setConfirming(true) }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {isSetup ? (
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={label}>Starting balance (₹)</span>
          <input style={input} type="number" inputMode="decimal" min="0" value={balance} onChange={e => setBalance(e.target.value)} placeholder="0" autoFocus />
          <span style={hint}>What your emergency fund holds today, before you start tracking top-ups.</span>
        </label>
      ) : fixing ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
            <label htmlFor="ef-fix-balance" style={label}>Correct balance (₹)</label>
            <button type="button" onClick={() => { setFixing(false); setFixed('') }} style={linkBtn}>Keep {formatCurrencyFull(fund.currentBalance)}</button>
          </div>
          <input id="ef-fix-balance" style={input} type="number" inputMode="decimal" min="0" value={fixed} onChange={e => setFixed(e.target.value)} placeholder="0" autoFocus />
          <span style={hint}>What the fund actually holds right now. Use this to fix a mistake, like a top-up logged twice. Your transactions aren’t changed.</span>
        </div>
      ) : (
        <div style={box}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, color: 'var(--text-2)' }}>Current balance</div>
              <div style={{ ...mono, fontSize: 15, overflowWrap: 'anywhere' }}>{formatCurrencyFull(fund.currentBalance)}</div>
            </div>
            <button type="button" onClick={() => { setFixing(true); setFixed(String(fund.currentBalance)) }} style={linkBtn}>Correct balance</button>
          </div>
          <div style={{ ...hint, marginTop: 4 }}>Changes through Top up and withdrawal transactions.</div>
        </div>
      )}
      <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={label}>Target (₹)</span>
        <input style={input} type="number" inputMode="decimal" min="0" value={target} onChange={e => setTarget(e.target.value)}
          placeholder={suggestion > 0 ? `${suggestion} (6 months of spending)` : '6 months of expenses'} autoFocus={!isSetup} />
        {avgSpend > 0 && targetNum > 0 && (
          <span style={hint}>{formatCurrencyFull(targetNum)} covers {(targetNum / avgSpend).toFixed(1)} months of your average spending.</span>
        )}
      </label>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="submit" disabled={!canSave} style={btn(true, canSave)}>Save</button>
        <button type="button" onClick={onDone} style={btn(false)}>Cancel</button>
      </div>
    </form>
  )
}
