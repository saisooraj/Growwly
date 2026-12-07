'use client'

import { useMemo, useState, type CSSProperties } from 'react'
import { format, parseISO } from 'date-fns'
import toast from 'react-hot-toast'
import Sheet from '@/components/ui/Sheet'
import { Sym, MONO, categoryLook } from '@/components/transactions/TxnSheetParts'
import { useAuth } from '@/context/AuthContext'
import { useAppStore } from '@/store/appStore'
import { useRefreshData } from '@/hooks/useData'
import { setScribblePadSettled } from '@/lib/firestore'
import { firstName, padBalances, settleCandidates, settleFlow, settlePad } from '@/lib/scribbles'
import { formatCurrencyFullOrMask } from '@/lib/maskedMoney'
import type { Scribble, ScribblePadMeta, Transaction } from '@/types'
import { eyebrow } from './parts'

const money = (n: number) => formatCurrencyFullOrMask(n)
const SHOW_OTHERS = 60 // untagged transactions listed at most, newest first

/** What a transaction is, in a few words: "Repaid Meera", "Dinner", "Rahul paid you back" */
export function txTitle(t: Transaction): string {
  const who = firstName(t.loanPerson ?? '')
  if (t.type === 'transfer' && t.transferKind === 'loan_repayment_paid') return who ? `Repaid ${who}` : 'Loan repaid'
  if (t.type === 'transfer' && t.transferKind === 'loan_repayment_received') return who ? `${who} paid you back` : 'Repayment received'
  if (t.type === 'transfer' && t.transferKind === 'loan_given') return who ? `Lent to ${who}` : 'Lent'
  return t.notes?.trim() || categoryLook(t.category).label
}

function txKind(t: Transaction): string {
  if (t.type === 'expense') return `Expense · ${categoryLook(t.category).label}`
  if (t.type === 'income') return 'Income'
  if (t.type === 'refund') return 'Refund'
  return 'Transfer'
}

