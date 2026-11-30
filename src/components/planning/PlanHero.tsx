'use client'

// Planning's accent hero (replaces the old row of four tiles; same figures, same wording):
// Left to spend as the big number, a spent-vs-planned bar with today's mark, then Saved and the
// month-end forecast as glass tiles. Styled like the Overview Month card and the Goals hero.

import { format, parseISO } from 'date-fns'
import type { BudgetPlan } from '@/lib/budgetPlan'
import { money } from './bucketMeta'

const white = (a: number) => `rgba(255,255,255,${a})`
// Tints that read on the accent gradient
const ON_HERO_GOOD = '#fff'
const ON_HERO_BAD = 'oklch(0.86 0.1 25)'
const MONO = "'Geist Mono', ui-monospace, monospace"

export default function PlanHero({ plan, masked }: { plan: BudgetPlan; masked: boolean }) {
  const { cycle, totals } = plan
  const hasSpendPlan = totals.spendPlanned > 0
  const hasSavePlan = totals.savePlanned > 0
  const live = cycle.phase === 'live'

  // ── Left to spend (big number) ──
  let leftValue = '—'
  let leftSub = 'Set budgets below to see this'
  let leftColor = '#fff'
  if (hasSpendPlan) {
    leftValue = money(totals.left, masked)
    if (cycle.phase === 'future') leftSub = `Cycle starts ${format(parseISO(cycle.start), 'MMM d')}`
    else if (totals.left < 0) { leftSub = `Over plan by ${money(-totals.left, masked)}`; leftColor = ON_HERO_BAD }
    else if (cycle.phase === 'past') leftSub = 'Unspent when the cycle ended'
    else leftSub = `${money(totals.left / Math.max(1, cycle.daysLeft), masked)}/day for ${cycle.daysLeft} day${cycle.daysLeft === 1 ? '' : 's'}`
  }

  // ── Spent vs planned bar ──
  const spentPct = hasSpendPlan ? Math.min(100, (totals.spendBudgeted / totals.spendPlanned) * 100) : 0
  const dayPct = cycle.days > 0 ? (cycle.elapsed / cycle.days) * 100 : 0
  const over = hasSpendPlan && totals.spendBudgeted > totals.spendPlanned

  // ── Saved tile ──
  const saved = hasSavePlan
    ? {
        value: money(totals.saved, masked),
        sub: (totals.saved >= totals.savePlanned
          ? `Plan of ${money(totals.savePlanned, masked)} met`
          : `of ${money(totals.savePlanned, masked)} planned · ${money(totals.savePlanned - totals.saved, masked)} to go`)
          + (totals.paidBack > 0 ? ` · ${money(totals.paidBack, masked)} paid back` : ''),
        color: '#fff',
      }
    : { value: '—', sub: 'No savings plan yet', color: '#fff' }

  // ── Forecast tile ──
  let forecast: { label: string; value: string; sub: string; color: string }
  if (!hasSpendPlan || cycle.phase === 'future') {
    forecast = { label: 'Budget at month end', value: '—', sub: cycle.phase === 'future' ? 'Cycle hasn’t started' : 'Needs a plan to compare against', color: '#fff' }
  } else if (totals.forecast === null) {
    forecast = { label: 'Budget at month end', value: '—', sub: 'Shows from day 5 of the cycle', color: '#fff' }
  } else {
    const diff = totals.spendPlanned - totals.forecast
    forecast = {
      label: cycle.phase === 'past' ? 'Cycle result' : 'Budget at month end',
      value: `${money(Math.abs(diff), masked)} ${diff >= 0 ? 'under' : 'over'}`,
      sub: cycle.phase === 'past' ? 'against your plan' : 'at your current pace',
      color: diff >= 0 ? ON_HERO_GOOD : ON_HERO_BAD,
    }
  }

  const tile = (label: string, t: { value: string; sub: string; color: string }) => (
    <div style={{ background: white(0.12), padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
      <span style={{ fontSize: 11, color: white(0.66), fontWeight: 600 }}>{label}</span>
      <span style={{ fontFamily: MONO, fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em', color: t.color, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.value}</span>
      <span style={{ fontSize: 11.5, color: white(0.7), lineHeight: 1.35 }}>{t.sub}</span>
    </div>
  )

  return (
    <div className="ov-hero" style={{
      background: 'linear-gradient(155deg, var(--brand-deep) 0%, var(--brand) 55%, var(--brand-2) 100%)', color: '#fff',
      borderRadius: 24, padding: 'clamp(18px, 3vw, 24px)', boxShadow: '0 16px 40px -16px var(--brand)',
      display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0,
    }}>
      <div>
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: white(0.72) }}>Left to spend</div>
        <div style={{ fontFamily: MONO, fontSize: 'clamp(32px, 7vw, 44px)', fontWeight: 600, letterSpacing: '-0.04em', lineHeight: 1.05, marginTop: 4, color: leftColor, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {leftValue}
        </div>
        <div style={{ fontSize: 13, color: white(0.78), marginTop: 6 }}>{leftSub}</div>
      </div>

      {hasSpendPlan && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, color: white(0.72), flexWrap: 'wrap' }}>
            <span>
              Spent <span style={{ fontFamily: MONO, color: '#fff' }}>{money(totals.spendBudgeted, masked)}</span> of <span style={{ fontFamily: MONO }}>{money(totals.spendPlanned, masked)}</span> planned
              {totals.spendUnbudgeted > 0 && <> · +<span style={{ fontFamily: MONO }}>{money(totals.spendUnbudgeted, masked)}</span> unbudgeted</>}
            </span>
            {cycle.phase !== 'future' && <span>Day {cycle.elapsed}/{cycle.days}</span>}
          </div>
          <div style={{ position: 'relative', height: 8, borderRadius: 8, background: white(0.22) }}>
            <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${spentPct}%`, borderRadius: 8, background: over ? ON_HERO_BAD : '#fff', transition: 'width 600ms var(--ease-out)' }} />
            {live && <div style={{ position: 'absolute', top: -4, bottom: -4, left: `${dayPct}%`, width: 2, borderRadius: 2, background: '#fff', boxShadow: '0 0 0 1.5px var(--brand-deep)' }} />}
          </div>
        </div>
      )}
      {!hasSpendPlan && totals.spendUnbudgeted > 0 && (
        <div style={{ fontSize: 12.5, color: white(0.78) }}>
          Spent so far <span style={{ fontFamily: MONO, color: '#fff' }}>{money(totals.spendUnbudgeted, masked)}</span> · nothing budgeted yet
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1, borderRadius: 16, overflow: 'hidden' }}>
        {tile('Saved', saved)}
        {tile(forecast.label, forecast)}
      </div>
    </div>
  )
}
