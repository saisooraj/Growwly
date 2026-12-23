'use client'

import { useMemo, useState } from 'react'
import { format, getDaysInMonth, parseISO } from 'date-fns'
import { ChevronLeft, ChevronRight, PawPrint, X } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { computeLongestMoneyStreak } from '@/lib/utils'
import { monthBefore } from '@/hooks/useMonthNav'
import Sheet from '@/components/ui/Sheet'
import Cat from '@/components/ui/Cat'
import { computeStreak } from './streak'

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/** Cat theme: a month of the streak. A paw for each day something was logged, a sleeping cat for a no-spend day. */
export default function StreakCalendar({ onClose, onShare }: { onClose: () => void; onShare: () => void }) {
  const transactions = useAppStore(s => s.transactions)
  const settings = useAppStore(s => s.settings)
  const today = format(new Date(), 'yyyy-MM-dd')
  const thisMonth = today.slice(0, 7)
  const [ym, setYm] = useState(thisMonth)

  const { logged, noSpend, first, streak, best } = useMemo(() => {
    const noSpendDays = settings?.noSpendDays ?? []
    const noSpend = new Set(noSpendDays)
    const logged = new Set(transactions.map(t => t.date))
    // A mistyped year (say 0202) shouldn't let the arrows run back centuries
    const first = Array.from(logged).concat(noSpendDays).filter(d => d >= '2000-01-01').sort()[0] ?? today
    return { logged, noSpend, first, streak: computeStreak(transactions, noSpend), best: computeLongestMoneyStreak(transactions, noSpendDays) }
  }, [transactions, settings, today])

  const start = parseISO(`${ym}-01`)
  const cells = [
    ...Array.from({ length: start.getDay() }, () => null),
    ...Array.from({ length: getDaysInMonth(start) }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`),
  ]
  // Same rule as the streak card: a day with something logged counts as logged, even if it was also marked no-spend
  const statusOf = (d: string) => (d > today ? 'future' : logged.has(d) ? 'logged' : noSpend.has(d) ? 'nospend' : 'empty')
  const count = (s: string) => cells.filter(d => d && statusOf(d) === s).length
  const paws = count('logged'), naps = count('nospend')
  // Today only counts against them once it's over
  const passed = cells.filter(d => d && d >= first && (d < today || (d === today && statusOf(d) !== 'empty'))).length
  const canPrev = ym > first.slice(0, 7), canNext = ym < thisMonth
  const nextOf = (m: string) => { const [y, mo] = m.split('-').map(Number); return format(new Date(y, mo, 1), 'yyyy-MM') }

  const round = (on: boolean): React.CSSProperties => ({
    width: 38, height: 38, borderRadius: 12, border: 0, display: 'grid', placeItems: 'center', flex: 'none', fontFamily: 'inherit',
    background: 'var(--surface-2)', color: 'var(--text-2)', cursor: on ? 'pointer' : 'default', opacity: on ? 1 : 0.35,
  })
  const stat = (value: string, label: string) => (
    <div style={{ flex: 1, minWidth: 0, padding: '11px 12px', borderRadius: 16, background: 'var(--surface-2)' }}>
      <div style={{ fontSize: 19, fontWeight: 700, lineHeight: 1.1 }}>{value}</div>
      <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 3 }}>{label}</div>
    </div>
  )

  return (
    <Sheet onClose={onClose} label="Streak calendar" maxWidth={440}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 4 }}>
        <button onClick={() => setYm(monthBefore(ym))} disabled={!canPrev} aria-label="Previous month" style={round(canPrev)}><ChevronLeft size={18} /></button>
        <button onClick={() => setYm(nextOf(ym))} disabled={!canNext} aria-label="Next month" style={round(canNext)}><ChevronRight size={18} /></button>
        <div aria-live="polite" style={{ flex: 1, minWidth: 0, fontFamily: 'var(--font-serif)', fontSize: 22, lineHeight: 1.1, paddingLeft: 4 }}>{format(start, 'MMMM yyyy')}</div>
        <button onClick={onClose} aria-label="Close" style={{ ...round(true), borderRadius: '50%' }}><X size={16} /></button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 5 }}>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
          <div key={i} aria-hidden style={{ textAlign: 'center', fontSize: 11, fontWeight: 700, color: 'var(--text-3)', paddingBottom: 2 }}>{d}</div>
        ))}
        {cells.map((d, i) => {
          if (!d) return <div key={`x${i}`} />
          const s = statusOf(d)
          const say = s === 'logged' ? 'logged' : s === 'nospend' ? 'no-spend day' : s === 'future' ? 'still to come' : 'nothing logged'
          return (
            <div
              key={d} role="img" aria-label={`${format(parseISO(d), 'd MMMM')}: ${say}`}
              style={{
                height: 54, borderRadius: 13, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', padding: '5px 0 4px',
                background: s === 'logged' || s === 'nospend' ? 'var(--brand-soft)' : 'transparent',
                border: d === today ? '2px solid var(--brand)' : s === 'empty' ? '1.5px dashed var(--border-strong)' : '1.5px solid transparent',
                opacity: s === 'future' ? 0.4 : 1,
              }}
            >
              <div style={{ height: 26, display: 'grid', placeItems: 'center' }}>
                {s === 'logged' && <PawPrint size={21} fill="currentColor" style={{ color: 'var(--brand)' }} />}
                {s === 'nospend' && <Cat mood="sleeping" size={30} />}
              </div>
              <div style={{ fontSize: 11, fontWeight: 700, lineHeight: 1, color: 'var(--text-2)' }}>{Number(d.slice(8))}</div>
            </div>
          )
        })}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '6px 16px', flexWrap: 'wrap', fontSize: 12.5, color: 'var(--text-2)' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><PawPrint size={16} fill="currentColor" style={{ color: 'var(--brand)' }} />Logged</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Cat mood="sleeping" size={24} />No-spend day</span>
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        {stat(`${paws + naps} of ${passed}`, naps ? `days on track, ${naps} no-spend` : 'days on track')}
        {stat(plural(streak, 'day'), 'streak now')}
        {stat(plural(best, 'day'), 'longest')}
      </div>

      {streak > 0 && (
        <button onClick={onShare} style={{ height: 48, border: 0, borderRadius: 14, background: 'var(--brand)', color: '#fff', fontSize: 14.5, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer', flex: 'none' }}>
          Share my streak
        </button>
      )}
    </Sheet>
  )
}
