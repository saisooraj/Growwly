'use client'

import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import toast from 'react-hot-toast'
import { addDays, format, parseISO } from 'date-fns'
import {
  ageLabel, stepLine, toggleStepIn, boardItems, isGet, dayLabel, homeMoney, inboxOf, isClosed, isOpen, isThought, kindOf, moneyOf, neededOf, nextStep, noteOf, reasonsLater, reasonsNow, saveMoney, getMoney, stepCount,
  stageOf, totalOf, ownBudgets, readyByCategory, type AheadCtx, type CategoryFit, type Money, type Reason,
} from '@/lib/ahead'
import type { AheadStage, Task } from '@/types'
import { deleteItem, dropItem, patchItem, restoreItem, setStage } from './actions'
import { IconBtn, MONO, MoneyBar, PlanRow, RowAmount, Sym, btn, card, eyebrow, linkBtn, money, short } from './parts'
import { AddToSheet, MakePlanSheet } from './sheets'
import { Empty } from './PlanDetail'
import ConfirmSheet from '@/components/ui/ConfirmSheet'
import { getCategoryDisplayName } from '@/lib/categoryIcons'

export type Filter = 'all' | 'buying' | 'saving' | 'incoming' | 'trips' | 'done'

// ── Money card ───────────────────────────────────────────────────────────────

/** What's on your plans and how real it is, then how it sits against budgets you've set: each
 *  plan's own budget, and (for Ready plans with a category) this month's Planning budgets */
