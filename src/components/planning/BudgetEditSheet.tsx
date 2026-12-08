'use client'

// Edit one budget (or savings plan): a big amount field, quick picks from last month / the 3-month
// average / spent so far, and a line on what the amount leaves for the rest of the cycle.

import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import Sheet from '@/components/ui/Sheet'
import { setBudget } from '@/lib/firestore'
import { useAuth } from '@/context/AuthContext'
import { useRefreshData } from '@/hooks/useData'
import type { BudgetPlan, PlanRow } from '@/lib/budgetPlan'
import { BUCKET_META, money } from './bucketMeta'
import { MONO, plural, rowName } from './planUi'
import { RowIcon } from './BudgetGroups'

export default function BudgetEditSheet({ row: r, plan, month, masked, onClose }: {
  row: PlanRow; plan: BudgetPlan; month: string; masked: boolean; onClose: () => void
}) {
  const { user } = useAuth()
  const refresh = useRefreshData()
  const m = (n: number) => money(n, masked)
  const [draft, setDraft] = useState(String(r.planned || r.avg3 || ''))
  const [saving, setSaving] = useState(false)
  // Focus the amount straight away with a mouse; on touch, wait for a tap so the keyboard doesn't cover the picks
  const [autoFocus, setAutoFocus] = useState(false)
  useEffect(() => { setAutoFocus(window.matchMedia('(hover: hover) and (pointer: fine)').matches) }, [])

  const { cycle } = plan
  const bucket = BUCKET_META[r.bucket]
  const isSavings = r.bucket === 'savings'
  const d = Number(draft) || 0
  const daysLeft = Math.max(1, cycle.daysLeft)
  const past = cycle.phase === 'past'

  let preview: string
  let previewColor = 'var(--text-2)'
  if (isSavings) {
    preview = d <= 0 ? 'No savings plan for this month.'
      : r.actual >= d ? 'Already met. Nice.'
      : past ? `Fell ${m(d - r.actual)} short of this.`
      : `${m(d - r.actual)} still to put away this month.`
  } else if (d <= 0) {
    preview = `No budget. Spending here still counts toward ${bucket.label}.`
  } else if (r.actual > d) {
    preview = `You’ve ${past ? '' : 'already '}spent ${m(r.actual - d)} more than this.`
    previewColor = 'var(--bad-ink)'
  } else if (past) {
    preview = `${m(d - r.actual)} of this went unspent.`
  } else if (cycle.phase === 'future') {
    preview = `Leaves ${m(d)} for the cycle · about ${m(d / Math.max(1, cycle.days))} a day.`
  } else {
    preview = `Leaves ${m(d - r.actual)} for the next ${plural(cycle.daysLeft, 'day')} · about ${m((d - r.actual) / daysLeft)} a day.`
  }

  const quick = ([['Last month', r.lastMonth], ['3-month avg', r.avg3], ['Spent so far', r.actual]] as const)
    .map(([label, v]) => [label, Math.round(v)] as const)
    .filter(([, v]) => v > 0)

  async function save(amount: number) {
    if (!user || saving) return
    setSaving(true)
    try {
      await setBudget(user.uid, month, r.name, amount, r.kind === 'savings' ? 'savings' : undefined)
      await refresh()
      toast.success(amount > 0 ? 'Budget saved' : 'Budget removed')
      onClose()
    } catch {
      toast.error('Failed to save')
      setSaving(false)
    }
  }

  return (
    <Sheet onClose={onClose} label={`${rowName(r)} budget`} maxWidth={440} followKeyboard background="var(--bg)">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ width: 44, height: 44, flex: 'none', borderRadius: 14, background: bucket.soft, color: bucket.ink, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <RowIcon row={r} size={22} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-.02em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{rowName(r)}</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-3)' }}>{bucket.label} · {m(r.actual)} {isSavings ? 'saved' : 'spent'} {past ? 'this cycle' : 'so far'}</div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close"
          style={{ width: 34, height: 34, flex: 'none', borderRadius: '50%', border: 'none', background: 'var(--surface-2)', color: 'var(--text-2)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
          <span className="ms" style={{ fontSize: 18 }}>close</span>
        </button>
      </div>

      <div style={{ background: 'var(--surface)', borderRadius: 20, padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12, boxShadow: '0 1px 2px rgba(28,27,24,0.05), 0 12px 32px -14px rgba(28,27,24,0.14)' }}>
        <label htmlFor="pl-budget-amount" style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--text-2)' }}>
          {isSavings ? 'How much to save this month?' : 'Monthly budget'}
        </label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, borderBottom: '2px solid var(--brand)', paddingBottom: 6 }}>
          <span style={{ fontFamily: MONO, fontSize: 30, fontWeight: 500, color: 'var(--text-3)' }}>₹</span>
          <input
            id="pl-budget-amount" key={String(autoFocus)} autoFocus={autoFocus}
            inputMode="numeric" value={draft} placeholder="0"
            onChange={e => setDraft(e.target.value.replace(/[^\d]/g, ''))}
            onKeyDown={e => { if (e.key === 'Enter') save(d) }}
            style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', fontFamily: MONO, fontSize: 34, fontWeight: 600, letterSpacing: '-0.03em', color: 'var(--text)', padding: 0 }}
          />
        </div>
        {quick.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {quick.map(([label, v]) => {
              const on = d === v
              return (
                <button key={label} type="button" onClick={() => setDraft(String(v))}
                  style={{ height: 32, padding: '0 12px', borderRadius: 10, border: `1px solid ${on ? bucket.color : 'var(--border)'}`, background: on ? bucket.soft : 'var(--surface)', color: 'var(--text)', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
                  {label} <span style={{ color: 'var(--text-3)', fontWeight: 500 }}>{m(v)}</span>
                </button>
              )
            })}
          </div>
        )}
        <div style={{ fontSize: 13, color: previewColor, lineHeight: 1.4 }}>{preview}</div>
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        {r.planned > 0 && (
          <button type="button" disabled={saving} onClick={() => save(0)}
            style={{ height: 48, padding: '0 18px', borderRadius: 14, border: 'none', background: 'var(--bad-soft)', color: 'var(--bad-ink)', fontFamily: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
            Remove
          </button>
        )}
        <button type="button" disabled={saving} onClick={() => save(d)}
          style={{ flex: 1, height: 48, borderRadius: 14, border: 'none', background: 'var(--text)', color: 'var(--bg)', fontFamily: 'inherit', fontSize: 15, fontWeight: 700, cursor: 'pointer', opacity: saving ? 0.7 : 1 }}>
          {saving ? 'Saving…' : isSavings ? 'Save plan' : 'Save budget'}
        </button>
      </div>
    </Sheet>
  )
}
