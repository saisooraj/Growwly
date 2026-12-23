'use client'

// The Groowtt chat screen, shared by two pages:
//   /chat     engine="groq"   — the app's chat, the same on the laptop and in production
//   /ai/chat  engine="claude" — Groowtt on the Claude CLI (laptop only): photos, usage, new topic, edit before confirm

import { useRef, useEffect, useState, KeyboardEvent, useLayoutEffect } from 'react'
import ChatBubble from '@/components/chat/ChatBubble'
import NextQuestions from '@/components/chat/NextQuestions'
import ThinkingSteps from '@/components/chat/ThinkingSteps'
import { formatUsage } from '@/lib/ai/local/format'
import ActionConfirmCard from '@/components/chat/ActionConfirmCard'
import TypingIndicator from '@/components/chat/TypingIndicator'
import ChatbotSettingsModal from '@/components/chat/ChatbotSettingsModal'
import ChatMemoryButton from '@/components/ai/ChatMemoryButton'
import { useChat, type ChatPhoto } from '@/hooks/useChat'
import { useAppStore } from '@/store/appStore'
import { resizeForUpload } from '@/lib/ocr/resizeImage'
import { imageForAi } from '@/lib/ai/local/runFeature'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Paperclip, X, HardDrive, Leaf } from 'lucide-react'
import { hasInAppPrevious } from '@/lib/navHistory'
import { formatDistanceToNowStrict } from 'date-fns'
import toast from 'react-hot-toast'
import { useAuth } from '@/context/AuthContext'
import { claudeModelLabel } from '@/lib/ai/local/models'
import type { ChatEngine } from '@/hooks/useChat'
import { Send, RotateCcw, TrendingUp, PiggyBank, CircleDollarSign, BarChart3, Settings2, Eraser } from 'lucide-react'
import { CatOr } from '@/components/ui/Cat'

// Round icon button for the top bar (same look as the header buttons on the new pages)
const ICON_BTN: React.CSSProperties = {
  width: 36, height: 36, borderRadius: '50%', flexShrink: 0, padding: 0,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-2)', cursor: 'pointer',
}

const INPUT_MAX_HEIGHT = 200   // about 8 lines; longer text scrolls inside the box
// Layout effect in the browser (no flicker while typing), plain effect on the server (no warning)
const useBrowserLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

// ── Quick suggestion chips ────────────────────────────────────────────────────
const QUICK_PROMPTS = [
  { icon: TrendingUp,        label: 'This month',    text: 'Give me a summary of my spending this month.' },
  { icon: BarChart3,         label: 'Top categories', text: 'Which categories did I spend the most on this month?' },
  { icon: CircleDollarSign,  label: 'vs Last month',  text: 'Compare my spending this month vs last month.' },
  { icon: PiggyBank,         label: 'Savings',        text: 'How are my savings goals and emergency fund progressing?' },
]

// ── Welcome / empty state ─────────────────────────────────────────────────────
function WelcomeScreen({ engine, onQuickPrompt }: { engine: ChatEngine; onQuickPrompt: (text: string) => void }) {
  return (
    <div style={{
      flex: 1, display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      padding: '32px 20px', textAlign: 'center', gap: 22,
    }}>
      {/* Groowtt avatar */}
      <div style={{ position: 'relative', display: 'inline-flex' }}>
        <CatOr mood="chat" size={136}><div style={{
          width: 72, height: 72, borderRadius: 24,
          background: 'linear-gradient(140deg, var(--brand-2), var(--brand))',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 12px 32px -8px var(--brand)',
        }}>
          <Leaf size={34} strokeWidth={2} color="#fff" />
        </div></CatOr>
      </div>

      <div>
        <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.2 }}>
          Hey, I&apos;m Groowtt
        </div>
        <div style={{ fontSize: 13.5, color: 'var(--text-3)', maxWidth: 300, lineHeight: 1.65, marginTop: 6 }}>
          Your AI finance assistant. Ask me anything about your money — spending, savings, budgets, or to log a transaction.
        </div>
      </div>

      {/* Quick prompts */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, width: '100%', maxWidth: 420 }}>
        {QUICK_PROMPTS.map(({ icon: Icon, label, text }) => (
          <button
            key={label}
            onClick={() => onQuickPrompt(text)}
            className="pressable"
            style={{
              display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 10,
              padding: '14px', borderRadius: 20, minWidth: 0,
              background: 'var(--surface)', border: '1px solid transparent',
              cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit',
              boxShadow: '0 1px 2px rgba(28,27,24,0.05), 0 12px 32px -14px rgba(28,27,24,0.14)',
              transition: 'background .12s',
            }}
            onMouseEnter={e => (e.currentTarget.style.background = 'var(--surface-2)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'var(--surface)')}
          >
            <span style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--brand-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Icon size={16} style={{ color: 'var(--brand-ink)' }} />
            </span>
            <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
              <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>{label}</span>
              <span style={{ fontSize: 12, color: 'var(--text-3)', lineHeight: 1.4 }}>{text}</span>
            </span>
          </button>
        ))}
      </div>

      <div style={{ fontSize: 11.5, color: 'var(--text-4)', maxWidth: 280, lineHeight: 1.6 }}>
        {engine === 'groq' ? 'To answer, your question and a summary of your finances are sent to Groq, an AI service.' : 'To answer, your question and your Growwly data are sent to Claude.'}{' '}
        <Link href="/privacy" style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: 2 }}>What&apos;s shared</Link>
      </div>
    </div>
  )
}

