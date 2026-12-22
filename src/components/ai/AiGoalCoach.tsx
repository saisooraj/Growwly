'use client'

import { Flag } from 'lucide-react'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { useAiAction } from '@/hooks/useAi'
import { formatCurrencyFull } from '@/lib/utils'
import type { GoalCoaching } from '@/lib/ai/features/types'
import AiCard, { AiLead, AiCallout, AiList, AiRow } from './AiCard'

// How much a month each goal needs, whether that fits free cash, and which to fund first.
export default function AiGoalCoach() {
  const { result, busy, error, steps, usage, run } = useAiAction<GoalCoaching>('goal_coach')
  if (!LOCAL_AI) return null

  return (
    <AiCard
      icon={Flag} title="Goal coach" ask={result}
      busy={busy} steps={steps} usage={usage} error={error}
      onGenerate={() => run()} generateLabel={result ? 'Coach me again' : 'Coach me'}
      intro="What each goal needs a month, whether it fits, and which to fund first."
    >
      {result && (
        <>
          <AiCallout label="Fund first:">{result.fundFirst}</AiCallout>
          <AiList limit={3}>
            {result.goals.map(g => (
              <AiRow
                key={g.name}
                dot={g.onTrack ? 'var(--good)' : 'var(--warn)'}
                title={<>{g.name} <span style={{ fontSize: 11.5, fontWeight: 600, color: g.onTrack ? 'var(--good-ink)' : 'var(--warn-ink)' }}>{g.onTrack ? 'on track' : 'behind'}</span></>}
                detail={g.advice}
                right={<span className="num" style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap' }}>{formatCurrencyFull(Math.round(g.monthlyNeeded))}<span style={{ color: 'var(--text-4)', fontWeight: 500 }}>/mo</span></span>}
              />
            ))}
          </AiList>
          <AiLead>{result.summary}</AiLead>
        </>
      )}
    </AiCard>
  )
}
