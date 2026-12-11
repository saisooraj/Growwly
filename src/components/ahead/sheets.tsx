'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import toast from 'react-hot-toast'
import { addDays, format } from 'date-fns'
import Sheet from '@/components/ui/Sheet'
import AmountInput from '@/components/ui/AmountInput'
import { useAppStore } from '@/store/appStore'
import { useAddEntry } from '@/store/addEntryStore'
import { allTags, cleanTag } from '@/lib/scribbles'
import { setUserSettings } from '@/lib/firestore'
import { useAuth } from '@/context/AuthContext'
import { getCategoryDisplayName } from '@/lib/categoryIcons'
import { useAhead } from './useAhead'
import {
  budgetOf, dayLabel, expectedPrice, groupSpent, isClosed, isGet, kindOf, leaningOption, linkable, linkedSpent, nextPayday, noteOf, offSpending, parseList, stageOf, storeFromUrl, today, unlinkedOrdered,
  type AheadCtx,
} from '@/lib/ahead'
import type { AheadKind, AheadOption, AheadStage, BillingCycle, Task, Transaction } from '@/types'
import { nextRenewal } from '@/lib/subscriptions'
import { addRenewal, createItem, dropItem, linkPart, newId, patchItem, setStage } from './actions'
import { ChipBtn, Field, MONO, SheetHead, StagePill, Sym, btn, input, money } from './parts'

const SHEET = { className: 'txn-sheet ahead', background: 'var(--sheet)' } as const

function lines(s: string): string[] {
  return s.split(/\n|,/).map(x => x.replace(/^[+−-]\s*/, '').trim()).filter(Boolean)
}

// ── Option ───────────────────────────────────────────────────────────────────

/** Add or edit an option on a buy plan. Prices are checked by hand: changing one keeps the old price struck through. */
export function OptionSheet({ item, option, onClose }: { item: Task; option?: AheadOption; onClose: () => void }) {
  const [url, setUrl] = useState(option?.url ?? '')
  const [name, setName] = useState(option?.name ?? '')
  const [price, setPrice] = useState(option ? String(option.price || '') : '')
  const [store, setStore] = useState(option?.store ?? '')
  const [pros, setPros] = useState((option?.pros ?? []).join('\n'))
  const [cons, setCons] = useState((option?.cons ?? []).join('\n'))
  const [note, setNote] = useState(option?.note ?? '')
  const [lean, setLean] = useState(option ? item.leaningId === option.id : !(item.options?.length))
  const [busy, setBusy] = useState(false)

  function onUrl(v: string) {
    setUrl(v)
    if (!store.trim() && v.trim()) { const s = storeFromUrl(v); if (s) setStore(s) }
  }

  async function save() {
    const n = name.trim() || store.trim()
    if (!n || busy) return
    setBusy(true)
    const p = Number(price) || 0
    const opts = [...(item.options ?? [])]
    const notes: string[] = []
    let id = option?.id ?? newId()
    const base: AheadOption = {
      id, name: n, price: p, checkedAt: today(),
      ...(url.trim() ? { url: url.trim() } : {}), ...(store.trim() ? { store: store.trim() } : {}),
      ...(lines(pros).length ? { pros: lines(pros) } : {}), ...(lines(cons).length ? { cons: lines(cons) } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    }
    if (option) {
      const i = opts.findIndex(o => o.id === option.id)
      const changed = p !== option.price
      opts[i] = { ...base, checkedAt: changed ? today() : option.checkedAt, ...(changed && option.price ? { prevPrice: option.price } : option.prevPrice ? { prevPrice: option.prevPrice } : {}) }
      if (changed && option.price) notes.push(`${n} ${p < option.price ? 'dropped' : 'went up'} to ${money(p)}`)
    } else {
      opts.push(base)
      notes.push(`Added ${n}`)
    }
    const patch: Partial<Task> = { options: opts }
    if (lean) patch.leaningId = id
    else if (item.leaningId === id) patch.leaningId = undefined
    // Comparing two options is deciding
    if (!option && opts.length >= 2 && stageOf(item) === 'thinking') { patch.stage = 'deciding'; notes.push('Moved to Deciding') }
    try {
      await patchItem(item, patch, notes.join(' · ') || `Edited ${n}`)
      onClose()
    } catch { toast.error('Couldn’t save'); setBusy(false) }
  }

  async function checkedSame() {
    if (!option) return
    const opts = (item.options ?? []).map(o => o.id === option.id ? { ...o, checkedAt: today() } : o)
    await patchItem(item, { options: opts }, `Checked ${option.name}: still ${money(option.price)}`)
    toast.success('Marked checked today')
    onClose()
  }

  async function remove() {
    if (!option) return
    const opts = (item.options ?? []).filter(o => o.id !== option.id)
    await patchItem(item, { options: opts, ...(item.leaningId === option.id ? { leaningId: undefined } : {}) }, `Removed ${option.name}`)
    onClose()
  }

  return (
    <Sheet onClose={onClose} label={option ? 'Edit option' : 'Add option'} followKeyboard {...SHEET}>
      <SheetHead title={option ? option.name : 'Add an option'} sub={option ? `Price ${option.checkedAt === today() ? 'checked today' : `last checked ${dayLabel(option.checkedAt)}`}` : 'Paste a link, or just type the name and price'} onClose={onClose} />
      <Field label="Link"><input value={url} onChange={e => onUrl(e.target.value)} placeholder="amazon.in/…" inputMode="url" style={input} /></Field>
      <div style={{ display: 'flex', gap: 10 }}>
        <Field label="Name"><input value={name} onChange={e => setName(e.target.value)} placeholder="Philips 3200" style={input} /></Field>
        <Field label="Store"><input value={store} onChange={e => setStore(e.target.value)} placeholder="Amazon" style={input} /></Field>
      </div>
      <Field label="Price today" hint={option?.price ? `Was ${money(option.price)}. Change it and the old price shows struck through.` : undefined}>
        <AmountInput value={price} onValueChange={setPrice} placeholder="0" inputMode="decimal" style={{ ...input, fontFamily: MONO }} />
      </Field>
      <div style={{ display: 'flex', gap: 10 }}>
        <Field label="Good"><textarea value={pros} onChange={e => setPros(e.target.value)} placeholder={'Milk frother\n2-yr warranty'} rows={3} style={{ ...input, height: 'auto', padding: 10, resize: 'vertical' }} /></Field>
        <Field label="Not so good"><textarea value={cons} onChange={e => setCons(e.target.value)} placeholder={'Loud grinder'} rows={3} style={{ ...input, height: 'auto', padding: 10, resize: 'vertical' }} /></Field>
      </div>
      <Field label="Note"><input value={note} onChange={e => setNote(e.target.value)} placeholder="Reviews mention leaks after a year" style={input} /></Field>
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 600, color: 'var(--t1)', cursor: 'pointer' }}>
        <input type="checkbox" checked={lean} onChange={e => setLean(e.target.checked)} style={{ width: 20, height: 20, accentColor: 'var(--brand)' }} />
        ★ Leaning towards this one
      </label>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {option && <button type="button" onClick={remove} style={btn('ghost', { color: 'var(--bad-ink)', padding: '0 8px' })}>Remove</button>}
        {option && <button type="button" onClick={checkedSame} style={btn('light', { flex: 1 })}>Same price today</button>}
        <button type="button" onClick={save} disabled={busy || !(name.trim() || store.trim())} style={btn('dark', { flex: 1.4, opacity: name.trim() || store.trim() ? 1 : 0.5 })}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </Sheet>
  )
}

