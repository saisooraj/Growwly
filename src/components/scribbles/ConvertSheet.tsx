'use client'

import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import toast from 'react-hot-toast'
import Sheet from '@/components/ui/Sheet'
import CategoryPicker from '@/components/transactions/CategoryPicker'
import { Sym, MONO, CatGlyph, categoryLook, tone, seg, labelStyle } from '@/components/transactions/TxnSheetParts'
import { useAuth } from '@/context/AuthContext'
import { useAppStore } from '@/store/appStore'
import { useAddEntry } from '@/store/addEntryStore'
import { useRefreshData } from '@/hooks/useData'
import { logScribble, updateScribble } from '@/lib/firestore'
import {
  ME_KEY, buildRecords, firstName, guessCategory, kindAllowed, lastSplitGroup, padPeople, planConversion,
  type ConvertKind, type SplitMode,
} from '@/lib/scribbles'
import { formatCurrencyFull } from '@/lib/utils'
import { findRule, mayAskAi, rulesOf } from '@/lib/categoryRules'
import type { Scribble } from '@/types'
import { Avatar, GroupChips, PayerChips, eyebrow, useIsPhone } from './parts'

const R = (n: number) => formatCurrencyFull(n)

const KINDS: { k: ConvertKind; label: string; icon: string; sub: (me: boolean) => string }[] = [
  { k: 'mine', label: 'All mine', icon: 'person', sub: me => (me ? 'Full amount is my spend' : 'My spend, and I owe them') },
  { k: 'split', label: 'Split', icon: 'call_split', sub: () => 'Part mine, part theirs' },
  { k: 'lent', label: 'Lent', icon: 'north_east', sub: me => (me ? 'I paid for them, not my spend' : 'Only if you paid') },
  { k: 'borrowed', label: 'Borrowed cash', icon: 'south_west', sub: me => (me ? 'Only if they paid' : 'They gave me cash, no spend') },
]

