'use client'

import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import toast from 'react-hot-toast'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { useSavedAi } from '@/hooks/useAi'
import { useAuth } from '@/context/AuthContext'
import { useAppStore } from '@/store/appStore'
import { setBudget } from '@/lib/firestore'
import { formatCurrencyFull } from '@/lib/utils'
import type { BudgetSuggestions } from '@/lib/ai/features/types'
import { Target } from 'lucide-react'
import AiCard, { AiNote, AiList, AiRow } from './AiCard'

// Suggested category budgets from recent spending and the income target. Each one is applied
// only when the user taps Apply.
export default function AiBudgetSuggestions() {
  const { user } = useAuth()
  const selectedMonth = useAppStore(s => s.selectedMonth)
  const budgets = useAppStore(s => s.budgets)
  const { output, busy, error, steps, usage, generate, stale } = useSavedAi<BudgetSuggestions>('budget_suggestions')
  const [applying, setApplying] = useState<string | null>(null)
  if (!LOCAL_AI && !output) return null
  const data = output?.data

  const planned = (category: string) =>
    budgets.find(b => b.month === data?.month && b.category === category && !b.kind)?.planned

  async function apply(category: string, amount: number) {
    if (!user || !data) return
    setApplying(category)
    try {
      await setBudget(user.uid, data.month, category, amount)
      toast.success(`${category} budget set to ${formatCurrencyFull(amount)}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not set the budget')
    } finally {
      setApplying(null)
    }
  }

  return (
    <AiCard
      icon={Target}
      ask={data}
      loading={output === undefined}
      title={data ? `Budgets for ${format(parseISO(`${data.month}-01`), 'MMMM')}` : 'Suggested budgets'}
      generatedAt={output?.generatedAt}
      model={output?.model}
      stale={stale}
      busy={busy} steps={steps} usage={usage}
      error={error}
      onGenerate={() => generate({ month: selectedMonth })}
      generateLabel={`Suggest for ${format(parseISO(`${selectedMonth}-01`), 'MMMM')}`}
      intro="A budget for each category from your last few months and your income target. Apply the ones you like."
    >
      {data && (
        <>
          <AiNote>{data.note}</AiNote>
          <AiList limit={4}>
            {data.suggestions.map(s => {
              const now = planned(s.category)
              const applied = now === s.amount
              return (
                <AiRow
                  key={s.category}
                  title={<>{s.category} <span className="num" style={{ color: 'var(--brand-ink)' }}>{formatCurrencyFull(s.amount)}</span></>}
                  detail={<>{now !== undefined && !applied && <span style={{ color: 'var(--text-4)' }}>Now {formatCurrencyFull(now)} · </span>}{s.reason}</>}
                  right={LOCAL_AI && (
                    <button
                      onClick={() => apply(s.category, s.amount)}
                      disabled={applied || applying === s.category}
                      className={applied ? 'ai-chip ai-chip-good' : 'btn btn-sm'}
                      style={{ minWidth: 64 }}
                    >
                      {applied ? '✓ Applied' : applying === s.category ? 'Saving…' : 'Apply'}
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
