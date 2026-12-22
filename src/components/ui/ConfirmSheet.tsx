'use client'

import { useEffect, useRef, useState } from 'react'
import Sheet from './Sheet'
import { CatOr } from '@/components/ui/Cat'

interface Props {
  open: boolean
  /** Bold heading. Without one, the message itself is the heading. */
  title?: string
  message: string
  confirmLabel?: string
  /** Shown on the confirm button while an async onConfirm runs */
  busyLabel?: string
  /** May return a promise: the sheet then shows busyLabel and closes once it resolves (stays open if it fails). */
  onConfirm: () => unknown
  onClose: () => void
  extraAction?: { label: string; onAction: () => void; danger?: boolean }
  /** 'danger' (default) = red; 'positive' = green. */
  tone?: 'danger' | 'positive'
}

/** The app's one "Are you sure?" prompt, on the shared Sheet. Same props as the old ConfirmDialog. */
export default function ConfirmSheet({
  open, title, message, confirmLabel = 'Delete', busyLabel, onConfirm, onClose, extraAction, tone = 'danger',
}: Props) {
  const confirmRef = useRef<HTMLButtonElement>(null)
  // A fast double tap can land twice before the sheet unmounts; act once.
  const fired = useRef(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    fired.current = false
    setBusy(false)
    const t = setTimeout(() => confirmRef.current?.focus(), 50)
    return () => clearTimeout(t)
  }, [open])

  if (!open) return null

  const positive = tone === 'positive'
  const heading = title ?? message
  const body = title ? message : null

  async function confirm() {
    if (fired.current) return
    fired.current = true
    const result = onConfirm()
    if (result instanceof Promise || (result && typeof (result as Promise<unknown>).then === 'function')) {
      setBusy(true)
      try {
        await result
      } catch (e) {
        // Stay open so it can be retried; the caller reports the error (as before)
        console.error(e)
        fired.current = false
        setBusy(false)
        return
      }
    }
    onClose()
  }

  const btn: React.CSSProperties = { flex: 1, minWidth: 0, height: 46, borderRadius: 999, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit', padding: '0 14px' }

  return (
    <Sheet onClose={busy ? () => {} : onClose} label={heading} maxWidth={420} zIndex={9999}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 8 }}>
        <CatOr mood={positive ? 'relaxed' : 'alert'} size={88}><span aria-hidden style={{
          width: 44, height: 44, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 800,
          background: positive ? 'var(--good-soft)' : 'var(--bad-soft)', color: positive ? 'var(--good-ink)' : 'var(--bad-ink)',
        }}>{positive ? '✓' : '!'}</span></CatOr>
        <div style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-.02em', lineHeight: 1.25, textWrap: 'balance' } as React.CSSProperties}>{heading}</div>
        {body && <div style={{ fontSize: 13.5, color: 'var(--text-2)', lineHeight: 1.45 }}>{body}</div>}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={onClose} disabled={busy}
          style={{ ...btn, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontWeight: 600 }}>
          Cancel
        </button>
        {extraAction && (
          <button type="button" disabled={busy} onClick={() => { extraAction.onAction(); onClose() }}
            style={{ ...btn, border: '1px solid var(--border)', background: 'var(--surface)', color: extraAction.danger ? 'var(--bad-ink)' : 'var(--text)', fontWeight: 600 }}>
            {extraAction.label}
          </button>
        )}
        <button ref={confirmRef} type="button" onClick={confirm} disabled={busy}
          style={{ ...btn, border: 'none', background: positive ? 'var(--brand)' : 'var(--bad)', color: '#fff', fontWeight: 700, opacity: busy ? 0.6 : 1, cursor: busy ? 'default' : 'pointer' }}>
          {busy ? (busyLabel ?? `${confirmLabel}…`) : confirmLabel}
        </button>
      </div>
    </Sheet>
  )
}
