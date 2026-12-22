'use client'

import { Children, useState } from 'react'
import { formatDistanceToNowStrict, parseISO } from 'date-fns'
import { Sparkles, RefreshCw, ChevronDown, type LucideIcon } from 'lucide-react'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { claudeModelLabel } from '@/lib/ai/local/models'
import { formatUsage } from '@/lib/ai/local/format'
import type { SessionUsage } from '@/lib/ai/local/events'
import AiSteps from './AiSteps'
import AiCardChat from './AiCardChat'

// Room for the intro (two lines and a button) or four progress steps
const INTRO_HEIGHT = 112

interface Props {
  title: string
  icon?: LucideIcon
  /** When the shown result was made; omit for on-demand cards */
  generatedAt?: string
  model?: string
  stale?: boolean
  /** The saved result is still being read: show a placeholder of the same size */
  loading?: boolean
  busy?: boolean
  /** What Claude is doing while busy (from the useAi hooks) */
  steps?: string[]
  /** What the last run on this screen used */
  usage?: SessionUsage | null
  error?: string | null
  /** Generate / Refresh on the laptop; absent = no button */
  onGenerate?: () => void
  generateLabel?: string
  /** The result on show. Set = the card has a result (and offers "Ask about this") */
  ask?: unknown
  /** One line on what the card does, with a button to run it, shown until there's a result */
  intro?: string
  children?: React.ReactNode
}

// The frame every AI card shares. Built so nothing jumps: a placeholder while the saved result
// loads, progress drawn over the old result (or in the intro's place) while Claude works, and
// follow-up questions in a side panel rather than inside the card.
export default function AiCard({
  title, icon: Icon = Sparkles, generatedAt, model, stale, loading, busy, steps, usage, error,
  onGenerate, generateLabel, ask, intro, children,
}: Props) {
  const hasResult = ask != null
  const showIntro = !hasResult && !!intro && !loading
  const meta = [
    generatedAt && `${formatDistanceToNowStrict(parseISO(generatedAt))} ago`,
    model && claudeModelLabel(model),
  ].filter(Boolean).join(' · ')

  return (
    <div className="card ai-card" style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
      {/* Header: what it is, how fresh, refresh */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 32 }}>
        <div style={{
          width: 32, height: 32, borderRadius: 10, flexShrink: 0,
          background: 'var(--brand-soft)', color: 'var(--brand)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Icon size={16} />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</div>
          {(meta || stale) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--text-4)', marginTop: 1 }}>
              {meta && <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{meta}</span>}
              {stale && !busy && <span className="ai-chip ai-chip-warn">Data changed</span>}
            </div>
          )}
        </div>
        {LOCAL_AI && onGenerate && hasResult && (
          <button
            onClick={onGenerate}
            disabled={busy}
            className="ai-icon-btn"
            aria-label={generateLabel ?? 'Refresh'}
            title={generateLabel ?? 'Refresh'}
            style={stale && !busy ? { color: 'var(--warn-ink)', background: 'var(--warn-soft)' } : undefined}
          >
            <RefreshCw size={14} style={busy ? { animation: 'gw-spin .9s linear infinite' } : undefined} />
          </button>
        )}
      </div>

      {error && (
        <div style={{ fontSize: 12.5, color: 'var(--bad-ink)', background: 'var(--bad-soft)', padding: '8px 12px', borderRadius: 10, lineHeight: 1.5 }}>
          {error}
        </div>
      )}

      {/* Body */}
      {loading ? (
        <AiSkeleton />
      ) : showIntro ? (
        // Intro and progress share one fixed-height box, so pressing the button moves nothing
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, height: INTRO_HEIGHT, justifyContent: 'space-between' }}>
          {busy ? (
            <AiSteps steps={steps ?? []} />
          ) : (
            <>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-3)', lineHeight: 1.55 }}>{intro}</p>
              {LOCAL_AI && onGenerate && (
                <button onClick={onGenerate} className="btn-brand btn btn-sm" style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Sparkles size={13} /> {generateLabel ?? 'Generate'}
                </button>
              )}
            </>
          )}
        </div>
      ) : (
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, opacity: busy && hasResult ? 0.25 : 1, filter: busy && hasResult ? 'blur(1.5px)' : undefined, transition: 'opacity .2s, filter .2s', pointerEvents: busy && hasResult ? 'none' : undefined }}>
            {children}
          </div>
          {busy && hasResult && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'flex-start', paddingTop: 4 }}>
              <AiSteps steps={steps ?? []} />
            </div>
          )}
          {busy && !hasResult && <AiSteps steps={steps ?? []} />}
        </div>
      )}

      {/* Footer: follow-up questions and what the last run cost */}
      {LOCAL_AI && (hasResult || usage) && !loading && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingTop: 12, borderTop: '1px solid var(--border)', marginTop: 'auto' }}>
          {hasResult ? <AiCardChat title={title} about={ask} generatedAt={generatedAt} disabled={busy} /> : <span />}
          {usage && <span style={{ fontSize: 11, color: 'var(--text-4)', whiteSpace: 'nowrap' }}>{formatUsage(usage)}</span>}
        </div>
      )}
    </div>
  )
}

