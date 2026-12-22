'use client'

import { format, parseISO } from 'date-fns'
import { MessageSquareText } from 'lucide-react'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { useSavedAi } from '@/hooks/useAi'
import { useAppStore } from '@/store/appStore'
import type { SpendingExplanation } from '@/lib/ai/features/types'
import AiCard, { AiLead, AiList } from './AiCard'

// The month's spending explained in words, with each category read as a need or a want.
export default function AiSpendingExplanation() {
  const selectedMonth = useAppStore(s => s.selectedMonth)
  const { output, busy, error, steps, usage, generate, stale } = useSavedAi<SpendingExplanation>('spending_explanation')
  if (!LOCAL_AI && !output) return null
  const data = output?.data
  const month = (m: string) => format(parseISO(`${m}-01`), 'MMMM')
  const wants = data?.buckets.filter(b => b.bucket !== 'need') ?? []
  const needs = data?.buckets.filter(b => b.bucket === 'need') ?? []

  return (
    <AiCard
      icon={MessageSquareText}
      title={data ? `${month(data.month)} in words` : 'Your spending in words'}
      ask={data}
      loading={output === undefined}
      generatedAt={output?.generatedAt} model={output?.model} stale={stale}
      busy={busy} steps={steps} usage={usage} error={error}
      onGenerate={() => generate({ month: selectedMonth })}
      generateLabel={`Explain ${month(selectedMonth)}`}
      intro="Where the money went this month, in plain words, with needs and wants told apart."
    >
      {data && (
        <>
          <AiLead>{data.summary}</AiLead>
          <AiList limit={3} gap={8}>
            {data.highlights.map((h, i) => (
              <div key={i} style={{ display: 'flex', gap: 10, fontSize: 13, color: 'var(--text-2)', lineHeight: 1.5 }}>
                <span style={{ color: 'var(--brand)', fontWeight: 800 }}>•</span><span>{h}</span>
              </div>
            ))}
          </AiList>
          {[{ label: 'Needs', list: needs, bg: 'var(--surface-2)', ink: 'var(--text-2)' }, { label: 'Wants', list: wants, bg: 'var(--wants-soft)', ink: 'var(--wants-ink)' }]
            .filter(g => g.list.length)
            .map(g => (
              <div key={g.label} style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-4)', width: 44, flexShrink: 0 }}>{g.label}</span>
                {g.list.map(b => (
                  <span key={b.category} title={b.reason} className="ai-chip" style={{ background: g.bg, color: g.ink }}>{b.category}</span>
                ))}
              </div>
            ))}
        </>
      )}
    </AiCard>
  )
}
