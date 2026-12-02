'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { format, parseISO } from 'date-fns'
import toast from 'react-hot-toast'
import Sheet from '@/components/ui/Sheet'
import { Keypad, Sym, MONO, labelStyle } from '@/components/transactions/TxnSheetParts'
import { useAuth } from '@/context/AuthContext'
import { useAppStore } from '@/store/appStore'
import { useAddEntry } from '@/store/addEntryStore'
import { useRefreshData } from '@/hooks/useData'
import { addScribble, deleteScribble, setUserSettings, updateScribble } from '@/lib/firestore'
import { allTags, cleanTag, groupPads, padPeople } from '@/lib/scribbles'
import { formatCurrencyFull } from '@/lib/utils'
import { PayerChips, PadTile, pill, useIsPhone } from './parts'

const LAST_PAD = 'gw-scribble-pad'
const todayStr = () => format(new Date(), 'yyyy-MM-dd')

function readLastPad(): string {
  try { return localStorage.getItem(LAST_PAD) ?? '' } catch { return '' }
}
function writeLastPad(tag: string) {
  try { localStorage.setItem(LAST_PAD, tag) } catch { /* private mode */ }
}

/** The quick capture sheet: amount, who paid, a note. Lives in AppShell, opened through useAddEntry. */
export default function ScribbleCaptureSheet() {
  const open = useAddEntry(s => s.scribbleOpen)
  if (!open) return null
  return <Capture />
}

