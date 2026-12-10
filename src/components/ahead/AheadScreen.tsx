'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import toast from 'react-hot-toast'
import { useAuth } from '@/context/AuthContext'
import { usePrivacy } from '@/store/privacyStore'
import { inboxOf, reasonsNow } from '@/lib/ahead'
import { createItem } from './actions'
import { useAhead } from './useAhead'
import { IconBtn, Sym, card, short, useWide } from './parts'
import { DoneList, Home, Inbox, Revisit } from './views'
import Board, { PanelIdle } from './Board'
import PlanDetail from './PlanDetail'
import CaptureSheet from './CaptureSheet'

type View = 'inbox' | 'revisit' | 'done' | null

/** Plans lives on Planning's third tab */
const BASE = '/planning/plans'

/** Planning → Plans (built as "Ahead", was Tasks): what you might buy, book or do. It sits under
 *  Planning's header, which carries the title, the tabs and the hide-amounts switch.
 *  Phones: home → plan / inbox / revisit as their own screens, with a capture bar above the nav.
 *  Desktop: a board of stages with the open plan in a panel on the right.
 *  ?capture=1 (from the + menu anywhere) opens Note a plan. */
export default function AheadScreen() {
  const params = useSearchParams()
  const router = useRouter()
  const raw = params.get('view')
  const view: View = raw === 'inbox' || raw === 'revisit' || raw === 'done' ? raw : null
  const planId = params.get('plan')
  const wide = useWide()
  const masked = usePrivacy(s => s.masked) // redraw when amounts are hidden or shown
  const { ctx, payday, today } = useAhead()
  const [capture, setCapture] = useState<{ title?: string } | null>(null)
  // Opened from the + menu (?capture=1): open Note a plan, then drop the flag so Back or a refresh
  // doesn't open it again. Watches the URL, so it also works when Plans is already open.
  const wantsCapture = params.get('capture')
  useEffect(() => {
    if (!wantsCapture) return
    setCapture({})
    const q = new URLSearchParams(params.toString()); q.delete('capture')
    router.replace(q.toString() ? `${BASE}?${q}` : BASE, { scroll: false })
  }, [wantsCapture]) // eslint-disable-line react-hooks/exhaustive-deps
  const quickRef = useRef<HTMLInputElement>(null)
  const plan = planId ? ctx.byId.get(planId) : undefined

  function go(next: { view?: View; plan?: string | null }) {
    const q = new URLSearchParams()
    const v = next.view === undefined ? view : next.view
    if (v) q.set('view', v)
    if (next.plan) q.set('plan', next.plan)
    const s = q.toString()
    router.push(s ? `${BASE}?${s}` : BASE, { scroll: !wide })
  }
  const openPlan = (id: string) => go({ plan: id })
  const back = () => {
    const parent = plan?.parentId ? ctx.byId.get(plan.parentId) : undefined
    go({ plan: parent ? parent.id : null })
  }

  // Phones: a plan opens at the top of the page
  useEffect(() => { if (!wide) window.scrollTo(0, 0) }, [planId, view, wide])

  // N notes a thought here (instead of the app-wide Add transaction), unless typing or a dialog is open
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      if (document.querySelector('[role="dialog"], [aria-modal="true"]')) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (wide && quickRef.current) quickRef.current.focus()
      else setCapture({})
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [wide])

  const counts = useMemo(() => ({ inbox: inboxOf(ctx.all, today).fresh.length, revisit: reasonsNow(ctx, short, today).length }), [ctx, today])

  const captureSheet = capture && (
    <CaptureSheet title={capture.title} onClose={() => setCapture(null)}
      onCreated={(id, kind) => { if (kind !== 'thought' && !wide) openPlan(id) }} />
  )

  // ── Desktop ──
  if (wide) {
    const links = (
      <nav aria-label="Plans" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: -8 }}>
        {([[null, 'Board', null], ['inbox', 'Inbox', counts.inbox], ['revisit', 'Revisit', counts.revisit], ['done', 'Done & dropped', null]] as [View, string, number | null][]).map(([v, l, n]) => (
          <button key={l} type="button" onClick={() => go({ view: v, plan: null })} aria-current={view === v ? 'page' : undefined}
            style={{ height: 32, padding: '0 12px', borderRadius: 999, border: view === v ? '1px solid var(--t1)' : '1px solid var(--line)', background: view === v ? 'var(--t1)' : 'var(--card)', color: view === v ? 'var(--sheet)' : 'var(--t2)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontFamily: 'inherit' }}>
            {l}{n ? <span style={{ fontSize: 11, opacity: 0.75 }}>{n}</span> : null}
          </button>
        ))}
      </nav>
    )
    const quick = <QuickCapture inputRef={quickRef} onMore={title => setCapture({ title })} />
    return (
      <div className="txn-sheet ahead" data-masked={masked || undefined} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 380px', gap: 24, alignItems: 'start', paddingBottom: 40 }}>
        <div style={{ minWidth: 0 }}>
          {view === null ? (
            <Board ctx={ctx} on={today} selected={planId ?? undefined} onOpen={openPlan} capture={quick} links={links} />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 680 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                {links}
                {quick}
              </div>
              {view === 'inbox' && <Inbox ctx={ctx} on={today} onOpen={openPlan} panel />}
              {view === 'revisit' && <Revisit ctx={ctx} payday={payday} on={today} onOpen={openPlan} panel />}
              {view === 'done' && <DoneList ctx={ctx} on={today} onOpen={openPlan} />}
            </div>
          )}
        </div>
        <aside style={{ ...card, position: 'sticky', top: 16, maxHeight: 'calc(100dvh - 32px)', overflowY: 'auto', padding: '22px 22px 24px', display: 'flex', flexDirection: 'column', minHeight: 420 }}>
          {plan
            ? <PlanDetail key={plan.id} item={plan} ctx={ctx} on={today} panel onBack={() => go({ plan: null })} onOpen={openPlan} />
            : <PanelIdle ctx={ctx} on={today} onOpen={openPlan} onView={v => go({ view: v, plan: null })} />}
        </aside>
        {captureSheet}
      </div>
    )
  }

  // ── Phones and tablets ──
  const showBar = !plan && view !== 'inbox'
  return (
    <div className="txn-sheet ahead" data-masked={masked || undefined}
      // The extra bottom room clears the capture bar. (The page fills the screen on phones: .pl-fill.)
      style={{ width: '100%', maxWidth: 640, paddingBottom: showBar ? 64 : 8 }}>
      {plan ? (
        <PlanDetail key={plan.id} item={plan} ctx={ctx} on={today} onBack={back} onOpen={openPlan} />
      ) : view === 'inbox' ? (
        <Inbox ctx={ctx} on={today} onBack={() => go({ view: null })} onOpen={openPlan} />
      ) : view === 'revisit' ? (
        <Revisit ctx={ctx} payday={payday} on={today} onBack={() => go({ view: null })} onOpen={openPlan} />
      ) : view === 'done' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ paddingTop: 8 }}><IconBtn icon="arrow_back" label="Back to Plans" onClick={() => go({ view: null })} /></div>
          <h1 className="page-title" style={{ fontWeight: 800 }}>Done & dropped</h1>
          <DoneList ctx={ctx} on={today} onOpen={openPlan} />
        </div>
      ) : (
        <Home ctx={ctx} on={today} onOpen={openPlan} onView={v => go({ view: v })} onCapture={() => setCapture({})} />
      )}

      {showBar && (
        // Beside the AI button, never on it: same row as Scribbles' button
        <button type="button" onClick={() => setCapture({})}
          style={{ position: 'fixed', left: 14, right: 74, bottom: 'max(100px, calc(env(safe-area-inset-bottom, 0px) + 80px))', zIndex: 40, height: 50,
            borderRadius: 16, border: '1px solid var(--line)', background: 'var(--card)', display: 'flex', alignItems: 'center', gap: 10, padding: '0 6px 0 16px', cursor: 'pointer',
            boxShadow: '0 10px 30px -10px rgba(20,21,26,.3)', fontFamily: 'inherit', maxWidth: 566, margin: '0 auto' }}>
          <span style={{ flex: 1, fontSize: 14, color: 'var(--t3)', textAlign: 'left' }}>Note a plan or a thought…</span>
          <span style={{ width: 38, height: 38, borderRadius: 12, background: 'var(--t1)', color: 'var(--sheet)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Sym name="add" size={22} /></span>
        </button>
      )}
      {captureSheet}
    </div>
  )
}