/** Settle up: your share of the pad against what you paid, and the payments that close the gap */
export default function SettleSheet({ tag, scribbles, people, onClose }: {
  tag: string
  scribbles: Scribble[]   // every note on the pad
  people: number
  onClose: () => void
}) {
  const { user } = useAuth()
  const transactions = useAppStore(s => s.transactions)
  const borrowings = useAppStore(s => s.borrowings)
  const settings = useAppStore(s => s.settings)
  const setSettings = useAppStore(s => s.setSettings)
  const refresh = useRefreshData()

  const { linked, others } = useMemo(() => settleCandidates(tag, scribbles, transactions), [tag, scribbles, transactions])
  const [picked, setPicked] = useState<Set<string>>(() => new Set())
  const [showOthers, setShowOthers] = useState(false)
  const [confirmGap, setConfirmGap] = useState(false)
  const [busy, setBusy] = useState(false)

  const pickedTxs = useMemo(() => [...linked, ...others].filter(t => picked.has(t.id)), [linked, others, picked])
  const r = settlePad(scribbles, people, pickedTxs)
  const pending = scribbles.filter(s => s.status === 'pending')
  const myPayments = padBalances(scribbles, people).payments.filter(p => p.from.me || p.to.me)
  const unloggedMine = pending.filter(s => s.paidByMe).reduce((a, s) => a + s.amount, 0)
  const first = scribbles.reduce((m, s) => (s.date < m ? s.date : m), scribbles[0]?.date ?? '')

  // Borrowings the pad's logged notes created that are still open: settling here doesn't close them
  const padBorrowingIds = new Set(scribbles.flatMap(s => s.borrowingIds ?? []))
  const openBorrowings = borrowings.filter(b => padBorrowingIds.has(b.id) && b.status !== 'repaid')

  const toggle = (id: string) => {
    setConfirmGap(false)
    setPicked(p => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }

  async function settle() {
    if (!user || busy) return
    if (!r.settled && !confirmGap) { setConfirmGap(true); return }
    setBusy(true)
    try {
      const meta: ScribblePadMeta = {
        people: r.people, settledAt: new Date().toISOString(), settleTxIds: pickedTxs.map(t => t.id),
        total: r.total, share: r.share, left: r.settled ? 0 : r.left,
      }
      const next = { ...(settings?.scribblePads ?? {}), [tag]: meta }
      await setScribblePadSettled(user.uid, true, pending.map(s => s.id), next)
      if (settings) setSettings({ ...settings, scribblePads: next })
      void refresh()
      toast.success(`#${tag} settled`)
      onClose()
    } catch (e) {
      console.error('[scribble] settle', e)
      toast.error("Couldn't settle the pad. Try again.")
      setBusy(false)
    }
  }

  const resultTone = r.settled ? 'good' : r.left > 0 ? 'warn' : 'info'
  const resultText = r.settled ? 'Your share is covered' : r.left > 0 ? `${money(r.left)} still to pay` : `${money(-r.left)} more than your share`

  return (
    <Sheet onClose={onClose} label={`Settle #${tag}`} className="txn-sheet" maxWidth={500}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ fontSize: 18, fontWeight: 800, overflowWrap: 'anywhere' }}>Settle #{tag}</span>
        <span style={{ fontSize: 13.5, color: 'var(--t2)', lineHeight: 1.45 }}>
          Your share is {money(r.share)}: {money(r.total)} split {r.people} way{r.people === 1 ? '' : 's'}.
          Pick the transactions that settled it: what you paid others, or got back.
        </span>
      </div>

      {myPayments.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {myPayments.map(p => (
            <div key={`${p.from.key}>${p.to.key}`} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 14, border: '1px solid var(--line)', background: 'var(--card)' }}>
              <Sym name={p.from.me ? 'north_east' : 'south_west'} size={20} style={{ color: p.from.me ? 'var(--warn-ink)' : 'var(--good-ink)' }} />
              <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600 }}>{p.from.me ? `You pay ${firstName(p.to.name)}` : `${firstName(p.from.name)} pays you`}</span>
              <span style={{ fontFamily: MONO, fontSize: 14, fontWeight: 600 }}>{money(p.amount)}</span>
            </div>
          ))}
        </div>
      )}

      {/* Your share against what you put in */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 7, padding: 14, borderRadius: 16, background: 'var(--sunk)' }}>
        <Line label="Your share" value={money(r.share)} />
        <Line label="You paid on the pad" value={`− ${money(r.paidOnPad)}`} />
        {r.cashIn > 0 && <Line label="Cash handed to you" value={`+ ${money(r.cashIn)}`} />}
        <Line label={`Payments you picked${pickedTxs.length ? ` (${pickedTxs.length})` : ''}`} value={`− ${money(r.paidOut)}`} muted={!r.paidOut} />
        {r.received > 0 && <Line label="Money back to you" value={`+ ${money(r.received)}`} />}
        <div style={{ height: 1, background: 'var(--line)', margin: '3px 0' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: `var(--${resultTone}-ink)`, fontWeight: 700, fontSize: 14.5 }}>
          <Sym name={r.settled ? 'check_circle' : r.left > 0 ? 'warning' : 'info'} size={20} />
          <span>{resultText}</span>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={eyebrow}>Tagged #{tag} or repaying its borrowings</span>
        {linked.length === 0 ? (
          <span style={{ fontSize: 13.5, color: 'var(--t3)', lineHeight: 1.45 }}>
            Nothing yet. Log the payment as a transaction tagged #{tag}, or pick it from your other transactions below.
          </span>
        ) : linked.map(t => <TxPick key={t.id} t={t} on={picked.has(t.id)} onToggle={() => toggle(t.id)} />)}
      </div>

      {others.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button type="button" onClick={() => setShowOthers(v => !v)} aria-expanded={showOthers}
            style={{ display: 'flex', alignItems: 'center', gap: 6, border: 0, background: 'transparent', padding: 0, cursor: 'pointer', color: 'var(--t2)', fontSize: 13.5, fontWeight: 600 }}>
            <Sym name={showOthers ? 'expand_less' : 'expand_more'} size={20} />
            Other transactions since {first ? format(parseISO(first), 'd MMM') : 'the first note'} ({others.length})
          </button>
          {showOthers && others.slice(0, SHOW_OTHERS).map(t => <TxPick key={t.id} t={t} on={picked.has(t.id)} onToggle={() => toggle(t.id)} />)}
        </div>
      )}

      {openBorrowings.length > 0 && (
        <div style={{ display: 'flex', gap: 9, alignItems: 'flex-start', background: 'var(--warn-soft)', color: 'var(--warn-ink)', borderRadius: 14, padding: '10px 12px', fontSize: 13, lineHeight: 1.4 }}>
          <Sym name="warning" size={18} />
          <span>
            {openBorrowings.length === 1 ? 'A borrowing' : `${openBorrowings.length} borrowings`} from this pad {openBorrowings.length === 1 ? 'is' : 'are'} still open
            ({openBorrowings.map(b => `${b.type === 'borrowed' ? 'you owe' : 'owes you:'} ${firstName(b.person)} ${money(b.amount - (b.repaidAmount || 0))}`).join(', ')}).
            Settling here doesn&apos;t close {openBorrowings.length === 1 ? 'it' : 'them'}: record the repayment in Borrowings.
          </span>
        </div>
      )}

      <div style={{ position: 'sticky', bottom: 0, background: 'var(--surface)', paddingTop: 8, marginBottom: -4, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {pending.length > 0 && (
          <span style={{ fontSize: 12.5, color: 'var(--t3)', textAlign: 'center' }}>
            {pending.length} pending note{pending.length === 1 ? '' : 's'} will close as settled, without becoming transactions. Logged notes stay as they are.
            {unloggedMine > 0 ? ` The ${money(unloggedMine)} you paid in them stays off your books unless you logged it separately.` : ''}
          </span>
        )}
        <button type="button" onClick={settle} disabled={busy}
          style={{ height: 50, borderRadius: 14, border: 0, cursor: busy ? 'default' : 'pointer', fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            background: confirmGap ? 'var(--warn-soft)' : 'var(--brand)', color: confirmGap ? 'var(--warn-ink)' : '#fff', opacity: busy ? 0.6 : 1 }}>
          <Sym name="handshake" size={20} />
          {confirmGap ? `${resultText}. Tap again to settle anyway` : 'Mark settled'}
        </button>
      </div>
    </Sheet>
  )
}

