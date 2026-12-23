'use client'

import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { format, parseISO } from 'date-fns'
import toast from 'react-hot-toast'
import Sheet from '@/components/ui/Sheet'
import TransactionDetailModal from '@/components/transactions/TransactionDetailModal'
import { Sym, MONO, seg, categoryLook } from '@/components/transactions/TxnSheetParts'
import { useAuth } from '@/context/AuthContext'
import { useAppStore } from '@/store/appStore'
import { useAddEntry } from '@/store/addEntryStore'
import { usePrivacy } from '@/store/privacyStore'
import { useRefreshData } from '@/hooks/useData'
import { deleteScribble, reopenScribble, setScribblePadSettled, setUserSettings, updateScribble } from '@/lib/firestore'
import { daysSince, defaultPeople, firstName, groupPads, sortPadsForInbox, type Pad } from '@/lib/scribbles'
import { formatCurrencyFullOrMask } from '@/lib/maskedMoney'
import type { Scribble, ScribblePadMeta, Transaction } from '@/types'
import ConvertSheet from './ConvertSheet'
import SettleSheet from './SettleSheet'
import PadCard from './PadCard'
import { Avatar, PadTile, eyebrow, useIsPhone } from './parts'
import Cat from '@/components/ui/Cat'

const NUDGE_DAYS = 5 // a pad's oldest scribble turns amber after this many days

export default function ScribblesScreen() {
  const params = useSearchParams()
  const pad = params.get('pad')
  const masked = usePrivacy(s => s.masked) // redraw when amounts are hidden or shown
  const phone = useIsPhone()
  const openScribble = useAddEntry(s => s.openScribble)
  const [converting, setConverting] = useState<Scribble | null>(null)

  return (
    <div className="txn-sheet" data-masked={masked || undefined}
      // Phones: <main> already leaves room for the nav pill. Desktop: room for the Scribble button.
      // Phones also fill at least the whole screen: in an iPhone home-screen app, a page shorter than
      // the screen gets fixed items (the nav pill, the AI and Scribble buttons) lifted by the status
      // bar's height. 16px + --page-foot is <main>'s phone padding.
      style={{ maxWidth: 760, margin: '0 auto', paddingTop: phone ? 'env(safe-area-inset-top, 0px)' : 0, paddingBottom: phone ? 0 : 8,
        minHeight: phone ? 'calc(100dvh + env(safe-area-inset-top, 0px) - 16px - var(--page-foot))' : undefined }}>
      {pad ? <PadView tag={pad} onLog={setConverting} /> : <Inbox />}

      {/* Scribble button */}
      <button type="button" onClick={() => openScribble(pad ? { tag: pad } : undefined)} title={phone ? undefined : 'New scribble'}
        // Beside the AI button, never on it: same spot as Borrowings' Add record on phones
        style={{ position: 'fixed', right: phone ? 74 : 86, bottom: phone ? 'max(98px, calc(env(safe-area-inset-bottom, 0px) + 78px))' : 22, zIndex: 40,
          height: 54, padding: '0 20px', borderRadius: 999, border: 0, background: 'var(--brand)', color: '#fff', display: 'flex', alignItems: 'center', gap: 8,
          fontSize: 15, fontWeight: 700, cursor: 'pointer', boxShadow: '0 12px 28px -8px color-mix(in oklch, var(--brand) 60%, transparent)' }}>
        <Sym name="edit_note" size={22} />Scribble
      </button>

      {converting && <ConvertSheet scribble={converting} onClose={() => setConverting(null)} />}
    </div>
  )
}

const money = (n: number) => formatCurrencyFullOrMask(n)
const card: CSSProperties = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 18 }

function Heading({ title, sub, subTone, back }: { title: string; sub: string; subTone?: 'good'; back?: boolean }) {
  const router = useRouter()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '8px 2px 0' }}>
      {back && (
        <button type="button" onClick={() => router.push('/scribbles')} aria-label="Back to all pads"
          style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--card)', border: '1px solid var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--t1)' }}>
          <Sym name="arrow_back" size={22} />
        </button>
      )}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
          <h1 className="page-title" style={{ fontWeight: 800, overflowWrap: 'anywhere' }}>{title}</h1>
          <span style={{ fontSize: 14, color: subTone ? 'var(--good-ink)' : 'var(--t3)', fontWeight: subTone ? 600 : 400 }}>{sub}</span>
        </div>
        <PrivacyButton />
      </div>
    </div>
  )
}

