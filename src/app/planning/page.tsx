'use client'

export const dynamic = 'force-dynamic'

import { useEffect, useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import toast from 'react-hot-toast'
import AppShell from '@/components/layout/AppShell'
import PlanningHeader from '@/components/planning/PlanningHeader'
import PlanHero from '@/components/planning/PlanHero'
import IncomeSplitCard from '@/components/planning/IncomeSplitCard'
import NeedsAttention from '@/components/planning/NeedsAttention'
import BudgetGroups from '@/components/planning/BudgetGroups'
import BudgetEditSheet from '@/components/planning/BudgetEditSheet'
import PlanSettingsSheet from '@/components/planning/PlanSettingsSheet'
import { useAppStore } from '@/store/appStore'
import { usePrivacy } from '@/store/privacyStore'
import { useAuth } from '@/context/AuthContext'
import { useRefreshData } from '@/hooks/useData'
import { setBudgetsBatch, type BudgetEntry } from '@/lib/firestore'
import { buildBudgetPlan, type PlanRow } from '@/lib/budgetPlan'
import { formatCycleRange } from '@/lib/cycle'
import { NoCarryNote } from '@/components/layout/MonthPicker'

function toEntry(r: PlanRow, planned: number): BudgetEntry {
  return { category: r.name, planned, ...(r.kind === 'savings' ? { kind: 'savings' as const } : {}) }
}

export default function PlanningPage() {
  const { transactions, budgets, settings, selectedMonth, borrowings } = useAppStore()
  const { user } = useAuth()
  const refresh = useRefreshData()
  // The app-wide "Hide amounts" switch: hidden each time the app opens
  const masked = usePrivacy(s => s.masked)
  const hydratePrivacy = usePrivacy(s => s.hydrate)
  useEffect(() => { hydratePrivacy() }, [hydratePrivacy])

  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  const plan = useMemo(
    () => buildBudgetPlan(transactions, budgets, settings, selectedMonth, borrowings),
    [transactions, budgets, settings, selectedMonth, borrowings]
  )

  const { cycle, suggestions } = plan
  const range = formatCycleRange(cycle.start, cycle.end)
  const cycleLabel = cycle.phase === 'live' ? `Day ${cycle.elapsed} of ${cycle.days} · ${range}`
    : cycle.phase === 'past' ? `Cycle ended · ${range}`
    : `Upcoming cycle · ${range}`
  const monthLabel = format(parseISO(`${selectedMonth}-01`), 'MMMM')
  const prevLabel = format(parseISO(`${suggestions.prevMonth}-01`), 'MMMM')

  const editingRow = editingKey ? plan.groups.flatMap(g => [...g.rows, ...g.hidden]).find(r => r.key === editingKey) : undefined

  async function fillMany(entries: BudgetEntry[], label: string) {
    if (!user || saving || entries.length === 0) return
    setSaving(true)
    try {
      await setBudgetsBatch(user.uid, selectedMonth, entries)
      await refresh()
      toast.success(label)
    } catch {
      toast.error('Failed to save')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppShell title="Planning">
      <div className="anim-page" style={{ maxWidth: 1120, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <PlanningHeader active="plan" sub={cycleLabel} />
        <NoCarryNote />
        <div className="pl" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'stretch' }}>
            <PlanHero plan={plan} masked={masked} monthLabel={monthLabel} />
            <IncomeSplitCard
              plan={plan} masked={masked} saving={saving}
              onOpenSettings={() => setSettingsOpen(true)}
              onCopyPrevious={() => fillMany(suggestions.prevRows.map(p => toEntry(p.row, p.planned)), `Copied ${prevLabel}’s plan`)}
              onFillAverages={() => fillMany(
                suggestions.avgRows.map(r => toEntry(r, r.avg3)),
                `Filled ${suggestions.avgRows.length} budget${suggestions.avgRows.length === 1 ? '' : 's'} from your 3-month average`,
              )}
            />
          </div>
          <NeedsAttention plan={plan} masked={masked} onAdjust={r => setEditingKey(r.key)} />
          <BudgetGroups plan={plan} masked={masked} onEdit={r => setEditingKey(r.key)} />
        </div>
      </div>

      {editingRow && (
        <BudgetEditSheet row={editingRow} plan={plan} month={selectedMonth} masked={masked} onClose={() => setEditingKey(null)} />
      )}
      {settingsOpen && <PlanSettingsSheet plan={plan} masked={masked} onClose={() => setSettingsOpen(false)} />}
    </AppShell>
  )
}
