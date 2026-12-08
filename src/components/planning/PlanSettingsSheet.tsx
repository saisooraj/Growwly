'use client'

// The rule behind "Where your income goes": where this cycle's money comes from, the Needs / Wants /
// Savings target split, and which bucket each category counts toward.

import { useState } from 'react'
import toast from 'react-hot-toast'
import Sheet from '@/components/ui/Sheet'
import { CloseBtn } from '@/components/networth/nwUi'
import { setUserSettings } from '@/lib/firestore'
import { useAuth } from '@/context/AuthContext'
import { useAppStore } from '@/store/appStore'
import { useRefreshData } from '@/hooks/useData'
import { EXPENSE_CATEGORIES } from '@/lib/utils'
import { CategoryIcon, getCategoryDisplayName } from '@/lib/categoryIcons'
import { BUCKETS, DEFAULT_NEEDS, DEFAULT_SAVINGS, type Bucket, type BudgetPlan } from '@/lib/budgetPlan'
import { BUCKET_META, money } from './bucketMeta'
import { INCOME_WORD } from './IncomeSplitCard'

const section: React.CSSProperties = {
  background: 'var(--surface)', borderRadius: 20, padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12,
  boxShadow: '0 1px 2px rgba(28,27,24,0.05), 0 12px 32px -14px rgba(28,27,24,0.14)',
}
const eyebrow: React.CSSProperties = { fontSize: 11, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--text-2)' }
const line: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13.5 }