// ── Chat screen ───────────────────────────────────────────────────────────────
// A quiet note at the top of the Claude chat: it lives in this browser, and whether it was just
// brought back (after a reload or a trip to another page)
function SavedLocallyLabel({ restoredFrom }: { restoredFrom: number | null }) {
  const ago = restoredFrom
    ? Date.now() - restoredFrom < 60_000 ? 'just now' : `${formatDistanceToNowStrict(restoredFrom)} ago`
    : null
  return (
    <div
      title="This conversation is kept in this browser's local storage so it survives reloads and page changes. It isn't uploaded anywhere. Clear removes it."
      style={{
        alignSelf: 'center', display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%',
        padding: '4px 11px', borderRadius: 999, background: 'var(--surface-2)',
        fontSize: 11.5, fontWeight: 600, color: 'var(--text-3)', lineHeight: 1.35, textAlign: 'center',
      }}
    >
      <HardDrive size={12} style={{ flexShrink: 0 }} />
      <span>
        {ago
          ? <>Restored from this browser · last message {ago}</>
          : <>Saved in this browser only · Clear removes it</>}
      </span>
    </div>
  )
}

export default function ChatScreen({ engine }: { engine: ChatEngine }) {
  const claude = engine === 'claude'
  const { user } = useAuth()
  const {
    messages, pendingAction, loading, confirming, activity, replying, steps, turnStartedAt,
    providerConfig, sendMessage, confirmAction, cancelAction,
    clearMessages, updateProviderConfig, editPendingAction, newTopic, sessionUsage, restored, kept, restoredFrom,
  } = useChat(engine)

  const router = useRouter()
  // Phones: ← goes back to the page Chat was opened from, or to Overview when Chat was opened directly
  const goBack = () => { if (hasInAppPrevious()) router.back(); else router.push('/') }
  const [input, setInput]             = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Claude chat: reload the memory count after each reply, which may have added to it
  const [memoryKey, setMemoryKey] = useState(0)
  const wasLoading = useRef(false)
  useEffect(() => {
    if (wasLoading.current && !loading) setMemoryKey(k => k + 1)
    wasLoading.current = loading
  }, [loading])
  const messagesEndRef                = useRef<HTMLDivElement>(null)
  const textareaRef                   = useRef<HTMLTextAreaElement>(null)
  const photoInputRef                 = useRef<HTMLInputElement>(null)
  const [photo, setPhoto]             = useState<ChatPhoto | null>(null)   // Claude engine only
  const initialized                   = useAppStore(s => s.initialized)
  const askedFromUrl                  = useRef(false)

  // Auto-scroll to latest message. A chat restored on load jumps straight to the end
  const scrolledOnce = useRef(false)
  useEffect(() => {
    if (!messages.length) { scrolledOnce.current = false; return }
    messagesEndRef.current?.scrollIntoView({ behavior: scrolledOnce.current ? 'smooth' : 'auto' })
    scrolledOnce.current = true
  }, [messages, loading, steps])   // steps: keep the live checklist in view as it grows

  // ?q=… (from the command bar): ask it once the data has loaded
  useEffect(() => {
    if (!user || !initialized || !restored || askedFromUrl.current) return
    const q = new URLSearchParams(window.location.search).get('q')?.trim()
    if (!q) return
    askedFromUrl.current = true
    window.history.replaceState(null, '', window.location.pathname)
    sendMessage(q)
  }, [user, initialized, restored, sendMessage])

  async function attachPhoto(file: File | undefined) {
    if (!file) return
    if (!file.type.startsWith('image/')) { toast.error("That doesn't look like a photo"); return }
    try {
      setPhoto(await imageForAi(await resizeForUpload(file)))
    } catch {
      toast.error("Couldn't read that photo")
    }
  }

  const handleSend = () => {
    const text = input.trim() || (photo ? 'What should I log from this?' : '')
    if (!text || loading || confirming) return
    setInput('')
    sendMessage(text, photo ?? undefined)
    setPhoto(null)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => setInput(e.target.value)

  // Grow the box with the text (wrapped lines included) up to INPUT_MAX_HEIGHT, then scroll
  useBrowserLayoutEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, INPUT_MAX_HEIGHT)}px`
    el.style.overflowY = el.scrollHeight > INPUT_MAX_HEIGHT ? 'auto' : 'hidden'
  }, [input])

  const hasMessages = messages.length > 0

  return (
    <>
      <div style={{
        display: 'flex', flexDirection: 'column',
        flex: 1, minHeight: 0,
        overflow: 'hidden',
        background: 'var(--bg)',
      }}>

        {/* ── Top bar: the screen's only header (the app header is hidden here); clears the notch on phones ── */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: 'calc(10px + env(safe-area-inset-top, 0px)) 16px 10px', borderBottom: '1px solid var(--border)',
          background: 'var(--surface)', flexShrink: 0,
          gap: 10,
        }}>
          {/* Identity (the laptop-only Claude chat keeps a way back to its hub) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {!claude && (
              <button type="button" onClick={goBack} aria-label="Back" title="Back" className="chat-back pressable" style={ICON_BTN}>
                <ArrowLeft size={17} strokeWidth={2.2} />
              </button>
            )}
            {claude && (
              <Link href="/ai" aria-label="Back to Growwly x Claude" title="Back to Growwly x Claude" className="pressable"
                style={{ width: 34, height: 34, borderRadius: 10, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-2)' }}>
                <ArrowLeft size={16} strokeWidth={2.2} />
              </Link>
            )}
            <div style={{
              width: 34, height: 34, borderRadius: 12, flexShrink: 0,
              background: 'linear-gradient(140deg, var(--brand-2), var(--brand))',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <CatOr mood="head" size={27} sticker><Leaf size={18} strokeWidth={2} color="#fff" /></CatOr>
            </div>
            <div>
              <span style={{ fontSize: 15, fontWeight: 800, letterSpacing: '-0.02em' }}>Groowtt</span>
              <div style={{ fontSize: 11, color: 'var(--text-3)' }}>
                {claude
                  ? `Claude ${claudeModelLabel(providerConfig.claudeModel)} · local`
                  : 'Your money assistant'}
              </div>
              {claude && sessionUsage && (
                <div
                  style={{ fontSize: 11, color: 'var(--text-4)' }}
                  title="This conversation so far: tokens read and written, and its API-price estimate. Your Claude plan isn't billed per token. Each follow-up re-reads the conversation, so start a new topic when you change subject."
                >
                  Session {formatUsage(sessionUsage)}
                </div>
              )}
            </div>
          </div>

          {/* Actions */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {claude && sessionUsage && (
              <button
                onClick={newTopic}
                disabled={loading}
                className="btn btn-ghost btn-sm"
                style={{ display: 'flex', alignItems: 'center', gap: 5 }}
                title="Start a fresh context: Claude forgets this conversation, the messages stay on screen"
              >
                <Eraser size={13} />
                <span style={{ fontSize: 12 }}>New topic</span>
              </button>
            )}
            {hasMessages && (
              <button
                type="button"
                onClick={clearMessages}
                className="pressable"
                style={ICON_BTN}
                aria-label="Clear conversation"
                title="Clear conversation"
              >
                <RotateCcw size={16} />
              </button>
            )}
            {claude && <ChatMemoryButton refreshKey={memoryKey} />}
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="pressable"
              style={ICON_BTN}
              aria-label="Groowtt settings: choose the AI model"
              title="Groowtt settings: choose the AI model"
            >
              <Settings2 size={16} />
            </button>
          </div>
        </div>

        {/* ── Messages area ── */}
        <div style={{
          flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', overflowX: 'hidden',
          display: 'flex', flexDirection: 'column',
          padding: '16px 14px 8px',
          gap: 14,
        }}>
          {!hasMessages && !loading && restored && (
            <WelcomeScreen engine={engine} onQuickPrompt={text => sendMessage(text)} />
          )}

          {kept && hasMessages && <SavedLocallyLabel restoredFrom={restoredFrom} />}

          {messages.map(msg => {
            // Replace the assistant message that carries the pending action with the confirm card
            if (
              msg.role === 'assistant' &&
              msg.action &&
              pendingAction &&
              msg.action.type === pendingAction.type &&
              msg.id === messages.filter(m => m.action).at(-1)?.id
            ) {
              return (
                <ActionConfirmCard
                  key={msg.id}
                  action={pendingAction}
                  onConfirm={confirmAction}
                  onCancel={cancelAction}
                  onEdit={claude ? editPendingAction : undefined}
                  loading={confirming}
                />
              )
            }
            return <ChatBubble key={msg.id} message={msg} />
          })}

          {claude && !loading && !pendingAction && (() => {
            const last = messages.at(-1)
            return last?.role === 'assistant' && last.suggestions?.length
              ? <NextQuestions questions={last.suggestions} onPick={q => sendMessage(q)} />
              : null
          })()}

          {loading && !replying && (claude ? <ThinkingSteps steps={steps} startedAt={turnStartedAt} /> : <TypingIndicator label={activity} />)}

          <div ref={messagesEndRef} style={{ height: 4 }} />
        </div>

        {/* ── Input bar ── */}
        <div className="chat-input-bar" style={{
          flexShrink: 0,
          padding: '10px 14px 16px',
          borderTop: '1px solid var(--border)',
          background: 'var(--bg)',
        }}>
          {photo && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`data:${photo.mediaType};base64,${photo.base64}`} alt="Attached photo" style={{ width: 44, height: 44, borderRadius: 10, objectFit: 'cover', border: '1px solid var(--border)' }} />
              <span style={{ fontSize: 12, color: 'var(--text-3)' }}>Photo attached</span>
              <button onClick={() => setPhoto(null)} className="btn btn-ghost btn-sm" aria-label="Remove photo"><X size={13} /></button>
            </div>
          )}
          <div
            style={{
              display: 'flex', alignItems: 'flex-end', gap: 10,
              background: 'var(--surface)',
              border: '1.5px solid var(--border)',
              borderRadius: 22,
              padding: '6px 6px 6px 14px',
              boxShadow: 'var(--elev)',
              transition: 'border-color .15s',
            }}
            onFocus={e => (e.currentTarget.style.borderColor = 'var(--brand)')}
            onBlur={e => (e.currentTarget.style.borderColor = 'var(--border)')}
          >
            {claude && (
              <>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={e => { attachPhoto(e.target.files?.[0]); e.target.value = '' }}
                />
                <button
                  onClick={() => photoInputRef.current?.click()}
                  disabled={loading || confirming}
                  aria-label="Attach a photo"
                  title="Attach a receipt or screenshot"
                  style={{ width: 30, height: 38, border: 'none', background: 'transparent', color: 'var(--text-3)', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', marginLeft: -6 }}
                >
                  <Paperclip size={17} />
                </button>
              </>
            )}
            <textarea
              ref={textareaRef}
              value={input}
              onChange={handleInput}
              onKeyDown={handleKeyDown}
              rows={1}
              placeholder="Ask Groowtt about your finances…"
              disabled={loading || confirming}
              style={{
                flex: 1, border: 'none', outline: 'none', background: 'transparent',
                fontSize: 14, lineHeight: 1.55, resize: 'none', fontFamily: 'inherit',
                color: 'var(--text)', padding: '4px 0', minHeight: 26, maxHeight: INPUT_MAX_HEIGHT,
                alignSelf: 'center',
              }}
            />
            <button
              onClick={handleSend}
              disabled={(!input.trim() && !photo) || loading || confirming}
              style={{
                width: 38, height: 38, borderRadius: 13, border: 'none', flexShrink: 0,
                background: ((!input.trim() && !photo) || loading || confirming) ? 'var(--surface-2)' : 'var(--brand)',
                color: ((!input.trim() && !photo) || loading || confirming) ? 'var(--text-4)' : '#fff',
                cursor: ((!input.trim() && !photo) || loading || confirming) ? 'not-allowed' : 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'background .15s, color .15s',
              }}
            >
              {loading
                ? <span style={{ width: 14, height: 14, border: '2.5px solid currentColor', borderTopColor: 'transparent', borderRadius: '50%', animation: 'gw-spin .7s linear infinite', display: 'inline-block' }} />
                : <Send size={15} strokeWidth={2.2} />
              }
            </button>
          </div>

          <div style={{ textAlign: 'center', marginTop: 7, fontSize: 11, color: 'var(--text-4)' }}>
            Finance questions only · Enter to send · Shift+Enter for new line
          </div>
        </div>
      </div>

      {/* ── Settings modal ── */}
      {user && (
        <ChatbotSettingsModal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          userId={user.uid}
          engine={engine}
          onSave={cfg => {
            updateProviderConfig(cfg)
            setSettingsOpen(false)
          }}
        />
      )}
    </>
  )
}
