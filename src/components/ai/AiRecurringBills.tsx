'use client'

import { useState } from 'react'
import { addMonths, format, parseISO, setDate } from 'date-fns'
import toast from 'react-hot-toast'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { useSavedAi } from '@/hooks/useAi'
import { useAuth } from '@/context/AuthContext'
import { useAppStore } from '@/store/appStore'
import { addUpcoming } from '@/lib/firestore'
import { formatCurrencyFull } from '@/lib/utils'
import type { RecurringBills } from '@/lib/ai/features/types'
import { Repeat } from 'lucide-react'
import AiCard, { AiNote, AiList, AiRow, AiCallout } from './AiCard'

/** The next date on or after today that falls on this day of the month (clamped to month length). */
function nextDue(dayOfMonth: number): string {
  const today = new Date()
  const on = (d: Date) => {
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    return setDate(d, Math.min(Math.max(Math.round(dayOfMonth), 1), last))
  }
  const thisMonth = on(today)
  return format(thisMonth >= new Date(today.toDateString()) ? thisMonth : on(addMonths(today, 1)), 'yyyy-MM-dd')
}

// Bills and subscriptions Claude found repeating in your history, ready to add to Upcoming,
// plus any dates in the next 30 days where cash could run short.
export default function AiRecurringBills() {
  const { user } = useAuth()
  const upcoming = useAppStore(s => s.upcomingExpenses)
  const { output, busy, error, steps, usage, generate, stale } = useSavedAi<RecurringBills>('recurring_bills')
  const [adding, setAdding] = useState<string | null>(null)
  if (!LOCAL_AI && !output) return null
  const data = output?.data

  const tracked = (label: string) => upcoming.some(u => u.label.toLowerCase() === label.toLowerCase())

  async function add(bill: RecurringBills['bills'][number]) {
    if (!user) return
    setAdding(bill.label)
    try {
      await addUpcoming(user.uid, {
        flowType: 'expense',
        label: bill.label,
        amount: bill.amount,
        dueDate: nextDue(bill.dayOfMonth),
        category: bill.category,
        isRecurring: true,
      })
      toast.success(`${bill.label} added to Upcoming`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not add it')
    } finally {
      setAdding(null)
    }
  }

  return (
    <AiCard
      icon={Repeat} title="Repeating bills" ask={data} loading={output === undefined}
      generatedAt={output?.generatedAt} model={output?.model} stale={stale}
      busy={busy} steps={steps} usage={usage} error={error}
      onGenerate={() => generate()} generateLabel={data ? 'Look again' : 'Find my bills'}
      intro="Bills and subscriptions that repeat in your history, ready to track in one tap."
    >
      {data && (
        <>
          {data.crunch.length > 0 && (
            <AiCallout tone="warn" label="Cash could run short:">
              {data.crunch.map(c => `${format(parseISO(c.date), 'd MMM')} — ${c.reason}`).join(' · ')}
            </AiCallout>
          )}
          {data.bills.length === 0 && <AiNote>No repeating bills found in the last 6 months.</AiNote>}
          <AiList limit={4}>
            {data.bills.map(b => {
              const isTracked = b.alreadyTracked || tracked(b.label)
              return (
                <AiRow
                  key={b.label}
                  title={<>{b.label} <span className="num" style={{ color: 'var(--text-2)' }}>{formatCurrencyFull(b.amount)}</span></>}
                  detail={`Around the ${Math.round(b.dayOfMonth)}${ordinal(b.dayOfMonth)} · ${b.evidence}`}
                  right={LOCAL_AI && (
                    <button
                      onClick={() => add(b)}
                      disabled={isTracked || adding === b.label}
                      className={isTracked ? 'ai-chip ai-chip-good' : 'btn btn-sm'}
                      style={{ minWidth: 64 }}
                    >
                      {isTracked ? '✓ Tracked' : adding === b.label ? 'Adding…' : 'Track'}
                    </button>
                  )}
                />
              )
            })}
          </AiList>
        </>
      )}
    </AiCard>
  )
}

function ordinal(n: number): string {
  const d = Math.round(n)
  if (d % 100 >= 11 && d % 100 <= 13) return 'th'
  return ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[d % 10] ?? 'th'
}