function Line({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13.5, color: muted ? 'var(--t3)' : 'var(--t1)' }}>
      <span>{label}</span><span style={{ fontFamily: MONO, flex: 'none' }}>{value}</span>
    </div>
  )
}

function TxPick({ t, on, onToggle }: { t: Transaction; on: boolean; onToggle: () => void }) {
  const out = settleFlow(t) === 1
  const box: CSSProperties = {
    width: 24, height: 24, borderRadius: 7, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: on ? 'var(--brand)' : 'transparent', border: on ? '1px solid var(--brand)' : '1.5px solid var(--line2)', color: '#fff',
  }
  return (
    <button type="button" onClick={onToggle} aria-pressed={on}
      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 14, border: `1px solid ${on ? 'var(--brand)' : 'var(--line)'}`,
        background: on ? 'var(--brand-soft)' : 'var(--card)', color: 'var(--t1)', textAlign: 'left', cursor: 'pointer', width: '100%' }}>
      <span style={box}>{on && <Sym name="check" size={18} />}</span>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{txTitle(t)}</span>
        <span style={{ fontSize: 12, color: 'var(--t3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{format(parseISO(t.date), 'd MMM')} · {txKind(t)}</span>
      </span>
      <span style={{ fontFamily: MONO, fontSize: 14, flex: 'none', color: out ? 'var(--t1)' : 'var(--good-ink)' }}>{out ? '−' : '+'}{money(t.amount)}</span>
    </button>
  )
}
