'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { format, parseISO } from 'date-fns'
import {
  addDays, historyStart, instrumentsOf, minusMonths, sampleDays, wealthSeries,
  type PriceHistory, type PriceSeries, type WealthInputs, type WealthTarget,
} from '@/lib/wealthHistory'
import type { AssetKind } from '@/types'
import { holdingName } from './MyAssetsSection'
import { KIND_LABEL, KIND_ORDER, maskWith, pc, rs } from './nwUi'

// The net worth hero's chart: wealth over time, rebuilt from past prices (see lib/wealthHistory).
// Range chips pick the window, the dropdown picks what to plot (all wealth, a type or one
// holding), and hovering or dragging reads off any day: its value and how much it moved that day.

const HERO_GAIN = 'oklch(0.93 0.14 150)'
const HERO_LOSS = 'oklch(0.88 0.09 25)'
const GLASS: CSSProperties = { background: 'rgba(255,255,255,.13)', border: '1px solid rgba(255,255,255,.2)' }
const TIP_STRIP = 46 // room above the plot for the readout, so it never covers the line

type RangeId = '1W' | '1M' | '6M' | '1Y' | '3Y' | 'All'
const RANGES: { id: RangeId; start: (today: string) => string; label: string }[] = [
  { id: '1W', start: t => addDays(t, -7), label: 'past week' },
  { id: '1M', start: t => minusMonths(t, 1), label: 'past month' },
  { id: '6M', start: t => minusMonths(t, 6), label: 'past 6 months' },
  { id: '1Y', start: t => minusMonths(t, 12), label: 'past year' },
  { id: '3Y', start: t => minusMonths(t, 36), label: 'past 3 years' },
]

// ── Past prices: fetched once per set of holdings, kept for half an hour ─────

const CACHE_MS = 30 * 60_000
const cache = new Map<string, { at: number; data: PriceHistory }>()

function usePriceHistory(from: string, inst: ReturnType<typeof instrumentsOf>) {
  const key = [from, inst.mf.join(','), inst.nps.join(','), inst.stocks.join(','), inst.gold ? 'gold' : ''].join('|')
  const fresh = () => { const c = cache.get(key); return c && Date.now() - c.at < CACHE_MS ? c.data : null }
  const [state, setState] = useState<{ key: string; data: PriceHistory | null; error: boolean }>(() => ({ key, data: fresh(), error: false }))
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    const hit = fresh()
    if (hit) { setState({ key, data: hit, error: false }); return }
    let cancelled = false
    setState(s => ({ key, data: s.key === key ? s.data : null, error: false }))
    const q = new URLSearchParams({ from })
    if (inst.mf.length) q.set('mf', inst.mf.join(','))
    if (inst.nps.length) q.set('nps', inst.nps.join(','))
    if (inst.stocks.length) q.set('stocks', inst.stocks.join(','))
    const needsMarket = inst.mf.length || inst.nps.length || inst.stocks.length
    Promise.all([
      needsMarket ? fetch(`/api/market/history?${q}`).then(r => { if (!r.ok) throw new Error(); return r.json() }) : { mf: {}, nps: {}, stocks: {} },
      inst.gold ? fetch(`/api/market/gold?historyFrom=${from}`).then(r => r.json()).catch(() => null) : null,
    ]).then(([market, gold]) => {
      if (cancelled) return
      const rows: { date: string; price22k: number }[] | null = gold?.longHistory ?? null
      const gold22k: PriceSeries | null = rows?.length ? { dates: rows.map(r => r.date), values: rows.map(r => r.price22k) } : null
      const data: PriceHistory = { mf: market.mf ?? {}, nps: market.nps ?? {}, stocks: market.stocks ?? {}, gold22k }
      cache.set(key, { at: Date.now(), data })
      setState({ key, data, error: false })
    }).catch(() => { if (!cancelled) setState({ key, data: null, error: true }) })
    return () => { cancelled = true }
  }, [key, nonce]) // eslint-disable-line react-hooks/exhaustive-deps

  const retry = useCallback(() => { cache.delete(key); setNonce(n => n + 1) }, [key])
  return { data: state.key === key ? state.data : null, error: state.key === key && state.error, retry }
}

// ── Accordion: closed by default ──────────────────────────────────────────────