// ── Edit details ─────────────────────────────────────────────────────────────

const TYPES: { kind: AheadKind; label: string; icon: string }[] = [
  { kind: 'buy', label: 'Buy', icon: 'shopping_bag' },
  { kind: 'save', label: 'Save', icon: 'savings' },
  { kind: 'do', label: 'Do', icon: 'task_alt' },
  { kind: 'get', label: 'Money in', icon: 'payments' },
  { kind: 'group', label: 'Group', icon: 'folder_open' },
  { kind: 'trip', label: 'Trip', icon: 'luggage' },
  { kind: 'thought', label: 'Thought', icon: 'lightbulb' },
]

/** Edit everything about a plan, including its type and the group or trip it's in */
export function EditSheet({ item, onClose }: { item: Task; onClose: () => void }) {
  const { user } = useAuth()
  const settings = useAppStore(s => s.settings)
  const transactions = useAppStore(s => s.transactions)
  const scribbles = useAppStore(s => s.scribbles)
  const tasks = useAppStore(s => s.tasks)
  const projects = useAppStore(s => s.projects)
  const kids = tasks.filter(t => t.parentId === item.id)
  const [kind, setKind] = useState<AheadKind>(kindOf(item))
  const [partOf, setPartOf] = useState(item.parentId ?? '')
  const [title, setTitle] = useState(item.title)
  const [note, setNote] = useState(noteOf(item) ?? '')
  const [url, setUrl] = useState(item.url ?? '')
  const [budget, setBudget] = useState(item.budget ? String(item.budget) : '')
  const [target, setTarget] = useState(item.target ? String(item.target) : '')
  const [estimate, setEstimate] = useState(item.estimate ? String(item.estimate) : '')
  const [needed, setNeeded] = useState(item.neededBy ?? (!item.kind ? item.dueDate ?? '' : ''))
  const [projectId, setProjectId] = useState(item.projectId ?? '')
  const [category, setCategory] = useState(item.category ?? '')
  const { ctx: actx } = useAhead()
  // Planning's categories: savings vehicles for Save plans, spending categories for the rest; budgeted ones first
  const catOptions = useMemo(() => {
    const want = kind === 'save' ? 'savings' : 'expense'
    const rows = (actx.budgetPlan?.groups ?? []).flatMap(g => [...g.rows, ...g.hidden]).filter(r => r.kind === want)
    const seen = new Set<string>()
    return rows.filter(r => !seen.has(r.name) && seen.add(r.name))
      .map(r => ({ name: r.name, label: want === 'savings' ? r.name : getCategoryDisplayName(r.name), planned: r.planned }))
      .sort((a, b) => Number(b.planned > 0) - Number(a.planned > 0) || a.label.localeCompare(b.label))
  }, [actx.budgetPlan, kind])
  const [start, setStart] = useState(item.startDate ?? '')
  const [end, setEnd] = useState(item.endDate ?? '')
  const [people, setPeople] = useState(item.people ? String(item.people) : '')
  const [tag, setTag] = useState(item.tripTag ?? '')
  const [busy, setBusy] = useState(false)
  const tags = useMemo(() => allTags(settings?.customTags ?? [], transactions, scribbles ?? []), [settings?.customTags, transactions, scribbles])
  const groups = tasks.filter(t => (kindOf(t) === 'group' || kindOf(t) === 'trip') && !isClosed(t) && t.id !== item.id)
  const parent = partOf ? tasks.find(t => t.id === partOf) : undefined

  // A group or trip with things in it stays a group or trip; something inside one is a Buy or a Do
  // Save and Money in are only kept for older plans (new ones: a Do, a Goal, or a Do with money coming in)
  const allowed = (k: AheadKind) => k === 'save' || k === 'get' ? false : kids.length ? (k === 'group' || k === 'trip') : partOf ? (k === 'buy' || k === 'do') : true
  const [moneyIn, setMoneyIn] = useState(item.flow === 'in')
  const single = kind === 'buy' || kind === 'save' || kind === 'do' || kind === 'get'
  const [repeats, setRepeats] = useState<BillingCycle | ''>(item.repeats ?? '')

  async function save() {
    if (!title.trim() || busy) return
    setBusy(true)
    const num = (s: string) => Number(s) || undefined
    const patch: Partial<Task> = { title: title.trim(), note: note.trim() || undefined, url: url.trim() || undefined, neededBy: kind !== 'trip' ? needed || undefined : undefined }
    if (item.nextAction) patch.nextAction = undefined // an old task's note: now kept in note
    if (!item.kind && item.dueDate) patch.dueDate = undefined // an old task's due date: now needed by
    const changes: string[] = []
    if (kind !== kindOf(item)) {
      patch.kind = kind
      changes.push(`Changed to ${TYPES.find(t => t.kind === kind)!.label}`)
      if (kind === 'thought' && !isClosed(item)) patch.stage = 'thinking'
    }
    const newParent = single && kind !== 'save' ? partOf || undefined : undefined
    if (newParent !== item.parentId) {
      patch.parentId = newParent
      const from = item.parentId ? tasks.find(t => t.id === item.parentId) : undefined
      changes.push(newParent ? `Moved to ${parent?.title ?? 'a group'}` : `Moved out of ${from?.title ?? 'its group'}`)
      if (!parent || kindOf(parent) !== 'trip') patch.pocket = undefined
    }
    if (single) {
      patch.budget = kind === 'buy' ? num(budget) : undefined; patch.target = kind === 'buy' ? num(target) : undefined; patch.estimate = num(estimate)
      // a category picked for spending doesn't carry over to a Save plan (or back)
      patch.category = kind !== 'get' && category && catOptions.some(c => c.name === category) ? category : undefined
      patch.repeats = kind !== 'get' && !(kind === 'do' && moneyIn) && repeats ? repeats : undefined
      patch.flow = kind === 'do' && moneyIn ? 'in' : undefined
      if ((patch.category ?? undefined) !== item.category) changes.push(patch.category ? `Planning category: ${catOptions.find(c => c.name === patch.category)?.label}` : 'Planning category removed')
    } else if (item.category) patch.category = undefined
    if (kind === 'group') { patch.budget = num(budget); patch.projectId = projectId || undefined }
    if (kind === 'trip') {
      patch.startDate = start || undefined; patch.endDate = (end || start) || undefined
      patch.people = num(people); patch.estimate = num(estimate)
      const t = cleanTag(tag)
      patch.tripTag = t || undefined
      if (t && user && !tags.some(x => x.toLowerCase() === t.toLowerCase())) {
        await setUserSettings(user.uid, { customTags: [...(settings?.customTags ?? []), t] }).catch(() => {})
      }
    }
    if ((patch.budget ?? undefined) !== item.budget && (kind === 'buy' || kind === 'group')) changes.push(patch.budget ? `Budget ${money(patch.budget)}` : 'Budget removed')
    if ((patch.target ?? undefined) !== item.target && kind === 'buy') changes.push(patch.target ? `Target ${money(patch.target)}` : 'Target removed')
    if ((patch.neededBy ?? undefined) !== item.neededBy && patch.neededBy) changes.push(`Needed by ${dayLabel(patch.neededBy)}`)
    if ((patch.projectId ?? undefined) !== item.projectId && kind === 'group') changes.push(patch.projectId ? `Linked to ${projects.find(p => p.id === patch.projectId)?.name ?? 'a project'}` : 'Project unlinked')
    try {
      await patchItem(item, patch, changes.join(' · ') || 'Edited')
      onClose()
    } catch { toast.error('Couldn’t save'); setBusy(false) }
  }

  const amountField = (label: string, v: string, set: (s: string) => void, hint?: string) => (
    <Field label={label} hint={hint}><AmountInput value={v} onValueChange={set} placeholder="0" inputMode="decimal" style={{ ...input, fontFamily: MONO }} /></Field>
  )

  return (
    <Sheet onClose={onClose} label="Edit" followKeyboard {...SHEET}>
      <SheetHead title="Edit" onClose={onClose} />
      <Field label="Title"><input value={title} onChange={e => setTitle(e.target.value)} style={input} /></Field>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--t2)' }}>Type</span>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {TYPES.filter(t => allowed(t.kind) || t.kind === kind).map(t => <ChipBtn key={t.kind} on={kind === t.kind} icon={t.icon} onClick={() => setKind(t.kind)}>{t.label}</ChipBtn>)}
        </div>
        {kids.length > 0 && <span style={{ fontSize: 11.5, color: 'var(--t3)' }}>Has {kids.length} thing{kids.length === 1 ? '' : 's'} inside, so it stays a group or trip.</span>}
      </div>
      {(kind === 'buy' || kind === 'do' || kind === 'get') && groups.length > 0 && (
        <Field label="Part of" hint={partOf ? undefined : 'Move it into a group or trip'}>
          <select value={partOf} onChange={e => setPartOf(e.target.value)} style={{ ...input, cursor: 'pointer' }}>
            <option value="">Nothing, it’s on its own</option>
            {groups.map(g => <option key={g.id} value={g.id}>{g.title}{kindOf(g) === 'trip' ? ' (trip)' : ''}</option>)}
          </select>
        </Field>
      )}
      <Field label="Note"><textarea value={note} onChange={e => setNote(e.target.value)} rows={2} style={{ ...input, height: 'auto', padding: 10, resize: 'vertical' }} /></Field>
      {kind !== 'thought' && <Field label="Link"><input value={url} onChange={e => setUrl(e.target.value)} inputMode="url" style={input} /></Field>}
      {kind !== 'trip' && <Field label={kind === 'do' && moneyIn ? 'Expected by' : 'Needed by'} hint="Worth a look reminds you from two weeks before"><input type="date" value={needed} onChange={e => setNeeded(e.target.value)} style={input} /></Field>}
      {kind === 'buy' && (
        <>
          <div style={{ display: 'flex', gap: 10 }}>
            {amountField('Budget', budget, setBudget, 'Most you’d spend')}
            {amountField('Target price', target, setTarget, 'Flagged when an option hits it')}
          </div>
          {amountField('Rough cost', estimate, setEstimate, 'Used until you add options')}
        </>
      )}
      {kind === 'save' && amountField('Amount', estimate, setEstimate, 'What you mean to put in. Kept apart from spending')}
      {kind === 'do' && amountField(moneyIn ? 'Expected to come in' : 'Cost, if any', estimate, setEstimate)}
      {kind === 'get' && amountField('Expected amount', estimate, setEstimate, 'What you expect to come in. Kept apart from spending')}
      {kind === 'do' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--t2)' }}>Money</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <ChipBtn on={!moneyIn} icon="north_east" onClick={() => setMoneyIn(false)}>Costs money</ChipBtn>
            <ChipBtn on={moneyIn} icon="south_west" onClick={() => setMoneyIn(true)}>Money coming in</ChipBtn>
          </div>
          {moneyIn && <span style={{ fontSize: 11.5, color: 'var(--t3)' }}>Selling something, a refund, a claim: kept apart from spending, linked to the income when it arrives.</span>}
        </div>
      )}
      {single && kind !== 'get' && !(kind === 'do' && moneyIn) && (
        <Field label="Renews" hint={item.upcomingId ? 'The next one is already in Upcoming' : 'When it’s done, the next one goes to Upcoming'}>
          <select value={repeats} onChange={e => setRepeats(e.target.value as BillingCycle | '')} style={{ ...input, cursor: 'pointer' }}>
            <option value="">Doesn’t renew</option>
            <option value="monthly">Monthly</option>
            <option value="quarterly">Every 3 months</option>
            <option value="yearly">Yearly</option>
          </select>
        </Field>
      )}
      {single && kind !== 'get' && !(kind === 'do' && moneyIn) && catOptions.length > 0 && (
        <Field label={kind === 'save' ? 'Planning savings' : 'Planning category'} hint={kind === 'save' ? 'Shows it against what you plan to save there this month' : 'Shows whether this month’s budget for it has room'}>
          <select value={category} onChange={e => setCategory(e.target.value)} style={{ ...input, cursor: 'pointer' }}>
            <option value="">None</option>
            {catOptions.map(c => <option key={c.name} value={c.name}>{c.label}{c.planned ? ` · ${money(c.planned)} this month` : ''}</option>)}
          </select>
        </Field>
      )}
      {kind === 'group' && (
        <>
          {amountField('Budget', budget, setBudget, projectId ? 'Leave empty to use the project’s budget' : 'Shared by everything in the group')}
          {projects.length > 0 && (
            <Field label="Project" hint="Payments linked to the project count as this group’s spent, each once">
              <select value={projectId} onChange={e => setProjectId(e.target.value)} style={{ ...input, cursor: 'pointer' }}>
                <option value="">Not linked</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          )}
        </>
      )}
      {kind === 'trip' && (
        <>
          <div style={{ display: 'flex', gap: 10 }}>
            <Field label="From"><input type="date" value={start} onChange={e => { setStart(e.target.value); if (!end || end < e.target.value) setEnd(e.target.value) }} style={input} /></Field>
            <Field label="To"><input type="date" value={end} min={start || undefined} onChange={e => setEnd(e.target.value)} style={input} /></Field>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <Field label="People"><input value={people} onChange={e => setPeople(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="2" style={input} /></Field>
            {amountField('Rough total', estimate, setEstimate, 'Until bookings are added')}
          </div>
          <Field label="Tag for trip spends" hint="Spends with this tag during the trip count as its pocket money">
            <input value={tag} onChange={e => setTag(e.target.value)} placeholder="goa" list="ahead-tags" style={input} />
            <datalist id="ahead-tags">{tags.map(t => <option key={t} value={t} />)}</datalist>
          </Field>
        </>
      )}
      <button type="button" onClick={save} disabled={busy || !title.trim()} style={btn('dark')}>{busy ? 'Saving…' : 'Save'}</button>
    </Sheet>
  )
}

