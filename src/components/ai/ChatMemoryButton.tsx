'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Brain, X } from 'lucide-react'
import AiMemoryPanel from './AiMemoryPanel'
import { AI_STYLES } from './aiStyles'

// The Claude chat's "Memory" button: how many things Groowtt remembers, and a side panel (a bottom
// sheet on phones) to read and edit them without leaving the chat. Laptop only, like the chat.
export default function ChatMemoryButton({ refreshKey }: { refreshKey: number }) {
  const [open, setOpen] = useState(false)
  const [count, setCount] = useState<number | null>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      <style>{AI_STYLES}{'@media (max-width: 720px) { .chat-memory-label { display: none; } }'}</style>
      <button
        onClick={() => setOpen(true)}
        className="btn btn-ghost btn-sm"
        style={{ display: 'flex', alignItems: 'center', gap: 5 }}
        title="What Groowtt remembers between chats"
      >
        <Brain size={14} />
        <span className="chat-memory-label" style={{ fontSize: 12 }}>Memory</span>
        {count ? <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--brand-ink)' }}>{count}</span> : null}
      </button>

      {/* Always mounted (hidden) so the count stays current after each reply */}
      <div hidden><AiMemoryPanel refreshKey={refreshKey} onCount={setCount} /></div>

      {open && createPortal(
        <div className="ai-drawer-root" role="dialog" aria-modal="true" aria-label="Groowtt's memory">
          <style>{AI_STYLES}</style>
          <div className="ai-drawer-backdrop gw-overlay-in" onClick={() => setOpen(false)} />
          <div className="ai-drawer">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
              <div style={{ width: 32, height: 32, borderRadius: 10, background: 'linear-gradient(140deg, var(--brand-2), var(--brand))', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Brain size={15} />
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text)' }}>Groowtt&apos;s memory</div>
                <div style={{ fontSize: 12, color: 'var(--text-3)' }}>Kept on this laptop · stays when you clear the chat</div>
              </div>
              <button onClick={() => setOpen(false)} className="ai-icon-btn" aria-label="Close" title="Close (Esc)"><X size={15} /></button>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', overscrollBehavior: 'contain', padding: 16 }}>
              <AiMemoryPanel refreshKey={refreshKey} onCount={setCount} />
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