export default function WealthChart({ inputs, masked, style }: { inputs: WealthInputs; masked: boolean; style?: CSSProperties }) {
  const [open, setOpen] = useState(false)
  // Past prices are fetched on first open; after that the chart stays mounted, so closing and
  // reopening keeps the chosen range and holding
  const [opened, setOpened] = useState(false)
  const toggle = () => { setOpened(true); setOpen(o => !o) }

  return (
    <div style={{ paddingTop: 12, borderTop: '1px solid rgba(255,255,255,.18)', ...style }}>
      <button type="button" onClick={toggle} aria-expanded={open} aria-controls="nw-wchart"
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '4px 0', border: 'none', background: 'transparent', color: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
        <span className="nw-mono" style={{ fontSize: 9.5, letterSpacing: '.12em', opacity: 0.75 }}>GROWTH OVER TIME</span>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, fontWeight: 600, opacity: 0.85 }}>{open ? 'Hide' : 'Show chart'}</span>
        <span aria-hidden style={{ fontSize: 18, lineHeight: 1, opacity: 0.85, transform: `rotate(${open ? 270 : 90}deg)`, transition: 'transform .25s' }}>›</span>
      </button>
      <div id="nw-wchart" style={{ display: 'grid', gridTemplateRows: open ? '1fr' : '0fr', transition: 'grid-template-rows .3s cubic-bezier(.2,.7,.2,1)' }}>
        <div style={{ overflow: 'hidden', minHeight: 0, visibility: open ? 'visible' : 'hidden', transition: open ? 'visibility 0s' : 'visibility 0s linear .3s' }}>
          {opened && <div style={{ paddingTop: 10, opacity: open ? 1 : 0, transition: 'opacity .25s' }}><ChartBody inputs={inputs} masked={masked} /></div>}
        </div>
      </div>
    </div>
  )
}

// ── Chart ─────────────────────────────────────────────────────────────────────

