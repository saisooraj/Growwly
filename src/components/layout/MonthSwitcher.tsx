'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { getLast6Months, getMonthLabel } from '@/lib/utils'
import { getCycleRange, formatCycleRange } from '@/lib/cycle'

/** ‹ Nov 2026 › — steps the app-wide selected month; shows the salary-cycle dates when one is set.
 *  Used by the shared header (Overview) and the Planning header. */
export default function MonthSwitcher() {
  const selectedMonth = useAppStore(s => s.selectedMonth)
  const setSelectedMonth = useAppStore(s => s.setSelectedMonth)
  const settings = useAppStore(s => s.settings)
  const months = getLast6Months()
  const i = months.indexOf(selectedMonth)
  const canPrev = i > 0
  const canNext = i < months.length - 1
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
      <button onClick={() => canPrev && setSelectedMonth(months[i - 1])} disabled={!canPrev} aria-label="Previous month" style={arrow(canPrev)}>
        <ChevronLeft size={15} strokeWidth={2.5} />
      </button>
      <div style={{ padding: '0 8px', minWidth: 84, textAlign: 'center' }}>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)', lineHeight: 1.3, fontFamily: "'Geist Mono', monospace" }}>
          {getMonthLabel(selectedMonth)}
        </div>
        {range && (
          <div style={{ fontSize: 10, color: 'var(--text-4)', lineHeight: 1.2, marginTop: 1 }}>
            {formatCycleRange(range.start, range.end)}
          </div>
        )}
      </div>
      <button onClick={() => canNext && setSelectedMonth(months[i + 1])} disabled={!canNext} aria-label="Next month" style={arrow(canNext)}>
        <ChevronRight size={15} strokeWidth={2.5} />
      </button>
    </div>
  )
}
