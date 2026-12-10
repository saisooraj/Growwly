'use client'

import type { CSSProperties } from 'react'
import { format, parseISO } from 'date-fns'
import { Sym, MONO } from '@/components/transactions/TxnSheetParts'
import { useAppStore } from '@/store/appStore'
import { firstName, inPadTotal, padBalances, settleFlow, settlePad, type BalanceRow } from '@/lib/scribbles'
import { formatCurrencyFullOrMask } from '@/lib/maskedMoney'
import type { Scribble, ScribblePadMeta, Transaction } from '@/types'
import { txTitle } from './SettleSheet'
import { eyebrow, pill } from './parts'

const money = (n: number) => formatCurrencyFullOrMask(n)
const card: CSSProperties = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 18 }

function Row({ label, value, sign }: { label: string; value: number; sign?: '−' | '+' }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, color: 'var(--t1)' }}>
      <span>{label}</span><span style={{ fontFamily: MONO }}>{sign ? `${sign} ` : ''}{money(value)}</span>
    </div>
  )
}

/**
 * The pad's sums: total, how many share it, the equal share, who paid what and owes or gets what,
 * and the fewest payments that square everyone up. Then settling your part: the Settle up button,
 * or once settled, what settled it.
 */
export default function PadCard({ all, meta, people, onPeople, onSettle, onReopen, reopening, onOpenTx }: {
  all: Scribble[]
  meta?: ScribblePadMeta
  people: number
  onPeople: (n: number) => void
  onSettle: () => void
  onReopen: () => void
  reopening: boolean
  onOpenTx: (t: Transaction) => void
}) {
  const transactions = useAppStore(s => s.transactions)
  if (!all.some(inPadTotal)) return null

  const b = padBalances(all, people)
  const r = settlePad(all, people, [])
  const pending = all.filter(s => s.status === 'pending')
  const settledAt = meta?.settledAt
  const linkedTxs = (meta?.settleTxIds ?? []).map(id => transactions.find(t => t.id === id)).filter((t): t is Transaction => !!t)
  const missingTxs = (meta?.settleTxIds?.length ?? 0) - linkedTxs.length
  // Settled: checked live against the linked transactions, at the people count it was settled with
  const s = settlePad(all, meta?.people ?? people, linkedTxs)
  const who = (row: BalanceRow) => (row.me ? 'Me' : row.unnamed ? row.name : firstName(row.name))
  const them = (n: number) => (n === 1 ? 'it' : 'them')
  const stepBtn = (disabled: boolean): CSSProperties => ({
    width: 34, height: 34, borderRadius: '50%', border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--t1)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.4 : 1, flex: 'none',
  })
  const heading: CSSProperties = { padding: '18px 2px 8px', fontSize: 13.5, fontWeight: 700 }

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {/* Total and people */}
      <div style={{ ...card, marginTop: 14, padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={eyebrow}>Pad total</span>
            <span style={{ fontFamily: MONO, fontSize: 28, fontWeight: 600 }}>{money(b.total)}</span>
          </div>
          {pending.length > 0
            ? <span style={pill('warn')}>{pending.length} pending</span>
            : settledAt ? <span style={pill('good')}>Settled</span> : null}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>Split between</span>
          {!settledAt && (
            <button type="button" aria-label="One fewer person" disabled={b.people <= b.minPeople} onClick={() => onPeople(b.people - 1)} style={stepBtn(b.people <= b.minPeople)}>
              <Sym name="remove" size={18} />
            </button>
          )}
          <span style={{ minWidth: 70, textAlign: 'center', fontSize: 14, fontWeight: 700 }}>
            <span style={{ fontFamily: MONO }}>{b.people}</span> {b.people === 1 ? 'person' : 'people'}
          </span>
          {!settledAt && (
            <button type="button" aria-label="One more person" disabled={b.people >= 50} onClick={() => onPeople(b.people + 1)} style={stepBtn(b.people >= 50)}>
              <Sym name="add" size={18} />
            </button>
          )}
        </div>
        <div style={{ borderRadius: 14, padding: '12px 14px', background: 'var(--good-soft)', color: 'var(--good-ink)', display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ ...eyebrow, color: 'inherit' }}>Equal share per person</span>
          <span style={{ fontFamily: MONO, fontSize: 18, fontWeight: 600, overflowWrap: 'anywhere' }}>{money(b.total)} ÷ {b.people} = {money(b.share)}</span>
        </div>
        {pending.length > 0 && !settledAt && (
          <span style={{ fontSize: 12.5, color: 'var(--t3)', lineHeight: 1.4 }}>Includes notes not logged yet: the sums only need the amount and who paid.</span>
        )}
      </div>

      {/* Who paid what and who owes */}
      <div style={heading}>Who paid what &amp; who owes</div>
      <div style={{ ...card, padding: '4px 14px' }}>
        {b.rows.map((row, i) => (
          <div key={row.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', alignItems: 'center', gap: 10, padding: '11px 0', borderTop: i ? '1px solid var(--line)' : 0 }}>
            <span style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
              <span style={{ fontSize: 14.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: row.unnamed ? 'var(--t2)' : 'var(--t1)' }}>{who(row)}</span>
              <span style={{ fontSize: 12.5, color: 'var(--t3)' }}>paid <span style={{ fontFamily: MONO }}>{money(row.paid)}</span></span>
            </span>
            <span style={{ fontSize: 13.5, fontWeight: 700, textAlign: 'right', color: Math.abs(row.net) < 0.01 ? 'var(--t3)' : row.net > 0 ? 'var(--good-ink)' : 'var(--warn-ink)' }}>
              {Math.abs(row.net) < 0.01 ? 'Square' : <>{row.net > 0 ? 'Gets' : 'Owes'} <span style={{ fontFamily: MONO }}>{money(Math.abs(row.net))}</span></>}
            </span>
          </div>
        ))}
      </div>

      {/* Who pays whom */}
      {b.payments.length > 0 && (
        <>
          <div style={heading}>Final payments</div>
          <div style={{ ...card, padding: '4px 14px' }}>
            {b.payments.map((p, i) => {
              const mine = p.from.me || p.to.me
              return (
                <div key={`${p.from.key}>${p.to.key}`} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '11px 0', borderTop: i ? '1px solid var(--line)' : 0, fontWeight: mine ? 700 : 500 }}>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {who(p.from)} <span style={{ color: 'var(--t3)', fontWeight: 400 }}>→</span> {who(p.to)}
                  </span>
                  {mine && settledAt && <span style={pill('good')}>Settled</span>}
                  <span style={{ fontFamily: MONO, fontSize: 14, color: 'var(--good-ink)', flex: 'none' }}>{money(p.amount)}</span>
                </div>
              )
            })}
          </div>
        </>
      )}

      {/* Your part */}
      <div style={{ ...card, marginTop: 14, padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {settledAt ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Sym name="handshake" size={22} style={{ color: 'var(--good-ink)' }} />
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                <span style={{ fontSize: 14.5, fontWeight: 700 }}>You settled on {format(new Date(settledAt), 'd MMM')}</span>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: s.settled ? 'var(--good-ink)' : 'var(--warn-ink)' }}>
                  {s.settled ? 'Your share is covered' : `${money(Math.abs(s.left))} ${s.left > 0 ? 'short of' : 'over'} your share`}
                </span>
              </div>
              <button type="button" onClick={onReopen} disabled={reopening}
                style={{ height: 34, padding: '0 12px', borderRadius: 999, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--t1)', fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5, flex: 'none', opacity: reopening ? 0.6 : 1 }}>
                <Sym name="undo" size={17} />Reopen
              </button>
            </div>
            {/* How the share was covered: what you paid on the pad plus the linked transactions */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 12, borderRadius: 14, background: 'var(--sunk)' }}>
              <Row label="Your share" value={s.share} />
              <Row label="You paid on the pad" value={s.paidOnPad} sign="−" />
              {s.cashIn > 0 && <Row label="Cash handed to you" value={s.cashIn} sign="+" />}
              {s.paidOut > 0 && <Row label="Paid to settle it" value={s.paidOut} sign="−" />}
              {s.received > 0 && <Row label="Paid back to you" value={s.received} sign="+" />}
              {linkedTxs.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 2 }}>
                  <span style={{ ...eyebrow, fontSize: 10.5 }}>Linked transaction{linkedTxs.length === 1 ? '' : 's'}</span>
                  {linkedTxs.map(t => {
                    const out = settleFlow(t) === 1
                    return (
                      <button key={t.id} type="button" onClick={() => onOpenTx(t)}
                        style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', borderRadius: 12, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--t1)', textAlign: 'left', cursor: 'pointer', width: '100%' }}>
                        <Sym name="link" size={18} style={{ color: 'var(--t3)' }} />
                        <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{txTitle(t)}</span>
                        <span style={{ fontSize: 12, color: 'var(--t3)', flex: 'none' }}>{format(parseISO(t.date), 'd MMM')}</span>
                        <span style={{ fontFamily: MONO, fontSize: 13.5, flex: 'none', color: out ? 'var(--t1)' : 'var(--good-ink)' }}>{out ? '−' : '+'}{money(t.amount)}</span>
                        <Sym name="chevron_right" size={18} style={{ color: 'var(--t3)' }} />
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
            {missingTxs > 0 && (
              <span style={{ fontSize: 12.5, color: 'var(--warn-ink)' }}>
                {missingTxs} linked transaction{missingTxs === 1 ? ' has' : 's have'} been deleted since. Reopen and settle again to relink.
              </span>
            )}
            {pending.length > 0 && (
              <span style={{ fontSize: 12.5, color: 'var(--warn-ink)' }}>
                {pending.length} note{pending.length === 1 ? ' was' : 's were'} added after settling. Reopen to settle again with {them(pending.length)} in.
              </span>
            )}
          </>
        ) : (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <Row label="Your share" value={r.share} />
              <Row label="You paid on the pad" value={r.paidOnPad} />
              {r.cashIn > 0 && <Row label="Cash handed to you" value={r.cashIn} />}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 700, color: r.settled ? 'var(--good-ink)' : r.left > 0 ? 'var(--warn-ink)' : 'var(--info-ink)' }}>
                <span>{r.settled ? 'Your share is covered' : r.left > 0 ? 'You pay' : 'You get back'}</span>
                {!r.settled && <span style={{ fontFamily: MONO }}>{money(Math.abs(r.left))}</span>}
              </div>
            </div>
            <button type="button" onClick={onSettle}
              style={{ height: 46, borderRadius: 12, border: 0, background: 'var(--t1)', color: 'var(--sheet)', fontWeight: 700, fontSize: 14.5, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <Sym name="handshake" size={20} />Settle up
            </button>
          </>
        )}
      </div>
    </div>
  )
}