export function MoneyCard({ m, ctx, strip, saving, incoming }: { m: Money; ctx: AheadCtx; strip?: boolean; saving?: { amount: number; count: number }; incoming?: { amount: number; count: number } }) {
  const [open, setOpen] = useState<'own' | 'cat' | null>(null)
  const total = totalOf(m)
  const own = useMemo(() => ownBudgets(ctx), [ctx])
  const cats = useMemo(() => readyByCategory(ctx), [ctx])
  const catsOver = cats.filter(c => c.after < 0)
  const bad = 'oklch(0.75 0.15 25)'
  const legend = (
    <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--ah-hero-t2)' }}>
      <span>■ Spent {short(m.spent)}</span>
      <span style={{ color: 'var(--ah-booked-t)' }}>■ Booked {short(m.booked)}</span>
      <span>▨ Estimated ~{short(m.estimate)}</span>
      {saving && saving.count > 0 && <span style={{ color: 'var(--ah-good)' }}>+ Saving ~{short(saving.amount)}</span>}
      {incoming && incoming.count > 0 && <span style={{ color: 'var(--ah-good)' }}>+ Expecting ~{short(incoming.amount)}</span>}
    </div>
  )
  const toggle = (k: 'own' | 'cat') => setOpen(o => o === k ? null : k)
  const rowBtn: CSSProperties = { all: 'unset', cursor: 'pointer', fontSize: 12.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, boxSizing: 'border-box', width: '100%' }
  const sub: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--ah-hero-t2)', paddingLeft: 2 }

  const ownRow = own.count > 0 && (
    <>
      <button type="button" onClick={() => toggle('own')} aria-expanded={open === 'own'} style={rowBtn}>
        <span style={{ color: 'var(--ah-hero-t2)', display: 'flex', alignItems: 'center', gap: 4 }}>Plans with a budget<Sym name={open === 'own' ? 'expand_less' : 'expand_more'} size={16} /></span>
        <span style={{ fontFamily: MONO, color: own.total > own.budget ? bad : 'var(--ah-hero-t)' }}>~{short(own.total)} <span style={{ color: 'var(--ah-hero-t2)' }}>of {short(own.budget)}</span></span>
      </button>
      {open === 'own' && (
        <div style={sub}>
          {own.over.length === 0
            ? <span>All {own.count} within their budgets. {short(own.budget - own.total)} to spare.</span>
            : own.over.map(o => <span key={o.item.id} style={{ color: bad }}>{o.item.title}: {money(o.by)} over its budget</span>)}
          <span style={{ fontSize: 11.5 }}>Spent, booked and estimated, against the budget you set on each plan (a group’s, or its project’s).</span>
        </div>
      )}
    </>
  )
  const catRow = cats.length > 0 && (
    <>
      <button type="button" onClick={() => toggle('cat')} aria-expanded={open === 'cat'} style={rowBtn}>
        <span style={{ color: 'var(--ah-hero-t2)', display: 'flex', alignItems: 'center', gap: 4 }}>Ready plans vs this month’s budgets<Sym name={open === 'cat' ? 'expand_less' : 'expand_more'} size={16} /></span>
        <span style={{ color: catsOver.length ? bad : 'var(--ah-good)', fontWeight: 600 }}>
          {catsOver.length === 0 ? 'Fit' : catsOver.length === 1 ? `${catLabel(catsOver[0])} over` : `${catsOver.length} over`}
        </span>
      </button>
      {open === 'cat' && (
        <div style={sub}>
          {cats.map(c => (
            <span key={`${c.kind}${c.name}`} style={{ color: c.after < 0 ? bad : undefined }}>
              {catLabel(c)}: {c.planned ? `${money(Math.max(0, c.left))} left of ${money(c.planned)}` : 'no budget this month'} · plans ~{money(c.amount)}
              {c.planned ? (c.after < 0 ? ` · ${money(-c.after)} over` : ` · fits, ${money(c.after)} spare`) : ''}
            </span>
          ))}
          <span style={{ fontSize: 11.5 }}>Only Ready plans with a category, against what’s left in that category on Planning this month.</span>
        </div>
      )}
    </>
  )
  const hint = !ownRow && !catRow && total > 0 && (
    <span style={{ fontSize: 11.5, color: 'var(--ah-hero-t2)' }}>Set a budget on a plan, or give it a Planning category, to see whether it fits.</span>
  )

  if (strip) {
    return (
      <div className="ahead" style={{ background: 'var(--ah-hero)', color: 'var(--ah-hero-t)', borderRadius: 16, padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: 11.5, color: 'var(--ah-hero-t2)' }}>On your plans</span>
            <span style={{ fontFamily: MONO, fontSize: 18, fontWeight: 600 }}>{money(total)}</span>
          </div>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}><MoneyBar m={m} dark />{legend}</div>
        </div>
        {(ownRow || catRow || hint) && (
          <div style={{ borderTop: '1px solid var(--ah-hero-line)', paddingTop: 10, display: 'grid', gridTemplateColumns: ownRow && catRow ? '1fr 1fr' : '1fr', gap: '6px 28px', alignItems: 'start' }}>
            {ownRow && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>{ownRow}</div>}
            {catRow && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>{catRow}</div>}
            {hint}
          </div>
        )}
      </div>
    )
  }

  return (
    <div style={{ background: 'var(--ah-hero)', color: 'var(--ah-hero-t)', borderRadius: 20, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 9 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontSize: 12, color: 'var(--ah-hero-t2)', fontWeight: 600 }}>On your plans</span>
        <span style={{ fontFamily: MONO, fontSize: 20, fontWeight: 600 }}>{money(total)}</span>
      </div>
      <MoneyBar m={m} dark />
      {legend}
      {(ownRow || catRow || hint) && (
        <div style={{ borderTop: '1px solid var(--ah-hero-line)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {ownRow}{catRow}{hint}
        </div>
      )}
    </div>
  )
}

export function catLabel(c: Pick<CategoryFit, 'name' | 'kind'>): string {
  return c.kind === 'savings' ? c.name : getCategoryDisplayName(c.name)
}

// ── Worth a look ─────────────────────────────────────────────────────────────

export const REASON_LOOK: Record<Reason['kind'], { icon: string; color: string }> = {
  step:   { icon: 'event', color: 'var(--info-ink)' },
  target: { icon: 'trending_down', color: 'var(--good-ink)' },
  needed: { icon: 'flag', color: 'var(--bad-ink)' },
  soon:   { icon: 'schedule', color: 'var(--warn-ink)' },
  due:    { icon: 'event_available', color: 'var(--info-ink)' },
  back:   { icon: 'notifications', color: 'var(--t2)' },
  stale:  { icon: 'hourglass_empty', color: 'var(--t3)' },
}

export function WorthALook({ reasons, onOpen, onRevisit }: { reasons: Reason[]; onOpen: (id: string) => void; onRevisit: () => void }) {
  if (reasons.length === 0) return null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={eyebrow}>Worth a look</span>
        <button type="button" onClick={onRevisit} style={linkBtn}>Revisit →</button>
      </div>
      <div className="ah-scroll" style={{ display: 'flex', gap: 10, overflowX: 'auto', margin: '0 -16px', padding: '0 16px', scrollSnapType: 'x mandatory' }}>
        {reasons.slice(0, 6).map(r => (
          <button key={r.key} type="button" onClick={() => onOpen(r.item.id)}
            style={{ ...card, flex: 'none', width: 228, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--t1)', scrollSnapAlign: 'start' }}>
            <span style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11.5, fontWeight: 700, color: REASON_LOOK[r.kind].color }}><Sym name={REASON_LOOK[r.kind].icon} size={15} />{r.head}</span>
            <span style={{ fontSize: 14, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}>{r.item.title}</span>
            <span style={{ fontSize: 12, color: 'var(--t2)', lineHeight: 1.35 }}>{r.line}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

// ── Home (phones) ────────────────────────────────────────────────────────────

const HOME_ORDER: AheadStage[] = ['deciding', 'ready', 'thinking']
export const STAGE_INK: Record<AheadStage, string> = {
  thinking: 'var(--t3)', deciding: 'var(--info-ink)', ready: 'var(--good-ink)', done: 'var(--t2)', dropped: 'var(--t3)',
}

export function filterItems(items: Task[], f: Filter): Task[] {
  if (f === 'done') return items.filter(isClosed)
  const open = items.filter(isOpen)
  if (f === 'buying') return open.filter(t => kindOf(t) === 'buy' || kindOf(t) === 'group')
  if (f === 'saving') return open.filter(t => kindOf(t) === 'save')
  if (f === 'incoming') return open.filter(isGet)
  if (f === 'trips') return open.filter(t => kindOf(t) === 'trip')
  return open
}

export function Home({ ctx, on, onOpen, onView, onCapture }: {
  ctx: AheadCtx; on: string
  onOpen: (id: string) => void; onView: (v: 'inbox' | 'revisit') => void; onCapture: () => void
}) {
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState<string | null>(null)
  const items = useMemo(() => boardItems(ctx), [ctx])
  const inbox = useMemo(() => inboxOf(ctx.all, on), [ctx, on])
  const reasons = useMemo(() => reasonsNow(ctx, money, on), [ctx, on])
  const m = useMemo(() => homeMoney(ctx), [ctx])
  const saving = useMemo(() => saveMoney(ctx), [ctx])
  const incoming = useMemo(() => getMoney(ctx), [ctx])
  const openCount = items.filter(isOpen).length
  const shown = filterItems(items, filter)
  const q = query?.trim().toLowerCase()
  const found = q ? ctx.all.filter(t => t.title.toLowerCase().includes(q) || (noteOf(t) ?? '').toLowerCase().includes(q)) : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ fontSize: 13.5, color: 'var(--t2)', fontWeight: 600, minWidth: 0 }}>
          {openCount} open{inbox.fresh.length > 0 && <> · <button type="button" onClick={() => onView('inbox')} style={{ ...linkBtn, fontSize: 13.5, fontWeight: 600 }}>{inbox.fresh.length} loose thought{inbox.fresh.length === 1 ? '' : 's'}</button></>}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <IconBtn icon="search" label="Search" active={query != null} onClick={() => setQuery(v => v == null ? '' : null)} />
          <IconBtn icon="calendar_month" label="Revisit" onClick={() => onView('revisit')} />
        </div>
      </div>

      {query != null && (
        <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Search plans and thoughts" aria-label="Search"
          style={{ height: 44, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--card)', padding: '0 14px', fontSize: 16, color: 'var(--t1)', outline: 'none' }} />
      )}

      {found ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {found.length === 0 ? <Empty>Nothing matches “{query}”.</Empty> : found.map(t => isThought(t)
            ? <ThoughtRow key={t.id} t={t} on={on} onOpen={() => onView('inbox')} />
            : <PlanRow key={t.id} item={t} ctx={ctx} on={on} onOpen={() => onOpen(t.id)} />)}
        </div>
      ) : (
        <>
          <MoneyCard m={m} ctx={ctx} saving={saving} incoming={incoming} />
          <WorthALook reasons={reasons} onOpen={onOpen} onRevisit={() => onView('revisit')} />

          <div className="ah-scroll" style={{ display: 'flex', gap: 6, overflowX: 'auto' }}>
            {(['all', 'buying', ...(saving.count ? ['saving'] : []), ...(incoming.count ? ['incoming'] : []), 'trips', 'done'] as Filter[]).map(f => (
              <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f}
                style={{ padding: '7px 12px', borderRadius: 999, border: filter === f ? '1px solid var(--t1)' : '1px solid var(--line)', background: filter === f ? 'var(--t1)' : 'var(--card)', color: filter === f ? 'var(--sheet)' : 'var(--t2)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', flex: 'none', fontFamily: 'inherit' }}>
                {f === 'all' ? 'All' : f === 'buying' ? 'Buying' : f === 'saving' ? 'Saving' : f === 'incoming' ? 'Money in' : f === 'trips' ? 'Trips' : 'Done'}
              </button>
            ))}
          </div>

          {filter === 'all' && inbox.fresh.length > 0 && (
            <button type="button" onClick={() => onView('inbox')}
              style={{ ...card, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', textAlign: 'left', color: 'var(--t1)', fontFamily: 'inherit', borderStyle: 'dashed' }}>
              <span style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--sunk)', color: 'var(--t2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Sym name="lightbulb" size={19} /></span>
              <span style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: 14, fontWeight: 700 }}>Inbox</span>
                <span style={{ fontSize: 12, color: 'var(--t3)' }}>{inbox.fresh.length} loose thought{inbox.fresh.length === 1 ? '' : 's'}, unsorted</span>
              </span>
              <Sym name="chevron_right" size={18} style={{ color: 'var(--t4)' }} />
            </button>
          )}

          {filter === 'done' ? <DoneList ctx={ctx} on={on} onOpen={onOpen} />
            : shown.length === 0 ? (
              <Empty>{filter === 'all'
                ? <>Nothing planned yet. Note a thing to buy, a trip, something to get done, or just a thought, and Plans keeps it for you.<br /><button type="button" onClick={onCapture} style={{ ...linkBtn, marginTop: 10, fontSize: 13.5 }}>Note a thought</button></>
                : filter === 'trips' ? 'No trips planned.' : filter === 'saving' ? 'Nothing to save towards yet.' : filter === 'incoming' ? 'No money expected.' : 'Nothing to buy on your list.'}</Empty>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {HOME_ORDER.map(s => {
                  // Things with a needed-by date first, soonest first
                  const list = shown.filter(t => stageOf(t) === s).sort((a, b) => (neededOf(a) ?? '9999').localeCompare(neededOf(b) ?? '9999'))
                  if (!list.length) return null
                  return (
                    <div key={s} style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                      <span style={{ ...eyebrow, color: STAGE_INK[s] }}>{s === 'deciding' ? 'Deciding' : s === 'ready' ? 'Ready' : 'Thinking'} · {list.length}</span>
                      {list.map(t => <PlanRow key={t.id} item={t} ctx={ctx} on={on} onOpen={() => onOpen(t.id)} />)}
                    </div>
                  )
                })}
              </div>
            )}
        </>
      )}
    </div>
  )
}

// ── Done & dropped ───────────────────────────────────────────────────────────

export function DoneList({ ctx, on, onOpen }: { ctx: AheadCtx; on: string; onOpen: (id: string) => void }) {
  // a trip's bookings and a group's orders are listed in their trip or group
  const items = ctx.all.filter(t => isClosed(t) && !(t.parentId && (kindOf(ctx.byId.get(t.parentId) ?? t) === 'trip' || (t.arrivesOn && ctx.byId.has(t.parentId)))))
    .sort((a, b) => (b.completedAt ?? b.stageAt ?? b.createdAt).localeCompare(a.completedAt ?? a.stageAt ?? a.createdAt))
  const [all, setAll] = useState(false)
  if (items.length === 0) return <Empty>Nothing done or dropped yet. When money moves on a plan, it lands here.</Empty>
  const shown = all ? items : items.slice(0, 30)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {shown.map(t => <PlanRow key={t.id} item={t} ctx={ctx} on={on} onOpen={() => onOpen(t.id)} />)}
      {items.length > 30 && !all && <button type="button" onClick={() => setAll(true)} style={{ ...linkBtn, color: 'var(--t3)', padding: 6 }}>Show all {items.length}</button>}
    </div>
  )
}

