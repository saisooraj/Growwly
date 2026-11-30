'use client'

export const dynamic = 'force-dynamic'

import { useEffect, useMemo } from 'react'
import AppShell from '@/components/layout/AppShell'
import BudgetPlanner from '@/components/planning/BudgetPlanner'
import PlanHero from '@/components/planning/PlanHero'
import PlanningHeader from '@/components/planning/PlanningHeader'
import SpendingRuleCard from '@/components/planning/SpendingRuleCard'
import { useAppStore } from '@/store/appStore'
import { usePrivacy } from '@/store/privacyStore'
import { buildBudgetPlan } from '@/lib/budgetPlan'
import { formatCycleRange } from '@/lib/cycle'

export default function PlanningPage() {
  const { transactions, budgets, settings, selectedMonth, borrowings } = useAppStore()
  // The app-wide "Hide amounts" switch: hidden each time the app opens
  const masked = usePrivacy(s => s.masked)
  const hydratePrivacy = usePrivacy(s => s.hydrate)
  useEffect(() => { hydratePrivacy() }, [hydratePrivacy])

  const plan = useMemo(
    () => buildBudgetPlan(transactions, budgets, settings, selectedMonth, borrowings),
    [transactions, budgets, settings, selectedMonth, borrowings]
  )

  const { cycle } = plan
  const range = formatCycleRange(cycle.start, cycle.end)
  const cycleLabel = cycle.phase === 'live' ? `Day ${cycle.elapsed} of ${cycle.days} · ${range}`
    : cycle.phase === 'past' ? `Cycle ended · ${range}`
    : `Upcoming cycle · ${range}`

  return (
    <AppShell title="Planning">
      <div className="anim-page" style={{ maxWidth: 1120, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <PlanningHeader active="plan" sub={cycleLabel} />
        <div className="pl" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <PlanHero plan={plan} masked={masked} />
          <SpendingRuleCard plan={plan} masked={masked} />
          <BudgetPlanner plan={plan} masked={masked} />
        </div>
      </div>
    </AppShell>
  )
}