/** Small muted paragraph used inside AI cards */
export function AiNote({ children }: { children: React.ReactNode }) {
  return <p style={{ margin: 0, fontSize: 13, color: 'var(--text-2)', lineHeight: 1.6 }}>{children}</p>
}

/** The lead sentence of a result, a little larger than the rest */
export function AiLead({ children }: { children: React.ReactNode }) {
  return <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: 'var(--text)', lineHeight: 1.5, letterSpacing: '-0.005em' }}>{children}</p>
}

/** A highlighted takeaway at the end of a result */
export function AiCallout({ label, tone = 'brand', children }: { label?: string; tone?: 'brand' | 'warn'; children: React.ReactNode }) {
  return (
    <div style={{
      fontSize: 13, lineHeight: 1.55, padding: '10px 12px', borderRadius: 12,
      background: tone === 'warn' ? 'var(--warn-soft)' : 'var(--brand-soft)',
      color: tone === 'warn' ? 'var(--warn-ink)' : 'var(--brand-ink)',
    }}>
      {label && <strong>{label} </strong>}{children}
    </div>
  )
}

/** Shows the first `limit` rows and folds the rest behind "Show N more" */
export function AiList({ limit = 3, gap = 12, children }: { limit?: number; gap?: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const rows = Children.toArray(children)
  const hidden = rows.length - limit
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap }}>
      {open || hidden <= 0 ? rows : rows.slice(0, limit)}
      {hidden > 0 && (
        <button onClick={() => setOpen(o => !o)} className="ai-more">
          {open ? 'Show less' : `Show ${hidden} more`}
          <ChevronDown size={13} style={{ transform: open ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }} />
        </button>
      )}
    </div>
  )
}

/** A row in a result list: title, a line of detail, and an amount or action on the right */
export function AiRow({ title, detail, right, dot }: { title: React.ReactNode; detail?: React.ReactNode; right?: React.ReactNode; dot?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
      {dot && <span style={{ width: 8, height: 8, borderRadius: 999, background: dot, marginTop: 6, flexShrink: 0 }} />}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text)', lineHeight: 1.4 }}>{title}</div>
        {detail && <div style={{ fontSize: 12.5, color: 'var(--text-3)', lineHeight: 1.5, marginTop: 2 }}>{detail}</div>}
      </div>
      {right && <div style={{ flexShrink: 0, alignSelf: 'center' }}>{right}</div>}
    </div>
  )
}

function AiSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: INTRO_HEIGHT }} aria-hidden>
      {[92, 100, 76, 58].map((w, i) => <div key={i} className="ai-skel" style={{ width: `${w}%` }} />)}
    </div>
  )
}
