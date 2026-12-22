'use client'

import Link from 'next/link'
import { Lightbulb, ArrowUpRight } from 'lucide-react'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { useSavedAi } from '@/hooks/useAi'
import type { DailyInsights } from '@/lib/ai/features/types'
import AiCard, { AiList } from './AiCard'

const TONE = {
  act:   { dot: 'var(--bad)',  bg: 'var(--bad-soft)',  ink: 'var(--bad-ink)',  label: 'Act' },
  watch: { dot: 'var(--warn)', bg: 'var(--warn-soft)', ink: 'var(--warn-ink)', label: 'Watch' },
  good:  { dot: 'var(--good)', bg: 'var(--good-soft)', ink: 'var(--good-ink)', label: 'Good' },
} as const

// Claude's three things worth knowing today. Generated on the laptop, shown read-only in production.
export default function AiDailyInsights() {
  const { output, busy, error, steps, usage, generate, stale } = useSavedAi<DailyInsights>('daily_insights')
  if (!LOCAL_AI && !output) return null

  return (
    <AiCard
      icon={Lightbulb}
      title="Today's insights"
      ask={output?.data}
      loading={output === undefined}
      generatedAt={output?.generatedAt}
      model={output?.model}
      stale={stale}
      busy={busy} steps={steps} usage={usage}
      error={error}
      onGenerate={() => generate()}
      generateLabel={output ? 'Refresh' : 'Get today’s insights'}
      intro="The things worth knowing about your money right now. Also shown in AI mode on the dashboard’s Smart Insights."
    >
      {output && <AiList limit={3}>{output.data.insights.map((i, n) => {
        const tone = TONE[i.severity]
        return (
          <div key={n} style={{ display: 'flex', gap: 12, padding: 12, borderRadius: 14, background: 'var(--surface-2)' }}>
            <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.05em', textTransform: 'uppercase', padding: '3px 7px', borderRadius: 6, background: tone.bg, color: tone.ink, height: 'fit-content', flexShrink: 0 }}>
              {tone.label}
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 13.5, fontWeight: 650, color: 'var(--text)', lineHeight: 1.4 }}>{i.title}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-3)', lineHeight: 1.5, marginTop: 3 }}>{i.detail}</div>
            </div>
            {i.href && (
              <Link href={i.href} aria-label="Open" className="ai-icon-btn" style={{ alignSelf: 'center' }}>
                <ArrowUpRight size={14} />
              </Link>
            )}
          </div>
        )
      })}</AiList>}
    </AiCard>
  )
}
