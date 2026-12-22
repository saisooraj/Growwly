'use client'

import { useMemo, useState, type ReactNode } from 'react'
import toast from 'react-hot-toast'
import {
  boardItems, stepLine, budgetOf, isGet, dayLabel, daysBetween, neededOf, nextStep, saveMoney, getMoney, homeMoney, inboxOf, isOpen, kindOf, moneyOf, progressOf, reasonsNow, revisitOf, stageOf, targetHit,
  touchedOf, tripDates, type AheadCtx, STAGES, STAGE_LABEL,
} from '@/lib/ahead'
import type { AheadStage, Task } from '@/types'
import { setStage } from './actions'
import { MONO, Sym, card, short } from './parts'
import { MoneyCard, STAGE_INK } from './views'
import Cat from '@/components/ui/Cat'

/** Desktop: the stages as columns. Drag a card to change its stage; click to open it in the panel. */
export default function Board({ ctx, on, selected, onOpen, capture, links }: {
  ctx: AheadCtx; on: string; selected?: string
  onOpen: (id: string) => void; capture: ReactNode; links: ReactNode
}) {
  const items = useMemo(() => boardItems(ctx).filter(isOpen), [ctx])
  // Done, like a ticket board: the last two weeks of finished plans (things inside a group stay in it)
  const done = useMemo(() => boardItems(ctx)
    .filter(t => stageOf(t) === 'done' && !t.parentId && daysBetween((t.completedAt ?? t.stageAt ?? t.createdAt).slice(0, 10), on) <= 14)
    .sort((a, b) => (b.completedAt ?? b.stageAt ?? '').localeCompare(a.completedAt ?? a.stageAt ?? '')), [ctx, on])
  const m = useMemo(() => homeMoney(ctx), [ctx])
  const [over, setOver] = useState<AheadStage | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)

  async function drop(stage: AheadStage) {
    setOver(null)
    const t = dragId ? ctx.byId.get(dragId) : undefined
    setDragId(null)
    if (!t || stageOf(t) === stage) return
    await setStage(t, stage)
    toast.success(`${t.title} → ${STAGE_LABEL[stage]}`)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        {links}
        {capture}
      </div>
      <MoneyCard m={m} ctx={ctx} strip saving={saveMoney(ctx)} incoming={getMoney(ctx)} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 14, alignItems: 'start' }}>
        {STAGES.map(s => {
          const list = items.filter(t => stageOf(t) === s)
          return (
            <div key={s}
              onDragOver={e => { if (dragId) { e.preventDefault(); setOver(s) } }}
              onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(o => o === s ? null : o) }}
              onDrop={e => { e.preventDefault(); drop(s) }}
              className={over === s ? 'ah-drop' : undefined}
              style={{ display: 'flex', flexDirection: 'column', gap: 8, minHeight: 220 }}>
              <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: STAGE_INK[s] }}>{STAGE_LABEL[s]} · {list.length}</span>
              {list.map(t => (
                <BoardCard key={t.id} t={t} ctx={ctx} on={on} selected={selected === t.id} onOpen={() => onOpen(t.id)}
                  onDragStart={() => setDragId(t.id)} onDragEnd={() => { setDragId(null); setOver(null) }} />
              ))}
              {list.length === 0 && (
                <div style={{ border: '1px dashed var(--line)', borderRadius: 14, padding: '18px 12px', fontSize: 12, color: 'var(--t4)', textAlign: 'center' }}>
                  {s === 'thinking' ? 'Ideas, comparisons, things you’re waiting on' : 'Started or committed. Plans move here when you tick a step, book or pay part'}
                </div>
              )}
            </div>
          )
        })}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minHeight: 220 }}>
          <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: STAGE_INK.done }}>Done · last 2 weeks · {done.length}</span>
          {done.map(t => (
            <button key={t.id} type="button" onClick={() => onOpen(t.id)}
              style={{ ...card, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', color: 'var(--t1)', outline: selected === t.id ? '2px solid var(--t1)' : 'none' }}>
              <Sym name="check_circle" fill size={18} style={{ color: 'var(--good-ink)', flex: 'none' }} />
              <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600, color: 'var(--t2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</span>
              {moneyOf(t, ctx).spent > 0 && <span style={{ fontFamily: MONO, fontSize: 12, color: 'var(--t3)' }}>{short(moneyOf(t, ctx).spent)}</span>}
            </button>
          ))}
          {done.length === 0 && (
            <div style={{ border: '1px dashed var(--line)', borderRadius: 14, padding: '18px 12px', fontSize: 12, color: 'var(--t4)', textAlign: 'center' }}>
              Mark a plan done from the plan, so its payment gets linked
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function BoardCard({ t, ctx, on, selected, onOpen, onDragStart, onDragEnd }: {
  t: Task; ctx: AheadCtx; on: string; selected: boolean; onOpen: () => void; onDragStart: () => void; onDragEnd: () => void
}) {
  const kind = kindOf(t)
  const mny = moneyOf(t, ctx)
  const hit = targetHit(t)
  const parent = t.parentId ? ctx.byId.get(t.parentId) : undefined
  let sub = ''
  let extra: ReactNode = null
  if (kind === 'group') {
    const p = progressOf(t, ctx)
    const bud = budgetOf(t, ctx)
    const pct = bud ? Math.min(100, (mny.spent / bud) * 100) : 0
    extra = bud ? <div style={{ display: 'flex', height: 5, borderRadius: 99, overflow: 'hidden', background: 'var(--sunk)' }}><span style={{ width: `${pct}%`, background: 'var(--t1)' }} /></div> : null
    const b = budgetOf(t, ctx)
    sub = [b ? `${short(mny.spent)} of ${short(b)}` : mny.spent ? `${short(mny.spent)} spent` : '', p.total ? `${p.done}/${p.total}` : ''].filter(Boolean).join(' · ') || 'Nothing added yet'
  } else if (kind === 'trip') {
    const d = t.startDate ? daysBetween(on, t.startDate) : null
    sub = [tripDates(t), d != null && d > 0 ? `in ${d} day${d === 1 ? '' : 's'}` : d != null && d <= 0 ? 'on now' : ''].filter(Boolean).join(' · ') || 'No dates yet'
  } else {
    const tot = mny.spent + mny.booked + mny.estimate
    const est = !tot ? '' : mny.estimate ? `~${short(tot).replace('₹', '')}` : short(tot)
    const idle = daysBetween(touchedOf(t), on)
    const r = revisitOf(t)
    const n = neededOf(t)
    const step = nextStep(t)
    const lead = n ? `Needed ${dayLabel(n)}` : step ? `Next: ${stepLine(step, on)}` : t.options?.length ? `${t.options.length} option${t.options.length === 1 ? '' : 's'}`
      : r && r > on ? (t.revisitPayday ? 'After payday' : `Back ${dayLabel(r)}`)
      : idle >= 30 ? `Idle ${idle} days`
      : parent?.title ?? ''
    sub = [lead, est].filter(Boolean).join(' · ')
  }
  return (
    <div role="button" tabIndex={0} draggable onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.id); onDragStart() }} onDragEnd={onDragEnd}
      onClick={onOpen} onKeyDown={e => { if (e.key === 'Enter') onOpen() }}
      style={{ ...card, border: selected ? '1px solid transparent' : card.border, boxShadow: selected ? '0 0 0 2px var(--t1)' : 'none', padding: 12, display: 'flex', flexDirection: 'column', gap: kind === 'group' ? 6 : 2, cursor: 'grab', userSelect: 'none' }}>
      <span style={{ fontSize: 13.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
        {kind === 'trip' && <Sym name="luggage" size={15} style={{ color: 'var(--t3)' }} />}
        {kind === 'group' && <Sym name="folder_open" size={15} style={{ color: 'var(--t3)' }} />}
        {kind === 'save' && <Sym name="savings" size={15} style={{ color: 'var(--good-ink)' }} />}
        {isGet(t) && <Sym name="payments" size={15} style={{ color: 'var(--good-ink)' }} />}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</span>
      </span>
      {extra}
      {sub && <span style={{ fontSize: 12, color: sub.startsWith('Needed') ? 'var(--bad-ink)' : 'var(--t3)', fontFamily: sub.match(/^[~₹\d]/) ? MONO : undefined }}>{sub}</span>}
      {hit && <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--good-ink)', marginTop: 4 }}>↓ Under target</span>}
    </div>
  )
}

/** The right panel when nothing is open: what's worth a look, and the inbox */
export function PanelIdle({ ctx, on, onOpen, onView }: { ctx: AheadCtx; on: string; onOpen: (id: string) => void; onView: (v: 'inbox' | 'revisit') => void }) {
  const reasons = useMemo(() => reasonsNow(ctx, short, on), [ctx, on])
  const inbox = useMemo(() => inboxOf(ctx.all, on), [ctx, on])
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--t3)' }}>Worth a look</span>
      {reasons.length === 0 && <span style={{ fontSize: 13, color: 'var(--t3)' }}><Cat mood="sleeping" size={96} style={{ marginBottom: 8 }} />Nothing needs you right now.</span>}
      {reasons.slice(0, 6).map(r => (
        <button key={r.key} type="button" onClick={() => onOpen(r.item.id)}
          style={{ all: 'unset', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 3, paddingBottom: 12, borderBottom: '1px solid var(--line)' }}>
          <span style={{ fontSize: 11.5, fontWeight: 700, color: r.kind === 'target' ? 'var(--good-ink)' : r.kind === 'needed' ? 'var(--bad-ink)' : r.kind === 'soon' ? 'var(--warn-ink)' : r.kind === 'due' ? 'var(--info-ink)' : 'var(--t3)' }}>{r.head}</span>
          <span style={{ fontSize: 14, fontWeight: 700 }}>{r.item.title}</span>
          <span style={{ fontSize: 12.5, color: 'var(--t2)' }}>{r.line}</span>
        </button>
      ))}
      {reasons.length > 0 && <button type="button" onClick={() => onView('revisit')} style={{ all: 'unset', cursor: 'pointer', fontSize: 12.5, fontWeight: 700, color: 'var(--brand-ink)' }}>Open Revisit →</button>}
      {inbox.fresh.length > 0 && (
        <button type="button" onClick={() => onView('inbox')}
          style={{ ...card, borderStyle: 'dashed', padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', color: 'var(--t1)', marginTop: 6 }}>
          <Sym name="lightbulb" size={19} style={{ color: 'var(--t3)' }} />
          <span style={{ flex: 1, fontSize: 13.5, fontWeight: 700 }}>Inbox · {inbox.fresh.length} loose thought{inbox.fresh.length === 1 ? '' : 's'}</span>
          <Sym name="chevron_right" size={18} style={{ color: 'var(--t4)' }} />
        </button>
      )}
      <span style={{ fontSize: 12, color: 'var(--t3)', marginTop: 'auto', lineHeight: 1.45 }}>Drag a card to change its stage. Press N anywhere on this page to note a thought.</span>
    </div>
  )
}
