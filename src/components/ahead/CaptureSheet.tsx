'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import Sheet from '@/components/ui/Sheet'
import AmountInput from '@/components/ui/AmountInput'
import { useAuth } from '@/context/AuthContext'
import { useAppStore } from '@/store/appStore'
import { dayLabel, isClosed, isSingle, kindOf, nextPayday, storeFromUrl } from '@/lib/ahead'
import type { AheadKind, Task } from '@/types'
import { createItem } from './actions'
import { ChipBtn, SheetHead, Sym, btn, input, MONO } from './parts'

type Back = 'never' | 'payday' | 'pick'

const LAST_KIND = 'ahead.lastKind'

const KINDS: { kind: AheadKind; label: string; icon: string }[] = [
  { kind: 'buy', label: 'Buy', icon: 'shopping_bag' },
  { kind: 'do', label: 'Do', icon: 'task_alt' },
  { kind: 'trip', label: 'Trip', icon: 'luggage' },
  { kind: 'group', label: 'Group', icon: 'folder_open' },
  { kind: 'thought', label: 'Just a thought', icon: 'lightbulb' },
]

const isUrl = (s: string) => /^(https?:\/\/|www\.)\S+$/i.test(s.trim()) || /^[\w-]+(\.[\w-]+)+\/\S*$/.test(s.trim())

/** Quick capture: only the title is needed. The kind and "bring it back" remember your last choice.
 *  `parentId` adds an item straight into a group or trip. */