/** The app's hide-amounts switch: this page draws its own header, so it carries its own eye */
function PrivacyButton() {
  const masked = usePrivacy(s => s.masked)
  const toggle = usePrivacy(s => s.toggle)
  const hydrate = usePrivacy(s => s.hydrate)
  const phone = useIsPhone()
  useEffect(() => { hydrate() }, [hydrate])
  const colors: CSSProperties = masked
    ? { background: 'var(--t1)', color: 'var(--sheet)', border: '1px solid var(--t1)' }
    : { background: 'var(--card)', color: 'var(--t2)', border: '1px solid var(--line)' }
  return (
    <button type="button" onClick={toggle} aria-pressed={masked} aria-label={masked ? 'Show amounts' : 'Hide amounts'}
      style={{ flex: 'none', height: 44, borderRadius: 999, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        ...(phone ? { width: 44 } : { padding: '0 16px 0 14px', fontSize: 13.5, fontWeight: 600 }), ...colors }}>
      <Sym name={masked ? 'visibility_off' : 'visibility'} size={20} />
      {!phone && (masked ? 'Amounts hidden' : 'Hide amounts')}
    </button>
  )
}

// ── Inbox: every pad ─────────────────────────────────────────────────────────

function Inbox() {
  const scribbles = useAppStore(s => s.scribbles)
  const padMeta = useAppStore(s => s.settings?.scribblePads)
  const router = useRouter()
  const openScribble = useAddEntry(s => s.openScribble)
  const pads = useMemo(() => groupPads(scribbles), [scribbles])
  const { open, settled } = useMemo(() => sortPadsForInbox(pads), [pads])
  const pendingCount = open.reduce((a, p) => a + p.pending.length, 0)
  const pendingTotal = open.reduce((a, p) => a + p.pendingTotal, 0)
  const oldest = open[0]?.oldestPending ? daysSince(open[0].oldestPending) : 0
  const go = (tag: string) => router.push(`/scribbles?pad=${encodeURIComponent(tag)}`)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
      <Heading title="Scribbles" sub="Rough notes waiting to become transactions" />

      {scribbles.length === 0 ? (
        <FirstRun onStart={() => openScribble()} />
      ) : (
        <>
          <div style={{ position: 'relative', marginTop: 16, borderRadius: 22, padding: 18, color: '#fff', background: 'linear-gradient(135deg, var(--brand-deep), var(--brand))', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 14, opacity: 0.9 }}>{pendingCount ? 'Off your books right now' : 'All caught up'}</span>
            <span style={{ fontFamily: MONO, fontSize: 34, fontWeight: 600, letterSpacing: '-.02em' }}>{money(pendingTotal)}</span>
            <span style={{ fontSize: 13, opacity: 0.9 }}>
              {pendingCount
                ? `${pendingCount} scribble${pendingCount === 1 ? '' : 's'} across ${open.length} pad${open.length === 1 ? '' : 's'}${oldest > 0 ? ` · oldest ${oldest} day${oldest === 1 ? '' : 's'}` : ''}`
                : 'Every scribble is logged, settled or archived'}
            </span>
            <Cat mood={pendingCount ? 'writing' : 'relaxed'} size={76} sticker style={{ position: 'absolute', right: 14, top: 10 }} />
          </div>

          {open.length > 0 && (
            <>
              <div style={{ padding: '18px 2px 8px', fontSize: 13.5, fontWeight: 700 }}>Needs logging</div>
              <div style={{ ...card, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                {open.map((p, i) => <PadRow key={p.tag} p={p} first={i === 0} onClick={() => go(p.tag)} />)}
              </div>
            </>
          )}

          {settled.length > 0 && (
            <>
              <div style={{ padding: '18px 2px 8px', fontSize: 13.5, fontWeight: 700, color: 'var(--t3)' }}>Done</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {settled.map(p => (
                  <button key={p.tag} type="button" onClick={() => go(p.tag)}
                    style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 18, border: '1px dashed var(--line2)', background: 'transparent', cursor: 'pointer', textAlign: 'left', color: 'var(--t1)' }}>
                    <Sym name="check_circle" size={20} style={{ color: 'var(--good-ink)' }} />
                    <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>#{p.tag}</span>
                    <span style={{ fontSize: 12.5, color: padMeta?.[p.tag]?.settledAt ? 'var(--good-ink)' : 'var(--t3)', fontWeight: padMeta?.[p.tag]?.settledAt ? 600 : 400, flex: 'none' }}>
                      {p.all.length} note{p.all.length === 1 ? '' : 's'} · {padMeta?.[p.tag]?.settledAt ? 'settled' : 'all logged'}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}

function PadRow({ p, first, onClick }: { p: Pad; first: boolean; onClick: () => void }) {
  const age = p.oldestPending ? daysSince(p.oldestPending) : 0
  const stale = age >= NUDGE_DAYS
  const names = Array.from(new Set(p.pending.filter(s => !s.paidByMe && s.payer).map(s => firstName(s.payer!))))
  const sub = stale
    ? `${p.pending.length} pending · oldest ${age} days`
    : `${p.pending.length} pending · ${names.length ? names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2}` : '') : age === 0 ? 'today' : `${age} day${age === 1 ? '' : 's'} old`}`
  return (
    <button type="button" onClick={onClick}
      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 14, border: 0, borderTop: first ? 0 : '1px solid var(--line)', background: 'transparent', cursor: 'pointer', textAlign: 'left', color: 'var(--t1)', width: '100%' }}>
      <PadTile tag={p.tag} />
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 15, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>#{p.tag}</span>
        <span style={{ fontSize: 12.5, color: stale ? 'var(--warn-ink)' : 'var(--t3)', fontWeight: stale ? 600 : 400 }}>{sub}</span>
      </span>
      <span style={{ fontFamily: MONO, fontSize: 14.5, flex: 'none' }}>{money(p.pendingTotal)}</span>
    </button>
  )
}

function FirstRun({ onStart, tag }: { onStart: () => void; tag?: string }) {
  const steps: [string, ReactNode][] = [
    ['01', <><b>Scribble</b> an amount, who paid and a note. It takes five seconds.</>],
    ['02', <><b>Stays off your books</b>, so budgets and Pulse don&apos;t change.</>],
    ['03', <><b>Log later</b> as yours, a split, lent or borrowed{tag ? <>, tagged #{tag}</> : null}.</>],
  ]
  return (
    <div style={{ ...card, borderRadius: 22, marginTop: 22, padding: '22px 18px', display: 'flex', flexDirection: 'column', gap: 18 }}>
      <Cat mood="writing" size={120} style={{ alignSelf: 'center' }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-.01em', lineHeight: 1.2 }}>Jot it now.<br />Sort it later.</span>
        <span style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--t2)' }}>When the bill arrives and nobody knows who&apos;s paying for what, just write it down here.</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {steps.map(([n, text]) => (
          <div key={n} style={{ display: 'flex', gap: 12 }}>
            <span style={{ fontFamily: MONO, fontSize: 13, fontWeight: 600, color: 'var(--good-ink)', width: 20, flex: 'none' }}>{n}</span>
            <span style={{ flex: 1, fontSize: 14, lineHeight: 1.4 }}>{text}</span>
          </div>
        ))}
      </div>
      <button type="button" onClick={onStart}
        style={{ height: 48, borderRadius: 12, border: 0, background: 'var(--brand)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>
        <Sym name="edit_note" size={22} />First scribble
      </button>
    </div>
  )
}

// ── Pad: one tag's scribbles ─────────────────────────────────────────────────

type Filter = 'all' | 'pending' | 'done' | 'archived'

function PadView({ tag, onLog }: { tag: string; onLog: (s: Scribble) => void }) {
  const { user } = useAuth()
  const scribbles = useAppStore(s => s.scribbles)
  const transactions = useAppStore(s => s.transactions)
  const borrowings = useAppStore(s => s.borrowings)
  const settings = useAppStore(s => s.settings)
  const setSettings = useAppStore(s => s.setSettings)
  const openScribble = useAddEntry(s => s.openScribble)
  const refresh = useRefreshData()
  const all = useMemo(() => scribbles.filter(s => s.tag === tag), [scribbles, tag])
  const pending = all.filter(s => s.status === 'pending')
  const logged = all.filter(s => s.status === 'logged')
  const settledNotes = all.filter(s => s.status === 'settled')
  const done = all.filter(s => s.status === 'logged' || s.status === 'settled')
  const archived = all.filter(s => s.status === 'archived')
  const [filter, setFilter] = useState<Filter | null>(null)
  const active: Filter = filter ?? (pending.length ? 'all' : done.length ? 'done' : 'all')
  const [detail, setDetail] = useState<Scribble | null>(null)
  const [openTx, setOpenTx] = useState<Transaction | null>(null)
  const [settling, setSettling] = useState(false)
  const [reopening, setReopening] = useState(false)

  // How many share the pad: saved per pad, you plus everyone named on it until changed
  const meta: ScribblePadMeta | undefined = settings?.scribblePads?.[tag]
  const defPeople = useMemo(() => defaultPeople(all), [all])
  const [draftPeople, setDraftPeople] = useState<number | null>(null)
  const people = draftPeople ?? meta?.people ?? defPeople
  useEffect(() => {
    if (draftPeople == null || !user || draftPeople === (meta?.people ?? defPeople)) return
    const t = setTimeout(async () => {
      const cur = useAppStore.getState().settings
      const pads = { ...(cur?.scribblePads ?? {}), [tag]: { ...(cur?.scribblePads?.[tag] ?? {}), people: draftPeople } }
      try {
        await setUserSettings(user.uid, { scribblePads: pads })
        const now = useAppStore.getState().settings
        if (now) setSettings({ ...now, scribblePads: pads })
      } catch { toast.error("Couldn't save the people count") }
    }, 600)
    return () => clearTimeout(t)
  }, [draftPeople]) // eslint-disable-line react-hooks/exhaustive-deps

  async function reopenPad() {
    if (!user || reopening) return
    setReopening(true)
    try {
      const pads = { ...(settings?.scribblePads ?? {}) }
      const keep = pads[tag]?.people
      if (keep) pads[tag] = { people: keep }
      else delete pads[tag]
      await setScribblePadSettled(user.uid, false, settledNotes.map(s => s.id), pads)
      if (settings) setSettings({ ...settings, scribblePads: pads })
      void refresh()
      toast.success(settledNotes.length ? `Reopened · ${settledNotes.length} note${settledNotes.length === 1 ? '' : 's'} back to pending` : 'Reopened')
    } catch (e) {
      console.error('[scribble] reopen pad', e)
      toast.error("Couldn't reopen the pad. Try again.")
    } finally {
      setReopening(false)
    }
  }

  // Records a logged scribble made that no longer exist
  const txIds = useMemo(() => new Set(transactions.map(t => t.id)), [transactions])
  const bIds = useMemo(() => new Set(borrowings.map(b => b.id)), [borrowings])
  const gone = (s: Scribble) => {
    const ids = [...(s.transactionIds ?? []), ...(s.borrowingIds ?? [])]
    return ids.length > 0 && ids.every(id => !txIds.has(id) && !bIds.has(id))
  }

  if (all.length === 0) {
    return (
      <div>
        <Heading back title={`#${tag}`} sub="Scribble pad · empty" />
        <FirstRun tag={tag} onStart={() => openScribble({ tag })} />
      </div>
    )
  }

  const first = all.reduce((m, s) => (s.date < m ? s.date : m), all[0].date)
  const pendingTotal = pending.reduce((a, s) => a + s.amount, 0)
  const shown = active === 'all' ? all : active === 'pending' ? pending : active === 'done' ? done : archived

  // Group by day, newest first (the store keeps scribbles newest first)
  const days: { date: string; rows: Scribble[] }[] = []
  for (const s of shown) {
    const d = days[days.length - 1]
    if (d && d.date === s.date) d.rows.push(s)
    else days.push({ date: s.date, rows: [s] })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <Heading back title={`#${tag}`}
        sub={pending.length ? `Scribble pad · ${all.length} note${all.length === 1 ? '' : 's'} since ${format(parseISO(first), 'MMM d')}`
          : meta?.settledAt ? `Settled ${format(new Date(meta.settledAt), 'd MMM')} · ${all.length} note${all.length === 1 ? '' : 's'}`
          : `All ${all.length} scribble${all.length === 1 ? '' : 's'} handled`}
        subTone={pending.length ? undefined : 'good'} />

      <PadCard all={all} meta={meta} people={people} onPeople={setDraftPeople}
        onSettle={() => setSettling(true)} onReopen={reopenPad} reopening={reopening} onOpenTx={setOpenTx} />

      <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', padding: 3, background: 'var(--sunk2)', borderRadius: 12 }}>
        {([['all', 'All', all.length], ['pending', 'Pending', pending.length], ['done', 'Done', done.length], ['archived', 'Archived', archived.length]] as const).map(([k, label, n]) => (
          <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={active === k} style={seg(active === k, { height: 34, padding: '0 4px', fontSize: 12.5 })}>
            {label} {n}
          </button>
        ))}
      </div>

      {shown.length === 0 && (
        <div style={{ padding: '28px 8px', textAlign: 'center', fontSize: 13.5, color: 'var(--t3)' }}>
          <Cat mood={active === 'pending' ? 'relaxed' : 'sleeping'} size={96} style={{ margin: '0 auto 10px' }} />
          {active === 'pending' ? 'Nothing left to log on this pad.' : active === 'done' ? 'Nothing logged or settled yet.' : 'Nothing archived.'}
        </div>
      )}

      {days.map(d => (
        <div key={d.date}>
          <div style={{ padding: '16px 2px 6px', display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 700 }}>
            <span>{dayLabel(d.date)}</span>
            <span style={{ fontFamily: MONO, color: 'var(--t3)', fontWeight: 500 }}>{money(d.rows.filter(s => s.status !== 'archived').reduce((a, s) => a + s.amount, 0))}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', margin: '0 -6px' }}>
            {d.rows.map(s => (
              <ScribbleRow key={s.id} s={s} gone={s.status === 'logged' && gone(s)}
                onClick={() => (s.status === 'pending' ? onLog(s) : setDetail(s))} />
            ))}
          </div>
        </div>
      ))}

      {(done.length > 0 || archived.length > 0) && (
        <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 8, padding: 14, borderRadius: 18, background: 'var(--sunk)' }}>
          <span style={eyebrow}>Pad summary</span>
          <SumRow label="Scribbled by everyone" value={all.reduce((a, s) => a + s.amount, 0)} />
          {logged.length > 0 && <SumRow label="Logged as your spend" value={logged.filter(s => !gone(s)).reduce((a, s) => a + (s.myShare ?? 0), 0)} />}
          {settledNotes.length > 0 && <SumRow label="Closed by settling" text={`${settledNotes.length} note${settledNotes.length === 1 ? '' : 's'} · in the sums above`} muted />}
          {pending.length > 0 && <SumRow label="Still to log" value={pendingTotal} muted />}
          {archived.length > 0 && <SumRow label="Archived, never logged" value={archived.reduce((a, s) => a + s.amount, 0)} muted />}
        </div>
      )}

      {detail && (
        <DetailSheet s={detail} gone={detail.status === 'logged' && gone(detail)} onClose={() => setDetail(null)}
          onOpenTx={t => { setDetail(null); setOpenTx(t) }} />
      )}
      {openTx && <TransactionDetailModal tx={openTx} onClose={() => setOpenTx(null)} />}
      {settling && <SettleSheet tag={tag} scribbles={all} people={people} onClose={() => setSettling(false)} />}
    </div>
  )
}

function dayLabel(date: string) {
  const d = daysSince(date)
  const pretty = format(parseISO(date), 'MMM d')
  if (d === 0) return `Today · ${pretty}`
  if (d === 1) return `Yesterday · ${pretty}`
  return format(parseISO(date), 'EEE, MMM d')
}

function SumRow({ label, value, text, muted }: { label: string; value?: number; text?: string; muted?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13.5, color: muted ? 'var(--t3)' : 'var(--t1)' }}>
      <span>{label}</span>{text != null ? <span style={{ textAlign: 'right' }}>{text}</span> : <span style={{ fontFamily: MONO }}>{money(value ?? 0)}</span>}
    </div>
  )
}

