'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { getMonthLabel } from '@/lib/utils'
import { getCycleRange, formatCycleRange } from '@/lib/cycle'
import { useMonthNav } from '@/hooks/useMonthNav'
import { MonthButton } from './MonthPicker'

/** ‹ Nov 2026 › — steps the app-wide selected month; tapping its name lists every month.
 *  Shows the salary-cycle dates when one is set.
 *  Used by the shared header (Overview) and the Planning header. */
export default function MonthSwitcher() {
  const { selected: selectedMonth, canPrev, canNext, prev, next } = useMonthNav()
  const settings = useAppStore(s => s.settings)
  const hasCycle = !!settings?.salaryCycleRule && settings.salaryCycleRule !== 'none'
  const range = hasCycle ? getCycleRange(selectedMonth, settings) : null

  const arrow = (on: boolean): React.CSSProperties => ({
    border: 'none', background: 'transparent', cursor: on ? 'pointer' : 'default', padding: '8px 9px',
    display: 'flex', alignItems: 'center', color: 'var(--text-3)', opacity: on ? 1 : 0.3,
  })

  return (
    <div style={{
      display: 'flex', alignItems: 'center',
      border: '1px solid var(--border)', borderRadius: 13,
      background: 'var(--surface)', boxShadow: 'var(--elev)',
      overflow: 'hidden', flexShrink: 0,
    }}>
      <button onClick={prev} disabled={!canPrev} aria-label="Previous month" style={arrow(canPrev)}>
        <ChevronLeft size={15} strokeWidth={2.5} />
      </button>
      <MonthButton style={{ padding: '4px 8px', minWidth: 84, textAlign: 'center' }}>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)', lineHeight: 1.3, fontFamily: "var(--font-mono)" }}>
          {getMonthLabel(selectedMonth)}
        </div>
        {range && (
          <div style={{ fontSize: 10, color: 'var(--text-4)', lineHeight: 1.2, marginTop: 1 }}>
            {formatCycleRange(range.start, range.end)}
          </div>
        )}
      </MonthButton>
      <button onClick={next} disabled={!canNext} aria-label="Next month" style={arrow(canNext)}>
        <ChevronRight size={15} strokeWidth={2.5} />
      </button>
    </div>
  )
}
