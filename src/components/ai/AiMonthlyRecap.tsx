'use client'

import { format, parseISO } from 'date-fns'
import { CalendarCheck } from 'lucide-react'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { useSavedAi } from '@/hooks/useAi'
import { useAppStore } from '@/store/appStore'
import type { MonthlyRecap } from '@/lib/ai/features/types'
import AiCard, { AiNote, AiLead, AiCallout, AiList } from './AiCard'

// A written recap of the selected budget month: what changed, why, and one thing to do.
export default function AiMonthlyRecap() {
  const selectedMonth = useAppStore(s => s.selectedMonth)
  const { output, busy, error, steps, usage, generate, stale } = useSavedAi<MonthlyRecap>('monthly_recap')
  if (!LOCAL_AI && !output) return null
  const recap = output?.data
  const month = (m: string) => format(parseISO(`${m}-01`), 'MMMM')

  return (
    <AiCard
      icon={CalendarCheck}
      title={recap ? `${month(recap.month)} recap` : 'Monthly recap'}
      ask={recap}
      loading={output === undefined}
      generatedAt={output?.generatedAt} model={output?.model} stale={stale}
      busy={busy} steps={steps} usage={usage} error={error}
      onGenerate={() => generate({ month: selectedMonth })}
      generateLabel={`Recap ${month(selectedMonth)}`}
      intro="What changed this month against your usual, why, and one thing to do next."
    >
      {recap && (
        <>
          <AiLead>{recap.headline}</AiLead>
          <AiList limit={3} gap={8}>
            {recap.changes.map((c, i) => (
              <div key={i} style={{ display: 'flex', gap: 10, fontSize: 13, color: 'var(--text-2)', lineHeight: 1.5 }}>
                <span style={{ color: 'var(--brand)', fontWeight: 800 }}>•</span><span>{c}</span>
              </div>
            ))}
          </AiList>
          <AiNote>{recap.why}</AiNote>
          <AiCallout label="Next month:">{recap.oneThing}</AiCallout>
        </>
      )}
    </AiCard>
  )
}
