'use client'

import { useMemo, useState, type CSSProperties } from 'react'
import toast from 'react-hot-toast'
import { useAuth } from '@/context/AuthContext'
import { useAppStore } from '@/store/appStore'
import { useRefreshData } from '@/hooks/useData'
import { setUserSettings, setTransactionsCategory } from '@/lib/firestore'
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '@/lib/utils'
import { CategoryIcon, getCategoryDisplayName } from '@/lib/categoryIcons'
import { MAX_RULES, normaliseMatch, pastMatches, pastMoveIds, rulesOf, upsertRule, type RuleType } from '@/lib/categoryRules'
import type { CategoryRule } from '@/types'
import { Sym, MONO, card, CardHead, hint, btnIcon, btnPrimary, btnOutline, Segmented, Note, useSavedFlash } from './ui'
import { CatOr } from '@/components/ui/Cat'

const selectStyle: CSSProperties = {
  height: 40, padding: '0 10px', borderRadius: 12, background: 'var(--sf)', color: 'var(--ink)', fontSize: 14,
  boxSizing: 'border-box', minWidth: 0, maxWidth: '100%',
}

/** "Notes containing swiggy are always Food & Dining": list, add, change, delete, and apply to the past */
export default function CategoryRulesCard() {
  const { user } = useAuth()
  const refresh = useRefreshData()
  const settings = useAppStore(s => s.settings)
  const transactions = useAppStore(s => s.transactions)
  const rules = rulesOf(settings)
  const customs = settings?.customCategories ?? []

  const [words, setWords] = useState('')
  const [type, setType] = useState<RuleType>('expense')
  const [category, setCategory] = useState('')
  const [moving, setMoving] = useState<string | null>(null)   // rule id whose "move past" confirm is open
  const [busy, setBusy] = useState(false)
  const [saved, flash] = useSavedFlash()

  const catsFor = (t: RuleType) => {
    const base = t === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
    return [...base, ...customs.filter(c => !base.includes(c))]
  }

  // Past transactions each rule would move, worked out once per change of data
  const past = useMemo(() => {
    const out: Record<string, ReturnType<typeof pastMatches>> = {}
    for (const r of rules) out[r.id] = pastMatches(transactions, r)
    return out
  }, [rules, transactions])

  async function save(next: CategoryRule[]) {
    if (!user) return false
    setBusy(true)
    try { await setUserSettings(user.uid, { categoryRules: next }); await refresh(); flash('rules'); return true }
    catch { toast.error('Failed to save'); return false }
    finally { setBusy(false) }
  }

  async function add() {
    const match = normaliseMatch(words)
    if (!match || !category) return
    if (await save(upsertRule(rules, { match, category, type }))) { setWords(''); setCategory('') }
  }

  async function move(rule: CategoryRule) {
    const moved = past[rule.id] ?? []
    if (!moved.length) return
    setBusy(true)
    try {
      await setTransactionsCategory(pastMoveIds(transactions, moved), rule.category)
      await refresh()
      setMoving(null)
      toast.success(`Moved ${moved.length} to ${getCategoryDisplayName(rule.category)}`)
    } catch {
      toast.error('Could not move them')
    } finally {
      setBusy(false)
    }
  }

  const canAdd = !!normaliseMatch(words) && !!category && !busy && rules.length < MAX_RULES
  const sorted = [...rules].sort((a, b) => a.match.localeCompare(b.match))

  return (
    <div style={card}>
      <CardHead title="Category rules" saved={saved === 'rules'} pad="22px 24px 12px" right={<span style={hint}>A word in the note picks the category</span>} />

      {sorted.map(r => {
        const n = past[r.id]?.length ?? 0
        const open = moving === r.id
        const noun = r.type === 'income' ? (n === 1 ? 'income entry' : 'income entries') : (n === 1 ? 'expense' : 'expenses')
        return (
          <div key={r.id} style={{ borderTop: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 24px', flexWrap: 'wrap' }}>
              <div style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--acc-soft)', color: 'var(--acc-txt)', display: 'grid', placeItems: 'center', flex: 'none' }}>
                <CategoryIcon category={r.category} size={20} />
              </div>
              <div style={{ flex: '1 1 160px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
                  <span style={{ fontSize: 15, fontWeight: 500, overflowWrap: 'anywhere' }}>&ldquo;{r.match}&rdquo;</span>
                  <Sym name="arrow_forward" size={16} style={{ color: 'var(--mut)' }} />
                  <select
                    className="set-field" value={r.category} disabled={busy}
                    aria-label={`Category for notes with “${r.match}”`}
                    onChange={e => save(upsertRule(rules, { match: r.match, category: e.target.value, type: r.type }))}
                    style={{ ...selectStyle, height: 32, fontSize: 13.5, borderRadius: 10 }}
                  >
                    {catsFor(r.type).map(c => <option key={c} value={c}>{getCategoryDisplayName(c)}</option>)}
                  </select>
                  {r.type === 'income' && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', height: 22, padding: '0 9px', borderRadius: 999, background: 'var(--sf2)', color: 'var(--mut)', fontSize: 11.5, fontWeight: 500 }}>income</span>
                  )}
                </div>
                {n > 0 && !open && (
                  <button onClick={() => setMoving(r.id)} style={{ alignSelf: 'flex-start', border: 0, padding: 0, background: 'transparent', color: 'var(--acc-txt)', fontSize: 13, fontWeight: 500, cursor: 'pointer', textAlign: 'left' }}>
                    {n} older {noun} in other categories · Move
                  </button>
                )}
              </div>
              <button onClick={() => save(rules.filter(x => x.id !== r.id))} disabled={busy} aria-label={`Delete the rule for “${r.match}”`} style={btnIcon()}>
                <Sym name="delete" size={18} />
              </button>
            </div>

            {open && (
              <div style={{ margin: '0 24px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <Note tone="info" icon="info">
                  Move {n} {noun} to {getCategoryDisplayName(r.category)}? Amounts don&apos;t change, only the category
                  {(past[r.id] ?? []).length > 0 && (
                    <span style={{ display: 'block', marginTop: 4, fontFamily: MONO, fontSize: 12, opacity: 0.85, overflowWrap: 'anywhere' }}>
                      {(past[r.id] ?? []).slice(0, 3).map(t => `${t.notes} · ${getCategoryDisplayName(t.category)}`).join('  ·  ')}
                      {n > 3 ? `  +${n - 3} more` : ''}
                    </span>
                  )}
                </Note>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button onClick={() => setMoving(null)} style={btnOutline(36)}>Cancel</button>
                  <button onClick={() => move(r)} disabled={busy} style={btnPrimary(!busy, 36)}>Move {n}</button>
                </div>
              </div>
            )}
          </div>
        )
      })}

      {rules.length === 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 8, padding: '28px 24px', borderTop: '1px solid var(--line)' }}>
          <CatOr mood="writing" size={104}><div style={{ width: 48, height: 48, borderRadius: 16, background: 'var(--sf2)', border: '1px dashed var(--line2)', display: 'grid', placeItems: 'center', color: 'var(--mut)' }}>
            <Sym name="rule" size={24} />
          </div></CatOr>
          <div style={{ fontSize: 15, fontWeight: 500 }}>No rules yet</div>
          <div style={{ fontSize: 13.5, lineHeight: 1.5, color: 'var(--mut)', maxWidth: 320 }}>
            Add one below, or fix a category while adding or editing a transaction and tick &ldquo;Always put … in …&rdquo;.
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '14px 24px', borderTop: '1px solid var(--line)', background: 'var(--sf2)' }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            className="set-field" value={words} maxLength={40} placeholder="Word in the note, e.g. swiggy" aria-label="Word or phrase to look for"
            onChange={e => setWords(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add() }}
            style={{ flex: '1 1 180px', minWidth: 0, height: 40, padding: '0 12px', borderRadius: 12, background: 'var(--sf)', color: 'var(--ink)', fontSize: 16, boxSizing: 'border-box' }}
          />
          <Segmented<RuleType>
            label="Rule applies to" value={type}
            onPick={t => { setType(t); if (category && !catsFor(t).includes(category)) setCategory('') }}
            options={[{ id: 'expense', label: 'Expense' }, { id: 'income', label: 'Income' }]}
          />
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select className="set-field" value={category} onChange={e => setCategory(e.target.value)} aria-label="Category" style={{ ...selectStyle, flex: 1, fontSize: 16, color: category ? 'var(--ink)' : 'var(--mut)' }}>
            <option value="" disabled>Category…</option>
            {catsFor(type).map(c => <option key={c} value={c}>{getCategoryDisplayName(c)}</option>)}
          </select>
          <button onClick={add} disabled={!canAdd} style={{ ...btnPrimary(canAdd, 40), gap: 6 }}><Sym name="add" size={18} />Add</button>
        </div>
      </div>
    </div>
  )
}
