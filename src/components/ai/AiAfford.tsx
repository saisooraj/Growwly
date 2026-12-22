'use client'

import { useState } from 'react'
import { ShoppingBag, ArrowRight } from 'lucide-react'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { useAiAction } from '@/hooks/useAi'
import type { AffordAnswer } from '@/lib/ai/features/types'
import AiCard, { AiList } from './AiCard'
import { AiInput } from './AiInput'

const VERDICT = {
  yes:  { label: 'Yes',  emoji: '👍', bg: 'var(--good-soft)', ink: 'var(--good-ink)' },
  wait: { label: 'Wait', emoji: '⏳', bg: 'var(--warn-soft)', ink: 'var(--warn-ink)' },
  no:   { label: 'No',   emoji: '✋', bg: 'var(--bad-soft)',  ink: 'var(--bad-ink)' },
} as const

const EXAMPLES = ['Headphones for ₹8,000', 'A ₹25,000 trip next month', 'Dinner out for ₹3,000']

// "Can I afford this?" — checked against free cash, bills before payday, budgets and goals.
// On-demand and laptop only; nothing is saved.
export default function AiAfford() {
  const [question, setQuestion] = useState('')
  const [asked, setAsked] = useState('')
  const { result, busy, error, steps, usage, run } = useAiAction<AffordAnswer>('can_i_afford')
  if (!LOCAL_AI) return null

  const ask = (q = question) => {
    if (!q.trim() || busy) return
    setQuestion(q)
    setAsked(q.trim())
    run({ question: q.trim() })
  }
  const v = result ? VERDICT[result.verdict] : null

  return (
    <AiCard icon={ShoppingBag} title="Can I afford it?" ask={result ? { question: asked, answer: result } : null} busy={busy} steps={steps} usage={usage} error={error}>
      <AiInput value={question} onChange={setQuestion} onSubmit={() => ask()} placeholder="What are you thinking of buying?" busy={busy} icon={ArrowRight} />
      {!result && !busy && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {EXAMPLES.map(e => <button key={e} onClick={() => ask(e)} className="ai-chip ai-chip-btn">{e}</button>)}
        </div>
      )}
      {result && v && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, background: v.bg }}>
            <span style={{ fontSize: 26, lineHeight: 1 }}>{v.emoji}</span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase', color: v.ink }}>{v.label}</div>
              <div style={{ fontSize: 14, fontWeight: 650, color: 'var(--text)', lineHeight: 1.4 }}>{result.headline}</div>
            </div>
          </div>
          <AiList limit={3} gap={8}>
            {result.reasons.map((r, i) => (
              <div key={i} style={{ display: 'flex', gap: 10, fontSize: 13, color: 'var(--text-2)', lineHeight: 1.5 }}>
                <span style={{ color: 'var(--brand)', fontWeight: 800 }}>•</span><span>{r}</span>
              </div>
            ))}
          </AiList>
        </>
      )}
    </AiCard>
  )
}
