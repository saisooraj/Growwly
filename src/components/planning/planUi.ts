import type { CSSProperties } from 'react'
import type { BudgetPlan, PlanCycle, PlanRow } from '@/lib/budgetPlan'
import { getCategoryDisplayName } from '@/lib/categoryIcons'

export const MONO = "'Geist Mono', ui-monospace, monospace"
export const SERIF = "'Instrument Serif', Georgia, serif"

/** Planning's white card: 24px corners and the soft page shadow (set on `.pl`) */
export const CARD: CSSProperties = {
  background: 'var(--surface)', borderRadius: 24, boxShadow: 'var(--elev)', boxSizing: 'border-box', minWidth: 0,
}

export function rowName(r: PlanRow): string {
  return r.isVehicle && r.kind === 'savings' ? r.name : getCategoryDisplayName(r.name)
}

/** How a budget row reads on the page.
 *  Spending: over the plan, fully used, moving fast (ahead of the month's pace and on course to
 *  overrun it, so a bill paid early doesn't raise a flag), or fine. Savings: plan met or still to go. */
export type RowShow = 'unset' | 'ok' | 'fast' | 'done' | 'over' | 'met' | 'togo'

export function rowShow(r: PlanRow, cycle: PlanCycle): RowShow {
  if (r.planned <= 0) return 'unset'
  if (r.bucket === 'savings') return r.actual >= r.planned ? 'met' : 'togo'
  const used = r.actual / r.planned
  if (r.actual > r.planned) return 'over'
  if (used >= 0.99) return 'done'
  if (cycle.phase === 'live' && used > cycle.pace + 0.1 && r.forecast > r.planned) return 'fast'
  return 'ok'
}

/** Spending budgets that are over, then those moving fast */
export function planAlerts(plan: BudgetPlan): { over: PlanRow[]; fast: PlanRow[] } {
  const rows = plan.groups.filter(g => g.bucket !== 'savings').flatMap(g => g.rows).filter(r => r.planned > 0)
  return {
    over: rows.filter(r => rowShow(r, plan.cycle) === 'over'),
    fast: rows.filter(r => rowShow(r, plan.cycle) === 'fast'),
  }
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`
}