// ── Inbox ────────────────────────────────────────────────────────────────────

function useUndoDrop() {
  return async (t: Task) => {
    await dropItem(t)
    toast(x => (
      <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        Dropped “{t.title.length > 28 ? `${t.title.slice(0, 28)}…` : t.title}”
        <button type="button" onClick={() => { toast.dismiss(x.id); setStage(t, 'thinking', {}, 'Brought back') }} style={{ border: 0, background: 'none', color: 'var(--brand-ink)', fontWeight: 700, cursor: 'pointer' }}>Undo</button>
      </span>
    ))
  }
}

/** Delete: a loose thought goes at once with Undo; a plan asks first (a group or trip takes its items) */
function useDelete(all: Task[]) {
  const [asking, setAsking] = useState<Task | null>(null)
  const del = async (t: Task) => {
    if (!isThought(t) || all.some(k => k.parentId === t.id)) { setAsking(t); return }
    await deleteItem(t, all)
    toast(x => (
      <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        Deleted “{t.title.length > 28 ? `${t.title.slice(0, 28)}…` : t.title}”
        <button type="button" onClick={() => { toast.dismiss(x.id); restoreItem(t) }} style={{ border: 0, background: 'none', color: 'var(--brand-ink)', fontWeight: 700, cursor: 'pointer' }}>Undo</button>
      </span>
    ))
  }
  const kids = asking ? all.filter(k => k.parentId === asking.id).length : 0
  const confirm = (
    <ConfirmSheet open={!!asking} title={asking ? `Delete ${asking.title}?` : ''}
      message={kids ? `This deletes it and the ${kids} thing${kids === 1 ? '' : 's'} inside. Linked payments stay in Activity.` : 'This can’t be undone. Linked payments stay in Activity.'}
      onConfirm={async () => { if (asking) { await deleteItem(asking, all); toast.success('Deleted') } }} onClose={() => setAsking(null)} />
  )
  return { del, confirm }
}

