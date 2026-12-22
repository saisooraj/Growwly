'use client'

// Planning's hero answers "how much can I still spend?": a plain-words headline, Left to spend as
// the big number with a per-day figure, a spent-vs-planned bar with today's mark, then Saved and the
// month-end forecast as glass tiles.

import { format, parseISO } from 'date-fns'
import type { BudgetPlan } from '@/lib/budgetPlan'
import { formatCycleRange } from '@/lib/cycle'
import { money } from './bucketMeta'
import { MONO, SERIF, planAlerts } from './planUi'
import Cat from '@/components/ui/Cat'
import type { CatMood } from '@/lib/catMood'

const white = (a: number) => `rgba(255,255,255,${a})`
// Red that reads on the green gradient
const ON_HERO_BAD = 'oklch(0.86 0.1 25)'

export default function PlanHero({ plan, masked, monthLabel }: { plan: BudgetPlan; masked: boolean; monthLabel: string }) {
  const { cycle, totals } = plan
  const m = (n: number) => money(n, masked)
  const hasSpendPlan = totals.spendPlanned > 0
  const hasSavePlan = totals.savePlanned > 0
  const live = cycle.phase === 'live'
  const past = cycle.phase === 'past'
  const future = cycle.phase === 'future'
  const left = totals.left
  const { over, fast } = planAlerts(plan)
  const checks = over.length + fast.length

  const eyebrow = live ? `${monthLabel} · ${cycle.daysLeft <= 1 ? 'last day' : `${cycle.daysLeft} days to go`}`
    : past ? `${monthLabel} · cycle ended`
    : `${monthLabel} · starts ${format(parseISO(cycle.start), 'MMM d')}`

  const chip = !hasSpendPlan ? null : checks ? `${checks} to check` : 'All good'

  const slipped = over.length === 1 ? 'one budget' : `${over.length} budgets`
  const headline = !hasSpendPlan ? 'Nothing budgeted yet'
    : future ? `Your plan for ${monthLabel}`
    : left < 0 ? (past ? 'You went past your plan' : 'You’ve spent past your plan')
    : over.length ? `Mostly on track, ${slipped} slipped`
    : fast.length ? 'On track, a little quick in places'
    : past ? 'You stayed within your plan'
    : 'You’re right on track'

  // Cat theme: same checks as the headline
  const mood: CatMood = !hasSpendPlan ? 'writing' : future ? 'sleeping' : left < 0 ? 'nervous' : checks ? 'alert' : 'relaxed'

  // ── Big number ──
  let big = '—'
  let bigLabel = ''
  let bigColor = '#fff'
  if (hasSpendPlan) {
    big = m(Math.abs(left))
    bigLabel = left < 0 ? 'over plan' : past ? 'left unspent' : 'left to spend'
    if (left < 0) bigColor = ON_HERO_BAD
  } else if (totals.spendUnbudgeted > 0) {
    big = m(totals.spendUnbudgeted)
    bigLabel = 'spent so far'
  }

  const perDay = !hasSpendPlan ? 'Set budgets below to see what’s left to spend'
    : future ? `Cycle runs ${formatCycleRange(cycle.start, cycle.end)}`
    : left < 0 ? (past ? 'More than you planned for this cycle' : 'Trim a budget or move money from savings to cover it')
    : past ? 'Unspent when the cycle ended'
    : `That’s about ${m(left / Math.max(1, cycle.daysLeft))} a day until ${format(parseISO(cycle.end), 'MMM d')}`

  // ── Bar ──
  const barPct = hasSpendPlan ? Math.min(100, (totals.spendBudgeted / totals.spendPlanned) * 100) : 0
  const dayPct = cycle.days > 0 ? (cycle.elapsed / cycle.days) * 100 : 0
  const spentLine = `${m(totals.spendBudgeted)} of ${m(totals.spendPlanned)} spent`
    + (totals.spendUnbudgeted > 0 ? ` · +${m(totals.spendUnbudgeted)} with no budget` : '')
  const todayLine = live ? `Today · day ${cycle.elapsed}` : past ? `All ${cycle.days} days` : ''

  // ── Saved tile ──
  const paidBack = totals.paidBack > 0 ? ` · ${m(totals.paidBack)} paid back` : ''
  const saved = hasSavePlan
    ? {
        value: m(totals.saved),
        sub: (totals.saved >= totals.savePlanned ? 'Savings plan met'
          : past ? `Fell ${m(totals.savePlanned - totals.saved)} short`
          : `${m(totals.savePlanned - totals.saved)} still to save`) + paidBack,
      }
    : { value: '—', sub: 'No savings plan yet' }

  // ── Month-end tile ──
  let forecast = { label: 'Month end', value: '—', sub: 'Needs a budget to compare against', color: '#fff' }
  if (hasSpendPlan && future) forecast.sub = 'Cycle hasn’t started'
  else if (hasSpendPlan && totals.forecast === null) forecast.sub = 'Shows from day 5 of the cycle'
  else if (hasSpendPlan && totals.forecast !== null) {
    const diff = totals.spendPlanned - totals.forecast
    forecast = {
      label: past ? 'Cycle result' : 'Month end',
      value: `${m(Math.abs(diff))} ${diff >= 0 ? 'under' : 'over'}`,
      sub: past ? 'against your plan' : 'at your current pace',
      color: diff >= 0 ? '#fff' : ON_HERO_BAD,
    }
  }

  const tile = (label: string, value: string, sub: string, color = '#fff') => (
    <div style={{ background: white(0.12), padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
      <span style={{ fontSize: 11, color: white(0.7), fontWeight: 600 }}>{label}</span>
      <span style={{ fontFamily: MONO, fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em', color, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{value}</span>
      <span style={{ fontSize: 11.5, color: white(0.72), lineHeight: 1.35 }}>{sub}</span>
    </div>
  )

  return (
    <section style={{
      flex: '1.3 1 360px', minWidth: 0, boxSizing: 'border-box',
      background: 'linear-gradient(155deg, var(--brand-deep) 0%, var(--brand) 55%, var(--brand-2) 100%)', color: '#fff',
      borderRadius: 24, padding: 22, boxShadow: '0 16px 40px -16px var(--brand)',
      display: 'flex', flexDirection: 'column', gap: 16,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: white(0.75) }}>{eyebrow}</span>
        {chip && <span style={{ fontSize: 12, fontWeight: 700, padding: '5px 11px', borderRadius: 999, background: white(0.18), whiteSpace: 'nowrap' }}>{chip}</span>}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0, fontFamily: SERIF, fontSize: 30, lineHeight: 1.05, letterSpacing: '-0.01em' }}>{headline}</div>
          <Cat mood={mood} size={84} sticker />
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
          <span style={{ fontFamily: MONO, fontSize: 44, fontWeight: 600, letterSpacing: '-0.04em', lineHeight: 1, color: bigColor }}>{big}</span>
          {bigLabel && <span style={{ fontSize: 14, color: white(0.82) }}>{bigLabel}</span>}
        </div>
        <div style={{ fontSize: 13.5, color: white(0.82) }}>{perDay}</div>
      </div>

      {hasSpendPlan && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ position: 'relative', height: 10, borderRadius: 8, background: white(0.22) }}>
            <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${barPct}%`, borderRadius: 8, background: left < 0 ? ON_HERO_BAD : '#fff', transition: 'width .6s var(--ease-out)' }} />
            {live && <div style={{ position: 'absolute', top: -5, bottom: -5, left: `${dayPct}%`, width: 2, borderRadius: 2, background: '#fff', boxShadow: '0 0 0 1.5px var(--brand-deep)' }} />}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '2px 8px', flexWrap: 'wrap', fontSize: 12, color: white(0.75) }}>
            <span>{spentLine}</span>
            {todayLine && <span>{todayLine}</span>}
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1, borderRadius: 16, overflow: 'hidden' }}>
        {tile('Saved', saved.value, saved.sub)}
        {tile(forecast.label, forecast.value, forecast.sub, forecast.color)}
      </div>
    </section>
  )
}
