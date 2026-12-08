'use client'

// "Where your income goes": how this cycle's money splits across Needs / Wants / Savings against the
// user's rule, in plain words. Each bucket takes the larger of its plans and what was spent, so
// overspending eats into the free money instead of hiding behind the plan. Money with no job yet gets
// a nudge with one-tap fills. The tune button opens the rule and category-bucket settings.

import { format, parseISO } from 'date-fns'
import { groupAllocation, type BudgetPlan } from '@/lib/budgetPlan'
import { BUCKET_META, money } from './bucketMeta'
import { CARD, MONO, plural } from './planUi'

export const INCOME_WORD: Record<BudgetPlan['income']['source'], string> = {
  actual: 'income',
  target: 'income target',
  last: 'last cycle’s income',
  none: 'income',
}

const GAP = 3

interface Props {
  plan: BudgetPlan
  masked: boolean
  saving: boolean
  onFillAverages: () => void
  onCopyPrevious: () => void
  onOpenSettings: () => void
}

export default function IncomeSplitCard({ plan, masked, saving, onFillAverages, onCopyPrevious, onOpenSettings }: Props) {
  const m = (n: number) => money(n, masked)
  const { rule, cycle, funds, suggestions } = plan
  const past = cycle.phase === 'past'
  const toPlan = funds.total
  const onlyIncome = toPlan === funds.income

  const allocs = plan.groups.map(g => ({ g, a: groupAllocation(g, cycle.phase) }))
  const committed = allocs.reduce((s, x) => s + x.a.committed, 0)
  const scale = Math.max(toPlan, committed, 1)
  const free = toPlan - committed
  // Within 1% of the total counts as fully planned, so a few rupees don't raise a nudge
  const tolerance = Math.max(500, toPlan * 0.01)
  const short = free <= -tolerance
  const surplus = free >= tolerance

  const sub = `${m(toPlan)} ${onlyIncome ? INCOME_WORD[plan.income.source] : 'to plan'} · your ${rule.needs} / ${rule.wants} / ${rule.savings} rule`

  // Bar: one piece per bucket, then the money with no job (striped)
  const segs = [
    ...allocs.map(({ g, a }) => ({ key: g.bucket, w: a.committed / scale, bg: BUCKET_META[g.bucket].color })),
    { key: 'free', w: Math.max(0, free) / scale, bg: 'repeating-linear-gradient(135deg, var(--border-strong) 0 3px, var(--surface-2) 3px 6px)' },
  ].filter(s => s.w > 0)
  const at = (pct: number) => (pct / 100) * toPlan / scale * 100
  const ticks = [
    { label: `${rule.needs}%`, pos: at(rule.needs) },
    { label: `${rule.needs + rule.wants}%`, pos: at(rule.needs + rule.wants) },
  ].filter(t => t.pos > 2 && t.pos < 98)
  const fullPos = toPlan / scale * 100

  const rows = allocs.map(({ g, a }) => {
    const meta = BUCKET_META[g.bucket]
    const isSavings = g.bucket === 'savings'
    const p = toPlan > 0 ? (a.committed / toPlan) * 100 : 0
    const t = rule[g.bucket]
    const d = Math.round(Math.abs(p - t))
    const pts = `${d} pt${d === 1 ? '' : 's'}`
    const verb = past ? (isSavings ? 'saved' : 'spent') : a.over + a.unbudgeted > 0 ? 'planned or spent' : 'planned'
    let note = `${m(a.committed)} ${verb}`
    let noteColor = 'var(--text-3)'
    if (isSavings) {
      if (p < t - 0.5) { note += ` · ${pts} short`; noteColor = 'var(--warn-ink)' }
      else if (p > t + 0.5) { note += ` · ${pts} ahead`; noteColor = 'var(--good-ink)' }
      else { note += ' · on target'; noteColor = 'var(--good-ink)' }
    } else if (p > t + 0.5) {
      note += ` · ${pts} over`; noteColor = 'var(--bad-ink)'
    }
    return { key: g.bucket, label: meta.label, color: meta.color, pct: `${Math.round(p)}%`, target: `${t}%`, note, noteColor }
  })

  // ── Nudge ──
  const prevLabel = format(parseISO(`${suggestions.prevMonth}-01`), 'MMMM')
  const canFill = !past
  const showCopy = canFill && suggestions.prevRows.length > 0
  const showFill = canFill && suggestions.avgRows.length > 0
  const word = onlyIncome ? 'your income' : 'your money this cycle'

  let nudge: { tone: 'warn' | 'bad' | 'good'; text: React.ReactNode; actions: boolean } | null = null
  if (toPlan > 0 && short) {
    const gap = -free
    const cuttable = allocs.filter(x => x.g.bucket !== 'savings' && x.a.remaining > 0).sort((x, y) => y.a.remaining - x.a.remaining)
    const pick = cuttable.find(x => x.g.bucket === 'wants' && x.a.remaining >= gap) ?? cuttable[0]
    const amt = <strong style={{ fontWeight: 700 }}>{m(gap)}</strong>
    nudge = {
      tone: 'bad', actions: false,
      text: past ? <>You spent {amt} more than you had this cycle.</>
        : !pick ? <>You’ve already spent {amt} more than you have this cycle.</>
        : pick.a.remaining >= gap ? <>You’ve planned {amt} more than you have. Trim {BUCKET_META[pick.g.bucket].label} to balance this cycle.</>
        : <>You’ve planned {amt} more than you have. Trim your plans, starting with {BUCKET_META[pick.g.bucket].label}, to balance this cycle.</>,
    }
  } else if (toPlan > 0 && surplus) {
    const amt = <strong style={{ fontWeight: 700 }}>{m(free)}</strong>
    nudge = past
      ? { tone: 'good', actions: false, text: <>{amt} was left over when the cycle ended.</> }
      : { tone: 'warn', actions: true, text: <>{amt} of {word} has no job yet. Give it one so nothing leaks away.</> }
  }

  const toneBg = { warn: 'var(--warn-soft)', bad: 'var(--bad-soft)', good: 'var(--good-soft)' }
  const toneInk = { warn: 'var(--warn-ink)', bad: 'var(--bad-ink)', good: 'var(--good-ink)' }
  const button = (primary: boolean): React.CSSProperties => ({
    alignSelf: 'flex-start', borderRadius: 12, padding: '9px 14px', fontFamily: 'inherit', fontSize: 13, fontWeight: 600,
    cursor: saving ? 'default' : 'pointer', opacity: saving ? 0.6 : 1,
    border: primary ? 'none' : '1px solid var(--border)',
    background: primary ? 'var(--text)' : 'var(--surface)', color: primary ? 'var(--bg)' : 'var(--text)',
  })

  return (
    <section style={{ ...CARD, flex: '1 1 320px', padding: 22, display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: '-0.01em' }}>Where your income goes</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-3)', marginTop: 2 }}>{sub}</div>
        </div>
        <button onClick={onOpenSettings} aria-label="Edit your rule and category buckets" title="Rule and categories"
          style={{ width: 34, height: 34, flex: 'none', borderRadius: '50%', border: 'none', background: 'var(--surface-2)', color: 'var(--text-2)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, marginTop: -4, marginRight: -6 }}>
          <span className="ms" style={{ fontSize: 18 }}>tune</span>
        </button>
      </div>

      {toPlan <= 0 ? (
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-2)', lineHeight: 1.5 }}>
          No money to plan for this cycle yet. Log your salary, or set a monthly income target in Settings, to see how your plan splits against your rule.
        </p>
      ) : (
        <>
          <div style={{ position: 'relative', paddingTop: 18 }}>
            {ticks.map(t => (
              <span key={t.label} style={{ position: 'absolute', top: 0, left: `${t.pos}%`, transform: 'translateX(-50%)', fontSize: 10.5, fontWeight: 700, color: 'var(--text-3)' }}>{t.label}</span>
            ))}
            <div style={{ position: 'relative', display: 'flex', gap: GAP, height: 16 }}>
              {segs.map(s => (
                <div key={s.key} style={{ flex: `0 0 calc(${s.w * 100}% - ${GAP}px)`, background: s.bg, borderRadius: 4, transition: 'flex-basis .6s cubic-bezier(.22,1,.36,1)' }} />
              ))}
              {/* Planned past what there is */}
              {short && (
                <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${fullPos}%`, right: 0, borderRadius: '0 4px 4px 0', pointerEvents: 'none',
                  background: 'repeating-linear-gradient(135deg, color-mix(in oklch, var(--bad) 70%, transparent) 0 3px, transparent 3px 6px)' }} />
              )}
              {ticks.map(t => (
                <div key={t.label} style={{ position: 'absolute', left: `${t.pos}%`, top: -4, bottom: -4, width: 2, marginLeft: -1, background: 'var(--text)', borderRadius: 1, boxShadow: '0 0 0 2px var(--surface)' }} />
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {rows.map(b => (
              <div key={b.key} style={{ display: 'grid', gridTemplateColumns: '10px minmax(0,1fr) auto', alignItems: 'center', gap: 10, padding: '9px 0', borderTop: '1px solid var(--surface-2)' }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: b.color }} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{b.label}</div>
                  <div style={{ fontSize: 12, color: b.noteColor }}>{b.note}</div>
                </div>
                <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  <span style={{ fontFamily: MONO, fontSize: 17, fontWeight: 600, letterSpacing: '-0.02em' }}>{b.pct}</span>
                  <span style={{ fontSize: 12, color: 'var(--text-3)' }}> / {b.target}</span>
                </div>
              </div>
            ))}
          </div>

          {nudge && (
            <div style={{ marginTop: 'auto', borderRadius: 16, background: toneBg[nudge.tone], padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 13.5, color: toneInk[nudge.tone], lineHeight: 1.4 }}>{nudge.text}</div>
              {nudge.actions && (showCopy || showFill) && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {showCopy && (
                    <button disabled={saving} onClick={onCopyPrevious} style={button(true)}>
                      Copy {prevLabel}’s plan · {m(suggestions.prevTotal)}
                    </button>
                  )}
                  {showFill && (
                    <button disabled={saving} onClick={onFillAverages} style={button(!showCopy)}>
                      Fill {plural(suggestions.avgRows.length, 'empty budget')} from averages · {m(suggestions.avgTotal)}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}