// ── Booked, pay later ────────────────────────────────────────────────────────

export function BookedSheet({ item, onClose }: { item: Task; onClose: () => void }) {
  const transactions = useAppStore(s => s.transactions)
  const paidSoFar = (item.linkedTxnIds ?? []).reduce((s, id) => s + (transactions.find(x => x.id === id)?.amount ?? 0), 0)
  const [amount, setAmount] = useState(item.bookedAmount ? String(item.bookedAmount) : String(Math.max(0, expectedPrice(item) - paidSoFar) || ''))
  const [payOn, setPayOn] = useState(item.bookedPayOn ?? '')
  const [ref, setRef] = useState(item.bookedRef ?? '')
  const [busy, setBusy] = useState(false)

  async function save() {
    const a = Number(amount)
    if (!a || busy) return
    setBusy(true)
    try {
      await patchItem(item, { bookedAmount: a, bookedPayOn: payOn || undefined, bookedRef: ref.trim() || undefined, ...(stageOf(item) !== 'ready' ? { stage: 'ready' as AheadStage } : {}) },
        `Booked ${money(a)}${payOn ? `, pay ${dayLabel(payOn)}` : ''}`)
      onClose()
    } catch { toast.error('Couldn’t save'); setBusy(false) }
  }
  async function clear() {
    await patchItem(item, { bookedAmount: undefined, bookedPayOn: undefined, bookedRef: undefined }, 'Booking removed')
    onClose()
  }

  return (
    <Sheet onClose={onClose} label="Booked, pay later" followKeyboard {...SHEET}>
      <SheetHead title="Booked, pay later" sub={paidSoFar ? `${money(paidSoFar)} paid so far. Enter what’s still due; it stays blue until it’s paid.` : 'Pre-ordered, reserved, a deposit due later: it stays blue until the money moves.'} onClose={onClose} />
      <Field label="Still to pay"><AmountInput value={amount} onValueChange={setAmount} placeholder="0" inputMode="decimal" style={{ ...input, fontFamily: MONO }} /></Field>
      <div style={{ display: 'flex', gap: 10 }}>
        <Field label="Pay on"><input type="date" value={payOn} onChange={e => setPayOn(e.target.value)} style={input} /></Field>
        <Field label="Reference"><input value={ref} onChange={e => setRef(e.target.value)} placeholder="PNR, booking id" style={input} /></Field>
      </div>
      <div style={{ display: 'flex', gap: 10 }}>
        {item.bookedAmount ? <button type="button" onClick={clear} style={btn('ghost', { color: 'var(--bad-ink)' })}>Remove booking</button> : null}
        <button type="button" onClick={save} disabled={busy || !Number(amount)} style={btn('dark', { flex: 1, opacity: Number(amount) ? 1 : 0.5 })}>{busy ? 'Saving…' : 'Save booking'}</button>
      </div>
    </Sheet>
  )
}

