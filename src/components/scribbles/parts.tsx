'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Sym, MONO, avatar, chip, tone } from '@/components/transactions/TxnSheetParts'
import { hueOf } from '@/lib/txnSheetMeta'

// Small pieces shared by the scribble screens and sheets. They sit inside a `.txn-sheet` scope,
// so colours come from its tokens (--card, --sunk, --line, --t1…).

export { MONO }

export function useIsPhone() {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && !window.matchMedia('(min-width: 640px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 640px)')
    const on = () => setPhone(!mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return phone
}

export const initialOf = (n: string) => (Array.from((n || '?').trim())[0] || '?').toUpperCase()

export function Avatar({ name, me, size = 40 }: { name: string; me?: boolean; size?: number }) {
  if (me) {
    return <span style={{ ...avatar('me', size), background: 'var(--brand-soft)', color: 'var(--brand-ink)', fontSize: size * 0.33 }}>Me</span>
  }
  return <span style={avatar(name, size)}>{initialOf(name)}</span>
}

/** A pad's tile: a glyph guessed from its name, tinted by the name's hue */
export function padGlyph(tag: string): string {
  const t = tag.toLowerCase()
  if (/trip|travel|goa|holiday|vacation|tour|beach|weekend|coorg|manali|ooty/.test(t)) return 'beach_access'
  if (/flat|home|house|rent|room|pg\b|apartment/.test(t)) return 'apartment'
  if (/office|work|team|lunch/.test(t)) return 'work'
  if (/diwali|onam|christmas|party|birthday|wedding|festival|eid/.test(t)) return 'celebration'
  if (/flight|air/.test(t)) return 'flight'
  return 'edit_note'
}

export function PadTile({ tag, size = 40, done }: { tag: string; size?: number; done?: boolean }) {
  const t = tone(hueOf(tag))
  return (
    <span style={{ width: size, height: size, borderRadius: 12, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', background: done ? 'var(--sunk)' : t.soft, color: done ? 'var(--good-ink)' : t.ink }}>
      <Sym name={done ? 'check_circle' : padGlyph(tag)} size={size * 0.5} />
    </span>
  )
}

export const pill = (t: 'warn' | 'good' | 'brand' | 'info' | 'neutral'): CSSProperties => ({
  fontSize: 12, fontWeight: 700, padding: '3px 9px', borderRadius: 999, whiteSpace: 'nowrap', flex: 'none',
  background: t === 'neutral' ? 'var(--sunk)' : `var(--${t}-soft)`, color: t === 'neutral' ? 'var(--t2)' : `var(--${t}-ink)`,
})

export const eyebrow: CSSProperties = { fontSize: 11.5, fontWeight: 700, letterSpacing: '.06em', color: 'var(--t3)', textTransform: 'uppercase' }

/** One-line "+ Name" field that turns into a chip row entry */
function AddName({ onAdd, label = 'Name' }: { onAdd: (name: string) => void; label?: string }) {
  const [editing, setEditing] = useState(false)
  const [v, setV] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { if (editing) ref.current?.focus() }, [editing])
  const commit = () => { const n = v.trim(); if (n) onAdd(n); setV(''); setEditing(false) }
  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)} style={{ ...chip(false), height: 36, padding: '0 11px 0 8px', border: '1px dashed var(--line2)', background: 'transparent' }}>
        <Sym name="add" size={18} />{label}
      </button>
    )
  }
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, height: 36, padding: '0 4px 0 12px', borderRadius: 999, border: '1px solid var(--brand)', background: 'var(--card)', flex: 'none' }}>
      <input
        ref={ref} value={v} onChange={e => setV(e.target.value)} placeholder="Name" maxLength={40}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit() } if (e.key === 'Escape') { e.stopPropagation(); setEditing(false) } }}
        onBlur={commit}
        style={{ border: 0, outline: 0, background: 'transparent', width: 96, fontSize: 16, color: 'var(--t1)' }}
      />
    </span>
  )
}

const ME = '\u0000me'

/** Pick one person, you included: who paid */
export function PayerChips({ paidByMe, payer, people, onChange, noMe }: {
  paidByMe: boolean; payer: string; people: string[]; onChange: (paidByMe: boolean, payer: string) => void; noMe?: boolean
}) {
  const [extra, setExtra] = useState<string[]>([])
  const list = dedupe([...(payer && !paidByMe ? [payer] : []), ...people, ...extra])
  const sel = paidByMe ? ME : payer.trim().toLowerCase()
  return (
    <div className="txn-noscroll" style={{ display: 'flex', gap: 6, overflowX: 'auto', margin: '0 -18px', padding: '0 18px' }}>
      {!noMe && <PersonChip label="Me" me sel={sel === ME} onClick={() => onChange(true, '')} />}
      {list.map(p => <PersonChip key={p} label={p} sel={sel === p.toLowerCase()} onClick={() => onChange(false, p)} />)}
      <AddName onAdd={n => { setExtra(e => dedupe([...e, n])); onChange(false, n) }} />
    </div>
  )
}

/** Pick several people: who shares a split. You are a chip of your own. */
export function GroupChips({ includeMe, others, people, onChange }: {
  includeMe: boolean; others: string[]; people: string[]; onChange: (includeMe: boolean, others: string[]) => void
}) {
  const [extra, setExtra] = useState<string[]>([])
  const list = dedupe([...others, ...people, ...extra])
  const on = new Set(others.map(o => o.toLowerCase()))
  const toggle = (p: string) => onChange(includeMe, on.has(p.toLowerCase()) ? others.filter(o => o.toLowerCase() !== p.toLowerCase()) : [...others, p])
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <PersonChip label="Me" me sel={includeMe} check onClick={() => onChange(!includeMe, others)} />
      {list.map(p => <PersonChip key={p} label={p} sel={on.has(p.toLowerCase())} check onClick={() => toggle(p)} />)}
      <AddName onAdd={n => { setExtra(e => dedupe([...e, n])); if (!on.has(n.toLowerCase())) onChange(includeMe, [...others, n]) }} label="Add" />
    </div>
  )
}

function PersonChip({ label, me, sel, check, onClick }: { label: string; me?: boolean; sel: boolean; check?: boolean; onClick: () => void }) {
  const t = me ? { soft: 'var(--brand-soft)', ink: 'var(--brand-ink)' } : tone(hueOf(label))
  return (
    <button type="button" onClick={onClick} aria-pressed={sel} style={{
      ...chip(sel), height: 36, padding: sel ? '0 12px 0 5px' : '0 12px', gap: 6,
      ...(sel ? { background: t.soft, color: t.ink } : {}),
    }}>
      {sel && (
        <span style={{ width: 26, height: 26, borderRadius: '50%', background: 'var(--card)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: me ? 10 : 12, fontWeight: 800 }}>
          {check ? <Sym name="check" size={16} /> : me ? 'Me' : initialOf(label)}
        </span>
      )}
      <span style={{ maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
    </button>
  )
}

function dedupe(names: string[]) {
  const seen = new Set<string>()
  return names.filter(n => { const k = n.trim().toLowerCase(); if (!k || k === 'me' || seen.has(k)) return false; seen.add(k); return true })
}
