'use client'

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Sym, MONO } from '@/components/transactions/TxnSheetParts'
import { formatCurrencyFullOrMask, formatCurrencyOrMask } from '@/lib/maskedMoney'
import { getCategoryDisplayName } from '@/lib/categoryIcons'
import {
  deliveriesOf, stepLine, budgetOf, dayLabel, glyphOf, kindOf, neededOf, nextStep, progressOf, revisitOf, stageOf, stepCount, touchedOf, tripDates, daysBetween,
  isGet, isOpen, leafMoney, moneyOf, ownFit, planCategoryFit, targetHit, type AheadCtx, type Money, STAGE_LABEL,
} from '@/lib/ahead'
import type { AheadStage, Task } from '@/types'

// Pieces shared by Ahead's screens. They sit inside `.txn-sheet.ahead`, so colours come from those
// scopes (--card, --sunk, --line, --t1… and Ahead's --ah-* for the dark money card).

export { Sym, MONO }

export const money = (n: number) => formatCurrencyFullOrMask(n)
export const short = (n: number) => formatCurrencyOrMask(n)

export function useWide(): boolean {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const on = () => setWide(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return wide
}

export const card: CSSProperties = { background: 'var(--card)', borderRadius: 16, border: '1px solid var(--line)' }

export const eyebrow: CSSProperties = { fontSize: 11, fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--t3)' }

export const btn = (kind: 'dark' | 'light' | 'ghost' = 'light', extra?: CSSProperties): CSSProperties => ({
  height: 50, padding: '0 16px', borderRadius: 16, border: kind === 'light' ? '1px solid var(--line)' : 0, cursor: 'pointer',
  background: kind === 'dark' ? 'var(--t1)' : kind === 'light' ? 'var(--card)' : 'transparent',
  color: kind === 'dark' ? 'var(--sheet)' : 'var(--t1)', fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
  whiteSpace: 'nowrap', flexShrink: 0, boxSizing: 'border-box', ...extra,
})

// The padding/negative margin pair makes the tap area ~12px taller than the text without moving anything
export const linkBtn: CSSProperties = { background: 'none', border: 0, padding: '6px 4px', margin: '-6px -4px', cursor: 'pointer', color: 'var(--brand-ink)', fontSize: 12.5, fontWeight: 700, fontFamily: 'inherit' }

export const STAGE_TONE: Record<AheadStage, { bg: string; ink: string; border?: string }> = {
  thinking: { bg: 'var(--sunk)', ink: 'var(--t2)' },
  deciding: { bg: 'var(--info-soft)', ink: 'var(--info-ink)' },
  ready:    { bg: 'var(--good-soft)', ink: 'var(--good-ink)' },
  done:     { bg: 'var(--t1)', ink: 'var(--sheet)' },
  dropped:  { bg: 'transparent', ink: 'var(--t3)', border: '1px dashed var(--line2)' },
}

export function StagePill({ stage, onClick }: { stage: AheadStage; onClick?: () => void }) {
  const t = STAGE_TONE[stage]
  const style: CSSProperties = { fontSize: 12, fontWeight: 700, padding: '3px 9px', borderRadius: 999, background: t.bg, color: t.ink, border: t.border ?? '1px solid transparent', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 3 }
  if (!onClick) return <span style={style}>{STAGE_LABEL[stage]}</span>
  return (
    <button type="button" onClick={onClick} aria-label={`Stage: ${STAGE_LABEL[stage]}. Change`} style={{ ...style, cursor: 'pointer', fontFamily: 'inherit' }}>
      {STAGE_LABEL[stage]}<Sym name="expand_more" size={15} />
    </button>
  )
}

export function IconTile({ item, size = 36 }: { item: Task; size?: number }) {
  const s = stageOf(item)
  const t = s === 'done' ? { bg: 'var(--sunk)', ink: 'var(--good-ink)' } : s === 'dropped' ? { bg: 'var(--sunk)', ink: 'var(--t3)' } : STAGE_TONE[s]
  return (
    <span style={{ width: size, height: size, borderRadius: size * 0.28, flex: 'none', background: s === 'thinking' ? 'var(--sunk)' : t.bg, color: t.ink, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Sym name={s === 'done' ? 'check_circle' : glyphOf(item)} size={Math.round(size * 0.53)} />
    </span>
  )
}

export function IconBtn({ icon, label, onClick, active }: { icon: string; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label}
      style={{ width: 40, height: 40, borderRadius: 12, border: '1px solid var(--line)', background: active ? 'var(--t1)' : 'var(--card)', color: active ? 'var(--sheet)' : 'var(--t1)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flex: 'none' }}>
      <Sym name={icon} size={20} />
    </button>
  )
}

/** Spent (solid) · booked (blue) · estimated (hatched). `dark` for the money card. */
export function MoneyBar({ m, dark, height = 8, budget }: { m: Money; dark?: boolean; height?: number; budget?: number }) {
  const total = Math.max(m.spent + m.booked + m.estimate, budget ?? 0, 1)
  const seg = (v: number, bg: string) => v > 0 ? <span style={{ width: `${(v / total) * 100}%`, minWidth: 3, background: bg }} /> : null
  return (
    <div style={{ display: 'flex', height, borderRadius: 99, overflow: 'hidden', gap: 2, background: budget ? (dark ? 'var(--ah-hero-line)' : 'var(--sunk)') : 'transparent' }}>
      {seg(m.spent, dark ? 'var(--ah-hero-t)' : 'var(--t1)')}
      {seg(m.booked, 'var(--ah-booked)')}
      {seg(m.estimate, dark ? 'repeating-linear-gradient(135deg, var(--ah-hatch-a) 0 4px, var(--ah-hatch-b) 4px 8px)' : 'repeating-linear-gradient(135deg, var(--line2) 0 4px, var(--sunk2) 4px 8px)')}
    </div>
  )
}

/** The amount on the right of a row: what's real (blue while booked), else the estimate.
 *  Part-paid: the whole, marked as partly a guess. Money in shows green with a plus. */
export function RowAmount({ m, get }: { m: Money; get?: boolean }) {
  if (get) {
    const total = m.spent + m.estimate
    return total > 0 ? <span style={{ fontFamily: MONO, fontSize: 13, color: 'var(--good-ink)', flex: 'none' }}>+{m.estimate ? '~' : ''}{short(total)}</span> : null
  }
  if (m.spent > 0 && m.estimate > 0) return <span style={{ fontFamily: MONO, fontSize: 13, color: 'var(--t2)', flex: 'none' }}>~{short(m.spent + m.estimate)}</span>
  const real = m.spent + m.booked
  if (real > 0) return <span style={{ fontFamily: MONO, fontSize: 13, color: m.booked > 0 ? 'var(--info-ink)' : 'var(--t1)', flex: 'none' }}>{short(real)}</span>
  if (m.estimate > 0) return <span style={{ fontFamily: MONO, fontSize: 13, color: 'var(--t3)', flex: 'none' }}>~{short(m.estimate)}</span>
  return null
}

/** The line under an item's title */
export function subOf(t: Task, ctx: AheadCtx, on: string, opts: { showParent?: boolean } = {}): string {
  const kind = kindOf(t)
  const stage = stageOf(t)
  const parent = t.parentId ? ctx.byId.get(t.parentId) : undefined
  const bits: string[] = []
  if (stage === 'dropped') return t.droppedReason ? `Dropped · “${t.droppedReason}”` : 'Dropped'
  if (stage === 'done') {
    if (t.arrivesOn) return t.arrivedOn ? `Arrived ${dayLabel(t.arrivedOn)}` : t.arrivesOn < on ? `Late, was due ${dayLabel(t.arrivesOn)}` : t.arrivesOn === on ? 'Arriving today' : `Arriving ${dayLabel(t.arrivesOn)}`
    const linked = t.linkedTxnIds?.length
    bits.push(`${kind === 'buy' ? 'Bought' : kind === 'save' ? 'Started' : isGet(t) ? 'Received' : 'Done'}${t.completedAt ? ` ${dayLabel(t.completedAt.slice(0, 10))}` : ''}`)
    if (linked) bits.push('linked to Activity')
    return bits.join(' · ')
  }
  const needed = neededOf(t)
  const neededBit = needed ? (() => { const d = daysBetween(on, needed); return d < 0 ? `Needed ${dayLabel(needed)}, passed` : d === 0 ? 'Needed today' : `Needed by ${dayLabel(needed)}` })() : null
  const step = nextStep(t)
  const steps = stepCount(t)
  const stepBit = step ? `Next: ${stepLine(step, on)}` : steps.total ? `All ${steps.total} steps done` : null
  if (kind === 'group') {
    const p = progressOf(t, ctx)
    const budget = budgetOf(t, ctx)
    const d = deliveriesOf(t, ctx, on)
    if (d?.toCome) bits.push(`${d.toCome} arriving${d.late ? ` · ${d.late} late` : d.next ? `, next ${d.next.date === on ? 'today' : dayLabel(d.next.date)}` : ''}`)
    else bits.push(p.total ? `${p.done} of ${p.total} done` : 'Nothing added yet')
    if (budget) bits.push(`${short(budget)} budget`)
    if (neededBit) bits.unshift(neededBit)
    if (stepBit) bits.push(stepBit)
    return bits.join(' · ')
  }
  if (kind === 'trip') {
    if (t.startDate) bits.push(tripDates(t))
    const p = progressOf(t, ctx)
    if (p.total) bits.push(`${p.done} of ${p.total} sorted`)
    if (stepBit) bits.push(stepBit)
    return bits.join(' · ') || 'Add dates and bookings'
  }
  if (neededBit) bits.push(neededBit)
  const opts2 = t.options?.length ?? 0
  const lm = leafMoney(t, ctx)
  const get = isGet(t)
  if (lm.spent > 0 && !t.pocket) bits.push(`${short(lm.spent)} ${get ? 'received' : 'paid'}${lm.booked ? ` · ${short(lm.booked)} due${t.bookedPayOn ? ` ${dayLabel(t.bookedPayOn)}` : ''}` : lm.estimate ? ` · ~${short(lm.estimate)} ${get ? 'to come' : 'to go'}` : ''}`)
  else if (t.bookedAmount) bits.push(t.bookedPayOn ? `Booked · pay ${dayLabel(t.bookedPayOn)}` : 'Booked, not paid')
  else if (stepBit) bits.push(stepBit)
  else if (opts2) bits.push(`${opts2} option${opts2 === 1 ? '' : 's'}`)
  else if (t.pocket && parent) bits.push(parent.tripTag ? `Pocket money · spends tagged #${parent.tripTag}` : 'Pocket money')
  else if (!neededBit && !lm.spent) bits.push(kind === 'save' ? `Saving · ${STAGE_LABEL[stage]}` : get ? `Money in · ${STAGE_LABEL[stage]}` : STAGE_LABEL[stage])
  const r = revisitOf(t)
  if (r && r > on) bits.push(t.revisitPayday ? 'After payday' : `Back ${dayLabel(r)}`)
  else if (!neededBit) {
    const idle = daysBetween(touchedOf(t), on)
    if (idle >= 30 && (stage === 'thinking' || stage === 'deciding')) bits.push(`Idle ${idle} days`)
  }
  if (opts.showParent && parent) bits.push(`in ${parent.title}`)
  return bits.join(' · ')
}

/** A plan row on home and in group lists */
export function PlanRow({ item, ctx, on, onOpen, showParent = true, right }: { item: Task; ctx: AheadCtx; on: string; onOpen: () => void; showParent?: boolean; right?: ReactNode }) {
  const m = moneyOf(item, ctx)
  const hit = targetHit(item)
  const own = isOpen(item) ? ownFit(item, ctx) : null
  const cat = planCategoryFit(item, ctx)
  const warn = own && own.diff < -0.5 ? `↑ ${short(-own.diff)} over its budget`
    : cat && cat.planned && cat.amount > 0 && cat.after < 0 ? `↑ ${short(-cat.after)} over this month’s ${cat.kind === 'savings' ? cat.name : getCategoryDisplayName(cat.name)} budget` : null
  return (
    <button type="button" onClick={onOpen}
      style={{ ...card, width: '100%', padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', textAlign: 'left', color: 'var(--t1)', fontFamily: 'inherit', opacity: stageOf(item) === 'dropped' ? 0.6 : 1 }}>
      <IconTile item={item} />
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
        <span style={{ fontSize: 14, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.title}</span>
        <span style={{ fontSize: 12, color: 'var(--t3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{subOf(item, ctx, on, { showParent })}</span>
        {hit && <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--good-ink)' }}>↓ Under target</span>}
        {warn && <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--bad-ink)' }}>{warn}</span>}
      </span>
      {right ?? <RowAmount m={m} get={isGet(item)} />}
    </button>
  )
}

/** Plain-looking text field inside sheets */
export const input: CSSProperties = {
  width: '100%', height: 46, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--sheet)', padding: '0 12px',
  fontSize: 16, color: 'var(--t1)', outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit', minWidth: 0,
}

export const fieldLabel: CSSProperties = { fontSize: 12.5, fontWeight: 700, color: 'var(--t2)' }

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0, flex: 1 }}>
      <span style={fieldLabel}>{label}</span>
      {children}
      {hint && <span style={{ fontSize: 11.5, color: 'var(--t3)' }}>{hint}</span>}
    </label>
  )
}

export function SheetHead({ title, sub, onClose }: { title: string; sub?: string; onClose: () => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 19, fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--t1)' }}>{title}</div>
        {sub && <div style={{ fontSize: 12.5, color: 'var(--t3)', marginTop: 2 }}>{sub}</div>}
      </div>
      <button type="button" onClick={onClose} aria-label="Close"
        style={{ width: 34, height: 34, borderRadius: '50%', border: 0, background: 'var(--sunk)', color: 'var(--t2)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flex: 'none' }}>
        <Sym name="close" size={18} />
      </button>
    </div>
  )
}

/** Small chip toggle row (It's a… / Bring it back) */
export function ChipBtn({ on, icon, children, onClick }: { on: boolean; icon?: string; children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      style={{ height: 38, padding: '0 13px', borderRadius: 999, border: on ? '1px solid var(--t1)' : '1px solid var(--line)', background: on ? 'var(--t1)' : 'var(--card)', color: on ? 'var(--sheet)' : 'var(--t2)', fontSize: 13, fontWeight: on ? 700 : 600, display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', whiteSpace: 'nowrap', flex: 'none', fontFamily: 'inherit' }}>
      {icon && <Sym name={icon} size={17} />}{children}
    </button>
  )
}
