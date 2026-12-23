'use client'

import { useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import Sheet from '@/components/ui/Sheet'
import { useAppStore } from '@/store/appStore'
import { getCycleMonth, getMonthLabel } from '@/lib/utils'
import { useMonthNav } from '@/hooks/useMonthNav'

const TWELVE = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))

/** "December", or "Dec 2024" outside this year */
export const shortMonth = (m: string) =>
  format(parseISO(`${m}-01`), m.slice(0, 4) === String(new Date().getFullYear()) ? 'MMMM' : 'MMM yyyy')

function PickerSheet({ onClose, onPick }: { onClose: () => void; onPick: (m: string) => void }) {
  const { months, selected } = useMonthNav()
  const settings = useAppStore(s => s.settings)
  const current = getCycleMonth(settings)
  const have = useMemo(() => new Set(months), [months])
  const years = useMemo(() => Array.from(new Set(months.map(m => m.slice(0, 4)))).reverse(), [months])
  const pick = (m: string) => { onPick(m); onClose() }
  return (
    <Sheet onClose={onClose} label="Choose a month" maxWidth={400} zIndex={300}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 40 }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em' }}>Choose a month</h2>
        {selected !== current && (
          <button type="button" onClick={() => pick(current)} className="pressable" style={{ height: 40, padding: '0 14px', borderRadius: 999, border: 0, background: 'var(--brand-soft)', color: 'var(--brand-ink)', fontSize: 13, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>This month</button>
        )}
      </div>
      {years.map(y => (
        <section key={y} aria-label={y}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-3)', marginBottom: 8 }}>{y}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
            {TWELVE.map(mm => {
              const m = `${y}-${mm}`
              const on = m === selected, ok = have.has(m)
              return (
                <button key={m} type="button" disabled={!ok} onClick={() => pick(m)} aria-label={getMonthLabel(m)} aria-current={on ? 'true' : undefined}
                  style={{
                    height: 44, borderRadius: 12, fontSize: 14, fontFamily: 'inherit', fontWeight: on || m === current ? 700 : 500,
                    border: `1px solid ${m === current && !on ? 'var(--brand)' : 'transparent'}`,
                    background: on ? 'var(--brand)' : ok ? 'var(--surface-2)' : 'transparent', color: on ? '#fff' : ok ? 'var(--text)' : 'var(--text-4)',
                    cursor: ok ? 'pointer' : 'default', opacity: ok ? 1 : 0.5,
                  }}>
                  {format(parseISO(`${m}-01`), 'MMM')}
                </button>
              )
            })}
          </div>
        </section>
      ))}
    </Sheet>
  )
}

/** A month name that opens the list of every month. `onPick` replaces the app-wide select (Transactions also leaves its search). */
export function MonthButton({ children, onPick, style }: { children: React.ReactNode; onPick?: (m: string) => void; style?: React.CSSProperties }) {
  const { select } = useMonthNav()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" title="Choose a month"
        style={{ border: 0, background: 'none', padding: 0, margin: 0, font: 'inherit', letterSpacing: 'inherit', color: 'inherit', cursor: 'pointer', WebkitTapHighlightColor: 'transparent', ...style }}>
        {children}
      </button>
      {open && <PickerSheet onClose={() => setOpen(false)} onPick={onPick ?? select} />}
    </>
  )
}

/** Under the header on months too far back for carried-over cash */
export function NoCarryNote({ style }: { style?: React.CSSProperties }) {
  const { noCarry, selected } = useMonthNav()
  if (!noCarry) return null
  return (
    <p role="note" style={{ margin: 0, fontSize: 13, lineHeight: 1.45, color: 'var(--text-3)', ...style }}>
      Money left over from before {getMonthLabel(selected)} isn’t counted in this month’s figures.
    </p>
  )
}