function Capture() {
  const { user } = useAuth()
  const startTag = useAddEntry(s => s.scribbleTag)
  const edit = useAddEntry(s => s.scribbleEdit)
  const close = useAddEntry(s => s.closeScribble)
  const settings = useAppStore(s => s.settings)
  const transactions = useAppStore(s => s.transactions)
  const scribbles = useAppStore(s => s.scribbles)
  const contacts = useAppStore(s => s.contacts)
  const phone = useIsPhone()
  const refresh = useRefreshData()

  const tags = useMemo(() => allTags(settings?.customTags ?? [], transactions, scribbles), [settings?.customTags, transactions, scribbles])
  const [tag, setTag] = useState(() => cleanTag(edit?.tag ?? startTag ?? readLastPad()))
  const [amount, setAmount] = useState(edit ? String(edit.amount) : '')
  const [paidByMe, setPaidByMe] = useState(edit?.paidByMe ?? true)
  const [payer, setPayer] = useState(edit?.payer ?? '')
  const [note, setNote] = useState(edit?.note ?? '')
  const [date, setDate] = useState(edit?.date ?? todayStr())
  const [focus, setFocus] = useState<'amount' | 'note'>('amount')
  const [padMenu, setPadMenu] = useState(() => !cleanTag(edit?.tag ?? startTag ?? readLastPad()))
  const [saving, setSaving] = useState(false)
  const [attempted, setAttempted] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [savedRun, setSavedRun] = useState(0) // "Save & next" count this time the sheet is open
  const amountRef = useRef<HTMLInputElement>(null)
  const dateRef = useRef<HTMLInputElement>(null)

  // Who to offer: this pad's regulars first, then contacts
  const people = useMemo(() => {
    const regulars = padPeople(scribbles.filter(s => s.tag === tag))
    return [...regulars, ...contacts.map(c => c.name)]
  }, [scribbles, contacts, tag])

  const total = Number(amount) || 0
  const error = !(total > 0) ? 'Enter an amount' : !tag ? 'Pick a pad' : !paidByMe && !payer.trim() ? 'Pick who paid' : null

  function pressKey(k: string) {
    setAttempted(false)
    setAmount(a => {
      if (k === 'del') return a.slice(0, -1)
      if (k === '.') return a.includes('.') ? a : (a || '0') + '.'
      if (a.includes('.') && a.split('.')[1].length >= 2) return a
      if (a.replace('.', '').length >= 9) return a
      return (a === '0' ? '' : a) + k
    })
  }

  async function save(again: boolean) {
    if (!user || saving) return
    if (error) { setAttempted(true); if (!tag) setPadMenu(true); return }
    setSaving(true)
    try {
      const amt = Math.round(total * 100) / 100
      if (edit) {
        await updateScribble(edit.id, { tag, amount: amt, paidByMe, payer: paidByMe ? '' : payer.trim(), note: note.trim(), date })
      } else {
        await addScribble(user.uid, {
          tag, amount: amt, paidByMe, ...(paidByMe ? {} : { payer: payer.trim() }), note: note.trim(), date, status: 'pending',
        })
      }
      // A new pad becomes a saved tag, so transactions can use it too
      const saved = settings?.customTags ?? []
      if (!saved.some(t => t.toLowerCase() === tag.toLowerCase())) {
        await setUserSettings(user.uid, { customTags: [...saved, tag] })
      }
      writeLastPad(tag)
      void refresh()
      if (again) {
        setSavedRun(n => n + 1)
        setAmount(''); setNote(''); setAttempted(false); setFocus('amount')
        if (!phone) amountRef.current?.focus()
        toast.success(`Scribbled ${formatCurrencyFull(amt)} to #${tag}`, { duration: 1600 })
      } else {
        toast.success(edit ? 'Scribble updated' : `Scribbled to #${tag}`)
        close()
      }
    } catch (e) {
      console.error('[scribble] save', e)
      toast.error("Couldn't save the scribble. Try again.")
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!edit) return
    if (!confirmDelete) { setConfirmDelete(true); return }
    try {
      await deleteScribble(edit.id)
      void refresh()
      toast.success('Scribble deleted')
      close()
    } catch {
      toast.error("Couldn't delete it. Try again.")
    }
  }

  const today = todayStr()
  const dateLabel = date === today
    ? `Today${edit ? '' : `, ${format(new Date(), 'h:mm a')}`}`
    : date === format(new Date(Date.now() - 864e5), 'yyyy-MM-dd') ? 'Yesterday' : format(parseISO(date), 'EEE, d MMM')
  const showKeypad = phone && focus === 'amount' && !padMenu

  return (
    <Sheet onClose={close} label={edit ? 'Edit scribble' : 'Scribble an expense'} className="txn-sheet" maxWidth={460} followKeyboard>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 0, margin: '0 -2px' }}>
        {/* Header: title and the pad */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span style={{ fontSize: 18, fontWeight: 800 }}>{edit ? 'Edit scribble' : 'Scribble'}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            {savedRun > 0 && <span style={pill('good')}>{savedRun} saved</span>}
            <button type="button" onClick={() => setPadMenu(m => !m)} aria-expanded={padMenu}
              style={{ display: 'flex', alignItems: 'center', gap: 4, height: 34, padding: '0 8px 0 12px', borderRadius: 999, border: 0, minWidth: 0, cursor: 'pointer',
                background: tag ? 'var(--brand-soft)' : attempted ? 'var(--bad-soft)' : 'var(--sunk)', color: tag ? 'var(--brand-ink)' : attempted ? 'var(--bad-ink)' : 'var(--t2)', fontSize: 13, fontWeight: 700 }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 180 }}>{tag ? `#${tag}` : 'Pick a pad'}</span>
              <Sym name={padMenu ? 'expand_less' : 'expand_more'} size={18} />
            </button>
          </div>
        </div>

        {padMenu ? (
          <PadPicker tags={tags} current={tag} autoFocus={!phone} onPick={t => { setTag(t); setPadMenu(false) }} />
        ) : (
          <>
            {/* Amount */}
            {phone ? (
              <button type="button" onClick={() => setFocus('amount')} aria-label={`Amount ${amount || '0'}`}
                style={{ display: 'flex', alignItems: 'baseline', gap: 4, padding: '18px 0 4px', border: 0, background: 'transparent', cursor: 'text', textAlign: 'left' }}>
                <span style={{ fontFamily: MONO, fontSize: 28, color: 'var(--t3)' }}>₹</span>
                <span style={{ fontFamily: MONO, fontSize: 48, fontWeight: 600, letterSpacing: '-.03em', color: amount ? 'var(--t1)' : 'var(--t4)' }}>
                  {amount ? Number(amount.endsWith('.') ? amount.slice(0, -1) : amount).toLocaleString('en-IN') + (amount.endsWith('.') ? '.' : '') : '0'}
                </span>
                {showKeypad && <span style={{ width: 2.5, height: 40, alignSelf: 'center', borderRadius: 2, background: 'var(--brand)', animation: 'gw-blink 1s steps(1) infinite' }} />}
              </button>
            ) : (
              <label style={{ display: 'flex', alignItems: 'baseline', gap: 4, padding: '18px 0 4px' }}>
                <span style={{ fontFamily: MONO, fontSize: 28, color: 'var(--t3)' }}>₹</span>
                <input
                  ref={amountRef} autoFocus value={amount} inputMode="decimal" placeholder="0" aria-label="Amount"
                  onChange={e => { setAttempted(false); setAmount(e.target.value.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1')) }}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); save(e.shiftKey) } }}
                  style={{ fontFamily: MONO, fontSize: 48, fontWeight: 600, letterSpacing: '-.03em', border: 0, outline: 0, background: 'transparent', color: 'var(--t1)', width: '100%', minWidth: 0 }}
                />
              </label>
            )}

            {/* Who paid */}
            <div style={{ paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={labelStyle}>Who paid?</span>
              <PayerChips paidByMe={paidByMe} payer={payer} people={people} onChange={(me, p) => { setPaidByMe(me); setPayer(p); setAttempted(false) }} />
            </div>

            {/* Note */}
            <div style={{ marginTop: 14, height: 46, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--card)', display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px' }}>
              <Sym name="notes" size={20} style={{ color: 'var(--t3)' }} />
              <input
                value={note} onChange={e => setNote(e.target.value)} placeholder="What was it? (optional)" maxLength={120} aria-label="Note"
                onFocus={e => { setFocus('note'); if (phone) { const el = e.currentTarget; setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 320) } }}
                onBlur={() => setFocus('amount')}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); save(e.shiftKey) } }}
                style={{ flex: 1, minWidth: 0, border: 0, outline: 0, background: 'transparent', fontSize: 16, color: 'var(--t1)' }}
              />
            </div>

            {/* Date */}
            <button type="button" onClick={() => { const el = dateRef.current; if (!el) return; try { el.showPicker() } catch { el.focus() } }}
              style={{ position: 'relative', alignSelf: 'flex-start', padding: '8px 0 0', border: 0, background: 'transparent', fontSize: 12, color: 'var(--t3)', cursor: 'pointer' }}>
              {dateLabel} · tap to change
              <input ref={dateRef} type="date" value={date} max={today} onChange={e => e.target.value && setDate(e.target.value)} tabIndex={-1} aria-label="Date"
                style={{ position: 'absolute', inset: 0, opacity: 0, pointerEvents: 'none', width: '100%' }} />
            </button>

            {attempted && error && <div role="alert" style={{ marginTop: 10, fontSize: 12.5, fontWeight: 600, color: 'var(--bad-ink)' }}>{error}</div>}

            {/* Actions */}
            <div style={{ padding: '14px 0 4px', display: 'flex', gap: 8 }}>
              {edit ? (
                <button type="button" onClick={remove} onBlur={() => setConfirmDelete(false)}
                  style={{ height: 46, padding: confirmDelete ? '0 14px' : 0, width: confirmDelete ? 'auto' : 46, borderRadius: 12, border: '1px solid var(--line)', background: confirmDelete ? 'var(--bad-soft)' : 'var(--card)', color: 'var(--bad-ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 13.5, fontWeight: 700, cursor: 'pointer', flex: 'none' }}
                  aria-label="Delete scribble">
                  <Sym name="delete" size={20} />{confirmDelete && 'Tap to delete'}
                </button>
              ) : (
                <button type="button" onClick={() => save(true)} disabled={saving} title={phone ? undefined : 'Shift + Enter'}
                  style={{ flex: 1, height: 46, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--t1)', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
                  Save &amp; next
                </button>
              )}
              <button type="button" onClick={() => save(false)} disabled={saving} title={phone ? undefined : 'Enter'}
                style={{ flex: 1, height: 46, borderRadius: 12, border: 0, background: 'var(--t1)', color: 'var(--sheet)', fontSize: 14, fontWeight: 700, cursor: 'pointer', opacity: saving ? 0.6 : 1 }}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>

            {showKeypad && (
              <div style={{ margin: '8px -20px max(-24px, calc(-16px - env(safe-area-inset-bottom, 0px)))', paddingBottom: 'max(14px, env(safe-area-inset-bottom, 0px))', background: 'var(--sunk)' }}>
                <Keypad onPress={pressKey} />
              </div>
            )}
          </>
        )}
      </div>
    </Sheet>
  )
}

