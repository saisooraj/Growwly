'use client'

import { useCallback, useEffect, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { Pencil, Trash2, Plus, Check, X, CalendarClock, Lightbulb, SlidersHorizontal } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { fetchMemory, saveMemory, type Memory, type MemoryEntry } from '@/lib/ai/local/memoryClient'

type Kind = MemoryEntry['kind']
type Status = NonNullable<MemoryEntry['status']>

const GROUPS: { kind: Kind; title: string; empty: string; icon: typeof CalendarClock }[] = [
  { kind: 'plan', title: 'Plans', empty: 'Plans you mention for a coming month, so Groowtt can check later whether you did it.', icon: CalendarClock },
  { kind: 'fact', title: 'Things to know', empty: 'Facts about your money the app can’t see, like what an amount is for.', icon: Lightbulb },
  { kind: 'preference', title: 'How you like answers', empty: 'For example which return rate to assume, or to keep replies short.', icon: SlidersHorizontal },
]

const STATUS: Record<Status, { label: string; className: string }> = {
  open: { label: 'Open', className: 'ai-chip' },
  kept: { label: 'Kept', className: 'ai-chip ai-chip-good' },
  partly: { label: 'Partly', className: 'ai-chip ai-chip-warn' },
  missed: { label: 'Missed', className: 'ai-chip ai-chip-warn' },
  dropped: { label: 'Dropped', className: 'ai-chip' },
}

const monthLabel = (m?: string) => (m ? format(parseISO(`${m}-01`), 'MMM yyyy') : 'No month')
const dayLabel = (iso: string) => { try { return format(parseISO(iso), 'd MMM') } catch { return '' } }
const nextMonth = () => { const d = new Date(); d.setMonth(d.getMonth() + 1); return format(d, 'yyyy-MM') }

interface Props {
  /** Bump to reload, e.g. after a chat reply that may have changed the memory */
  refreshKey?: number
  onCount?: (n: number) => void
}

// Groowtt's memory, as a list the owner can read, edit, add to and clear. Lives in a file on this
// laptop (lib/ai/local/memory); the chat adds to it as you talk.
export default function AiMemoryPanel({ refreshKey = 0, onCount }: Props) {
  const { user } = useAuth()
  const [memory, setMemory] = useState<Memory | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState({ text: '', period: '' })
  const [adding, setAdding] = useState<Kind | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    if (!user) return
    try {
      const m = await fetchMemory(await user.getIdToken(), user.uid)
      setMemory(m)
      setError(null)
      onCount?.(m.entries.length)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the memory')
    }
  }, [user, onCount])

  useEffect(() => { void load() }, [load, refreshKey])

  const commit = async (entries: MemoryEntry[]) => {
    if (!user) return
    setSaving(true)
    try {
      const m = await saveMemory(await user.getIdToken(), { entries })
      setMemory(m)
      setError(null)
      onCount?.(m.entries.length)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setSaving(false)
    }
  }

  const now = () => new Date().toISOString()
  const entries = memory?.entries ?? []

  const startEdit = (e: MemoryEntry) => { setAdding(null); setEditing(e.id); setDraft({ text: e.text, period: e.period ?? '' }) }
  const saveEdit = (e: MemoryEntry) => {
    if (!draft.text.trim()) return
    void commit(entries.map(x => x.id === e.id
      ? { ...x, text: draft.text.trim(), ...(x.kind === 'plan' ? { period: draft.period || x.period } : {}), source: 'you', updatedAt: now() }
      : x))
    setEditing(null)
  }
  const setStatus = (e: MemoryEntry, status: Status) =>
    void commit(entries.map(x => (x.id === e.id ? { ...x, status, updatedAt: now() } : x)))
  const remove = (e: MemoryEntry) => void commit(entries.filter(x => x.id !== e.id))
  const startAdd = (kind: Kind) => { setEditing(null); setAdding(kind); setDraft({ text: '', period: kind === 'plan' ? nextMonth() : '' }) }
  const saveAdd = () => {
    if (!adding || !draft.text.trim()) return
    const entry: MemoryEntry = {
      id: Math.random().toString(36).slice(2, 10),
      kind: adding,
      text: draft.text.trim(),
      ...(adding === 'plan' ? { period: draft.period || nextMonth(), status: 'open' as const } : {}),
      source: 'you',
      createdAt: now(),
      updatedAt: now(),
    }
    void commit([...entries, entry])
    setAdding(null)
  }
  const clearAll = () => {
    if (window.confirm('Clear everything Groowtt remembers? "About you" stays.')) void commit([])
  }

  if (!memory && !error) {
    return <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>{[0, 1, 2].map(i => <div key={i} className="ai-skel" style={{ width: `${90 - i * 15}%` }} />)}</div>
  }

  const editor = (onSave: () => void, kind: Kind) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <textarea
        autoFocus
        value={draft.text}
        onChange={e => setDraft(d => ({ ...d, text: e.target.value.slice(0, 400) }))}
        rows={3}
        className="input"
        placeholder={kind === 'plan' ? 'e.g. Put ₹5,000 into gold instead of ₹15,000 and ₹10,000 into the emergency fund'
          : kind === 'fact' ? 'e.g. House construction is an expense, not part of my net worth'
          : 'e.g. Assume 8% a year for projections'}
        style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.5, fontSize: 13.5 }}
      />
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {kind === 'plan' && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-3)' }}>
            For
            <input type="month" value={draft.period} onChange={e => setDraft(d => ({ ...d, period: e.target.value }))} className="input" style={{ padding: '4px 8px', fontSize: 12.5, width: 'auto' }} />
          </label>
        )}
        <span style={{ flex: 1 }} />
        <button onClick={() => { setEditing(null); setAdding(null) }} className="btn btn-ghost btn-sm" style={{ display: 'flex', alignItems: 'center', gap: 4 }}><X size={13} /> Cancel</button>
        <button onClick={onSave} disabled={!draft.text.trim() || saving} className="btn btn-sm" style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Check size={13} /> Save</button>
      </div>
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {error && <div style={{ fontSize: 12.5, color: 'var(--bad-ink)' }}>{error}</div>}

      {GROUPS.map(({ kind, title, empty, icon: Icon }) => {
        const list = entries.filter(e => e.kind === kind)
        return (
          <section key={kind} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Icon size={14} style={{ color: 'var(--brand)' }} />
              <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', color: 'var(--text-3)' }}>{title}</span>
              <span style={{ fontSize: 12, color: 'var(--text-4)' }}>{list.length || ''}</span>
              <span style={{ flex: 1 }} />
              {adding !== kind && (
                <button onClick={() => startAdd(kind)} className="ai-icon-btn" aria-label={`Add to ${title}`} title="Add"><Plus size={14} /></button>
              )}
            </div>

            {!list.length && adding !== kind && <div style={{ fontSize: 12.5, color: 'var(--text-4)', lineHeight: 1.5 }}>{empty}</div>}

            {list.map(e => (
              <div key={e.id} style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--surface-2)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {editing === e.id ? editor(() => saveEdit(e), e.kind) : (
                  <>
                    <div style={{ fontSize: 13.5, color: 'var(--text)', lineHeight: 1.5, wordBreak: 'break-word' }}>{e.text}</div>
                    {e.outcome && <div style={{ fontSize: 12.5, color: 'var(--text-3)', lineHeight: 1.45 }}>Outcome: {e.outcome}</div>}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {e.kind === 'plan' && (
                        <>
                          <span className="ai-chip">{monthLabel(e.period)}</span>
                          <select
                            value={e.status ?? 'open'}
                            onChange={ev => setStatus(e, ev.target.value as Status)}
                            className={STATUS[e.status ?? 'open'].className}
                            aria-label="Plan status"
                            style={{ cursor: 'pointer', appearance: 'none', paddingRight: 9 }}
                          >
                            {(Object.keys(STATUS) as Status[]).map(s => <option key={s} value={s}>{STATUS[s].label}</option>)}
                          </select>
                        </>
                      )}
                      <span style={{ fontSize: 11.5, color: 'var(--text-4)' }}>{e.source === 'you' ? 'Edited by you' : 'From chat'} · {dayLabel(e.updatedAt)}</span>
                      <span style={{ flex: 1 }} />
                      <button onClick={() => startEdit(e)} className="ai-icon-btn" aria-label="Edit" title="Edit" style={{ width: 26, height: 26 }}><Pencil size={13} /></button>
                      <button onClick={() => remove(e)} disabled={saving} className="ai-icon-btn" aria-label="Forget" title="Forget" style={{ width: 26, height: 26 }}><Trash2 size={13} /></button>
                    </div>
                  </>
                )}
              </div>
            ))}

            {adding === kind && <div style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--surface-2)' }}>{editor(saveAdd, kind)}</div>}
          </section>
        )
      })}

      {entries.length > 0 && (
        <button onClick={clearAll} disabled={saving} className="ai-more" style={{ color: 'var(--text-4)' }}>Clear all memory</button>
      )}
    </div>
  )
}
