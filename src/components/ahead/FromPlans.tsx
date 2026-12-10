'use client'

import Link from 'next/link'
import { useMemo } from 'react'
import { useAppStore } from '@/store/appStore'
import { buildCtx, datedPlans, daysBetween, today } from '@/lib/ahead'
import { formatCurrencyFullOrMask } from '@/lib/maskedMoney'
import { format, parseISO } from 'date-fns'

/** Upcoming's "From Plans" card: bookings still to pay and money expected in, kept in Planning →
 *  Plans but shown here so everything that's due is in one place. Each row opens its plan.
 *  `show` follows Upcoming's All / Bills / Income filter. */
export default function FromPlans({ show = 'all' }: { show?: 'all' | 'out' | 'in' }) {
  const tasks = useAppStore(s => s.tasks)
  const transactions = useAppStore(s => s.transactions)
  const rows = useMemo(() => datedPlans(buildCtx(tasks ?? [], transactions)), [tasks, transactions])
    .filter(r => show === 'all' || r.dir === show)
  if (rows.length === 0) return null
  const on = today()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 4px', flexWrap: 'wrap', rowGap: 4 }}>
        <span style={{ width: 8, height: 8, borderRadius: 99, background: 'var(--info-ink)' }} />
        <span style={{ fontSize: 15, fontWeight: 600 }}>From Plans</span>
        <span style={{ color: 'var(--text-3)', fontSize: 13 }}>Booked and expected, kept in Planning → Plans</span>
      </div>
      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18, overflow: 'hidden' }}>
        {rows.map((r, i) => {
          const d = daysBetween(on, r.date)
          const when = d < 0 ? `${format(parseISO(r.date), 'd MMM')} · passed` : d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : format(parseISO(r.date), 'EEE d MMM')
          return (
            <Link key={r.item.id} href={`/planning/plans?plan=${r.item.id}`}
              style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderTop: i ? '1px solid var(--border)' : 0, textDecoration: 'none', color: 'var(--text)' }}>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                <span style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.item.title}</span>
                <span style={{ fontSize: 12.5, color: d < 0 && r.dir === 'out' ? 'var(--bad-ink)' : 'var(--text-3)' }}>
                  {r.dir === 'out' ? 'Booked, to pay' : 'Expected in'} · {when}
                </span>
              </span>
              <span style={{ fontSize: 14, fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: r.dir === 'in' ? 'var(--good-ink)' : 'var(--info-ink)' }}>
                {r.dir === 'in' ? '+' : ''}{formatCurrencyFullOrMask(r.amount)}
              </span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