/** Choose the pad: open pads first, then every tag; typing a new name makes a new pad */
// On phones the field isn't focused on open, so the keyboard doesn't cover the list of pads
function PadPicker({ tags, current, onPick, autoFocus }: { tags: string[]; current: string; onPick: (t: string) => void; autoFocus: boolean }) {
  const scribbles = useAppStore(s => s.scribbles)
  const [q, setQ] = useState('')
  const pads = useMemo(() => new Map(groupPads(scribbles).map(p => [p.tag.toLowerCase(), p])), [scribbles])
  const sorted = useMemo(() => {
    const open = (t: string) => pads.get(t.toLowerCase())?.pending.length ?? 0
    const last = (t: string) => pads.get(t.toLowerCase())?.lastActivity ?? ''
    return [...tags].sort((a, b) => (open(b) > 0 ? 1 : 0) - (open(a) > 0 ? 1 : 0) || last(b).localeCompare(last(a)) || a.localeCompare(b))
  }, [tags, pads])
  const typed = cleanTag(q)
  const shown = typed ? sorted.filter(t => t.toLowerCase().includes(typed.toLowerCase())) : sorted
  const exact = sorted.some(t => t.toLowerCase() === typed.toLowerCase())

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 14 }}>
      <div style={{ height: 46, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--card)', display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px' }}>
        <span style={{ fontFamily: MONO, color: 'var(--t3)', fontSize: 16 }}>#</span>
        <input autoFocus={autoFocus} value={q} onChange={e => setQ(e.target.value)} placeholder={tags.length ? 'Find or name a pad' : 'Name your first pad, e.g. Goa Trip'} maxLength={40} aria-label="Pad name"
          onKeyDown={e => { if (e.key === 'Enter' && typed) { e.preventDefault(); onPick(shown.find(t => t.toLowerCase() === typed.toLowerCase()) ?? (exact ? shown[0] : typed)) } }}
          style={{ flex: 1, minWidth: 0, border: 0, outline: 0, background: 'transparent', fontSize: 16, color: 'var(--t1)' }} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', maxHeight: 320, overflowY: 'auto', margin: '0 -4px' }}>
        {typed && !exact && (
          <button type="button" onClick={() => onPick(typed)} style={padRow(false)}>
            <span style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--brand-soft)', color: 'var(--brand-ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}><Sym name="add" size={20} /></span>
            <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>New pad <b>#{typed}</b></span>
          </button>
        )}
        {shown.map(t => {
          const p = pads.get(t.toLowerCase())
          return (
            <button key={t} type="button" onClick={() => onPick(t)} style={padRow(t === current)}>
              <PadTile tag={t} size={34} />
              <span style={{ flex: 1, minWidth: 0, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>#{t}</span>
              {p && p.pending.length > 0 && <span style={pill('warn')}>{p.pending.length} to log</span>}
              {t === current && <Sym name="check" size={20} style={{ color: 'var(--brand)' }} />}
            </button>
          )
        })}
        {!typed && tags.length === 0 && (
          <div style={{ padding: '6px 4px', fontSize: 13, color: 'var(--t3)', lineHeight: 1.45 }}>A pad is a tag, like a trip or your flat. Converted scribbles carry it.</div>
        )}
      </div>
    </div>
  )
}

const padRow = (sel: boolean): React.CSSProperties => ({
  display: 'flex', alignItems: 'center', gap: 10, padding: '8px 4px', border: 0, borderRadius: 12, cursor: 'pointer',
  background: sel ? 'var(--sunk)' : 'transparent', color: 'var(--t1)', fontSize: 14.5, width: '100%',
})