function ChartBody({ inputs, masked }: { inputs: WealthInputs; masked: boolean }) {
  const M = maskWith(masked)
  const today = format(new Date(), 'yyyy-MM-dd')
  const allStart = useMemo(() => historyStart(inputs, today), [inputs, today])
  const inst = useMemo(() => instrumentsOf(inputs.assets), [inputs.assets])
  // A few days' margin so the first plotted day always has a price behind it
  const { data: ph, error, retry } = usePriceHistory(addDays(allStart, -10), inst)

  // Ranges longer than what the app knows about are left out; "All" covers everything
  const ranges = useMemo(() => [
    ...RANGES.filter(r => r.id === '1W' || r.id === '1M' || r.start(today) >= allStart),
    { id: 'All' as RangeId, start: () => allStart, label: `since ${format(parseISO(allStart), 'MMM yyyy')}` },
  ], [today, allStart])
  const [rangeId, setRangeId] = useState<RangeId>('1Y')
  const range = ranges.find(r => r.id === rangeId) ?? ranges[ranges.length - 1]

  // What to plot: all wealth, a type, or one holding (holdings listed under types with two or more)
  const [target, setTarget] = useState<WealthTarget>('all')
  const groups = useMemo(() => {
    const kinds = KIND_ORDER.filter(k => inputs.assets.some(a => a.kind === k))
    return {
      types: [
        ...kinds.map(k => ({ value: `kind:${k}` as WealthTarget, label: KIND_LABEL[k] })),
        ...(inputs.efBalance !== null ? [{ value: 'ef' as WealthTarget, label: 'Emergency fund' }] : []),
        ...(inputs.savings.length ? [{ value: 'savings' as WealthTarget, label: 'Unlinked savings' }] : []),
      ],
      holdings: kinds
        .map(k => ({ kind: k as AssetKind, items: inputs.assets.filter(a => a.kind === k) }))
        .filter(g => g.items.length > 1)
        .map(g => ({ label: KIND_LABEL[g.kind], items: g.items.map(a => ({ value: `h:${a.id}` as WealthTarget, label: holdingName(a).split(' – ')[0] })) })),
    }
  }, [inputs])
  const options = useMemo(() => [{ value: 'all' as WealthTarget, label: 'All wealth' }, ...groups.types, ...groups.holdings.flatMap(g => g.items)], [groups])
  // A holding that was deleted, or a type that's now empty, falls back to all wealth
  useEffect(() => { if (!options.some(o => o.value === target)) setTarget('all') }, [options, target])
  const targetLabel = options.find(o => o.value === target)?.label ?? 'All wealth'

  const { days, step } = useMemo(() => sampleDays(range.start(today), today), [range, today])
  const points = useMemo(() => (ph ? wealthSeries(target, days, inputs, ph, today) : []), [ph, target, days, inputs, today])

  // Geometry in a 1000 × 100 box, stretched to fit; the line keeps its 2px with non-scaling-stroke
  const geo = useMemo(() => {
    if (points.length < 2) return null
    const vals = points.map(p => p.value)
    const min = Math.min(...vals), max = Math.max(...vals)
    const pad = (max - min) * 0.12 || Math.max(1, Math.abs(max) * 0.05)
    const lo = min - pad, hi = max + pad
    const xs = points.map((_, i) => (i / (points.length - 1)) * 1000)
    const ys = points.map(p => 100 - ((p.value - lo) / (hi - lo)) * 100)
    const line = xs.map((x, i) => `${i ? 'L' : 'M'}${x.toFixed(2)},${ys[i].toFixed(2)}`).join('')
    return { xs, ys, line, area: `${line}L1000,100L0,100Z` }
  }, [points])

  const first = points[0]?.value ?? 0
  const last = points[points.length - 1]?.value ?? 0
  const change = last - first
  const changePct = first > 0 ? (change / first) * 100 : null

  // ── Hover / drag / keys ─────────────────────────────────────────────────────
  const plotRef = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<number | null>(null)
  useEffect(() => setHover(null), [target, rangeId])
  const pick = (clientX: number) => {
    const el = plotRef.current
    if (!el || points.length < 2) return
    const r = el.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (clientX - r.left) / r.width))
    setHover(Math.round(ratio * (points.length - 1)))
  }
  const onMove = (e: PointerEvent) => pick(e.clientX)
  const onEnd = (e: PointerEvent) => { if (e.pointerType !== 'mouse') setHover(null) }
  const onKey = (e: KeyboardEvent) => {
    if (points.length < 2) return
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      const d = e.key === 'ArrowLeft' ? -1 : 1
      setHover(h => Math.min(points.length - 1, Math.max(0, (h ?? points.length - 1) + d)))
    } else if (e.key === 'Escape') setHover(null)
  }

  const hp = hover !== null ? points[hover] : null
  const hpDelta = hover !== null && hover > 0 ? points[hover].value - points[hover - 1].value : null
  const deltaLabel = (i: number) => {
    const d = format(parseISO(points[i].date), 'd MMM')
    return step === 1 ? `on ${d}` : step === 7 ? `in the week to ${d}` : `since ${format(parseISO(points[i - 1].date), 'd MMM')}`
  }
  const hx = hover !== null && geo ? geo.xs[hover] / 10 : 0 // %
  const hy = hover !== null && geo ? geo.ys[hover] : 0       // %
  // Readout centred over the crosshair, held inside the chart near the edges
  const tipShift = hx < 16 ? '0%' : hx > 84 ? '-100%' : '-50%'

  const loading = !ph && !error
  const tone = (n: number) => (n > 0 ? HERO_GAIN : n < 0 ? HERO_LOSS : 'rgba(255,255,255,.85)')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* What's plotted and how it moved over the range */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <div className="nw-num" style={{ fontSize: 13.5, fontWeight: 600, minHeight: 18 }}>
            {loading ? <span style={{ opacity: 0.7 }}>Loading past prices…</span>
              : error ? <span style={{ opacity: 0.85 }}>Couldn&apos;t load past prices</span>
              : points.length > 1 && (<>
                <span style={{ color: tone(change) }}>{change === 0 ? 'No change' : M(rs(change, true))}{changePct !== null && change !== 0 ? ` · ${pc(changePct)}` : ''}</span>
                <span style={{ opacity: 0.78, fontWeight: 500 }}> {range.label}</span>
              </>)}
          </div>
        </div>
        <label style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
          <span className="sr-only">Show growth for</span>
          <select
            className="nw-wsel" value={target} onChange={e => setTarget(e.target.value as WealthTarget)}
            style={{ height: 34, padding: '0 30px 0 13px', borderRadius: 999, ...GLASS, color: '#fff', fontSize: 12.5, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer', outline: 'none' }}
          >
            <option value="all">All wealth</option>
            {groups.types.length > 0 && (
              <optgroup label="By type">
                {groups.types.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </optgroup>
            )}
            {groups.holdings.map(g => (
              <optgroup key={g.label} label={g.label}>
                {g.items.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </optgroup>
            ))}
          </select>
          <span aria-hidden style={{ position: 'absolute', right: 12, pointerEvents: 'none', fontSize: 10, opacity: 0.85 }}>▼</span>
        </label>
      </div>

      {/* Readout strip + plot */}
      <div style={{ position: 'relative', paddingTop: TIP_STRIP }}>
        {hp && geo && (
          <div aria-hidden style={{
            position: 'absolute', top: 0, left: `${hx}%`, transform: `translateX(${tipShift})`, pointerEvents: 'none',
            padding: '5px 10px', borderRadius: 10, background: '#fff', color: '#17181b', boxShadow: '0 6px 18px -8px rgba(0,0,0,.4)', whiteSpace: 'nowrap',
          }}>
            <div className="nw-num" style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.25 }}>{M(rs(hp.value))}</div>
            <div className="nw-num" style={{ fontSize: 11, lineHeight: 1.3, color: '#62646a' }}>
              {hpDelta === null ? format(parseISO(hp.date), 'd MMM yyyy')
                : <><span style={{ fontWeight: 700, color: hpDelta > 0 ? 'oklch(0.45 0.13 150)' : hpDelta < 0 ? 'oklch(0.5 0.17 27)' : '#62646a' }}>{hpDelta === 0 ? 'No change' : M(rs(hpDelta, true))}</span> {deltaLabel(hover!)}</>}
            </div>
          </div>
        )}

        <div
          ref={plotRef} className="nw-wplot" tabIndex={points.length > 1 ? 0 : -1} role="img"
          aria-label={points.length > 1 ? `${targetLabel}: ${masked ? 'amounts hidden' : `${rs(first)} to ${rs(last)}`}, ${range.label}. Use the arrow keys to read each day.` : 'Wealth chart'}
          onPointerDown={onMove} onPointerMove={onMove} onPointerLeave={() => setHover(null)} onPointerUp={onEnd} onPointerCancel={onEnd}
          onKeyDown={onKey} onBlur={() => setHover(null)}
          style={{ position: 'relative', touchAction: 'pan-y', cursor: geo ? 'crosshair' : 'default', outline: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}
        >
          {loading ? (
            <div style={{ position: 'absolute', inset: '20% 0 0', borderRadius: 12, background: 'linear-gradient(90deg, rgba(255,255,255,.08) 20%, rgba(255,255,255,.22) 50%, rgba(255,255,255,.08) 80%)', backgroundSize: '200% 100%', animation: 'nw-shim 1.5s linear infinite' }} />
          ) : error ? (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <button type="button" onClick={retry} style={{ height: 34, padding: '0 14px', borderRadius: 999, ...GLASS, color: '#fff', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>↻ Try again</button>
            </div>
          ) : geo && (<>
            <svg viewBox="0 0 1000 100" preserveAspectRatio="none" width="100%" height="100%" style={{ display: 'block', overflow: 'visible' }} aria-hidden>
              <defs>
                <linearGradient id="nw-wfill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fff" stopOpacity={0.24} />
                  <stop offset="100%" stopColor="#fff" stopOpacity={0} />
                </linearGradient>
              </defs>
              <path d={geo.area} fill="url(#nw-wfill)" />
              <path d={geo.line} fill="none" stroke="#fff" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </svg>
            {/* Today */}
            {hover === null && (
              <span aria-hidden style={{ position: 'absolute', left: '100%', top: `${geo.ys[geo.ys.length - 1]}%`, width: 9, height: 9, margin: '-4.5px 0 0 -4.5px', borderRadius: '50%', background: '#fff', boxShadow: '0 0 0 4px rgba(255,255,255,.22)' }} />
            )}
            {hover !== null && (<>
              <span aria-hidden style={{ position: 'absolute', top: -8, bottom: 0, left: `${hx}%`, width: 1, background: 'rgba(255,255,255,.55)', pointerEvents: 'none' }} />
              <span aria-hidden style={{ position: 'absolute', left: `${hx}%`, top: `${hy}%`, width: 10, height: 10, margin: '-5px 0 0 -5px', borderRadius: '50%', background: '#fff', boxShadow: '0 0 0 3px rgba(255,255,255,.3)', pointerEvents: 'none' }} />
            </>)}
          </>)}
        </div>

        {/* Start and end of the range */}
        <div className="nw-mono" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: 10, letterSpacing: '.04em', opacity: 0.72 }}>
          <span>{format(parseISO(days[0]), days.length > 400 || range.id === 'All' || range.id === '3Y' ? 'MMM yyyy' : 'd MMM yyyy')}</span>
          <span>Today</span>
        </div>
      </div>

      {/* Range chips */}
      <div role="radiogroup" aria-label="Time range" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {ranges.map(r => {
          const on = r.id === range.id
          return (
            <button key={r.id} type="button" role="radio" aria-checked={on} onClick={() => setRangeId(r.id)}
              className="nw-num"
              style={{
                height: 30, minWidth: 44, padding: '0 12px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                border: on ? '1px solid #fff' : '1px solid rgba(255,255,255,.2)',
                background: on ? '#fff' : 'rgba(255,255,255,.1)', color: on ? '#17181b' : '#fff',
                transition: 'background-color .15s, color .15s',
              }}>
              {r.id}
            </button>
          )
        })}
      </div>
    </div>
  )
}