// ── Not now / bring it back ──────────────────────────────────────────────────

export function BringBackSheet({ item, onClose, title = 'Not now', sub = 'It leaves your list and comes back when you say.' }: { item: Task; onClose: () => void; title?: string; sub?: string }) {
  const settings = useAppStore(s => s.settings)
  const payday = nextPayday(settings)
  const [pick, setPick] = useState('')
  const plus = (days: number) => format(addDays(new Date(), days), 'yyyy-MM-dd')

  async function set(date: string, isPayday = false, label = '') {
    await patchItem(item, { revisitOn: date, revisitPayday: isPayday || undefined, snoozedUntil: undefined }, `Bring back ${label || dayLabel(date)}`)
    toast.success(`Back ${label || `on ${dayLabel(date)}`}`)
    onClose()
  }
  async function never() {
    await patchItem(item, { revisitOn: undefined, revisitPayday: undefined, dueDate: undefined }, 'No reminder')
    onClose()
  }

  const Choice = ({ icon, label, sub, onClick }: { icon: string; label: string; sub: string; onClick: () => void }) => (
    <button type="button" onClick={onClick}
      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--card)', cursor: 'pointer', textAlign: 'left', color: 'var(--t1)', fontFamily: 'inherit' }}>
      <Sym name={icon} size={20} style={{ color: 'var(--t3)' }} />
      <span style={{ flex: 1, fontSize: 14, fontWeight: 700 }}>{label}</span>
      <span style={{ fontSize: 12.5, color: 'var(--t3)' }}>{sub}</span>
    </button>
  )

  return (
    <Sheet onClose={onClose} label={title} {...SHEET}>
      <SheetHead title={title} sub={sub} onClose={onClose} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Choice icon="payments" label="After payday" sub={dayLabel(payday)} onClick={() => set(payday, true, 'after payday')} />
        <Choice icon="event" label="In a month" sub={dayLabel(plus(30))} onClick={() => set(plus(30), false, 'in a month')} />
        <Choice icon="event_upcoming" label="In 3 months" sub={dayLabel(plus(90))} onClick={() => set(plus(90), false, 'in 3 months')} />
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="date" value={pick} min={plus(1)} onChange={e => setPick(e.target.value)} aria-label="Pick a date" style={{ ...input, flex: 1 }} />
          <button type="button" disabled={!pick} onClick={() => set(pick)} style={btn('dark', { height: 46, opacity: pick ? 1 : 0.5 })}>Set</button>
        </div>
        {(item.revisitOn || item.dueDate) && <button type="button" onClick={never} style={btn('ghost', { height: 40, color: 'var(--t2)' })}>Don’t bring it back</button>}
      </div>
    </Sheet>
  )
}

// ── Stage ────────────────────────────────────────────────────────────────────

export function StageSheet({ item, onClose }: { item: Task; onClose: () => void }) {
  const cur = stageOf(item)
  const help: Record<AheadStage, string> = {
    thinking: 'Just an idea for now', deciding: 'Comparing, not sure yet',
    ready: item.category ? 'Going to do it. Checked against this month’s Planning budget' : 'Going to do it',
    done: 'Money moved', dropped: 'Not doing it',
  }
  async function pick(s: AheadStage) {
    if (s !== cur) await setStage(item, s)
    onClose()
  }
  return (
    <Sheet onClose={onClose} label="Stage" {...SHEET}>
      <SheetHead title="Stage" onClose={onClose} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {(['thinking', 'deciding', 'ready'] as AheadStage[]).map(s => (
          <button key={s} type="button" onClick={() => pick(s)}
            style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 14, border: s === cur ? '2px solid var(--t1)' : '1px solid var(--line)', background: 'var(--card)', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
            <StagePill stage={s} />
            <span style={{ flex: 1, fontSize: 13, color: 'var(--t2)' }}>{help[s]}</span>
            {s === cur && <Sym name="check" size={18} style={{ color: 'var(--t1)' }} />}
          </button>
        ))}
      </div>
    </Sheet>
  )
}

