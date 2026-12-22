'use client'

import { Check } from 'lucide-react'

const SHOWN = 4

// What Claude is doing while a card is generating: finished steps ticked, the current one spinning.
// Only the last few are shown, so a long run doesn't grow the card.
export default function AiSteps({ steps }: { steps: string[] }) {
  const all = steps.length ? steps : ['Starting Claude']
  const earlier = Math.max(0, all.length - SHOWN)
  const shown = all.slice(earlier)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, minHeight: 4 * 19 + 3 * 7 }} aria-live="polite">
      {shown.map((step, i) => {
        const current = i === shown.length - 1
        return (
          <div key={earlier + i} className="anim-in" style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 13, lineHeight: '19px', color: current ? 'var(--text)' : 'var(--text-4)', fontWeight: current ? 550 : 400 }}>
            {current ? (
              <span style={{ width: 12, height: 12, border: '1.75px solid var(--brand)', borderTopColor: 'transparent', borderRadius: '50%', display: 'inline-block', flexShrink: 0, animation: 'gw-spin .8s linear infinite' }} />
            ) : (
              <Check size={12} style={{ color: 'var(--good)', flexShrink: 0 }} />
            )}
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {step}{current ? '…' : ''}
            </span>
          </div>
        )
      })}
    </div>
  )
}
