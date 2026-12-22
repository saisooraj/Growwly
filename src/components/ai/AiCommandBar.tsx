'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { format } from 'date-fns'
import { Sparkles, MessageCircle, CornerDownLeft } from 'lucide-react'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { useAiAction } from '@/hooks/useAi'
import { useAppStore } from '@/store/appStore'
import { useAuth } from '@/context/AuthContext'
import { savedChatSummary, describeSavedChat, type SavedChatSummary } from '@/lib/ai/local/savedChat'
import AddTransactionModal from '@/components/transactions/AddTransactionModal'
import type { CommandResult, ParsedEntry } from '@/lib/ai/features/types'
import { categoryLists } from '@/lib/ai/features/categories'
import AiSteps from './AiSteps'

/** Opens the command bar from anywhere (e.g. the floating AI button). */
export const OPEN_COMMAND_EVENT = 'growwly:command'

// Type anything: go to a page, log a transaction, get a quick answer, or hand off to Groowtt.
// Ctrl/Cmd+K or the floating AI button. Laptop only.
export default function AiCommandBar() {
  const router = useRouter()
  const pathname = usePathname()
  const settings = useAppStore(s => s.settings)
  const { user } = useAuth()
  const [savedChat, setSavedChat] = useState<SavedChatSummary | null>(null)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [entry, setEntry] = useState<ParsedEntry | null>(null)
  const { result, busy, error, steps, run, clear } = useAiAction<CommandResult>('command')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!LOCAL_AI) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(o => !o)
      }
      if (e.key === 'Escape') setOpen(false)
    }
    const onOpen = () => setOpen(true)
    window.addEventListener('keydown', onKey)
    window.addEventListener(OPEN_COMMAND_EVENT, onOpen)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener(OPEN_COMMAND_EVENT, onOpen)
    }
  }, [])

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 30)
      setSavedChat(user && pathname !== '/ai/chat' ? savedChatSummary(user.uid) : null)
    }
    else { setText(''); clear() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  if (!LOCAL_AI) return null

  const toChat = (q: string) => {
    setOpen(false)
    router.push(`/ai/chat?q=${encodeURIComponent(q)}`)
  }

  async function submit() {
    const q = text.trim()
    if (!q && savedChat && !busy) { setOpen(false); router.push('/ai/chat'); return }
    if (!q || busy) return
    const r = await run({ text: q, today: format(new Date(), 'yyyy-MM-dd'), page: pathname, ...categoryLists(settings?.customCategories) })
    if (!r) return
    if (r.kind === 'navigate' && r.href) { setOpen(false); router.push(r.href) }
    else if (r.kind === 'add') { setOpen(false); setEntry(r.entry) }
    else if (r.kind === 'chat') toChat(q)
  }

  return (
    <>
      {open && (
        <div
          onClick={() => setOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(8,6,20,.45)', backdropFilter: 'blur(4px)', display: 'flex', justifyContent: 'center', alignItems: 'flex-start', padding: '12vh 16px 16px' }}
        >
          <div
            onClick={e => e.stopPropagation()}
            role="dialog"
            aria-label="Ask Growwly"
            style={{ width: '100%', maxWidth: 560, background: 'var(--surface)', borderRadius: 18, boxShadow: '0 24px 64px rgba(0,0,0,.3)', border: '1px solid var(--border)', overflow: 'hidden' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderBottom: '1px solid var(--border)' }}>
              <Sparkles size={16} style={{ color: 'var(--brand)', flexShrink: 0 }} />
              <input
                ref={inputRef}
                value={text}
                onChange={e => setText(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') submit() }}
                placeholder="Go to a page, log “300 for food at Paragon”, or ask anything…"
                style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--text)' }}
              />
              {busy && <span className="gw-spin" style={{ width: 14, height: 14, border: '2px solid var(--brand)', borderTopColor: 'transparent', borderRadius: '50%', display: 'inline-block' }} />}
            </div>
            <div style={{ padding: '10px 14px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* Back to the chat kept in this browser, while nothing has been typed */}
              {savedChat && !text.trim() && !busy && !result && (
                <button
                  onClick={() => { setOpen(false); router.push('/ai/chat') }}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left', padding: '10px 12px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface-2)', cursor: 'pointer', font: 'inherit', color: 'var(--text)' }}
                >
                  <MessageCircle size={15} style={{ color: 'var(--brand)', flexShrink: 0 }} />
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <span style={{ display: 'block', fontSize: 13.5, fontWeight: 650 }}>Continue chat <span style={{ fontWeight: 500, color: 'var(--text-3)' }}>· {describeSavedChat(savedChat)}</span></span>
                    {savedChat.lastQuestion && (
                      <span style={{ display: 'block', fontSize: 12, color: 'var(--text-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Last asked: {savedChat.lastQuestion}</span>
                    )}
                  </span>
                  <CornerDownLeft size={13} style={{ color: 'var(--text-4)', flexShrink: 0 }} />
                </button>
              )}
              {busy && <AiSteps steps={steps} />}
              {error && <div style={{ fontSize: 12.5, color: 'var(--bad-ink)' }}>{error}</div>}
              {result?.kind === 'answer' && (
                <div style={{ fontSize: 13.5, color: 'var(--text)', lineHeight: 1.55 }}>{result.answer}</div>
              )}
              <button
                onClick={() => toChat(text.trim())}
                disabled={!text.trim()}
                className="btn btn-ghost btn-sm"
                style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <MessageCircle size={13} /> Ask Groowtt in chat instead
              </button>
              <div style={{ fontSize: 11, color: 'var(--text-4)' }}>Enter to run · Esc to close · ⌘K / Ctrl+K from anywhere</div>
            </div>
          </div>
        </div>
      )}

      {entry && (
        <AddTransactionModal
          open
          onClose={() => setEntry(null)}
          initialTab={entry.type}
          initialPrefill={{ amount: entry.amount || undefined, category: entry.category, date: entry.date, notes: entry.notes }}
        />
      )}
    </>
  )
}
