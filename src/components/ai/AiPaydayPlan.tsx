'use client'

import { Wallet } from 'lucide-react'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { useSavedAi } from '@/hooks/useAi'
import { formatCurrencyFull } from '@/lib/utils'
import type { PaydayPlan } from '@/lib/ai/features/types'
import AiCard, { AiNote, AiCallout } from './AiCard'

const SHADES = ['var(--brand)', 'var(--info)', 'var(--wants)', 'var(--warn)', 'var(--brand-2)', 'var(--info-2)']

// Claude's split of this cycle's free cash, with reasons, beside the Pulse's rule-based split.
export default function AiPaydayPlan() {
  const { output, busy, error, steps, usage, generate, stale } = useSavedAi<PaydayPlan>('payday_plan')
  if (!LOCAL_AI && !output) return null
  const plan = output?.data
  const total = plan ? plan.allocations.reduce((s, a) => s + Math.max(a.amount, 0), 0) || 1 : 1

  return (
    <AiCard
      icon={Wallet}
      title="Payday plan"
      ask={plan}
      loading={output === undefined}
      generatedAt={output?.generatedAt} model={output?.model} stale={stale}
      busy={busy} steps={steps} usage={usage} error={error}
      onGenerate={() => generate()}
      generateLabel={plan ? 'Plan again' : 'Plan this cycle'}
      intro="How to split this cycle's free cash across goals, bills and borrowings."
    >
      {plan && (
        <>
          <div>
            <div style={{ fontSize: 11.5, color: 'var(--text-4)', fontWeight: 600 }}>Free cash this cycle</div>
            <div className="num" style={{ fontSize: 24, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.02em' }}>{formatCurrencyFull(Math.round(plan.freeCash))}</div>
          </div>
          {/* The split at a glance */}
          <div style={{ display: 'flex', height: 8, borderRadius: 999, overflow: 'hidden', gap: 2 }}>
            {plan.allocations.map((a, i) => (
              <div key={i} title={a.label} style={{ flex: Math.max(a.amount, 0) / total, background: SHADES[i % SHADES.length] }} />
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {plan.allocations.map((a, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                <span style={{ width: 8, height: 8, borderRadius: 3, background: SHADES[i % SHADES.length], marginTop: 6, flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text)' }}>{a.label}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-3)', lineHeight: 1.45 }}>{a.reason}</div>
                </div>
                <div className="num" style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap' }}>{formatCurrencyFull(Math.round(a.amount))}</div>
              </div>
            ))}
          </div>
          <AiNote>{plan.summary}</AiNote>
          {plan.warnings.length > 0 && <AiCallout tone="warn" label="Heads up:">{plan.warnings.join(' ')}</AiCallout>}
        </>
      )}
    </AiCard>
  )
}