/** Desktop capture: type and press Enter to send it to the inbox; the button opens the full form */
function QuickCapture({ inputRef, onMore }: { inputRef: React.RefObject<HTMLInputElement>; onMore: (title: string) => void }) {
  const { user } = useAuth()
  const [v, setV] = useState('')
  async function send() {
    const title = v.trim()
    if (!title || !user) return
    setV('')
    try { await createItem(user.uid, { title, kind: 'thought' }); toast.success('Sent to inbox') }
    catch { setV(title); toast.error('Couldn’t save') }
  }
  return (
    <div style={{ flex: 1, maxWidth: 380, display: 'flex', alignItems: 'center', gap: 6, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, padding: '0 6px 0 14px', height: 42 }}>
      <input ref={inputRef} value={v} onChange={e => setV(e.target.value)} placeholder="Note a thought…" aria-label="Note a thought"
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); send() } if (e.key === 'Escape') (e.target as HTMLInputElement).blur() }}
        style={{ flex: 1, border: 0, background: 'transparent', outline: 'none', fontSize: 13.5, color: 'var(--t1)', minWidth: 0, fontFamily: 'inherit' }} />
      {v.trim()
        ? <button type="button" onClick={() => { onMore(v.trim()); setV('') }} title="More: buy, trip, group, cost" style={{ border: 0, background: 'var(--sunk)', color: 'var(--t2)', borderRadius: 8, height: 30, padding: '0 8px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>More…</button>
        : <span style={{ fontFamily: "'Geist Mono', monospace", fontSize: 11.5, border: '1px solid var(--line)', borderRadius: 6, padding: '0 6px', color: 'var(--t3)' }}>N</span>}
    </div>
  )
}