// ── More menu ────────────────────────────────────────────────────────────────

export interface MenuAction { icon: string; label: string; onClick: () => void; danger?: boolean }

export function MenuSheet({ title, actions, onClose }: { title: string; actions: MenuAction[]; onClose: () => void }) {
  return (
    <Sheet onClose={onClose} label={title} maxWidth={420} {...SHEET}>
      <SheetHead title={title} onClose={onClose} />
      <div style={{ display: 'flex', flexDirection: 'column', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 16, overflow: 'hidden' }}>
        {actions.map((a, i) => (
          <button key={a.label} type="button" onClick={() => { onClose(); a.onClick() }}
            style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '0 14px', height: 52, border: 0, borderTop: i ? '1px solid var(--line)' : 0, background: 'transparent', cursor: 'pointer', color: a.danger ? 'var(--bad-ink)' : 'var(--t1)', fontSize: 14.5, fontWeight: 600, textAlign: 'left', fontFamily: 'inherit' }}>
            <Sym name={a.icon} size={20} style={{ color: a.danger ? 'var(--bad-ink)' : 'var(--t3)' }} />{a.label}
          </button>
        ))}
      </div>
    </Sheet>
  )
}

// ── Drop with a reason ───────────────────────────────────────────────────────

export function DropSheet({ item, onClose, onDropped, onDelete }: { item: Task; onClose: () => void; onDropped?: () => void; onDelete?: () => void }) {
  const [reason, setReason] = useState('')
  async function go() {
    await dropItem(item, reason)
    toast.success('Dropped')
    onClose()
    onDropped?.()
  }
  return (
    <Sheet onClose={onClose} label="Drop" followKeyboard {...SHEET}>
      <SheetHead title={`Drop ${item.title}?`} sub="It moves to Done & dropped with your reason, so you remember why." onClose={onClose} />
      <input value={reason} onChange={e => setReason(e.target.value)} placeholder="Existing one is fine" autoFocus onKeyDown={e => { if (e.key === 'Enter') go() }} style={input} />
      <button type="button" onClick={go} style={btn('dark')}>Drop it</button>
      {onDelete && (
        <button type="button" onClick={() => { onClose(); onDelete() }} style={btn('ghost', { height: 40, color: 'var(--bad-ink)', fontSize: 13.5 })}>
          <Sym name="delete" size={17} />Delete instead, no record kept
        </button>
      )}
    </Sheet>
  )
}

// ── Make a plan / Add to… (from the inbox) ───────────────────────────────────

export function MakePlanSheet({ item, onClose, onMade }: { item: Task; onClose: () => void; onMade?: (id: string) => void }) {
  const [kind, setKind] = useState<AheadKind>('buy')
  async function go() {
    await patchItem(item, { kind, stage: 'thinking', snoozedUntil: undefined }, 'Made a plan')
    onClose()
    onMade?.(item.id)
  }
  return (
    <Sheet onClose={onClose} label="Make a plan" {...SHEET}>
      <SheetHead title="Make a plan" sub={item.title} onClose={onClose} />
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {TYPES.filter(t => t.kind !== 'thought' && t.kind !== 'save' && t.kind !== 'get').map(t => <ChipBtn key={t.kind} on={kind === t.kind} icon={t.icon} onClick={() => setKind(t.kind)}>{t.label}</ChipBtn>)}
      </div>
      <p style={{ margin: 0, fontSize: 12.5, color: 'var(--t3)' }}>
        {kind === 'buy' ? 'One thing to buy: compare options, set a target price, link the payment when you buy it.'
          : kind === 'do' ? 'Something to get done, like renewing a passport or selling your scooter: steps, a needed-by date, and money going out or coming in.'
          : kind === 'trip' ? 'Dates, bookings in time order, and pocket money from tagged spends.'
          : 'A few things that share one budget, like a kitchen upgrade or a house build.'}
      </p>
      <button type="button" onClick={go} style={btn('dark')}>Make it a plan</button>
    </Sheet>
  )
}

export function AddToSheet({ item, ctx, onClose }: { item: Task; ctx: AheadCtx; onClose: () => void }) {
  const groups = ctx.all.filter(t => (kindOf(t) === 'group' || kindOf(t) === 'trip') && !isClosed(t) && t.id !== item.id)
  async function go(g: Task) {
    await patchItem(item, { kind: 'buy', stage: 'thinking', parentId: g.id, snoozedUntil: undefined }, `Added to ${g.title}`)
    toast.success(`Added to ${g.title}`)
    onClose()
  }
  return (
    <Sheet onClose={onClose} label="Add to" {...SHEET}>
      <SheetHead title="Add to…" sub={item.title} onClose={onClose} />
      {groups.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--t2)' }}>No groups or trips yet. Make one with Note a thought → Group or Trip, then add to it from here.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {groups.map(g => (
            <button key={g.id} type="button" onClick={() => go(g)}
              style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--card)', cursor: 'pointer', textAlign: 'left', color: 'var(--t1)', fontFamily: 'inherit' }}>
              <Sym name={kindOf(g) === 'trip' ? 'luggage' : 'folder_open'} size={20} style={{ color: 'var(--t3)' }} />
              <span style={{ flex: 1, fontSize: 14, fontWeight: 700 }}>{g.title}</span>
              <StagePill stage={stageOf(g)} />
            </button>
          ))}
        </div>
      )}
    </Sheet>
  )
}

// ── Paste a list into a group ────────────────────────────────────────────────

/** Many items at once: paste a list (a table from an order page or a chat, or one per line) and
 *  each line becomes an item in the group, with its price and date. Already ordered, they're bought
 *  and tracked to the door; still to buy, they wait in Thinking with the date as needed-by. */