/** Turn one scribble into real records, showing exactly what gets created before it's written */
export default function ConvertSheet({ scribble: s, onClose }: { scribble: Scribble; onClose: () => void }) {
  const { user } = useAuth()
  const scribbles = useAppStore(st => st.scribbles)
  const contacts = useAppStore(st => st.contacts)
  const openScribble = useAddEntry(st => st.openScribble)
  const phone = useIsPhone()
  const refresh = useRefreshData()

  const pad = useMemo(() => scribbles.filter(x => x.tag === s.tag), [scribbles, s.tag])
  const regulars = useMemo(() => padPeople(pad), [pad])
  const people = useMemo(() => [...regulars, ...contacts.map(c => c.name)], [regulars, contacts])
  const startGroup = useMemo(() => {
    const g = lastSplitGroup(pad) ?? regulars
    return !s.paidByMe && s.payer && !g.some(p => p.toLowerCase() === s.payer!.toLowerCase()) ? [s.payer, ...g] : g
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const [paidByMe, setPaidByMe] = useState(s.paidByMe)
  const [payer, setPayer] = useState(s.payer ?? '')
  // A trip pad defaults to Split; a pad with nobody else on it starts as yours
  const [kind, setKind] = useState<ConvertKind>(() => (s.paidByMe && startGroup.length === 0 ? 'mine' : 'split'))
  const [mode, setMode] = useState<SplitMode>('equal')
  const [includeMe, setIncludeMe] = useState(true)
  const [others, setOthers] = useState<string[]>(startGroup)
  const [custom, setCustom] = useState<Record<string, string>>({})
  const [lentTo, setLentTo] = useState(regulars[0] ?? '')
  // The user's own category rule first, then the local word guess
  const rule = useMemo(() => findRule(s.note, 'expense', rulesOf(useAppStore.getState().settings)), [s.note])
  const guess = useMemo(() => (rule ? { category: rule.category, word: rule.match } : guessCategory(s.note)), [rule, s.note])
  const [category, setCategory] = useState(guess?.category ?? '')
  const [catWhy, setCatWhy] = useState<string>(
    rule ? `your rule for "${rule.match}"` : guess ? (guess.word ? `guessed from "${guess.word}"` : 'guessed from the note') : '',
  )
  const [catOpen, setCatOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [tried, setTried] = useState(false)

  // No local guess: ask the same categoriser the transaction form uses, unless that's switched off
  useEffect(() => {
    const { initialized, settings } = useAppStore.getState()
    if (!mayAskAi(initialized, settings)) return
    if (guess || s.note.trim().length < 3 || !user) return
    let live = true
    ;(async () => {
      try {
        const res = await fetch('/api/chat/categorize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
          body: JSON.stringify({ notes: s.note.trim(), type: 'expense' }),
        })
        const data = await res.json()
        if (live && data.category) {
          setCategory(c => c || data.category)
          setCatWhy(w => w || 'suggested from the note')
        }
      } catch { /* silent: the user picks one */ }
    })()
    return () => { live = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Who paid decides which choices fit: switching to an option that doesn't falls back to All mine
  function changePayer(me: boolean, p: string) {
    setPaidByMe(me); setPayer(p)
    if (!kindAllowed(kind, me)) setKind('mine')
    if (!me && p && !others.some(o => o.toLowerCase() === p.toLowerCase())) setOthers(o => [p, ...o])
    if (!me) setIncludeMe(true)
  }

  const plan = planConversion({ amount: s.amount, paidByMe, payer, kind, mode, includeMe, others, custom, lentTo, category })
  const makesExpense = plan.rows.some(r => r.kind === 'expense')
  const missingCat = makesExpense && !category
  const error = plan.error ?? (missingCat ? 'Pick a category' : null)
  const n = plan.rows.length

  async function log() {
    if (!user || saving) return
    if (error) { setTried(true); if (missingCat) setCatOpen(true); return }
    setSaving(true)
    try {
      const records = buildRecords(plan, s, kind, category)
      await logScribble(user.uid, s.id, records, {
        loggedAs: kind,
        loggedSummary: plan.summary,
        myShare: plan.myShare,
        ...(makesExpense ? { category } : {}),
        ...(kind === 'split' ? { splitWith: others } : {}),
      })
      void refresh()
      toast.success(n === 1 ? 'Logged 1 record' : `Logged ${n} records`)
      onClose()
    } catch (e) {
      console.error('[scribble] log', e)
      toast.error("Couldn't log it. Nothing was saved, try again.")
      setSaving(false)
    }
  }

  async function archive() {
    if (archiving) return
    setArchiving(true)
    try {
      await updateScribble(s.id, { status: 'archived' })
      void refresh()
      toast.success('Archived. Find it under Archived on the pad.')
      onClose()
    } catch {
      toast.error("Couldn't archive it. Try again.")
      setArchiving(false)
    }
  }

  const padB = phone ? 'max(24px, calc(env(safe-area-inset-bottom, 0px) + 16px))' : '24px'

  return (
    <Sheet onClose={onClose} label="Log scribble" className="txn-sheet" maxWidth={480} followKeyboard>
      {/* What's being logged */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 12, color: 'var(--t3)' }}>#{s.tag} · scribble</span>
          <span style={{ fontSize: 17, fontWeight: 800, overflowWrap: 'anywhere' }}>{s.note || 'Scribble'}</span>
        </div>
        <span style={{ fontFamily: MONO, fontSize: 20, fontWeight: 600, flex: 'none' }}>{R(s.amount)}</span>
        <button type="button" aria-label="Edit scribble" onClick={() => { onClose(); openScribble({ edit: s }) }}
          style={{ width: 36, height: 36, borderRadius: '50%', border: 0, background: 'var(--sunk)', color: 'var(--t2)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flex: 'none' }}>
          <Sym name="edit" size={18} />
        </button>
      </div>

      {/* Paid by */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={labelStyle}>Paid by</span>
        <PayerChips paidByMe={paidByMe} payer={payer} people={people} onChange={changePayer} />
      </div>

      {/* How it lands */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={labelStyle}>How does it land in your books?</span>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {KINDS.map(t => {
            const sel = t.k === kind, dis = !kindAllowed(t.k, paidByMe)
            return (
              <button key={t.k} type="button" disabled={dis} aria-pressed={sel} onClick={() => setKind(t.k)}
                style={{ borderRadius: 14, padding: '9px 10px', display: 'flex', flexDirection: 'column', gap: 2, textAlign: 'left', cursor: dis ? 'not-allowed' : 'pointer',
                  background: sel ? 'var(--brand-soft)' : 'var(--card)', border: `1.5px solid ${sel ? 'var(--brand)' : 'var(--line)'}`, opacity: dis ? 0.4 : 1 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: sel ? 'var(--brand-ink)' : 'var(--t1)' }}>
                  <Sym name={t.icon} size={19} />
                  <span style={{ fontSize: 14, fontWeight: 700 }}>{t.label}</span>
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--t2)', lineHeight: 1.3 }}>{t.sub(paidByMe)}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Split */}
      {kind === 'split' && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 16, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 13.5, fontWeight: 700 }}>Split between</span>
            <div style={{ display: 'flex', padding: 2, background: 'var(--sunk)', borderRadius: 10 }}>
              {(['equal', 'custom'] as const).map(m => (
                <button key={m} type="button" onClick={() => setMode(m)} style={seg(m === mode, { height: 28, padding: '0 10px', fontSize: 12 })}>
                  {m === 'equal' ? 'Equal' : 'Custom'}
                </button>
              ))}
            </div>
          </div>
          <GroupChips includeMe={includeMe} others={others} people={people}
            onChange={(me, o) => { setIncludeMe(me); setOthers(o) }} />
          <Shares paidByMe={paidByMe} mode={mode} includeMe={includeMe} others={others} plan={plan} custom={custom} setCustom={setCustom} payer={payer} total={s.amount} />
        </div>
      )}

      {/* Lent: who for */}
      {kind === 'lent' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={labelStyle}>Who did you pay for?</span>
          <PayerChips noMe paidByMe={false} payer={lentTo} people={people} onChange={(_, p) => setLentTo(p)} />
        </div>
      )}

      {/* Category, when an expense is created */}
      {makesExpense && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button type="button" onClick={() => setCatOpen(o => !o)} aria-expanded={catOpen}
            style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--card)', border: `1px solid ${missingCat && tried ? 'var(--bad)' : 'var(--line)'}`, borderRadius: 14, padding: '8px 12px', cursor: 'pointer', textAlign: 'left' }}>
            {category ? (
              <span style={{ width: 30, height: 30, borderRadius: 10, background: tone(categoryLook(category).h).soft, color: tone(categoryLook(category).h).ink, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
                <CatGlyph category={category} size={19} />
              </span>
            ) : (
              <span style={{ width: 30, height: 30, borderRadius: 10, background: 'var(--sunk)', color: 'var(--t3)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}><Sym name="sell" size={19} /></span>
            )}
            <span style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--t1)' }}>{category ? categoryLook(category).label : 'Pick a category'}</span>
              <span style={{ fontSize: 11.5, color: 'var(--t3)' }}>{category && catWhy ? `${catWhy} · tap to change` : 'for the expense'}</span>
            </span>
            <Sym name={catOpen ? 'expand_less' : 'chevron_right'} size={20} style={{ color: 'var(--t3)' }} />
          </button>
          {catOpen && (
            <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: 10 }}>
              <CategoryPicker type="expense" value={category} onChange={v => { setCategory(v); setCatWhy(''); setCatOpen(false) }} />
            </div>
          )}
        </div>
      )}

      {/* The receipt */}
      <div style={{ position: 'sticky', bottom: `calc(-1 * ${padB})`, margin: `0 -20px calc(-1 * ${padB})`, padding: `12px 20px ${padB}`, background: 'var(--card)', borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={eyebrow}>This will create</span>
        {plan.rows.length > 0 ? plan.rows.map((r, i) => <ReceiptRow key={i} r={r} tag={s.tag} category={category} />) : (
          <span style={{ fontSize: 13, color: 'var(--t3)' }}>Nothing yet</span>
        )}
        {plan.skippedTotal > 0 && !plan.error && (
          <span style={{ fontSize: 11.5, color: 'var(--t3)', lineHeight: 1.4 }}>
            {plan.skippedCount > 0 ? `The other ${plan.skippedCount === 1 ? 'share' : `${plan.skippedCount} shares`}` : 'The rest'} ({R(plan.skippedTotal)}) {plan.skippedCount === 1 ? 'is' : 'are'} between them and {firstName(payer)}, so {plan.skippedCount === 1 ? "it isn't" : "they aren't"} added to your books.
          </span>
        )}
        {error && <span role="alert" style={{ fontSize: 12.5, fontWeight: 600, color: tried ? 'var(--bad-ink)' : 'var(--t3)' }}>{error}</span>}
        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          <button type="button" onClick={archive} disabled={archiving} aria-label="Archive, don't log" title="Archive (a duplicate, or someone else covered it)"
            style={{ width: 46, height: 46, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--t2)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flex: 'none' }}>
            <Sym name="archive" size={20} />
          </button>
          <button type="button" onClick={log} disabled={saving}
            style={{ flex: 1, height: 46, borderRadius: 12, border: 0, background: 'var(--t1)', color: 'var(--sheet)', fontSize: 14, fontWeight: 700, cursor: error ? 'not-allowed' : 'pointer', opacity: error || saving ? 0.5 : 1 }}>
            {saving ? 'Logging…' : n <= 1 ? 'Log 1 record' : `Log ${n} records`}
          </button>
        </div>
      </div>
    </Sheet>
  )
}

function Shares({ paidByMe, mode, includeMe, others, plan, custom, setCustom, payer, total }: {
  paidByMe: boolean; mode: SplitMode; includeMe: boolean; others: string[]; plan: ReturnType<typeof planConversion>
  custom: Record<string, string>; setCustom: (f: (c: Record<string, string>) => Record<string, string>) => void; payer: string; total: number
}) {
  const box: CSSProperties = { fontFamily: MONO, fontSize: 14, padding: '2px 8px', borderRadius: 8, border: '1px solid transparent', minWidth: 72, textAlign: 'right' }
  const input: CSSProperties = { ...box, border: '1px solid var(--line2)', background: 'var(--sheet)', color: 'var(--t1)', outline: 'none', width: 96, height: 32 }

  // Someone else paid, custom: only your share matters to your books
  if (!paidByMe && mode === 'custom') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Avatar name="me" me size={24} />
        <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>Your share <span style={{ color: 'var(--t3)', fontWeight: 500 }}>of {formatCurrencyFull(total)}</span></span>
        <input value={custom[ME_KEY] ?? ''} inputMode="decimal" placeholder="0" aria-label="Your share"
          onChange={e => { const v = e.target.value.replace(/[^0-9.]/g, ''); setCustom(c => ({ ...c, [ME_KEY]: v })) }} style={input} />
      </div>
    )
  }

  const shareOf = (name: string) => plan.shares.find(x => x.name === name)?.amount
  const rows = [...(includeMe ? [ME_KEY] : []), ...others]
  if (rows.length === 0) return null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {rows.map(name => {
        const me = name === ME_KEY
        const editable = mode === 'custom' && paidByMe && !me
        const v = shareOf(name)
        return (
          <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Avatar name={me ? 'me' : name} me={me} size={24} />
            <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {me ? 'Me' : name}{!paidByMe && !me && name.toLowerCase() === payer.toLowerCase() && <span style={{ color: 'var(--t3)', fontWeight: 500 }}> · paid</span>}
            </span>
            {editable ? (
              <input value={custom[name] ?? ''} inputMode="decimal" placeholder="0" aria-label={`${name}'s share`}
                onChange={e => { const val = e.target.value.replace(/[^0-9.]/g, ''); setCustom(c => ({ ...c, [name]: val })) }} style={input} />
            ) : (
              <span style={{ ...box, color: v ? 'var(--t1)' : 'var(--t3)' }}>{v != null ? formatCurrencyFull(v) : mode === 'custom' && me ? 'the rest' : '—'}</span>
            )}
          </div>
        )
      })}
    </div>
  )
}

function ReceiptRow({ r, tag, category }: { r: { kind: 'expense' | 'lent' | 'borrowed'; person?: string; amount: number }; tag: string; category: string }) {
  const look = r.kind === 'expense'
    ? { icon: 'receipt_long', title: `Expense · ${category ? categoryLook(category).label : 'category?'} · #${tag}`, amt: `−${R(r.amount)}`, color: 'var(--bad-ink)' }
    : r.kind === 'lent'
      ? { icon: 'north_east', title: `Lent · ${r.person} owes you`, amt: `+${R(r.amount)}`, color: 'var(--good-ink)' }
      : { icon: 'south_west', title: `Borrowed · you owe ${r.person}`, amt: R(r.amount), color: 'var(--t1)' }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <Sym name={look.icon} size={18} style={{ color: look.color }} />
      <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: 'var(--t1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{look.title}</span>
      <span style={{ fontFamily: MONO, fontSize: 13, color: look.color, flex: 'none' }}>{look.amt}</span>
    </div>
  )
}
