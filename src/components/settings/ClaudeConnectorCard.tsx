'use client'

import { useEffect, useState } from 'react'
import { format, parseISO } from 'date-fns'
import toast from 'react-hot-toast'
import { Sparkles, KeyRound, Copy, Check, Trash2 } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { isOwner } from '@/lib/ai/owner'

// Claude reaches the connector from Anthropic's cloud, never from this device, so the link must
// use the public address even when generated on localhost. Local and production share one
// Firestore, so a token made either way works on the deployed site.
const publicOrigin = () => process.env.NEXT_PUBLIC_APP_URL || window.location.origin

interface Status {
  active: boolean
  createdAt?: string
  lastUsedAt?: string | null
}

// Settings card for the Claude phone connector: log transactions by talking to Claude in the
// Claude app. The connector URL carries a secret token, shown once, like the iPhone shortcut's.
export default function ClaudeConnectorCard() {
  const { user } = useAuth()
  const [status, setStatus] = useState<Status | null>(null)
  const [url, setUrl]       = useState<string | null>(null)   // shown once, right after generating
  const [busy, setBusy]     = useState(false)
  const [copied, setCopied] = useState(false)

  async function call(method: 'GET' | 'POST' | 'DELETE') {
    if (!user) throw new Error('Not signed in')
    const idToken = await user.getIdToken()
    const res = await fetch('/api/connector/token', { method, headers: { Authorization: `Bearer ${idToken}` } })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || 'Failed')
    return data
  }

  useEffect(() => {
    if (!isOwner(user)) return
    call('GET').then(setStatus).catch(() => setStatus({ active: false }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  async function generate(rotate: boolean) {
    setBusy(true)
    try {
      const data = await call('POST')
      setUrl(`${publicOrigin()}/api/mcp/${data.token as string}`)
      setStatus({ active: true, createdAt: data.createdAt, lastUsedAt: null })
      toast.success(rotate ? 'New link generated — the old one stopped working' : 'Connector link generated')
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Failed to generate link')
    } finally {
      setBusy(false)
    }
  }

  async function revoke() {
    setBusy(true)
    try {
      await call('DELETE')
      setUrl(null)
      setStatus({ active: false })
      toast.success('Claude connector revoked')
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Failed to revoke')
    } finally {
      setBusy(false)
    }
  }

  async function copy() {
    if (!url) return
    await navigator.clipboard.writeText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const active = !!status?.active
  if (!isOwner(user)) return null

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ width: 28, height: 28, borderRadius: 8, background: active ? 'var(--brand-soft)' : 'var(--surface-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: active ? 'var(--brand)' : 'var(--text-3)' }}>
          <Sparkles size={14} />
        </div>
        <h2 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)', margin: 0 }}>Log from Claude</h2>
      </div>

      <p style={{ fontSize: 13, color: 'var(--text-3)', margin: 0, lineHeight: 1.5 }}>
        Tell Claude on your phone something like <em>&ldquo;300 for food at Paragon&rdquo;</em>. Claude
        shows a preview, and the transaction is saved only after you say yes.
      </p>

      {status && !active && (
        <button
          onClick={() => generate(false)}
          disabled={busy}
          className="btn-primary"
          style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 8, opacity: busy ? 0.6 : 1 }}
        >
          <KeyRound size={14} />
          {busy ? 'Working…' : 'Generate connector link'}
        </button>
      )}

      {active && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-3)' }}>
            <span style={{ width: 7, height: 7, borderRadius: 999, background: 'var(--brand)', flexShrink: 0 }} />
            <span>
              Active — created {status?.createdAt ? format(parseISO(status.createdAt), 'MMM d, yyyy') : '—'}
              {status?.lastUsedAt ? ` · last used ${format(parseISO(status.lastUsedAt), 'MMM d, h:mm a')}` : ''}
            </span>
          </div>

          {url ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, borderRadius: 12, background: 'var(--brand-soft)', border: '1px solid color-mix(in oklch, var(--brand) 30%, transparent)' }}>
              <p style={{ margin: 0, fontSize: 12, fontWeight: 600, color: 'var(--brand-ink)' }}>
                Copy this link now — it won&apos;t be shown again. Anyone with it can log to your account.
              </p>
              <code style={{ fontSize: 12, wordBreak: 'break-all', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: 'var(--text)', background: 'var(--surface)', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}>
                {url}
              </code>
              <button onClick={copy} className="btn" style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6 }}>
                {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy link'}
              </button>
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-3)', lineHeight: 1.5 }}>
              The link is stored as a hash and can&apos;t be shown again. Generate a new one if
              you&apos;ve lost it — the previous link stops working immediately.
            </p>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button onClick={() => generate(true)} disabled={busy} className="btn" style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: busy ? 0.6 : 1 }}>
              <KeyRound size={14} /> {busy ? 'Working…' : 'Generate new link'}
            </button>
            <button onClick={revoke} disabled={busy} className="btn-danger" style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: busy ? 0.6 : 1 }}>
              <Trash2 size={14} /> Revoke
            </button>
          </div>

          <details style={{ fontSize: 12, color: 'var(--text-3)' }}>
            <summary style={{ cursor: 'pointer', fontWeight: 600, color: 'var(--text)' }}>Set-up steps</summary>
            <ol style={{ margin: '10px 0 0', paddingLeft: 18, lineHeight: 1.7 }}>
              <li>Open <strong>claude.ai</strong> on the web and go to <strong>Customize → Connectors</strong>.</li>
              <li>Choose <strong>Add custom connector</strong>, name it <strong>Growwly</strong>, paste the link, and pick <strong>No sign-in</strong> if asked.</li>
              <li>In the Claude app on your phone, start a chat and say what you spent. Turn the Growwly connector on from the <strong>+</strong> menu if it&apos;s off.</li>
              <li>Claude will ask to use the Growwly tools the first time. Allowing the preview tool always is fine; the save still waits for your yes.</li>
            </ol>
          </details>
        </>
      )}
    </div>
  )
}