export function PasteSheet({ group, onClose }: { group: Task; onClose: () => void }) {
  const { user } = useAuth()
  const [text, setText] = useState('')
  const [off, setOff] = useState<Set<number>>(new Set())
  const [mode, setMode] = useState<'ordered' | 'tobuy' | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(0)
  const on = today()
  const lines = useMemo(() => parseList(text, on), [text, on])
  // a fresh paste starts from the parser's guess at headings and notes
  useEffect(() => { setOff(new Set(lines.map((l, i) => l.likely ? -1 : i).filter(i => i >= 0))) }, [lines])
  const picked = lines.filter((_, i) => !off.has(i))
  const dated = lines.filter(l => l.date).length
  const ordered = mode ? mode === 'ordered' : dated > 0 && dated >= lines.length / 2
  const total = picked.reduce((s, l) => s + (l.price ?? 0), 0)

  async function add() {
    if (!user || !picked.length || busy) return
    setBusy(true)
    const idx = lines.map((_, i) => i).filter(i => !off.has(i))
    let n = 0
    try {
      const now = new Date().toISOString()
      // one at a time, so they keep the list's order
      for (const i of idx) {
        const l = lines[i]
        await createItem(user.uid, {
          title: l.title, kind: 'buy', parentId: group.id, estimate: l.price,
          ...(ordered ? { stage: 'done' as const, arrivesOn: l.date, completedAt: now } : { stage: 'thinking' as const, neededBy: l.date }),
        }, ordered ? `Ordered${l.date ? `, arriving ${dayLabel(l.date)}` : ''}` : `Added to ${group.title}`)
        n++
        setDone(n)
      }
      await patchItem(group, {}, `${n} item${n === 1 ? '' : 's'} added from a list`)
      toast.success(`${n} item${n === 1 ? '' : 's'} added to ${group.title}`)
      onClose()
    } catch {
      // what went in stays in; untick it so trying again adds only the rest
      setOff(s => new Set([...Array.from(s), ...idx.slice(0, n)]))
      toast.error(n ? `Added ${n}. Couldn’t add the rest, try again` : 'Couldn’t add them. Try again')
      setBusy(false)
      setDone(0)
    }
  }

  return (
    <Sheet onClose={onClose} label="Paste a list" {...SHEET}>
      <SheetHead title="Paste a list" sub="One item per line. A price and a date on the line are picked up, like “Dec 15 | Knife set | ₹156” or “Chimney 18000”" onClose={onClose} />
      <textarea value={text} onChange={e => setText(e.target.value)} rows={5} autoFocus placeholder={'Dec 15 | Knife set | ₹156\nDish rack 299'}
        style={{ ...input, height: 'auto', minHeight: 120, padding: '12px 14px', fontSize: 16, lineHeight: 1.4, resize: 'vertical', fontFamily: 'inherit' }} />
      {lines.length > 0 && (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--t2)' }}>These are</span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <ChipBtn on={ordered} icon="local_shipping" onClick={() => setMode('ordered')}>Ordered, on the way</ChipBtn>
              <ChipBtn on={!ordered} icon="shopping_cart" onClick={() => setMode('tobuy')}>Still to buy</ChipBtn>
            </div>
            <span style={{ fontSize: 11.5, color: 'var(--t3)' }}>
              {ordered ? 'Each one is marked bought, with its date as the delivery day. Link the order payments to the group afterwards.' : 'Each one starts in Thinking, with its date as needed-by.'}
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', borderRadius: 16, border: '1px solid var(--line)', background: 'var(--card)', overflow: 'hidden' }}>
            {lines.map((l, i) => {
              const on2 = !off.has(i)
              return (
                <button key={i} type="button" onClick={() => setOff(s => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n })}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', border: 0, borderTop: i ? '1px solid var(--line)' : 0, background: 'transparent', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', color: 'var(--t1)', opacity: on2 ? 1 : 0.5 }}>
                  <Sym name={on2 ? 'check_circle' : 'radio_button_unchecked'} fill={on2} size={20} style={{ color: on2 ? 'var(--good-ink)' : 'var(--line2)', flex: 'none' }} />
                  <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontSize: 13.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.title}</span>
                    {l.date && <span style={{ fontSize: 11.5, color: 'var(--t3)' }}>{ordered ? 'Arrives' : 'Needed by'} {l.date === on ? 'today' : dayLabel(l.date)}</span>}
                  </span>
                  {l.price != null && <span style={{ fontFamily: MONO, fontSize: 13 }}>{money(l.price)}</span>}
                </button>
              )
            })}
          </div>
        </>
      )}
      <button type="button" onClick={add} disabled={!picked.length || busy} style={btn('dark', { opacity: picked.length ? 1 : 0.5 })}>
        {busy ? `Adding ${Math.min(done + 1, picked.length)} of ${picked.length}…` : picked.length ? `Add ${picked.length} item${picked.length === 1 ? '' : 's'}${total ? ` · ${money(total)}` : ''}` : 'Add items'}
      </button>
    </Sheet>
  )
}

// ── A group's order payments ─────────────────────────────────────────────────

/** Things bought in a few orders: each order's payment is linked to the group once, so the group's
 *  spent is what really left your account (delivery fees and discounts included), counted once. */
export function OrderPaySheet({ group, ctx, onClose }: { group: Task; ctx: AheadCtx; onClose: () => void }) {
  const openAdd = useAddEntry(s => s.openAdd)
  const addOpen = useAddEntry(s => s.addOpen)
  const [logging, setLogging] = useState<Set<string> | null>(null)
  const [days, setDays] = useState(7)
  const [sel, setSel] = useState<string[]>(group.linkedTxnIds ?? [])
  const [busy, setBusy] = useState(false)
  const already = new Set(group.linkedTxnIds ?? [])
  const ordered = unlinkedOrdered(group, ctx)
  const since = format(addDays(new Date(), -days), 'yyyy-MM-dd')
  const candidates = useMemo(() => ctx.transactions
    .filter(x => linkable(group, x) && (already.has(x.id) || (!ctx.linked.has(x.id) && x.date >= since && x.date <= today())))
    .sort((a, b) => Number(already.has(b.id)) - Number(already.has(a.id)) || b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
    .slice(0, 20), [ctx, since, group]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!logging || addOpen) return
    const fresh = ctx.transactions.filter(x => linkable(group, x) && !logging.has(x.id)).map(x => x.id)
    if (fresh.length) setSel(s => [...s, ...fresh.filter(id => !s.includes(id))])
    setLogging(null)
  }, [addOpen]) // eslint-disable-line react-hooks/exhaustive-deps

  const paid = sel.reduce((s, id) => s + (ctx.txById.get(id)?.amount ?? 0), 0)
  const diff = paid - ordered
  const changed = sel.length !== already.size || sel.some(id => !already.has(id))

  async function save() {
    if (busy) return
    setBusy(true)
    try {
      await patchItem(group, { linkedTxnIds: sel.length ? sel : undefined },
        sel.length ? `Order payments linked: ${money(paid)} in ${sel.length}` : 'Order payments unlinked')
      toast.success(sel.length ? `${money(paid)} linked to ${group.title}` : 'Unlinked')
      onClose()
    } catch { toast.error('Couldn’t save'); setBusy(false) }
  }

  if (logging && addOpen) return null
  return (
    <Sheet onClose={onClose} label="Order payments" {...SHEET}>
      <SheetHead title="Which payments were for this?" sub={`Pick each order’s payment from Activity, last ${days} days. Each one counts once, for ${group.title}`} onClose={onClose} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {candidates.length === 0 && <p style={{ margin: 0, fontSize: 13, color: 'var(--t3)' }}>No unlinked spends in the last {days} days.</p>}
        {candidates.map(x => (
          <TxnPick key={x.id} tx={x} on={sel.includes(x.id)} note={already.has(x.id) ? 'linked' : undefined}
            onClick={() => setSel(s => s.includes(x.id) ? s.filter(i => i !== x.id) : [...s, x.id])} />
        ))}
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => { setLogging(new Set(ctx.transactions.map(x => x.id))); openAdd() }} style={{ background: 'none', border: 0, padding: '4px 2px', cursor: 'pointer', color: 'var(--t2)', fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'inherit' }}>
            <Sym name="add" size={18} />Not here yet, log it now
          </button>
          {days < 60 && <button type="button" onClick={() => setDays(d => d === 7 ? 30 : 60)} style={{ background: 'none', border: 0, padding: '4px 2px', cursor: 'pointer', color: 'var(--t3)', fontSize: 13, fontWeight: 600, fontFamily: 'inherit' }}>Look further back</button>}
        </div>
      </div>
      {(sel.length > 0 || ordered > 0) && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 16, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
          {ordered > 0 && <SumRow label="Items add up to" value={money(ordered)} />}
          <SumRow label={`Paid${sel.length > 1 ? ` in ${sel.length}` : ''}`} value={money(paid)} strong />
          {ordered > 0 && sel.length > 0 && Math.abs(diff) >= 1 && (
            <span style={{ fontSize: 12, color: 'var(--t3)' }}>{money(Math.abs(diff))} {diff > 0 ? 'more than the items: delivery fees, or an order still to link here?' : 'less than the items: a discount, or a payment still to pick?'}</span>
          )}
        </div>
      )}
      <button type="button" onClick={save} disabled={busy || !changed} style={btn('dark', { opacity: changed ? 1 : 0.5 })}>
        {busy ? 'Saving…' : sel.length ? `Link ${sel.length} payment${sel.length === 1 ? '' : 's'} · ${money(paid)}` : 'Unlink all'}
      </button>
    </Sheet>
  )
}