function ThoughtRow({ t, on, onOpen, children, expanded }: { t: Task; on: string; onOpen?: () => void; children?: ReactNode; expanded?: boolean }) {
  const note = noteOf(t)
  return (
    <div style={{ ...card, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8, boxShadow: expanded ? 'var(--elev)' : 'none' }}>
      <div role={onOpen ? 'button' : undefined} tabIndex={onOpen ? 0 : undefined} onClick={onOpen} onKeyDown={e => { if (onOpen && e.key === 'Enter') onOpen() }}
        style={{ display: 'flex', flexDirection: 'column', gap: 3, cursor: onOpen ? 'pointer' : 'default' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
          <span style={{ fontSize: 14.5, fontWeight: 700, overflowWrap: 'anywhere' }}>{t.title}</span>
          <span style={{ fontSize: 12, color: 'var(--t3)', fontFamily: MONO, flex: 'none' }}>{ageLabel(t.createdAt, on)}</span>
        </div>
        {note && <span style={{ fontSize: 12.5, color: 'var(--t2)', overflowWrap: 'anywhere' }}>{note}</span>}
        {stepCount(t).total > 0 && <span style={{ fontSize: 12, color: 'var(--t3)' }}>{stepCount(t).done}/{stepCount(t).total} steps{nextStep(t, on) ? ` · Next: ${stepLine(nextStep(t, on)!, on)}` : ''}</span>}
        {neededOf(t) && <span style={{ fontSize: 12, color: 'var(--bad-ink)', fontWeight: 600 }}>Needed by {dayLabel(neededOf(t)!)}</span>}
        {t.url && <span style={{ fontSize: 12, color: 'var(--t3)', display: 'flex', alignItems: 'center', gap: 4, overflow: 'hidden' }}><Sym name="link" size={15} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.url.replace(/^https?:\/\/(www\.)?/, '')}</span></span>}
      </div>
      {children}
    </div>
  )
}

/** Swipe right to make a plan, left to drop; tap to show the actions */
function SwipeRow({ onRight, onLeft, children }: { onRight: () => void; onLeft: () => void; children: ReactNode }) {
  const [dx, setDx] = useState(0)
  const start = useRef<{ x: number; y: number; lock?: 'x' | 'y' } | null>(null)
  const TH = 90
  return (
    <div style={{ position: 'relative', borderRadius: 16, overflow: 'hidden' }}>
      <div aria-hidden style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: dx > 0 ? 'flex-start' : 'flex-end', padding: '0 18px', fontSize: 13, fontWeight: 700,
        background: dx > 0 ? 'var(--good-soft)' : dx < 0 ? 'var(--bad-soft)' : 'transparent', color: dx > 0 ? 'var(--good-ink)' : 'var(--bad-ink)' }}>
        {dx > 0 ? '→ Make a plan' : dx < 0 ? 'Drop' : ''}
      </div>
      <div
        onPointerDown={e => { if (e.pointerType !== 'mouse') start.current = { x: e.clientX, y: e.clientY } }}
        onPointerMove={e => {
          const s = start.current
          if (!s) return
          const ddx = e.clientX - s.x, ddy = e.clientY - s.y
          if (!s.lock && (Math.abs(ddx) > 8 || Math.abs(ddy) > 8)) s.lock = Math.abs(ddx) > Math.abs(ddy) ? 'x' : 'y'
          if (s.lock === 'x') setDx(Math.max(-140, Math.min(140, ddx)))
        }}
        onPointerUp={() => { const d = dx; start.current = null; setDx(0); if (d > TH) onRight(); else if (d < -TH) onLeft() }}
        onPointerCancel={() => { start.current = null; setDx(0) }}
        style={{ transform: `translateX(${dx}px)`, transition: dx ? 'none' : 'transform .2s', touchAction: 'pan-y', position: 'relative' }}>
        {children}
      </div>
    </div>
  )
}