export default function PlanSettingsSheet({ plan, masked, onClose }: { plan: BudgetPlan; masked: boolean; onClose: () => void }) {
  const { user } = useAuth()
  const { settings } = useAppStore()
  const refresh = useRefreshData()
  const m = (n: number) => money(n, masked)

  const needsCats = settings?.categoryBuckets?.needs ?? DEFAULT_NEEDS
  const savingsCats = settings?.categoryBuckets?.savings ?? DEFAULT_SAVINGS
  const [rule, setRule] = useState(plan.rule)
  const [buckets, setBuckets] = useState({ needs: new Set(needsCats), savings: new Set(savingsCats) })
  const [saving, setSaving] = useState(false)

  const total = rule.needs + rule.wants + rule.savings
  const valid = total === 100
  const customCats = settings?.customCategories ?? []
  const allCats = [
    ...EXPENSE_CATEGORIES.filter(c => c !== 'Other'),
    ...customCats.filter(c => !EXPENSE_CATEGORIES.includes(c)),
  ]

  const bucketOf = (cat: string): Bucket => buckets.needs.has(cat) ? 'needs' : buckets.savings.has(cat) ? 'savings' : 'wants'
  function assign(cat: string, b: Bucket) {
    setBuckets(prev => {
      const needs = new Set(prev.needs), savings = new Set(prev.savings)
      needs.delete(cat); savings.delete(cat)
      if (b === 'needs') needs.add(cat)
      if (b === 'savings') savings.add(cat)
      return { needs, savings }
    })
  }

  const ruleChanged = BUCKETS.some(b => rule[b] !== plan.rule[b])
  const sameSet = (a: Set<string>, b: string[]) => a.size === new Set(b).size && b.every(x => a.has(x))
  const bucketsChanged = !sameSet(buckets.needs, needsCats) || !sameSet(buckets.savings, savingsCats)

  async function save() {
    if (!user || !valid || saving) return
    if (!ruleChanged && !bucketsChanged) { onClose(); return }
    setSaving(true)
    try {
      await setUserSettings(user.uid, {
        ...(ruleChanged ? { spendingRule: rule } : {}),
        ...(bucketsChanged ? { categoryBuckets: { needs: Array.from(buckets.needs), savings: Array.from(buckets.savings) } } : {}),
      })
      await refresh()
      toast.success('Plan settings saved')
      onClose()
    } catch {
      toast.error('Failed to save')
      setSaving(false)
    }
  }

  const f = plan.funds
  const fundRows = [
    { label: INCOME_WORD[plan.income.source].replace(/^./, c => c.toUpperCase()), amount: f.income, sign: '' },
    { label: 'Carried forward', amount: f.carryForward, sign: '+ ' },
    { label: 'Repaid to you', amount: f.repaidToYou, sign: '+ ' },
    { label: 'Borrowed', amount: f.borrowed, sign: '+ ' },
    { label: 'Lent out', amount: f.lentOut, sign: '− ' },
    { label: 'Repaid by you', amount: f.repaidByYou, sign: '− ' },
  ].filter((r, i) => i === 0 || r.amount > 0)

  return (
    <Sheet onClose={onClose} label="Your rule and categories" maxWidth={480} followKeyboard background="var(--bg)">
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-.02em' }}>Your rule</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-3)' }}>How your money should split, and what counts as what</div>
        </div>
        <CloseBtn onClick={onClose} />
      </div>

      <div style={section}>
        <div style={eyebrow}>Money to plan</div>
        {fundRows.map(r => (
          <div key={r.label} style={line}>
            <span style={{ color: 'var(--text-2)' }}>{r.label}</span>
            <span style={{ fontWeight: 600 }}>{r.sign}{m(r.amount)}</span>
          </div>
        ))}
        <div style={{ ...line, borderTop: '1px solid var(--surface-2)', paddingTop: 10 }}>
          <span style={{ fontWeight: 700 }}>Available</span>
          <span style={{ fontWeight: 700 }}>{m(f.total)}</span>
        </div>
      </div>

      <div style={section}>
        <div style={eyebrow}>Target split</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
          {BUCKETS.map(b => (
            <label key={b} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--text-2)' }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: BUCKET_META[b].color }} />{BUCKET_META[b].label} %
              </span>
              <input type="number" inputMode="numeric" min={0} max={100} value={rule[b]}
                onChange={e => setRule(r => ({ ...r, [b]: Number(e.target.value.replace(/[^\d]/g, '')) || 0 }))}
                className="input" style={{ textAlign: 'center', fontWeight: 600, fontSize: 16 }} />
            </label>
          ))}
        </div>
        <div style={{ fontSize: 12.5, fontWeight: 600, color: valid ? 'var(--good-ink)' : 'var(--bad-ink)' }}>
          {valid ? 'Adds up to 100%' : `Adds up to ${total}% · ${total < 100 ? `${100 - total} to go` : `${total - 100} too many`}`}
        </div>
      </div>

      <div style={section}>
        <div style={eyebrow}>Category buckets</div>
        <div style={{ fontSize: 12.5, color: 'var(--text-3)', marginTop: -6 }}>Savings vehicles (SIP, Emergency Fund…) always count as Savings.</div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {allCats.map(cat => {
            const cur = bucketOf(cat)
            return (
              <div key={cat} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderTop: '1px solid var(--surface-2)' }}>
                <span style={{ color: 'var(--text-3)', display: 'flex', flex: 'none' }}><CategoryIcon category={cat} size={16} /></span>
                <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{getCategoryDisplayName(cat)}</span>
                <div role="radiogroup" aria-label={`${getCategoryDisplayName(cat)} bucket`} style={{ display: 'flex', padding: 2, borderRadius: 9, background: 'var(--surface-3)', gap: 2, flex: 'none' }}>
                  {BUCKETS.map(b => {
                    const on = cur === b
                    return (
                      <button key={b} type="button" role="radio" aria-checked={on} onClick={() => assign(cat, b)}
                        style={{ height: 26, padding: '0 9px', borderRadius: 7, border: 'none', fontFamily: 'inherit', fontSize: 11.5, fontWeight: on ? 700 : 500, cursor: 'pointer',
                          background: on ? BUCKET_META[b].soft : 'transparent', color: on ? BUCKET_META[b].ink : 'var(--text-3)' }}>
                        {BUCKET_META[b].label}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <button type="button" disabled={!valid || saving} onClick={save}
        style={{ height: 48, borderRadius: 14, border: 'none', background: valid ? 'var(--text)' : 'var(--surface-3)', color: valid ? 'var(--bg)' : 'var(--text-3)', fontFamily: 'inherit', fontSize: 15, fontWeight: 700, cursor: valid ? 'pointer' : 'not-allowed', flex: 'none' }}>
        {saving ? 'Saving…' : 'Save'}
      </button>
    </Sheet>
  )
}