// ── Bought → link the payment ────────────────────────────────────────────────

/** "Done means money moved": pick the payment(s) from Activity, see it against the budget, and close
 *  the plan; or link a part payment and keep it open. Something that renews can put its next one in
 *  Upcoming. Never creates a transaction; "log it now" opens the normal add form.
 *  `mode` 'part' leads with "link as part payment". */
export function BoughtSheet({ item, ctx, onClose, mode = 'done' }: { item: Task; ctx: AheadCtx; onClose: () => void; mode?: 'done' | 'part' }) {
  const openAdd = useAddEntry(s => s.openAdd)
  const addOpen = useAddEntry(s => s.addOpen)
  // While you log the payment, this sheet steps aside (the add form sits under sheets), then comes
  // back with the new one ticked
  const [logging, setLogging] = useState<Set<string> | null>(null)
  const [days, setDays] = useState(7)
  const [sel, setSel] = useState<string[]>(item.linkedTxnIds ?? [])
  const [repeats, setRepeats] = useState<BillingCycle | null>(item.repeats ?? null)
  const [busy, setBusy] = useState(false)
  const kind = kindOf(item)
  const isSaveItem = kind === 'save'
  const isGetItem = isGet(item)
  const expected = expectedPrice(item)
  const lean = leaningOption(item)
  const parent = item.parentId ? ctx.byId.get(item.parentId) : undefined
  const already = new Set(item.linkedTxnIds ?? [])
  const canRepeat = !isGetItem && !item.pocket && !item.upcomingId
  const noun = isGetItem ? 'money in' : isSaveItem ? 'savings transfers' : kind === 'do' ? 'spends or savings transfers' : 'spends'

  const since = format(addDays(new Date(), -days), 'yyyy-MM-dd')
  const candidates = useMemo(() => {
    return ctx.transactions
      .filter(x => linkable(item, x) && (already.has(x.id) || (!ctx.linked.has(x.id) && x.date >= since && x.date <= today())))
      .sort((a, b) => {
        if (already.has(a.id) !== already.has(b.id)) return already.has(a.id) ? -1 : 1
        if (expected) { const d = Math.abs(a.amount - expected) - Math.abs(b.amount - expected); if (Math.abs(d) > 1) return d }
        return b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
      })
      .slice(0, 14)
  }, [ctx, since, expected, item]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!logging || addOpen) return
    const fresh = ctx.transactions.filter(x => linkable(item, x) && !logging.has(x.id)).map(x => x.id)
    if (fresh.length) setSel(s => [...s, ...fresh.filter(id => !s.includes(id))])
    setLogging(null)
  }, [addOpen]) // eslint-disable-line react-hooks/exhaustive-deps

  function logNow() {
    setLogging(new Set(ctx.transactions.map(x => x.id)))
    openAdd()
  }

  const txOf = (id: string) => ctx.txById.get(id)
  const paid = sel.reduce((s, id) => s + (txOf(id)?.amount ?? 0), 0)
  const fresh = sel.filter(id => !already.has(id))
  const freshPaid = fresh.reduce((s, id) => s + (txOf(id)?.amount ?? 0), 0)
  const budget = item.budget ?? (expected || (linkedSpent(item, ctx) + (item.bookedAmount ?? 0)))
  const diff = budget - paid
  const lastDate = sel.map(id => txOf(id)?.date ?? '').sort().pop() || today()
  const intoSavings = isSaveItem || sel.some(id => txOf(id)?.type === 'transfer')

  // What the group reads after linking
  const groupLine = (() => {
    if (!parent || offSpending(item)) return null
    const spent = groupSpent(parent, ctx, { id: item.id, links: sel })
    const b = budgetOf(parent, ctx)
    return b ? `${parent.title} moves to ${money(spent)} spent of ${money(b)}.` : `${parent.title} moves to ${money(spent)} spent.`
  })()

  async function renew(amount: number) {
    if (!repeats || !canRepeat) return ''
    const first = sel.map(txOf).find(Boolean)
    const id = await addRenewal(item, {
      cycle: repeats, amount: amount || expected, paidOn: lastDate, label: lean?.name ?? item.title,
      category: item.category ?? first?.category, savingsVehicle: first?.savingsVehicle ?? item.category,
      // a renewal of money moved into savings (a SIP) is a savings plan in Upcoming, not a bill
      savings: intoSavings,
    })
    return id ? ' · renewal added to Upcoming' : ''
  }

  async function link() {
    if (!sel.length || busy) return
    setBusy(true)
    try {
      await patchItem(item, { linkedTxnIds: sel, stage: 'done', bookedAmount: undefined, bookedPayOn: undefined, revisitOn: undefined, revisitPayday: undefined, snoozedUntil: undefined },
        isGetItem ? `Received ${money(paid)}` : isSaveItem ? `Started${lean ? ` ${lean.name}` : ''} with ${money(paid)}` : `${kind === 'buy' && lean ? `Bought ${lean.name}` : 'Paid'} for ${money(paid)}`)
      const extra = await renew(paid)
      toast.success(`Linked and marked done${extra}`)
      onClose()
    } catch { toast.error('Couldn’t save'); setBusy(false) }
  }

  async function part() {
    if (!fresh.length || busy) return
    setBusy(true)
    try {
      await linkPart(item, fresh.map(txOf).filter((x): x is Transaction => !!x))
      toast.success(`${money(freshPaid)} linked. Still open`)
      onClose()
    } catch { toast.error('Couldn’t save'); setBusy(false) }
  }

  async function doneNoPayment() {
    await patchItem(item, { stage: 'done', ...(item.linkedTxnIds?.length ? {} : { linkedTxnIds: undefined }) }, item.linkedTxnIds?.length ? 'Marked done' : 'Marked done without a payment')
    const extra = await renew(linkedSpent(item, ctx) || expected)
    toast.success(`Marked done${extra}`)
    onClose()
  }

  if (logging && addOpen) return null

  const doneBtn = (dark: boolean) => (
    <button key="done" type="button" onClick={link} disabled={!sel.length || busy} style={btn(dark ? 'dark' : 'light', { opacity: sel.length ? 1 : 0.5 })}>
      {busy ? 'Saving…' : `Link and mark done${paid ? ` · ${money(paid)}` : ''}`}
    </button>
  )
  const partBtn = (dark: boolean) => (
    <button key="part" type="button" onClick={part} disabled={!fresh.length || busy} style={btn(dark ? 'dark' : 'light', { opacity: fresh.length ? 1 : 0.5 })}>
      {busy ? 'Saving…' : `Link as part ${isGetItem ? '' : 'payment'}${freshPaid ? ` · ${money(freshPaid)}` : ''}, keep it open`}
    </button>
  )

  return (
    <Sheet onClose={onClose} label={isGetItem ? 'Which money came in?' : 'Which payment was it?'} {...SHEET}>
      <SheetHead title={isGetItem ? 'Which money came in?' : isSaveItem ? 'Which deposit was it?' : 'Which payment was it?'}
        sub={mode === 'part' ? `A token, an advance, one of several: it stays open with the rest still to ${isGetItem ? 'come' : 'pay'}` : `${isGetItem ? 'Income and refunds' : isSaveItem ? 'Savings transfers' : 'Matched'} from Activity, last ${days} days. Pick more than one if it was paid in parts`}
        onClose={onClose} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {candidates.length === 0 && <p style={{ margin: 0, fontSize: 13, color: 'var(--t3)' }}>No unlinked {noun} in the last {days} days.</p>}
        {candidates.map(x => (
          <TxnPick key={x.id} tx={x} on={sel.includes(x.id)} note={already.has(x.id) ? 'linked earlier' : undefined}
            onClick={() => setSel(s => s.includes(x.id) ? s.filter(i => i !== x.id) : [...s, x.id])} />
        ))}
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
          <button type="button" onClick={logNow} style={{ background: 'none', border: 0, padding: '4px 2px', cursor: 'pointer', color: 'var(--t2)', fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'inherit' }}>
            <Sym name="add" size={18} />Not here yet, log it now
          </button>
          {days < 60 && <button type="button" onClick={() => setDays(d => d === 7 ? 30 : 60)} style={{ background: 'none', border: 0, padding: '4px 2px', cursor: 'pointer', color: 'var(--t3)', fontSize: 13, fontWeight: 600, fontFamily: 'inherit' }}>Look further back</button>}
        </div>
      </div>
      {sel.length > 0 && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 16, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
          {budget > 0 && !isSaveItem && <SumRow label={isGetItem ? 'Expected' : item.budget ? 'Budgeted' : 'Expected'} value={money(budget)} />}
          <SumRow label={isGetItem ? 'Received' : isSaveItem ? 'Put in' : 'Paid'} value={money(paid)} strong />
          {budget > 0 && !isSaveItem && Math.abs(diff) >= 1 && (
            <SumRow label={isGetItem ? (diff > 0 ? 'Still to come' : 'More than expected') : diff > 0 ? (mode === 'part' ? 'Still to pay' : 'Under budget') : 'Over budget'}
              value={money(Math.abs(diff))} tone={isGetItem ? (diff > 0 ? undefined : 'good') : diff > 0 ? (mode === 'part' ? undefined : 'good') : 'bad'} />
          )}
          {groupLine && <span style={{ fontSize: 12, color: 'var(--t3)', marginTop: 2 }}>{groupLine}</span>}
        </div>
      )}
      {canRepeat && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--t2)' }}>Does it renew?</span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {([null, 'monthly', 'quarterly', 'yearly'] as (BillingCycle | null)[]).map(c => (
              <ChipBtn key={c ?? 'no'} on={repeats === c} onClick={() => setRepeats(c)}>{c === null ? 'No' : c === 'monthly' ? 'Monthly' : c === 'quarterly' ? 'Quarterly' : 'Yearly'}</ChipBtn>
            ))}
          </div>
          {repeats && (
            <span style={{ fontSize: 11.5, color: 'var(--t3)' }}>
              When you mark it done, the next one goes to Upcoming{intoSavings ? (repeats === 'monthly' ? ' as a monthly savings plan' : ' as a reminder') : ' → Subscriptions'}, due {dayLabel(nextRenewal(lastDate, repeats))}.
            </span>
          )}
        </div>
      )}
      {mode === 'part' ? [partBtn(true), doneBtn(false)] : [doneBtn(true), ...(fresh.length ? [partBtn(false)] : [])]}
      <button type="button" onClick={doneNoPayment} style={btn('ghost', { height: 36, color: 'var(--t3)', fontSize: 13 })}>
        {item.linkedTxnIds?.length ? 'Mark done with what’s linked' : `Done, no ${isGetItem ? 'money' : 'payment'} to link`}
      </button>
    </Sheet>
  )
}