const actBtn = (dark?: boolean): CSSProperties => ({
  height: 32, padding: '0 11px', borderRadius: 999, border: dark ? 0 : '1px solid var(--line)', background: dark ? 'var(--t1)' : 'var(--card)',
  color: dark ? 'var(--sheet)' : 'var(--t2)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap', fontFamily: 'inherit',
})

export function Inbox({ ctx, on, onBack, onOpen, panel }: { ctx: AheadCtx; on: string; onBack?: () => void; onOpen: (id: string) => void; panel?: boolean }) {
  const { fresh, faded } = useMemo(() => inboxOf(ctx.all, on), [ctx, on])
  const [openId, setOpenId] = useState<string | null>(null)
  const [making, setMaking] = useState<Task | null>(null)
  const [adding, setAdding] = useState<Task | null>(null)
  const [sorting, setSorting] = useState<number | null>(null)
  const [showFaded, setShowFaded] = useState(false)
  const drop = useUndoDrop()
  const { del, confirm } = useDelete(ctx.all)
  const later = async (t: Task) => {
    await patchItem(t, { snoozedUntil: format(addDays(new Date(), 30), 'yyyy-MM-dd') }, 'Later')
    toast.success('Back in a month')
  }

  const actions = (t: Task) => (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <button type="button" onClick={() => setMaking(t)} style={actBtn(true)}>→ Make a plan</button>
      <button type="button" onClick={() => setAdding(t)} style={actBtn()}>Add to…</button>
      <button type="button" onClick={() => later(t)} style={actBtn()}>Later</button>
      <button type="button" onClick={() => drop(t)} style={{ ...actBtn(), color: 'var(--bad-ink)' }}>Drop</button>
      <button type="button" onClick={() => del(t)} style={{ ...actBtn(), color: 'var(--bad-ink)', display: 'flex', alignItems: 'center', gap: 4 }}><Sym name="delete" size={15} />Delete</button>
    </div>
  )

  const one = sorting != null ? fresh[sorting] : undefined

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: panel ? 0 : 8 }}>
        {onBack ? <IconBtn icon="arrow_back" label="Back to Plans" onClick={onBack} /> : <span />}
        {fresh.length > 1 && (
          <button type="button" onClick={() => setSorting(s => s == null ? 0 : null)} style={{ ...actBtn(sorting != null), height: 36 }}>
            {sorting == null ? 'Sort one at a time' : 'Show all'}
          </button>
        )}
      </div>
      <div>
        <h1 className="page-title" style={{ fontWeight: 800, letterSpacing: '-0.03em' }}>Inbox</h1>
        <div style={{ fontSize: 13, color: 'var(--t3)' }}>Unsorted, and that’s fine.</div>
      </div>

      {sorting != null ? (
        one ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <span style={eyebrow}>{sorting + 1} of {fresh.length}</span>
            <ThoughtRow t={one} on={on} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button type="button" onClick={() => setMaking(one)} style={btn('dark')}>→ Make a plan</button>
              <button type="button" onClick={() => setAdding(one)} style={btn('light')}>Add to…</button>
              <button type="button" onClick={() => later(one)} style={btn('light')}>Later</button>
              <button type="button" onClick={() => drop(one)} style={btn('light', { color: 'var(--bad-ink)' })}>Drop</button>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={() => del(one)} style={btn('ghost', { height: 40, color: 'var(--bad-ink)', flex: 1 })}><Sym name="delete" size={17} />Delete</button>
              <button type="button" onClick={() => setSorting(s => (s ?? 0) + 1)} style={btn('ghost', { height: 40, color: 'var(--t3)', flex: 1 })}>Skip</button>
            </div>
          </div>
        ) : (
          <Empty>All sorted. <button type="button" onClick={() => setSorting(null)} style={linkBtn}>Done</button></Empty>
        )
      ) : (
        <>
          {fresh.length === 0 && <Empty>Nothing unsorted. Thoughts you send to the inbox land here.</Empty>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {fresh.map(t => (
              <SwipeRow key={t.id} onRight={() => setMaking(t)} onLeft={() => drop(t)}>
                <ThoughtRow t={t} on={on} expanded={openId === t.id} onOpen={() => setOpenId(id => id === t.id ? null : t.id)}>
                  {openId === t.id && actions(t)}
                </ThoughtRow>
              </SwipeRow>
            ))}
          </div>
          {fresh.length > 0 && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, color: 'var(--t3)', lineHeight: 1.45 }}>
              <Sym name="swipe" size={18} />Swipe right to make a plan, left to drop. Anything left here for 60 days fades out quietly.
            </div>
          )}
          {faded.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button type="button" onClick={() => setShowFaded(v => !v)} style={{ ...linkBtn, color: 'var(--t3)', alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 4 }}>
                Faded · {faded.length}<Sym name={showFaded ? 'expand_less' : 'expand_more'} size={16} />
              </button>
              {showFaded && faded.map(t => (
                <div key={t.id} style={{ opacity: 0.7 }}>
                  <ThoughtRow t={t} on={on}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" onClick={() => patchItem(t, {}, 'Kept')} style={actBtn()}>Keep</button>
                      <button type="button" onClick={() => setMaking(t)} style={actBtn()}>→ Make a plan</button>
                      <button type="button" onClick={() => drop(t)} style={{ ...actBtn(), color: 'var(--bad-ink)' }}>Drop</button>
                      <button type="button" onClick={() => del(t)} style={{ ...actBtn(), color: 'var(--bad-ink)' }}>Delete</button>
                    </div>
                  </ThoughtRow>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {making && <MakePlanSheet item={making} onClose={() => setMaking(null)} onMade={id => onOpen(id)} />}
      {confirm}
      {adding && <AddToSheet item={adding} ctx={ctx} onClose={() => setAdding(null)} />}
    </div>
  )
}

// ── Revisit ──────────────────────────────────────────────────────────────────

export function Revisit({ ctx, payday, on, onBack, onOpen, panel }: { ctx: AheadCtx; payday: string; on: string; onBack?: () => void; onOpen: (id: string) => void; panel?: boolean }) {
  const now = useMemo(() => reasonsNow(ctx, money, on), [ctx, on])
  const later = useMemo(() => reasonsLater(ctx, payday, on), [ctx, payday, on])
  const drop = useUndoDrop()
  const { del, confirm } = useDelete(ctx.all)
  const empty = now.length === 0 && later.payday.length === 0 && later.later.length === 0 && later.needed.length === 0 && later.steps.length === 0

  const keep = async (t: Task) => { await patchItem(t, {}, 'Still want it'); toast.success('Kept') }
  const snooze = async (t: Task) => {
    await patchItem(t, { snoozedUntil: format(addDays(new Date(), 90), 'yyyy-MM-dd') }, 'Asked again in 3 months')
    toast.success('Back in 3 months')
  }

  const row = (t: Task, right: ReactNode, sub?: string) => (
    <button key={t.id} type="button" onClick={() => onOpen(t.id)}
      style={{ ...card, padding: '11px 14px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', textAlign: 'left', color: 'var(--t1)', fontFamily: 'inherit' }}>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <span style={{ fontSize: 14, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</span>
        {sub && <span style={{ fontSize: 12, color: 'var(--t3)' }}>{sub}</span>}
      </span>
      {right}
    </button>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {onBack && <div style={{ paddingTop: panel ? 0 : 8 }}><IconBtn icon="arrow_back" label="Back to Plans" onClick={onBack} /></div>}
      <div>
        <h1 className="page-title" style={{ fontWeight: 800, letterSpacing: '-0.03em' }}>Revisit</h1>
        <div style={{ fontSize: 13, color: 'var(--t3)' }}>Reasons to look again, and what’s needed by when.</div>
      </div>
      {empty && <Empty>Nothing to look at. A plan comes back here when a price hits your target, a trip gets close, it’s payday, a dated step is a day away, a needed-by date is two weeks out, or it sits untouched for a month.</Empty>}

      {now.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={eyebrow}>Now</span>
          {now.map(r => (
            <div key={r.key} style={{ ...card, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button type="button" onClick={() => onOpen(r.item.id)} style={{ all: 'unset', cursor: 'pointer', display: 'flex', gap: 12, alignItems: 'center' }}>
                <span style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--sunk)', color: REASON_LOOK[r.kind].color, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}><Sym name={REASON_LOOK[r.kind].icon} size={19} /></span>
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: 14, fontWeight: 700 }}>{r.item.title}</span>
                  <span style={{ fontSize: 12, color: 'var(--t2)' }}>{r.line}</span>
                </span>
              </button>
              {r.kind === 'step' && r.step && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => patchItem(r.item, { subtasks: toggleStepIn(r.item, r.step!.id) }, `Done: ${r.step!.title}`)} style={actBtn()}>Done</button>
                </div>
              )}
              {(r.kind === 'stale' || r.kind === 'back') && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => r.kind === 'back' ? patchItem(r.item, { revisitOn: undefined, revisitPayday: undefined, dueDate: undefined }, 'Looked again') : keep(r.item)} style={actBtn()}>{r.kind === 'back' ? 'Seen it' : 'Keep'}</button>
                  <button type="button" onClick={() => snooze(r.item)} style={actBtn()}>In 3 months</button>
                  <button type="button" onClick={() => drop(r.item)} style={{ ...actBtn(), color: 'var(--bad-ink)' }}>Drop</button>
                  <button type="button" onClick={() => del(r.item)} style={{ ...actBtn(), color: 'var(--bad-ink)' }}>Delete</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {later.steps.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={eyebrow}>Steps coming up</span>
          {later.steps.map(({ item, step, label, date }) => (
            <button key={`${item.id}-${step.id}`} type="button" onClick={() => onOpen(item.id)}
              style={{ ...card, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', color: 'var(--t1)' }}>
              <span style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--sunk)', color: 'var(--t2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}><Sym name="event" size={19} /></span>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: 14, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
                <span style={{ fontSize: 12, color: 'var(--t3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.title}</span>
              </span>
              <span style={{ fontFamily: MONO, fontSize: 13, color: 'var(--t2)', flex: 'none' }}>{format(parseISO(date), 'EEE d MMM')}</span>
            </button>
          ))}
        </div>
      )}

      {later.needed.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={eyebrow}>Needed by</span>
          {later.needed.map(({ item, date }) => row(item, <span style={{ fontFamily: MONO, fontSize: 13, color: 'var(--t2)' }}>{dayLabel(date)}</span>, nextStep(item, on) ? `Next: ${stepLine(nextStep(item, on)!, on)}` : isThought(item) ? 'Thought' : undefined))}
        </div>
      )}
      {later.payday.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={eyebrow}>After payday · {dayLabel(payday)}</span>
          {later.payday.map(t => row(t, isThought(t) ? null : <RowAmount m={moneyOf(t, ctx)} />, isThought(t) ? 'Thought' : undefined))}
        </div>
      )}
      {later.later.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={eyebrow}>Later</span>
          {later.later.map(({ item, date }) => row(item, <span style={{ fontFamily: MONO, fontSize: 13, color: 'var(--t3)' }}>{dayLabel(date)}</span>, isThought(item) ? 'Thought' : undefined))}
        </div>
      )}
      {confirm}
    </div>
  )
}