function ScribbleRow({ s, gone, onClick }: { s: Scribble; gone: boolean; onClick: () => void }) {
  const time = s.createdAt && s.createdAt.slice(0, 10) === s.date ? format(new Date(s.createdAt), 'h:mm a') : ''
  const who = s.paidByMe ? 'You paid' : `${firstName(s.payer ?? '')} paid`
  const isLogged = s.status === 'logged', isArch = s.status === 'archived', isSettled = s.status === 'settled'
  return (
    <button type="button" onClick={onClick}
      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 6px', border: 0, borderRadius: 14, background: 'transparent', cursor: 'pointer', textAlign: 'left', color: 'var(--t1)', width: '100%', opacity: (isLogged && !gone) || isSettled ? 0.6 : isArch ? 0.5 : 1 }}>
      {isLogged || isArch || isSettled ? (
        <span style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--sunk)', color: 'var(--t2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
          <Sym name={isArch ? 'archive' : isSettled ? 'handshake' : gone ? 'link_off' : 'check'} size={20} />
        </span>
      ) : (
        <Avatar name={s.payer ?? ''} me={s.paidByMe} />
      )}
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: isArch ? 'line-through' : 'none' }}>{s.note || 'Scribble'}</span>
        <span style={{ fontSize: 12.5, color: gone ? 'var(--warn-ink)' : 'var(--t3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {isArch ? `Archived · ${who.toLowerCase()}`
            : isSettled ? `Settled with the pad · ${who.toLowerCase()}`
            : isLogged ? (gone ? 'Record deleted · tap to reopen' : `Logged · ${s.loggedSummary ?? s.loggedAs}`)
            : `${who}${time ? ` · ${time}` : ''}`}
        </span>
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flex: 'none' }}>
        <span style={{ fontFamily: MONO, fontSize: 15, textDecoration: isArch ? 'line-through' : 'none' }}>{money(s.amount)}</span>
        {s.status === 'pending' && <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--warn-ink)' }}>Log →</span>}
      </span>
    </button>
  )
}