function SumRow({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'good' | 'bad' }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', color: tone ? `var(--${tone}-ink)` : strong ? 'var(--t1)' : 'var(--t2)', fontWeight: strong || tone ? 700 : 500 }}>
      <span>{label}</span><span style={{ fontFamily: MONO }}>{value}</span>
    </div>
  )
}

export function TxnPick({ tx, on, onClick, note }: { tx: Transaction; on?: boolean; onClick?: () => void; note?: string }) {
  const when = tx.date === today() ? 'Today' : dayLabel(tx.date)
  const label = tx.notes?.trim() || getCategoryDisplayName(tx.category)
  const body: ReactNode = (
    <>
      <span style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--sunk)', color: 'var(--t2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}><Sym name={tx.type === 'income' ? 'south_west' : tx.type === 'transfer' ? 'savings' : tx.type === 'refund' ? 'undo' : 'shopping_cart'} size={19} /></span>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <span style={{ fontSize: 14, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
        <span style={{ fontSize: 12, color: 'var(--t3)' }}>{when} · {getCategoryDisplayName(tx.category)}{note ? ` · ${note}` : ''}</span>
      </span>
      <span style={{ fontFamily: MONO, fontSize: 14, fontWeight: 600 }}>{money(tx.amount)}</span>
      {onClick && <Sym name={on ? 'check_circle' : 'radio_button_unchecked'} fill={on} size={22} style={{ color: on ? 'var(--good-ink)' : 'var(--line2)' }} />}
    </>
  )
  const style = { display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 14, border: on ? '2px solid var(--good-ink)' : '1px solid var(--line)', background: 'var(--card)', color: 'var(--t1)', textAlign: 'left' as const, fontFamily: 'inherit', width: '100%' }
  return onClick
    ? <button type="button" onClick={onClick} aria-pressed={on} style={{ ...style, cursor: 'pointer' }}>{body}</button>
    : <div style={style}>{body}</div>
}

