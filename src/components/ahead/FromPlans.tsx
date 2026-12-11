'use client'

import Link from 'next/link'
import { useMemo } from 'react'
import { useAppStore } from '@/store/appStore'
import { buildCtx, datedPlans, datedSteps, daysBetween, today } from '@/lib/ahead'
import { formatCurrencyFullOrMask } from '@/lib/maskedMoney'
import { format, parseISO } from 'date-fns'

/** Upcoming's "From Plans" card: bookings still to pay, money expected in, and dated steps (a vaccine
 *  shot, an appointment), kept in Planning → Plans but shown here so everything that's due is in one
 *  place. Each row opens its plan. `show` follows Upcoming's All / Bills / Income filter; steps have
 *  no money, so they show under All only. */
export default function FromPlans({ show = 'all' }: { show?: 'all' | 'out' | 'in' }) {
  const tasks = useAppStore(s => s.tasks)
  const transactions = useAppStore(s => s.transactions)
  const on = today()
  const ctx = useMemo(() => buildCtx(tasks ?? [], transactions), [tasks, transactions])
  const money = useMemo(() => datedPlans(ctx), [ctx]).filter(r => show === 'all' || r.dir === show)
  // the next month's steps, and any missed in the last week
  const steps = useMemo(() => datedSteps(ctx, on), [ctx, on]).filter(s => show === 'all' && daysBetween(on, s.date) <= 30 && daysBetween(on, s.date) >= -7)
  const rows = [
    ...money.map(r => ({ key: r.item.id, id: r.item.id, title: r.item.title, date: r.date, kind: r.dir, amount: r.amount as number | null })),
    ...steps.map(s => ({ key: `${s.item.id}-${s.step.id}`, id: s.item.id, title: `${s.label} · ${s.item.title}`, date: s.date, kind: 'step' as const, amount: null })),
  ].sort((a, b) => a.date.localeCompare(b.date))
  if (rows.length === 0) return null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 4px', flexWrap: 'wrap', rowGap: 4 }}>
        <span style={{ width: 8, height: 8, borderRadius: 99, background: 'var(--info-ink)' }} />
        <span style={{ fontSize: 15, fontWeight: 600 }}>From Plans</span>
        <span style={{ color: 'var(--text-3)', fontSize: 13 }}>{steps.length ? 'Booked, expected and dated steps' : 'Booked and expected'}, kept in Planning → Plans</span>
      </div>
      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18, overflow: 'hidden' }}>
        {rows.map((r, i) => {
          const d = daysBetween(on, r.date)
          const when = d < 0 ? `${format(parseISO(r.date), 'd MMM')}${r.kind === 'step' ? '' : ' · passed'}` : d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : format(parseISO(r.date), 'EEE d MMM')
          return (
            <Link key={r.key} href={`/planning/plans?plan=${r.id}`}
              style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderTop: i ? '1px solid var(--border)' : 0, textDecoration: 'none', color: 'var(--text)' }}>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                <span style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title}</span>
                <span style={{ fontSize: 12.5, color: d < 0 && r.kind !== 'in' ? 'var(--bad-ink)' : 'var(--text-3)' }}>
                  {r.kind === 'out' ? 'Booked, to pay' : r.kind === 'in' ? 'Expected in' : d < 0 ? 'Step missed' : 'Step'} · {when}
                </span>
              </span>
              {r.amount != null && (
                <span style={{ fontSize: 14, fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: r.kind === 'in' ? 'var(--good-ink)' : 'var(--info-ink)' }}>
                  {r.kind === 'in' ? '+' : ''}{formatCurrencyFullOrMask(r.amount)}
                </span>
              )}
            </Link>
          )
        })}
      </div>
    </div>
  )
}
