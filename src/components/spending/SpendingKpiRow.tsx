'use client'

import { formatCurrencyFull } from '@/lib/utils'
import { getCategoryDisplayName } from '@/lib/categoryIcons'
import Cat from '@/components/ui/Cat'

const MASK = '₹ ••••'

interface Props {
  totalSpent: number
  avgPerDay: number
  momPct: number | null
  topCategory: string | null
  masked: boolean
  // Pace forecast — only meaningful (and only passed) when viewing the live, in-progress cycle.
  projectedTotal?: number | null
  plannedTotal?: number
}

export default function SpendingKpiRow({ totalSpent, avgPerDay, momPct, topCategory, masked, projectedTotal, plannedTotal }: Props) {
  const overBudget = projectedTotal != null && plannedTotal != null && plannedTotal > 0 && projectedTotal > plannedTotal

  const tiles = [
    { label: 'Total Spent', value: masked ? MASK : formatCurrencyFull(totalSpent), color: 'var(--text)' },
    { label: 'Avg / Day', value: masked ? MASK : formatCurrencyFull(Math.round(avgPerDay)), color: 'var(--text)' },
    {
      label: 'vs Last Month',
      value: momPct === null ? '—' : `${momPct >= 0 ? '+' : ''}${momPct}%`,
      color: momPct === null ? 'var(--text)' : momPct > 0 ? 'var(--warn-ink)' : momPct < 0 ? 'var(--good-ink)' : 'var(--text)',
    },
    {
      label: 'Top Category',
      value: topCategory ? getCategoryDisplayName(topCategory) : '—',
      color: 'var(--text)',
    },
    ...(projectedTotal != null ? [{
      // All spending at the current pace, budgeted or not (Plan's "Budget at month end" is budgeted categories against the plan)
      label: 'All spending by month end',
      value: masked ? MASK : formatCurrencyFull(Math.round(projectedTotal)),
      color: overBudget ? 'var(--bad-ink)' : 'var(--text)',
    }] : []),
  ]

  return (
    <div>
      <Cat mood={overBudget ? 'nervous' : momPct !== null && momPct > 0 ? 'alert' : 'relaxed'} size={84} style={{ margin: '-34px 10px -5px auto' }} />
      <div className="gw-stagger" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
        {tiles.map(t => (
          <div key={t.label} className="card-sm" style={{ padding: '12px 14px' }}>
            <p style={{ fontSize: 10.5, color: 'var(--text-3)', margin: '0 0 4px', textTransform: 'uppercase', letterSpacing: '.08em', fontWeight: 600 }}>
              {t.label}
            </p>
            <p className="display-num" style={{ fontSize: 'clamp(13px, 3.2vw, 18px)', color: t.color, fontWeight: 700, lineHeight: 1.2, margin: 0 }}>
              {t.value}
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}
