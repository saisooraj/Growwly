'use client'

// "Needs attention": the budgets that are over or moving fast, each with Adjust to open its edit sheet.
// Mirrors the list on Overview.

import type { BudgetPlan, PlanRow } from '@/lib/budgetPlan'
import { money } from './bucketMeta'
import { CARD, planAlerts, plural, rowName } from './planUi'

export default function NeedsAttention({ plan, masked, onAdjust }: { plan: BudgetPlan; masked: boolean; onAdjust: (r: PlanRow) => void }) {
  const m = (n: number) => money(n, masked)
  const { cycle } = plan
  const { over, fast } = planAlerts(plan)
  const daysLeft = Math.max(1, cycle.daysLeft)

  const alerts = [...over, ...fast].slice(0, 3).map(r => {
    const isOver = r.actual > r.planned
    const rem = r.planned - r.actual
    return {
      row: r,
      icon: isOver ? 'warning' : 'speed',
      soft: isOver ? 'var(--bad-soft)' : 'var(--warn-soft)',
      ink: isOver ? 'var(--bad-ink)' : 'var(--warn-ink)',
      title: isOver ? `${rowName(r)} is ${m(-rem)} over` : `${rowName(r)} is moving fast`,
      sub: isOver
        ? (cycle.phase === 'past' ? `Went past its ${m(r.planned)} budget` : `Raise the budget, or ease off for ${plural(cycle.daysLeft, 'day')}`)
        : `${Math.round((r.actual / r.planned) * 100)}% used, ${Math.round(cycle.pace * 100)}% of the month gone · ${m(rem / daysLeft)}/day left`,
    }
  })

  if (alerts.length === 0) return null

  return (
    <section style={{ ...CARD, padding: '18px 22px 8px' }}>
      <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: '-0.01em', marginBottom: 4 }}>Needs attention</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))', columnGap: 28 }}>
        {alerts.map(a => (
          <div key={a.row.key} style={{ display: 'grid', gridTemplateColumns: '40px minmax(0,1fr) auto', gap: 12, alignItems: 'center', padding: '12px 0', borderTop: '1px solid var(--surface-2)' }}>
            <span style={{ width: 40, height: 40, borderRadius: 12, background: a.soft, color: a.ink, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span className="ms" style={{ fontSize: 20 }}>{a.icon}</span>
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14.5, fontWeight: 700, lineHeight: 1.3 }}>{a.title}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-3)', marginTop: 1 }}>{a.sub}</div>
            </div>
            <button onClick={() => onAdjust(a.row)}
              style={{ border: 'none', borderRadius: 999, padding: '8px 14px', background: a.soft, color: a.ink, fontFamily: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
              Adjust
            </button>
          </div>
        ))}
      </div>
    </section>
  )
}
