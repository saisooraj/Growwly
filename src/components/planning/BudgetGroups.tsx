'use client'

// Budgets: one card per bucket with a bar for the bucket, compact rows that open the edit sheet, and
// chips for categories with no budget yet. On phones the buckets collapse into an accordion.

import { useEffect, useState } from 'react'
import { CategoryIcon, SavingsIcon } from '@/lib/categoryIcons'
import type { Bucket, BudgetPlan, PlanGroup, PlanRow } from '@/lib/budgetPlan'
import { BUCKET_META, money } from './bucketMeta'
import { CARD, MONO, rowName, rowShow } from './planUi'

function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 759px)')
    const on = () => setNarrow(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return narrow
}

export function RowIcon({ row, size, color = 'currentColor' }: { row: PlanRow; size: number; color?: string }) {
  return row.isVehicle
    ? <SavingsIcon vehicle={row.name} size={size} color={color} />
    : <CategoryIcon category={row.name} size={size} color={color} />
}

const CHIPS: Partial<Record<ReturnType<typeof rowShow>, [string, string, string]>> = {
  over: ['Over', 'var(--bad-soft)', 'var(--bad-ink)'],
  fast: ['Moving fast', 'var(--warn-soft)', 'var(--warn-ink)'],
  done: ['Fully used', 'var(--surface-2)', 'var(--text-2)'],
  met: ['Plan met', 'var(--good-soft)', 'var(--good-ink)'],
}

export default function BudgetGroups({ plan, masked, onEdit }: { plan: BudgetPlan; masked: boolean; onEdit: (r: PlanRow) => void }) {
  const narrow = useNarrow()
  const [open, setOpen] = useState<Bucket | null>('needs')
  const live = plan.cycle.phase === 'live'

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, padding: '8px 4px 0' }}>
        <div style={{ fontSize: 19, fontWeight: 800, letterSpacing: '-0.02em' }}>Budgets</div>
        <div style={{ fontSize: 12.5, color: 'var(--text-3)' }}>Tap any budget to change it</div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 16, alignItems: 'start' }}>
        {plan.groups.map(g => (
          <GroupCard key={g.bucket} group={g} plan={plan} masked={masked} onEdit={onEdit}
            accordion={narrow} expanded={!narrow || open === g.bucket}
            onToggle={() => setOpen(o => o === g.bucket ? null : g.bucket)} />
        ))}
      </div>

      {live && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-3)', padding: '0 4px' }}>
          <span style={{ width: 2, height: 12, borderRadius: 1, background: 'var(--text-3)', flexShrink: 0 }} />
          <span>The grey tick on each bar is where you should be today. Bars past it are moving faster than the month.</span>
        </div>
      )}
    </>
  )
}