/** A logged or archived scribble: what it became, and the way back */
function DetailSheet({ s, gone, onClose, onOpenTx }: { s: Scribble; gone: boolean; onClose: () => void; onOpenTx: (t: Transaction) => void }) {
  const transactions = useAppStore(st => st.transactions)
  const borrowings = useAppStore(st => st.borrowings)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const refresh = useRefreshData()
  const txs = (s.transactionIds ?? []).map(id => transactions.find(t => t.id === id)).filter((t): t is Transaction => !!t)
  const bs = (s.borrowingIds ?? []).map(id => borrowings.find(b => b.id === id)).filter(b => !!b)
  const missing = (s.transactionIds?.length ?? 0) + (s.borrowingIds?.length ?? 0) - txs.length - bs.length

  async function run(fn: () => Promise<void>, ok: string) {
    if (busy) return
    setBusy(true)
    try { await fn(); void refresh(); toast.success(ok); onClose() } catch { toast.error('Something went wrong. Try again.'); setBusy(false) }
  }

  const rowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '12px 12px', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--t1)', textAlign: 'left', cursor: 'pointer', width: '100%', textDecoration: 'none' }

  return (
    <Sheet onClose={onClose} label={s.note || 'Scribble'} className="txn-sheet" maxWidth={460}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 12, color: 'var(--t3)' }}>#{s.tag} · {format(parseISO(s.date), 'd MMM yyyy')} · {s.paidByMe ? 'you paid' : `${s.payer} paid`}</span>
          <span style={{ fontSize: 17, fontWeight: 800, overflowWrap: 'anywhere' }}>{s.note || 'Scribble'}</span>
        </div>
        <span style={{ fontFamily: MONO, fontSize: 20, fontWeight: 600, flex: 'none' }}>{money(s.amount)}</span>
      </div>

      {s.status === 'settled' ? (
        <span style={{ fontSize: 13.5, color: 'var(--t2)', lineHeight: 1.45 }}>
          Closed when #{s.tag} was settled{s.settledAt ? ` on ${format(new Date(s.settledAt), 'd MMM')}` : ''}. It counts in the pad&apos;s sums but never became a transaction of its own.
          Reopen the pad to change it.
        </span>
      ) : s.status === 'archived' ? (
        <>
          <span style={{ fontSize: 13.5, color: 'var(--t2)', lineHeight: 1.45 }}>Archived, never logged. Restore it to log it, or delete it for good.</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => (confirmDelete ? run(() => deleteScribble(s.id), 'Scribble deleted') : setConfirmDelete(true))}
              style={{ flex: confirmDelete ? 1 : 'none', height: 46, padding: '0 16px', borderRadius: 12, border: '1px solid var(--line)', background: confirmDelete ? 'var(--bad-soft)' : 'var(--card)', color: 'var(--bad-ink)', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>
              {confirmDelete ? 'Tap again to delete' : 'Delete'}
            </button>
            <button type="button" onClick={() => run(() => updateScribble(s.id, { status: 'pending' }), 'Back on the pad')}
              style={{ flex: 1, height: 46, borderRadius: 12, border: 0, background: 'var(--t1)', color: 'var(--sheet)', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>
              Restore to pending
            </button>
          </div>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={eyebrow}>Logged as {s.loggedSummary ?? s.loggedAs}</span>
            {txs.map(t => (
              <button key={t.id} type="button" onClick={() => onOpenTx(t)} style={rowStyle}>
                <Sym name="receipt_long" size={20} style={{ color: 'var(--bad-ink)' }} />
                <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600 }}>Expense · {categoryLook(t.category).label}</span>
                <span style={{ fontFamily: MONO, fontSize: 14 }}>−{money(t.amount)}</span>
                <Sym name="chevron_right" size={18} style={{ color: 'var(--t3)' }} />
              </button>
            ))}
            {bs.map(b => b && (
              <Link key={b.id} href="/borrowings" style={rowStyle}>
                <Sym name={b.type === 'lent' ? 'north_east' : 'south_west'} size={20} style={{ color: b.type === 'lent' ? 'var(--good-ink)' : 'var(--t2)' }} />
                <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600 }}>{b.type === 'lent' ? `Lent · ${b.person} owes you` : `Borrowed · you owe ${b.person}`}</span>
                <span style={{ fontFamily: MONO, fontSize: 14 }}>{money(b.amount)}</span>
                <Sym name="open_in_new" size={18} style={{ color: 'var(--t3)' }} />
              </Link>
            ))}
          </div>
          {missing > 0 && (
            <div style={{ display: 'flex', gap: 9, alignItems: 'flex-start', background: 'var(--warn-soft)', color: 'var(--warn-ink)', borderRadius: 14, padding: '10px 12px', fontSize: 13, lineHeight: 1.4 }}>
              <Sym name="warning" size={18} />
              <span>{gone ? 'The records this scribble created have been deleted. Move it back to pending to log it again.' : `${missing} of the records it created ${missing === 1 ? 'has' : 'have'} been deleted.`}</span>
            </div>
          )}
          {gone && (
            <button type="button" onClick={() => run(() => reopenScribble(s.id), 'Back on the pad')}
              style={{ height: 46, borderRadius: 12, border: 0, background: 'var(--t1)', color: 'var(--sheet)', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>
              Move back to pending
            </button>
          )}
        </>
      )}
    </Sheet>
  )
}
