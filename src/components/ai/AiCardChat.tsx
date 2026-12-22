'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MessageCircle, Send, X, Eraser, Leaf } from 'lucide-react'
import { useChat } from '@/hooks/useChat'
import { formatUsage } from '@/lib/ai/local/format'
import ChatBubble from '@/components/chat/ChatBubble'
import ThinkingSteps from '@/components/chat/ThinkingSteps'
import ActionConfirmCard from '@/components/chat/ActionConfirmCard'
import NextQuestions from '@/components/chat/NextQuestions'

const STARTERS = ['Why do you say that?', 'What should I do first?', 'Explain it simply']

interface Props {
  title: string
  /** What the card shows; Claude gets it with the first question */
  about: unknown
  generatedAt?: string
  disabled?: boolean
}

// "Ask about this": a Groowtt thread about what one AI card shows. Opens in a side panel (a
// bottom sheet on phones) so the card itself never changes size. Same Claude chat as /ai/chat:
// tools, confirm cards, suggested questions. One conversation per card, kept while the page is open.
export default function AiCardChat({ title, about, generatedAt, disabled }: Props) {
  const json = JSON.stringify(about) ?? ''
  const context = `The user is looking at the "${title}" card on the Growwly x Claude page` +
    `${generatedAt ? `, generated ${generatedAt}` : ''}. What it shows, as JSON: ${json}`
  const {
    messages, pendingAction, loading, confirming, steps, turnStartedAt, replying, sessionUsage,
    sendMessage, confirmAction, cancelAction, editPendingAction, clearMessages,
  } = useChat('claude', context)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const threadRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // A new result is a new subject: start the thread again
  useEffect(() => { clearMessages() }, [json, clearMessages])

  useEffect(() => {
    const el = threadRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [messages, steps, pendingAction])

  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => inputRef.current?.focus(), 250)
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => { clearTimeout(t); window.removeEventListener('keydown', onKey) }
  }, [open])

  const send = (q: string) => {
    if (!q.trim() || loading) return
    sendMessage(q.trim())
    setText('')
  }

  const asked = messages.filter(m => m.role === 'user').length
  const last = messages.at(-1)
  const lastAction = messages.filter(m => m.action).at(-1)
  const chips = loading || pendingAction ? null
    : messages.length === 0 ? STARTERS
    : last?.role === 'assistant' && last.suggestions?.length ? last.suggestions : null

  return (
    <>
      <button onClick={() => setOpen(true)} disabled={disabled} className="ai-ask-btn">
        <MessageCircle size={14} />
        {asked ? `Continue · ${asked} ${asked === 1 ? 'question' : 'questions'}` : 'Ask about this'}
      </button>

      {open && createPortal(
        <div className="ai-drawer-root" role="dialog" aria-modal="true" aria-label={`Ask about ${title}`}>
          <div className="ai-drawer-backdrop gw-overlay-in" onClick={() => setOpen(false)} />
          <div className="ai-drawer">
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
              <div style={{ width: 32, height: 32, borderRadius: 10, background: 'linear-gradient(140deg, var(--brand-2), var(--brand))', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <MessageCircle size={15} />
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--text-4)' }}>Ask about</div>
                <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</div>
              </div>
              {messages.length > 0 && (
                <button onClick={clearMessages} disabled={loading} className="ai-icon-btn" aria-label="Start over" title="Start over">
                  <Eraser size={14} />
                </button>
              )}
              <button onClick={() => setOpen(false)} className="ai-icon-btn" aria-label="Close" title="Close (Esc)">
                <X size={15} />
              </button>
            </div>

            {/* Thread */}
            <div ref={threadRef} style={{ flex: 1, overflowY: 'auto', overscrollBehavior: 'contain', padding: '16px 16px 8px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              {messages.length === 0 && !loading && (
                <div style={{ margin: 'auto 0', textAlign: 'center', padding: '24px 8px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                  <Leaf size={26} strokeWidth={2} color="var(--brand)" />
                  <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>What would you like to know?</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-3)', lineHeight: 1.55, maxWidth: 280 }}>
                    Groowtt has this card in front of it and can check anything against your data.
                  </div>
                </div>
              )}
              {messages.map(msg =>
                msg.role === 'assistant' && msg.action && pendingAction && msg.id === lastAction?.id ? (
                  <ActionConfirmCard
                    key={msg.id}
                    action={pendingAction}
                    onConfirm={confirmAction}
                    onCancel={cancelAction}
                    onEdit={editPendingAction}
                    loading={confirming}
                  />
                ) : (
                  <ChatBubble key={msg.id} message={msg} />
                ),
              )}
              {loading && !replying && <ThinkingSteps steps={steps} startedAt={turnStartedAt} />}
              {chips && <NextQuestions questions={chips} onPick={send} />}
            </div>

            {/* Input */}
            <div style={{ padding: '10px 16px 16px', borderTop: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--surface-2)', borderRadius: 14, padding: '4px 4px 4px 14px' }}>
                <input
                  ref={inputRef}
                  value={text}
                  onChange={e => setText(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') send(text) }}
                  placeholder="Ask a follow-up…"
                  disabled={loading}
                  style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', fontSize: 14, color: 'var(--text)', fontFamily: 'inherit', padding: '8px 0' }}
                />
                <button
                  onClick={() => send(text)}
                  disabled={loading || !text.trim()}
                  aria-label="Send"
                  style={{
                    width: 36, height: 36, borderRadius: 11, border: 'none', flexShrink: 0, cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: text.trim() && !loading ? 'var(--brand)' : 'var(--surface-3)',
                    color: text.trim() && !loading ? '#fff' : 'var(--text-4)', transition: 'background .15s',
                  }}
                >
                  <Send size={15} />
                </button>
              </div>
              {sessionUsage && (
                <div style={{ fontSize: 11, color: 'var(--text-4)', marginTop: 6, textAlign: 'right' }}>This thread: {formatUsage(sessionUsage)}</div>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