function GroupCard({ group: g, plan, masked, onEdit, accordion, expanded, onToggle }: {
  group: PlanGroup; plan: BudgetPlan; masked: boolean; onEdit: (r: PlanRow) => void
  accordion: boolean; expanded: boolean; onToggle: () => void
}) {
  const m = (n: number) => money(n, masked)
  const [showAll, setShowAll] = useState(false)
  const meta = BUCKET_META[g.bucket]
  const isSavings = g.bucket === 'savings'
  const { cycle } = plan

  const set = g.rows.filter(r => r.planned > 0)
  const unsetVisible = g.rows.filter(r => r.planned <= 0)
  // Categories with no activity stay behind "more" unless nothing else is listed
  const revealHidden = showAll || unsetVisible.length === 0
  const unset = [...unsetVisible, ...(revealHidden ? g.hidden : [])]
  const moreCount = revealHidden ? 0 : g.hidden.length

  const gp = g.planned
  const gs = set.reduce((s, r) => s + r.actual, 0)
  const unbudgeted = unsetVisible.reduce((s, r) => s + r.actual, 0)
  const verb = isSavings ? 'saved' : 'spent'
  const none = isSavings ? 'plan' : 'budget'
  const summary = (gp > 0
    ? `${m(gs)} ${verb} of ${m(gp)}` + (unbudgeted > 0 ? ` · +${m(unbudgeted)} no ${none}` : '')
    : unbudgeted > 0 ? `${m(unbudgeted)} ${verb} · no ${none}` : `No ${none}s yet`)
    + (g.paidBack > 0 ? ` · +${m(g.paidBack)} paid back` : '')

  const shows = set.map(r => rowShow(r, cycle))
  const over = shows.filter(s => s === 'over').length
  const fast = shows.filter(s => s === 'fast').length
  const flag = over ? [`${over} over`, 'var(--bad-soft)', 'var(--bad-ink)'] : fast ? [`${fast} fast`, 'var(--warn-soft)', 'var(--warn-ink)'] : null

  return (
    <section style={{ ...CARD, overflow: 'hidden' }}>
      <div
        onClick={accordion ? onToggle : undefined}
        role={accordion ? 'button' : undefined} aria-expanded={accordion ? expanded : undefined} tabIndex={accordion ? 0 : undefined}
        onKeyDown={accordion ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle() } } : undefined}
        style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 18px', cursor: accordion ? 'pointer' : 'default' }}
      >
        <span style={{ width: 10, height: 10, borderRadius: 3, background: meta.color, flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: '-0.01em' }}>{meta.label}</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-3)' }}>{summary}</div>
        </div>
        {flag && (
          <span style={{ fontSize: 11.5, fontWeight: 700, padding: '3px 9px', borderRadius: 999, background: flag[1], color: flag[2], whiteSpace: 'nowrap' }}>{flag[0]}</span>
        )}
        {accordion && (
          <span className="ms" style={{ fontSize: 22, color: 'var(--text-3)', transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }}>expand_more</span>
        )}
      </div>
      <div style={{ height: 6, margin: '0 18px 14px', borderRadius: 3, background: 'var(--surface-3)', overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${gp > 0 ? Math.min(100, (gs / gp) * 100) : 0}%`, background: meta.color, borderRadius: 3, transition: 'width .5s cubic-bezier(.22,1,.36,1)' }} />
      </div>

      {expanded && (
        <div>
          {set.map((r, i) => <BudgetRow key={r.key} row={r} show={shows[i]} plan={plan} masked={masked} onEdit={onEdit} />)}

          {(unset.length > 0 || moreCount > 0) && (
            <div style={{ borderTop: '1px dashed var(--border-strong)', padding: '12px 18px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-3)' }}>No {none} yet</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {unset.map(r => {
                  const hint = r.actual > 0 ? ` · ${m(r.actual)} ${verb}` : r.avg3 > 0 ? ` · avg ${m(r.avg3)}` : ''
                  return (
                    <button key={r.key} onClick={() => onEdit(r)} style={chip}>
                      <span className="ms" style={{ fontSize: 16, color: 'var(--text-3)' }}>add</span>
                      {rowName(r)}
                      {hint && <span style={{ color: 'var(--text-3)', fontWeight: 500 }}>{hint}</span>}
                    </button>
                  )
                })}
                {moreCount > 0 && (
                  <button onClick={() => setShowAll(true)} style={{ ...chip, background: 'transparent', color: 'var(--text-2)' }}>
                    {moreCount} more
                    <span className="ms" style={{ fontSize: 16, color: 'var(--text-3)' }}>expand_more</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

const chip: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, height: 32, padding: '0 12px', borderRadius: 10,
  border: '1px solid var(--border)', background: 'var(--surface-2)', color: 'var(--text)',
  fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap',
}

function BudgetRow({ row: r, show, plan, masked, onEdit }: {
  row: PlanRow; show: ReturnType<typeof rowShow>; plan: BudgetPlan; masked: boolean; onEdit: (r: PlanRow) => void
}) {
  const m = (n: number) => money(n, masked)
  const isSavings = r.bucket === 'savings'
  const rem = r.planned - r.actual
  const chipDef = CHIPS[show]
  const barColor = show === 'over' ? 'var(--bad)' : show === 'fast' ? 'var(--warn)' : BUCKET_META[r.bucket].color
  const showPace = !isSavings && plan.cycle.phase === 'live'
  const main = show === 'met' ? m(r.actual) : m(Math.abs(rem))
  const sub = show === 'over' ? `over ${m(r.planned)}` : show === 'met' ? 'saved' : isSavings ? `to go of ${m(r.planned)}` : `left of ${m(r.planned)}`

  return (
    <div
      className="pl-row" role="button" tabIndex={0} onClick={() => onEdit(r)}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onEdit(r) } }}
      style={{ display: 'grid', gridTemplateColumns: '36px minmax(0,1fr) auto', gap: 12, alignItems: 'center', padding: '12px 18px', borderTop: '1px solid var(--surface-2)', cursor: 'pointer' }}
    >
      <span style={{ width: 36, height: 36, borderRadius: 11, background: 'var(--surface-2)', color: 'var(--text-2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <RowIcon row={r} size={19} />
      </span>
      <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 7 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <span style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{rowName(r)}</span>
          {chipDef && (
            <span style={{ fontSize: 10.5, fontWeight: 700, padding: '1px 7px', borderRadius: 999, background: chipDef[1], color: chipDef[2], whiteSpace: 'nowrap', flexShrink: 0 }}>{chipDef[0]}</span>
          )}
          {r.paidBack > 0 && (
            <span title="Repays an earlier withdrawal, so it doesn’t count toward this plan"
              style={{ fontSize: 10.5, fontWeight: 700, padding: '1px 7px', borderRadius: 999, background: 'var(--good-soft)', color: 'var(--good-ink)', whiteSpace: 'nowrap', flexShrink: 0 }}>
              +{m(r.paidBack)} paid back
            </span>
          )}
        </div>
        <div style={{ position: 'relative', height: 6, borderRadius: 3, background: 'var(--surface-3)' }}>
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.min(100, (r.actual / r.planned) * 100)}%`, borderRadius: 3, background: barColor, transition: 'width .5s cubic-bezier(.22,1,.36,1)' }} />
          {showPace && (
            <div style={{ position: 'absolute', top: -3, bottom: -3, left: `${plan.cycle.pace * 100}%`, width: 2, marginLeft: -1, borderRadius: 1, background: 'var(--text-3)' }} />
          )}
        </div>
      </div>
      <div style={{ textAlign: 'right', whiteSpace: 'nowrap', minWidth: 84 }}>
        <div style={{ fontFamily: MONO, fontSize: 14, fontWeight: 600, letterSpacing: '-0.01em', color: show === 'over' ? 'var(--bad-ink)' : 'var(--text)' }}>{main}</div>
        <div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>{sub}</div>
      </div>
    </div>
  )
}
