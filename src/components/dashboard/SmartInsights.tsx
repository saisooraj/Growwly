'use client'

import { useMemo, useState } from 'react'
import { useAppStore } from '@/store/appStore'
import { buildMonthlySummary, formatCurrency, getLast6Months } from '@/lib/utils'
import { getCycleRange } from '@/lib/cycle'
import { isSavingsPlan } from '@/lib/budgetPlan'
import { differenceInCalendarDays, parseISO, format } from 'date-fns'
import Link from 'next/link'
import {
  Sparkles, ArrowDownRight, Zap, TrendingDown, TrendingUp,
  ShieldCheck, ChevronLeft, ChevronRight, RefreshCw,
} from 'lucide-react'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import SmartInsightsLocal from '@/components/ai/SmartInsightsLocal'
import AiSteps from '@/components/ai/AiSteps'

export interface Alert {
  id: string
  sev: 'bad' | 'warn' | 'info'
  title: string
  detail: string
  cta: string
  href: string
}

/** AI mode, supplied on the laptop only (components/ai/SmartInsightsLocal). */
export interface SmartInsightsAi {
  on: boolean
  toggle: () => void
  loading: boolean            // the saved result is still being read
  alerts: Alert[] | null      // null: nothing generated yet
  busy: boolean
  steps: string[]
  error: string | null
  stale: boolean
  meta: string | null         // "2 hours ago · Opus 5.5"
  generate: () => void
}

// Production renders the rule-based card; under `next dev` it gains a Claude AI mode
export default function SmartInsights() {
  return LOCAL_AI ? <SmartInsightsLocal Card={SmartInsightsCard} /> : <SmartInsightsCard />
}