export default function CaptureSheet({ onClose, title: initialTitle = '', parentId, pocketDefault, onCreated }: {
  onClose: () => void
  title?: string
  parentId?: string
  pocketDefault?: boolean   // adding a trip's pocket money
  onCreated?: (id: string, kind: AheadKind) => void
}) {
  const { user } = useAuth()
  const tasks = useAppStore(s => s.tasks)
  const settings = useAppStore(s => s.settings)
  const projects = useAppStore(s => s.projects)
  const parent = parentId ? tasks.find(t => t.id === parentId) : undefined
  const inTrip = parent && kindOf(parent) === 'trip'

  const [title, setTitle] = useState(initialTitle || (pocketDefault ? 'Food & fun' : ''))
  const [note, setNote] = useState('')
  const [kind, setKind] = useState<AheadKind>(() => {
    if (parent) return 'buy'
    const k = typeof window !== 'undefined' ? localStorage.getItem(LAST_KIND) : null
    return (KINDS.some(x => x.kind === k) ? k : 'thought') as AheadKind
  })
  const [partOf, setPartOf] = useState(parentId ?? '')
  const [cost, setCost] = useState('')
  const [needed, setNeeded] = useState('')
  const [moneyIn, setMoneyIn] = useState(false) // a Do whose money comes in (selling something, a claim)
  const [projectId, setProjectId] = useState('')
  // Always starts at Never: remembering "After payday" quietly sent every new thought to Revisit,
  // so it never showed in the inbox
  const [back, setBack] = useState<Back>('never')
  const [pick, setPick] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [pocket, setPocket] = useState(!!pocketDefault)
  const [saving, setSaving] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)

  useEffect(() => { const t = setTimeout(() => titleRef.current?.focus(), 80); return () => clearTimeout(t) }, [])

  const groups = useMemo(() => tasks.filter(t => (kindOf(t) === 'group' || kindOf(t) === 'trip') && !isClosed(t)), [tasks])
  const payday = nextPayday(settings)

  function revisit(): Partial<Task> {
    if (back === 'payday') return { revisitOn: payday, revisitPayday: true }
    if (back === 'pick' && pick) return { revisitOn: pick }
    return {}
  }

  function noteFields(): Partial<Task> {
    const n = note.trim()
    if (!n) return {}
    return isUrl(n) ? { url: n } : { note: n }
  }

  async function save(asThought: boolean) {
    const name = title.trim()
    if (!name || !user || saving) return
    setSaving(true)
    try {
      const k: AheadKind = asThought ? 'thought' : kind
      const amount = Number(cost) || undefined
      const data: Partial<Task> & { title: string } = { title: name, kind: k, ...noteFields(), ...revisit() }
      if (needed && k !== 'trip') data.neededBy = needed
      if (k !== 'thought') {
        data.stage = 'thinking'
        if (isSingle({ kind: k })) {
          data.estimate = amount
          if (k === 'do' && moneyIn) data.flow = 'in'
          if (partOf && k !== 'save') data.parentId = partOf
          if (pocket && inTrip) data.pocket = true
          // A link pasted on a buy becomes its first option
          if (data.url && k === 'buy') {
            data.options = [{ id: Math.random().toString(36).slice(2, 10), name, price: amount ?? 0, url: data.url, store: storeFromUrl(data.url), checkedAt: new Date().toISOString().slice(0, 10) }]
          }
        }
        if (k === 'group') { data.budget = amount; if (projectId) data.projectId = projectId }
        if (k === 'trip') { data.estimate = amount; if (start) data.startDate = start; if (end || start) data.endDate = end || start }
      }
      const id = await createItem(user.uid, data, k === 'thought' ? 'Noted' : parent ? `Added to ${parent.title}` : 'Planned')
      if (!parent) {
        localStorage.setItem(LAST_KIND, kind)
      }
      // Say where it went: something set to come back later waits in Revisit, not the inbox or the list
      const later = data.revisitOn ? `It comes back ${data.revisitPayday ? 'after payday' : `on ${dayLabel(data.revisitOn)}`} (in Revisit)` : ''
      toast.success(later ? `Saved. ${later}` : k === 'thought' ? 'Sent to inbox' : parent ? `Added to ${parent.title}` : 'Added to Plans')
      onCreated?.(id, k)
      onClose()
    } catch {
      toast.error('Couldn’t save')
      setSaving(false)
    }
  }

  const primaryLabel = parent ? `Add to ${parent.title}` : 'Add to plan'
  const costLabel = kind === 'group' ? 'Budget' : kind === 'do' ? (moneyIn ? 'Expected to come in' : 'Cost, if any') : 'Rough cost'
  const canPlan = kind !== 'thought' || !!parent

  return (
    <Sheet onClose={onClose} label={parent ? `Add to ${parent.title}` : 'Note a thought'} className="txn-sheet ahead" followKeyboard background="var(--sheet)">
      <SheetHead title={parent ? (inTrip ? 'Add a booking' : 'Add an item') : 'Note a thought'} sub={parent ? parent.title : undefined} onClose={onClose} />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <input ref={titleRef} value={title} onChange={e => setTitle(e.target.value)} placeholder={inTrip ? 'Flights, stay, scooter…' : 'Mixer grinder for mom'}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); save(!canPlan) } }}
          aria-label="Title" enterKeyHint="done"
          style={{ ...input, height: 'auto', border: 0, background: 'transparent', padding: '2px 0', fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }} />
        <input value={note} onChange={e => setNote(e.target.value)} placeholder="Add a note, a link, or just leave it as is" aria-label="Note or link"
          style={{ ...input, height: 'auto', border: 0, background: 'transparent', padding: 0, fontSize: 16, color: 'var(--t2)' }} />
      </div>

      {!pocket && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--t3)' }}>It’s a…</span>
          <div className="ah-scroll" style={{ display: 'flex', gap: 6, overflowX: 'auto', margin: '0 -20px', padding: '0 20px' }}>
            {KINDS.filter(k => !parent || k.kind === 'buy' || k.kind === 'do').map(k => <ChipBtn key={k.kind} on={kind === k.kind} icon={k.icon} onClick={() => setKind(k.kind)}>{k.label}</ChipBtn>)}
          </div>
        </div>
      )}

      <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 16, display: 'flex', flexDirection: 'column' }}>
        {(kind === 'buy' || kind === 'do' || kind === 'get') && !parent && groups.length > 0 && (
          <Row icon="folder_open" label="Part of">
            <select value={partOf} onChange={e => setPartOf(e.target.value)} aria-label="Part of"
              style={{ border: 0, background: 'transparent', color: partOf ? 'var(--t1)' : 'var(--t3)', fontSize: 16, fontWeight: 600, textAlign: 'right', maxWidth: 180, fontFamily: 'inherit', cursor: 'pointer' }}>
              <option value="">Nothing</option>
              {groups.map(g => <option key={g.id} value={g.id}>{g.title}</option>)}
            </select>
          </Row>
        )}
        {kind === 'group' && projects.length > 0 && (
          <Row icon="construction" label="Project">
            <select value={projectId} onChange={e => setProjectId(e.target.value)} aria-label="Project"
              style={{ border: 0, background: 'transparent', color: projectId ? 'var(--t1)' : 'var(--t3)', fontSize: 16, fontWeight: 600, textAlign: 'right', maxWidth: 180, fontFamily: 'inherit', cursor: 'pointer' }}>
              <option value="">Not linked</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Row>
        )}
        {kind === 'do' && !pocket && (
          <Row icon="swap_vert" label="Money">
            <span style={{ display: 'flex', gap: 4 }}>
              {[false, true].map(v => (
                <button key={String(v)} type="button" onClick={() => setMoneyIn(v)} aria-pressed={moneyIn === v}
                  style={{ height: 30, padding: '0 10px', borderRadius: 999, border: 0, cursor: 'pointer', fontSize: 12.5, fontWeight: 700, fontFamily: 'inherit',
                    background: moneyIn === v ? 'var(--t1)' : 'var(--sunk)', color: moneyIn === v ? 'var(--sheet)' : 'var(--t2)' }}>
                  {v ? 'Coming in' : 'Costs money'}
                </button>
              ))}
            </span>
          </Row>
        )}
        {kind !== 'thought' && (
          <Row icon="currency_rupee" label={costLabel}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontFamily: MONO, color: 'var(--t3)' }}>
              {kind !== 'group' && '~'}
              <AmountInput value={cost} onValueChange={setCost} placeholder="0" inputMode="decimal" aria-label={costLabel}
                style={{ width: 110, border: 0, background: 'transparent', textAlign: 'right', fontFamily: MONO, fontSize: 16, color: 'var(--t1)', outline: 'none' }} />
            </span>
          </Row>
        )}
        {kind === 'trip' && !parent && (
          <div style={{ padding: '10px 14px 12px', borderBottom: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 600, color: 'var(--t2)' }}><Sym name="date_range" size={19} style={{ color: 'var(--t3)' }} />Dates</span>
            <span style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 6, alignItems: 'center' }}>
              <input type="date" value={start} onChange={e => { setStart(e.target.value); if (!end || end < e.target.value) setEnd(e.target.value) }} aria-label="From" style={{ ...dateInput, width: '100%' }} />
              <span style={{ color: 'var(--t3)' }}>–</span>
              <input type="date" value={end} min={start || undefined} onChange={e => setEnd(e.target.value)} aria-label="To" style={{ ...dateInput, width: '100%' }} />
            </span>
          </div>
        )}
        {kind !== 'trip' && !pocket && (
          <Row icon="flag" label={kind === 'do' && moneyIn ? 'Expected by' : 'Needed by'}>
            <input type="date" value={needed} min={new Date().toISOString().slice(0, 10)} onChange={e => setNeeded(e.target.value)} aria-label="Needed by" style={dateInput} />
          </Row>
        )}
        {inTrip && (
          <Row icon="restaurant" label="Pocket money">
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--t3)', cursor: 'pointer' }}>
              <input type="checkbox" checked={pocket} onChange={e => setPocket(e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--brand)' }} />
              {parent?.tripTag ? `spends tagged #${parent.tripTag}` : 'tagged spends'}
            </label>
          </Row>
        )}
        <Row icon="notifications" label="Bring it back" last>
          <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {(['never', 'payday', 'pick'] as Back[]).map(b => (
              <button key={b} type="button" onClick={() => setBack(b)} aria-pressed={back === b}
                style={{ height: 30, padding: '0 10px', borderRadius: 999, border: 0, cursor: 'pointer', fontSize: 12.5, fontWeight: 700, fontFamily: 'inherit',
                  background: back === b ? 'var(--t1)' : 'var(--sunk)', color: back === b ? 'var(--sheet)' : 'var(--t2)' }}>
                {b === 'never' ? 'Never' : b === 'payday' ? 'After payday' : 'Pick'}
              </button>
            ))}
          </span>
        </Row>
        {back === 'pick' && (
          <div style={{ padding: '0 14px 12px', display: 'flex', justifyContent: 'flex-end' }}>
            <input type="date" value={pick} min={new Date().toISOString().slice(0, 10)} onChange={e => setPick(e.target.value)} aria-label="Bring it back on" style={{ ...dateInput, width: 170 }} />
          </div>
        )}
        {back === 'payday' && <div style={{ padding: '0 14px 12px', fontSize: 11.5, color: 'var(--t3)', textAlign: 'right' }}>Payday is {dayLabel(payday)}</div>}
      </div>

      <div style={{ display: 'flex', gap: 10 }}>
        {!parent && (
          <button type="button" onClick={() => save(true)} disabled={!title.trim() || saving}
            style={btn(canPlan ? 'light' : 'dark', { flex: 1, opacity: title.trim() ? 1 : 0.5 })}>
            {!canPlan && <Sym name="inbox" size={18} />}Send to inbox
          </button>
        )}
        {canPlan && (
          <button type="button" onClick={() => save(false)} disabled={!title.trim() || saving}
            style={btn('dark', { flex: 1.6, opacity: title.trim() ? 1 : 0.5, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' })}>
            {saving ? 'Saving…' : primaryLabel}
          </button>
        )}
      </div>
    </Sheet>
  )
}

// 16px: iPhone zooms into any field with smaller text
const dateInput = { height: 36, borderRadius: 8, border: '1px solid var(--line)', background: 'var(--sheet)', color: 'var(--t1)', padding: '0 6px', fontSize: 16, fontFamily: 'inherit', minWidth: 0 } as const

function Row({ icon, label, children, last }: { icon: string; label: string; children: React.ReactNode; last?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 52, padding: '6px 14px', borderBottom: last ? 0 : '1px solid var(--line)' }}>
      <Sym name={icon} size={19} style={{ color: 'var(--t3)' }} />
      <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--t2)', flex: 1 }}>{label}</span>
      {children}
    </div>
  )
}

