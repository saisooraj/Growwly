import { useMemo } from 'react'
import { useAppStore } from '@/store/appStore'
import { buildBudgetPlan } from '@/lib/budgetPlan'
import { getCycleMonth } from '@/lib/utils'
import { buildCtx, nextPayday, today } from '@/lib/ahead'

/** Everything Ahead's screens read: items with their money context, this month's Planning (for
 *  category budgets, counted exactly as the Planning page counts them, whatever month the header
 *  shows) and payday. */
export function useAhead() {
  const tasks = useAppStore(s => s.tasks)
  const transactions = useAppStore(s => s.transactions)
  const settings = useAppStore(s => s.settings)
  const budgets = useAppStore(s => s.budgets)
  const projects = useAppStore(s => s.projects)
  const borrowings = useAppStore(s => s.borrowings)

  const budgetPlan = useMemo(
    () => buildBudgetPlan(transactions, budgets, settings, getCycleMonth(settings), borrowings),
    [transactions, budgets, settings, borrowings],
  )
  const ctx = useMemo(() => buildCtx(tasks ?? [], transactions, projects, budgetPlan), [tasks, transactions, projects, budgetPlan])
  const payday = useMemo(() => nextPayday(settings), [settings])

  return { ctx, payday, today: today() }
}