export function SmartInsightsCard({ ai }: { ai?: SmartInsightsAi }) {
  const { transactions, budgets, selectedMonth, emergencyFund, settings, borrowings } = useAppStore()
  const [idx, setIdx] = useState(0)
  const aiMode = !!ai?.on

  const ruleAlerts: Alert[] = useMemo(() => {
    const months = getLast6Months()
    const curIdx = months.indexOf(selectedMonth)
    const prevMonth = curIdx > 0 ? months[curIdx - 1] : null
    const cur  = buildMonthlySummary(transactions, selectedMonth, settings, borrowings)
    const prev = prevMonth ? buildMonthlySummary(transactions, prevMonth, settings, borrowings) : null
    const result: Alert[] = []

    if (cur.net < 0) {
      result.push({
        id: 'deficit', sev: 'bad',
        title: 'Cash deficit this month',
        detail: `Spending exceeds income by ${formatCurrency(Math.abs(cur.net))}`,
        cta: 'Review', href: '/transactions',
      })
    }

    for (const b of budgets.filter(b => b.month === selectedMonth && !isSavingsPlan(b))) {
      const actual = cur.byCategory[b.category as keyof typeof cur.byCategory] ?? 0
      if (actual > b.planned && b.planned > 0) {
        result.push({
          id: `over-${b.category}`, sev: 'warn',
          title: `${b.category} over budget`,
          detail: `Exceeded plan by ${formatCurrency(actual - b.planned)}`,
          cta: 'Budget', href: '/planning',
        })
      }
    }

    if (emergencyFund) {
      const pct = (emergencyFund.currentBalance / emergencyFund.targetAmount) * 100
      if (pct < 30) {
        result.push({
          id: 'ef-low', sev: 'bad',
          title: 'Emergency fund is low',
          detail: `At ${pct.toFixed(0)}% — consider rebuilding`,
          cta: 'Top up', href: '/planning',
        })
      }
    }

    if (cur.totalIncome > 0) {
      const sr = (cur.net / cur.totalIncome) * 100
      const prevSr = prev && prev.totalIncome > 0 ? (prev.net / prev.totalIncome) * 100 : null
      if (sr >= 20) {
        result.push({
          id: 'savings-good', sev: 'info',
          title: `Strong savings rate — ${sr.toFixed(1)}%`,
          detail: prevSr !== null
            ? `${sr > prevSr ? '+' : ''}${(sr - prevSr).toFixed(1)}% vs last month`
            : 'Keep the momentum going',
          cta: 'Goals', href: '/goals',
        })
      } else if (sr < 10 && sr >= 0) {
        result.push({
          id: 'savings-low', sev: 'warn',
          title: `Low savings rate (${sr.toFixed(1)}%)`,
          detail: 'Aim for at least 20% of income',
          cta: 'Plan', href: '/planning',
        })
      }
    }

    if (prev && prev.totalExpenses > 0) {
      // Compare daily run-rates so a partial current cycle doesn't skew the %
      const curRange  = getCycleRange(selectedMonth, settings)
      const today     = format(new Date(), 'yyyy-MM-dd')
      const clampedEnd = today < curRange.end ? today : curRange.end
      const daysElapsed = Math.max(1,
        differenceInCalendarDays(parseISO(clampedEnd), parseISO(curRange.start)) + 1
      )

      const prevRange    = getCycleRange(prevMonth!, settings)
      const prevCycleDays = Math.max(1,
        differenceInCalendarDays(parseISO(prevRange.end), parseISO(prevRange.start)) + 1
      )

      const dailyCur  = cur.totalExpenses  / daysElapsed
      const dailyPrev = prev.totalExpenses / prevCycleDays

      if (dailyPrev > 0) {
        const pct = ((dailyCur - dailyPrev) / dailyPrev) * 100
        if (pct > 15) {
          result.push({
            id: 'mom-spike', sev: 'warn',
            title: `Daily spend up ${pct.toFixed(0)}% vs last cycle`,
            detail: `${formatCurrency(dailyCur)}/day now vs ${formatCurrency(dailyPrev)}/day last cycle`,
            cta: 'Txns', href: '/transactions',
          })
        } else if (pct < -10) {
          result.push({
            id: 'mom-drop', sev: 'info',
            title: `Daily spend down ${Math.abs(pct).toFixed(0)}% vs last cycle`,
            detail: `${formatCurrency(dailyCur)}/day now vs ${formatCurrency(dailyPrev)}/day last cycle`,
            cta: 'Review', href: '/transactions',
          })
        }
      }
    }

    return result
  }, [transactions, budgets, selectedMonth, emergencyFund, settings, borrowings])

  const alerts = aiMode ? (ai!.alerts ?? []) : ruleAlerts
  // AI mode before there's anything to show: loading, working, or not generated yet
  const aiPanel = aiMode && (ai!.loading || ai!.busy || ai!.alerts === null)

  // Clamp index when alerts change
  const safeIdx   = alerts.length > 0 ? Math.min(idx, alerts.length - 1) : 0
  const alert     = alerts[safeIdx]
  const urgentCnt = alerts.filter(a => a.sev === 'bad').length
  const warnCnt   = alerts.filter(a => a.sev === 'warn').length

  function prev() { setIdx(i => (i - 1 + alerts.length) % alerts.length) }
  function next() { setIdx(i => (i + 1) % alerts.length) }

  const accent =
    !alert         ? 'var(--good)' :
    alert.sev === 'bad'  ? 'var(--bad)'  :
    alert.sev === 'warn' ? 'var(--warn)' :
    'var(--brand)'

  const accentSoft =
    !alert         ? 'var(--good-soft)' :
    alert.sev === 'bad'  ? 'var(--bad-soft)'  :
    alert.sev === 'warn' ? 'var(--warn-soft)' :
    'var(--brand-soft)'

  const accentInk =
    !alert         ? 'var(--good-ink)' :
    alert.sev === 'bad'  ? 'var(--bad-ink)'  :
    alert.sev === 'warn' ? 'var(--warn-ink)' :
    'var(--brand-ink)'

  const Icon =
    !alert         ? ShieldCheck :
    alert.sev === 'bad'  ? ArrowDownRight :
    alert.sev === 'warn' ? Zap :
    TrendingUp

  return (
    // height 100% so it matches the charts beside it on desktop; the insight panel takes up the extra height
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16, height: '100%' }}>
      {/* ── Header row ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{
          width: 28, height: 28, borderRadius: 8, flexShrink: 0,
          background: 'var(--brand-soft)', color: 'var(--brand-ink)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Sparkles size={14} />
        </div>
        <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)', flex: 1 }}>
          Smart Insights
        </span>

        {/* Laptop only: switch to Claude's insights */}
        {ai && (
          <>
            {aiMode && ai.alerts && !ai.busy && (
              <button
                onClick={ai.generate}
                aria-label="Refresh AI insights"
                title={ai.stale ? 'Your data changed since — refresh' : 'Refresh'}
                style={{
                  width: 26, height: 26, borderRadius: 8, border: 'none', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: ai.stale ? 'var(--warn-soft)' : 'transparent',
                  color: ai.stale ? 'var(--warn-ink)' : 'var(--text-3)',
                }}
              >
                <RefreshCw size={13} />
              </button>
            )}
            <button
              onClick={() => { ai.toggle(); setIdx(0) }}
              role="switch"
              aria-checked={aiMode}
              title={aiMode ? 'Showing Claude’s insights' : 'Switch to Claude’s insights'}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer',
                fontSize: 11.5, fontWeight: 700, padding: '3px 4px 3px 9px', borderRadius: 999,
                border: `1px solid ${aiMode ? 'transparent' : 'var(--border)'}`,
                background: aiMode ? 'var(--brand-soft)' : 'var(--surface-2)',
                color: aiMode ? 'var(--brand-ink)' : 'var(--text-3)',
                fontFamily: 'inherit', transition: 'background .2s, color .2s',
              }}
            >
              AI
              <span style={{ width: 26, height: 15, borderRadius: 999, position: 'relative', background: aiMode ? 'var(--brand)' : 'var(--surface-3)', transition: 'background .2s' }}>
                <span style={{ position: 'absolute', top: 2, left: aiMode ? 13 : 2, width: 11, height: 11, borderRadius: '50%', background: '#fff', transition: 'left .2s cubic-bezier(.22,1,.36,1)', boxShadow: '0 1px 2px rgba(0,0,0,.2)' }} />
              </span>
            </button>
          </>
        )}

        {/* Count pills */}
        {urgentCnt > 0 && (
          <span style={{
            fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999,
            background: 'var(--bad-soft)', color: 'var(--bad-ink)',
          }}>
            {urgentCnt} urgent
          </span>
        )}
        {warnCnt > 0 && (
          <span style={{
            fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999,
            background: 'var(--warn-soft)', color: 'var(--warn-ink)',
          }}>
            {warnCnt} watch
          </span>
        )}
      </div>

      {/* ── Main insight card ── */}
      {aiPanel ? (
        <div style={{
          display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 12, flex: 1,
          padding: '14px 16px', borderRadius: 14, minHeight: 88,
          background: 'var(--brand-soft)', border: '1px solid color-mix(in oklch, var(--brand) 20%, transparent)',
        }}>
          {ai!.busy ? (
            <AiSteps steps={ai!.steps} />
          ) : ai!.loading ? (
            <div style={{ fontSize: 13, color: 'var(--brand-ink)', opacity: 0.7 }}>Loading Claude’s insights…</div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--brand-ink)' }}>Let Claude read your month</div>
                <div style={{ fontSize: 12.5, color: 'var(--brand-ink)', opacity: 0.75, marginTop: 3, lineHeight: 1.45 }}>
                  Up to six things worth knowing: budgets at risk, bills before payday, unusual spends and wins.
                </div>
              </div>
              <button
                onClick={ai!.generate}
                style={{
                  flexShrink: 0, padding: '7px 12px', borderRadius: 9, border: 'none', cursor: 'pointer',
                  background: 'var(--brand)', color: '#fff', fontSize: 12.5, fontWeight: 700, fontFamily: 'inherit',
                  display: 'flex', alignItems: 'center', gap: 6,
                }}
              >
                <Sparkles size={13} /> Get insights
              </button>
            </div>
          )}
        </div>
      ) : alerts.length === 0 ? (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 14, flex: 1,
          padding: '14px 16px', borderRadius: 14,
          background: 'var(--good-soft)', border: '1px solid color-mix(in oklch, var(--good) 20%, transparent)',
        }}>
          <div style={{
            width: 40, height: 40, borderRadius: 12, flexShrink: 0,
            background: 'var(--good)', color: '#fff',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <ShieldCheck size={20} />
          </div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--good-ink)' }}>All clear</div>
            <div style={{ fontSize: 12.5, color: 'var(--good-ink)', opacity: 0.75, marginTop: 2 }}>
              No issues detected this month — great work!
            </div>
          </div>
        </div>
      ) : (
        <div style={{
          display: 'flex', gap: 14, alignItems: 'center', flex: 1,
          padding: '14px 16px', borderRadius: 14,
          background: accentSoft,
          border: `1px solid color-mix(in oklch, ${accent} 22%, transparent)`,
          minHeight: 88,
        }}>
          {/* Icon */}
          <div style={{
            width: 40, height: 40, borderRadius: 12, flexShrink: 0,
            background: accent, color: '#fff',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Icon size={20} />
          </div>

          {/* Content */}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: accentInk, lineHeight: 1.3 }}>
              {alert.title}
            </div>
            <div style={{ fontSize: 13, color: accentInk, opacity: 0.75, marginTop: 4, lineHeight: 1.45 }}>
              {alert.detail}
            </div>
          </div>

          {/* CTA */}
          {alert.href && <Link
            href={alert.href}
            style={{
              flexShrink: 0, padding: '6px 12px', borderRadius: 9,
              background: accent, color: '#fff',
              fontSize: 12.5, fontWeight: 700, textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            {alert.cta} →
          </Link>}
        </div>
      )}

      {/* AI mode: where the insights came from, and any problem generating them */}
      {aiMode && (ai!.error || (ai!.meta && !aiPanel)) && (
        <div style={{ fontSize: 11.5, lineHeight: 1.45, marginTop: -6, color: ai!.error ? 'var(--bad-ink)' : 'var(--text-4)' }}>
          {ai!.error ?? <>Claude · {ai!.meta}{ai!.stale && <span style={{ color: 'var(--warn-ink)' }}> · your data changed since</span>}</>}
        </div>
      )}

      {/* ── Footer: dots + nav ── */}
      {!aiPanel && alerts.length > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {/* Dot indicators */}
          <div style={{ display: 'flex', gap: 5, flex: 1 }}>
            {alerts.map((a, i) => {
              const dotColor =
                a.sev === 'bad'  ? 'var(--bad)'  :
                a.sev === 'warn' ? 'var(--warn)' :
                'var(--brand)'
              return (
                <button
                  key={a.id}
                  onClick={() => setIdx(i)}
                  style={{
                    width: i === safeIdx ? 18 : 6, height: 6,
                    borderRadius: 999, border: 'none', cursor: 'pointer',
                    padding: 0,
                    background: i === safeIdx ? dotColor : 'var(--surface-3)',
                    transition: 'width .25s cubic-bezier(.22,1,.36,1), background .2s',
                  }}
                />
              )
            })}
          </div>

          {/* Prev / Next */}
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              onClick={prev}
              style={{
                width: 30, height: 30, borderRadius: 9, border: '1px solid var(--border)',
                background: 'var(--surface-2)', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'var(--text-3)',
              }}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--surface-3)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'var(--surface-2)')}
            >
              <ChevronLeft size={14} />
            </button>
            <button
              onClick={next}
              style={{
                padding: '0 12px', height: 30, borderRadius: 9,
                border: '1px solid var(--border)',
                background: 'var(--surface-2)', cursor: 'pointer',
                fontSize: 12, fontWeight: 600, color: 'var(--text-2)',
                display: 'flex', alignItems: 'center', gap: 4,
              }}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--surface-3)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'var(--surface-2)')}
            >
              Next <ChevronRight size={13} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
