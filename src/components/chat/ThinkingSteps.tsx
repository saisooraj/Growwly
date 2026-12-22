'use client'

import { useEffect, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'

const SHOWN = 5

/** "8s" or "1m 05s" */
export function formatDuration(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000))
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
}

function StepList({ steps, live }: { steps: string[]; live: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {steps.map((step, i) => {
        const current = live && i === steps.length - 1
        return (
          <div key={i} className={live ? 'anim-in' : undefined} style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 13, lineHeight: '18px', color: current ? 'var(--text)' : 'var(--text-3)', fontWeight: current ? 550 : 400 }}>
            {current ? (
              <span style={{ width: 12, height: 12, border: '1.75px solid var(--brand)', borderTopColor: 'transparent', borderRadius: '50%', flexShrink: 0, animation: 'gw-spin .8s linear infinite' }} />
            ) : (
              <Check size={12} style={{ color: 'var(--good)', flexShrink: 0 }} />
            )}
            <span>{step}{current ? '…' : ''}</span>
          </div>
        )
      })}
    </div>
  )
}

// While Claude works on a reply: each step it has taken, the current one spinning, and a timer.
export default function ThinkingSteps({ steps, startedAt }: { steps: string[]; startedAt: number | null }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  const all = steps.length ? steps : ['Reading your question']
  const earlier = Math.max(0, all.length - SHOWN)

  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '4px 0' }}>
      <div style={{
        width: 30, height: 30, borderRadius: '50%', flexShrink: 0,
        background: 'linear-gradient(140deg, var(--brand-2), var(--brand))',
        display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, color: '#fff',
      }}>
        ✦
      </div>
      <div style={{
        background: 'var(--surface)', border: '1px solid var(--border)', boxShadow: 'var(--elev)',
        borderRadius: '18px 18px 18px 4px', padding: '11px 14px', minWidth: 220, maxWidth: '78%',
        display: 'flex', flexDirection: 'column', gap: 9,
      }} aria-live="polite">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, fontSize: 11, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--text-4)' }}>
          <span>Working on it</span>
          {startedAt && <span style={{ fontVariantNumeric: 'tabular-nums', letterSpacing: 0 }}>{formatDuration(now - startedAt)}</span>}
        </div>
        {earlier > 0 && <div style={{ fontSize: 12, color: 'var(--text-4)' }}>+{earlier} earlier {earlier === 1 ? 'step' : 'steps'}</div>}
        <StepList steps={all.slice(earlier)} live />
      </div>
    </div>
  )
}

// Above a finished reply: "Worked for 8s · 3 steps", opening to the steps it took.
export function ThoughtSummary({ thought }: { thought: { steps: string[]; ms: number } }) {
  const [open, setOpen] = useState(false)
  const n = thought.steps.length
  return (
    <div style={{ marginBottom: 6 }}>
      <button
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 5, border: 'none', background: 'none',
          padding: '2px 0', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, color: 'var(--text-3)',
        }}
      >
        <Check size={12} style={{ color: 'var(--good)' }} />
        Worked for {formatDuration(thought.ms)} · {n} {n === 1 ? 'step' : 'steps'}
        <ChevronDown size={12} style={{ transform: open ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }} />
      </button>
      {open && (
        <div style={{ margin: '6px 0 4px 6px', paddingLeft: 12, borderLeft: '2px solid var(--border)' }}>
          <StepList steps={thought.steps} live={false} />
        </div>
      )}
    </div>
  )
}
