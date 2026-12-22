'use client'

import { useState, type CSSProperties, type ReactNode } from 'react'
import { format, parseISO } from 'date-fns'
import toast from 'react-hot-toast'
import ConfirmSheet from '@/components/ui/ConfirmSheet'
import TransactionDetailModal from '@/components/transactions/TransactionDetailModal'
import Link from 'next/link'
import { getCategoryDisplayName } from '@/lib/categoryIcons'
import {
  budgetOf, checkedLabel, deliveriesOf, findDate, orderedSteps, stepView, toggleStepIn, isGet, isOrdered, childrenOf, dayLabel, daysBetween, linkedSpent, unlinkedOrdered, expectedPrice, isClosed, isSingle, kindOf, leafMoney, leaningOption, linkedTxns, neededOf, nextStep, projectOf, stepCount, stepsOf, today,
  moneyOf, noteOf, ownFit, planCategoryFit, pocketTxns, revisitOf, stageOf, totalOf, underTarget,
  type AheadCtx, type Deliveries, type DeliveryDay, STAGE_LABEL,
} from '@/lib/ahead'
import type { AheadOption, Subtask, Task, Transaction } from '@/types'
import CaptureSheet from './CaptureSheet'
import { deleteItem, dropItem, newId, patchItem, setStage, toGoal } from './actions'
import {
  IconBtn, MONO, MoneyBar, StagePill, Sym, btn, card, eyebrow, linkBtn, money, short, subOf,
} from './parts'
import {
  AddToSheet, BookedSheet, BoughtSheet, BringBackSheet, DropSheet, EditSheet, MakePlanSheet, MenuSheet, OptionSheet, OrderPaySheet, PasteSheet, StageSheet, TxnPick, type MenuAction,
} from './sheets'
import Cat from '@/components/ui/Cat'

type Open =
  | { s: 'edit' } | { s: 'stage' } | { s: 'option'; option?: AheadOption } | { s: 'bought'; part?: boolean } | { s: 'booked' }
  | { s: 'notnow' } | { s: 'drop' } | { s: 'menu' } | { s: 'add'; pocket?: boolean } | { s: 'delete' } | { s: 'make' } | { s: 'addto' } | { s: 'closeall' } | { s: 'paste' } | { s: 'pay' } | null

export default function PlanDetail({ item, ctx, on, panel, onBack, onOpen }: {
  item: Task
  ctx: AheadCtx
  on: string
  panel?: boolean          // desktop: the detail panel beside the board
  onBack: () => void
  onOpen: (id: string) => void
}) {
  const [open, setOpen] = useState<Open>(null)
  const [tx, setTx] = useState<Transaction | null>(null)
  const kind = kindOf(item)
  const single = isSingle(item)
  const stage = stageOf(item)
  const closed = isClosed(item)
  const parent = item.parentId ? ctx.byId.get(item.parentId) : undefined
  const inTrip = !!parent && kindOf(parent) === 'trip'
  const close = () => setOpen(null)

  /** Too big to buy this month: save towards it in Goals instead */
  async function makeGoal() {
    const target = item.budget || expectedPrice(item) || item.estimate || 0
    if (!target) { toast('Set a budget or rough cost first, then make it a goal'); setOpen({ s: 'edit' }); return }
    await toGoal(item, target)
    toast(x => (
      <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        Added to Goals: save {money(target)}
        <Link href="/goals" onClick={() => toast.dismiss(x.id)} style={{ color: 'var(--brand-ink)', fontWeight: 700, textDecoration: 'none' }}>Open</Link>
      </span>
    ))
  }

  /** Older Save and Money in plans: one tap turns them into what they are now */
  async function convertLegacy() {
    if (kind === 'save') await patchItem(item, { kind: 'do' }, 'Now a Do: links the savings transfer when you start')
    else await patchItem(item, { kind: 'do', flow: 'in' }, 'Now a Do with money coming in')
    toast.success('Updated')
  }

  async function reopen() {
    // a group keeps its order payments; a single thing reopened wasn't bought after all
    await setStage(item, 'thinking', kind === 'group' || kind === 'trip' ? {} : { linkedTxnIds: undefined }, 'Reopened')
    toast.success('Back on your list')
  }

  const menu: MenuAction[] = [
    { icon: 'edit', label: 'Edit details', onClick: () => setOpen({ s: 'edit' }) },
    ...(!closed && kind !== 'thought' ? [{ icon: 'swap_horiz', label: 'Change stage', onClick: () => setOpen({ s: 'stage' }) }] : []),
    ...(!closed ? [{ icon: 'notifications', label: 'Bring it back…', onClick: () => setOpen({ s: 'notnow' }) }] : []),
    ...(!closed && (kind === 'group' || kind === 'trip') ? [{ icon: 'task_alt', label: kind === 'trip' ? 'Trip’s over, mark done' : 'All bought, mark done', onClick: () => openKids.length ? setOpen({ s: 'closeall' }) : setStage(item, 'done') }] : []),
    ...(!closed && (kind === 'buy' || kind === 'do') ? [{ icon: 'event_available', label: item.bookedAmount ? 'Edit booking' : 'Booked, pay later', onClick: () => setOpen({ s: 'booked' }) }] : []),
    ...(!closed && single && !item.pocket ? [{ icon: 'call_split', label: isGet(item) ? 'Got part of it' : 'Paid part of it', onClick: () => setOpen({ s: 'bought', part: true }) }] : []),
    ...(!closed && (kind === 'buy' || kind === 'do' || kind === 'save') && !isGet(item) ? [{ icon: 'savings', label: 'Make it a savings goal', onClick: makeGoal }] : []),
    ...(closed ? [{ icon: 'undo', label: 'Reopen', onClick: reopen }] : []),
    ...(!closed ? [{ icon: 'block', label: 'Drop…', onClick: () => setOpen({ s: 'drop' }) }] : []),
    { icon: 'delete', label: 'Delete', onClick: () => setOpen({ s: 'delete' }), danger: true },
  ]

  const kids = kind === 'group' || kind === 'trip' ? childrenOf(item.id, ctx.all) : []
  const openKids = kids.filter(k => !isClosed(k))

  /** Close a group or trip: what was paid or booked (and pocket money) is done, the rest is dropped */
  async function closeAll() {
    for (const k of openKids) {
      if (k.linkedTxnIds?.length || k.bookedAmount || k.pocket) await setStage(k, 'done', { bookedAmount: undefined, bookedPayOn: undefined }, `Done with ${item.title}`)
      else await dropItem(k, `Left when ${item.title} was closed`)
    }
    await setStage(item, 'done')
    toast.success(`${item.title} done`)
  }
  const steps = stepCount(item)

  async function doneNow() {
    await setStage(item, 'done')
    toast(x => (
      <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        Marked done
        <button type="button" onClick={() => { toast.dismiss(x.id); setStage(item, stageOf(item), {}, 'Reopened') }} style={{ border: 0, background: 'none', color: 'var(--brand-ink)', fontWeight: 700, cursor: 'pointer' }}>Undo</button>
      </span>
    ))
  }
  // A Do with no cost and nothing to compare is done with a tap; anything with money links the payment
  const finish = () => kind === 'do' && !item.estimate && !item.options?.length && !item.bookedAmount && !item.linkedTxnIds?.length && !item.repeats ? doneNow() : setOpen({ s: 'bought' })
  const pad = panel ? 0 : 2

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: panel ? 16 : 18, padding: `0 ${pad}px`, minWidth: 0 }}>
      {/* Top bar */}
      {panel ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <StagePill stage={stage} onClick={closed ? undefined : () => setOpen({ s: 'stage' })} />
          {parent && <button type="button" onClick={() => onOpen(parent.id)} style={{ ...linkBtn, color: 'var(--t3)', fontWeight: 600 }}>in {parent.title}</button>}
          <span style={{ flex: 1 }} />
          <button type="button" onClick={() => setOpen({ s: 'menu' })} aria-label="More" style={iconPlain}><Sym name="more_horiz" size={20} /></button>
          <button type="button" onClick={onBack} aria-label="Close" style={iconPlain}><Sym name="close" size={20} /></button>
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 8 }}>
          <IconBtn icon="arrow_back" label={parent ? `Back to ${parent.title}` : 'Back to Plans'} onClick={onBack} />
          <span style={{ fontSize: 12.5, color: 'var(--t3)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{parent?.title ?? 'Plans'}</span>
          <IconBtn icon="more_horiz" label="More" onClick={() => setOpen({ s: 'menu' })} />
        </div>
      )}

      {(kind === 'save' || kind === 'get') && !closed && (
        <div style={{ ...card, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--info-soft)', border: 0, color: 'var(--info-ink)', fontSize: 13 }}>
          <span>{kind === 'save'
            ? 'Save plans are now simpler: decide here as a Do (it links the savings transfer when you start, and a monthly SIP goes to Upcoming), or save towards it in Goals.'
            : 'Money in is now a Do with money coming in: same steps and expected amount, linked to the income when it arrives.'}</span>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
            <button type="button" onClick={convertLegacy} style={{ ...linkBtn, color: 'var(--info-ink)' }}>Make it a Do</button>
            {kind === 'save' && <button type="button" onClick={makeGoal} style={{ ...linkBtn, color: 'var(--info-ink)' }}>Make it a savings goal</button>}
          </div>
        </div>
      )}

      {kind === 'trip' ? <TripHead item={item} on={on} panel={panel} onStage={closed ? undefined : () => setOpen({ s: 'stage' })} />
        : <Head item={item} panel={panel} onStage={closed ? undefined : () => setOpen({ s: 'stage' })} onEdit={() => setOpen({ s: 'edit' })} count={kids.length} />}

      {single && (
        <BuyBody item={item} ctx={ctx} on={on} panel={panel} inTrip={inTrip} onEdit={() => setOpen({ s: 'edit' })}
          onOption={o => setOpen({ s: 'option', option: o })} onBooked={() => setOpen({ s: 'booked' })} onTx={setTx} onPart={() => setOpen({ s: 'bought', part: true })} />
      )}
      {kind === 'group' && <GroupBody item={item} kids={kids} ctx={ctx} on={on} onOpen={onOpen} onAdd={() => setOpen({ s: 'add' })} onEdit={() => setOpen({ s: 'edit' })}
        onPaste={() => setOpen({ s: 'paste' })} onPay={() => setOpen({ s: 'pay' })} />}
      {kind === 'buy' && (item.arrivesOn || (stage === 'done' && parent && kindOf(parent) === 'group' && item.completedAt && daysBetween(item.completedAt.slice(0, 10), on) <= 30)) && <ArrivalLine item={item} on={on} />}
      {kind === 'trip' && <TripBody item={item} kids={kids} ctx={ctx} onOpen={onOpen} onAdd={pocket => setOpen({ s: 'add', pocket })} onEdit={() => setOpen({ s: 'edit' })} />}
      {kind === 'thought' && !closed && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--t2)' }}>A loose thought, with no stage and no money yet.</p>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" onClick={() => setOpen({ s: 'addto' })} style={btn('light', { flex: 1 })}>Add to…</button>
            <button type="button" onClick={() => setOpen({ s: 'make' })} style={btn('dark', { flex: 1.4 })}>→ Make a plan</button>
          </div>
        </div>
      )}

      {kind === 'do' && !closed && steps.total > 0 && steps.done === steps.total && (
        <button type="button" onClick={finish} style={{ ...card, background: 'var(--good-soft)', border: 0, color: 'var(--good-ink)', padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 700, textAlign: 'left' }}>
          <Sym name="task_alt" size={20} /><span style={{ flex: 1 }}>All steps done. Mark it done?</span><Sym name="chevron_right" size={18} />
        </button>
      )}

      <Steps item={item} closed={closed} />

      <Notes item={item} />

      {!closed && revisitOf(item) && revisitOf(item)! <= on && (
        <div style={{ ...card, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--t1)' }}>
          <Sym name="notifications_active" size={19} style={{ color: 'var(--warn-ink)' }} />
          <span style={{ flex: 1 }}>{item.revisitPayday ? 'It’s payday. You asked to look at this again.' : `You asked to look at this again on ${dayLabel(revisitOf(item)!)}.`}</span>
          <button type="button" onClick={() => setOpen({ s: 'notnow' })} style={{ ...linkBtn, color: 'var(--t3)' }}>Later</button>
          <button type="button" onClick={() => patchItem(item, { revisitOn: undefined, revisitPayday: undefined }, 'Looked again')} style={linkBtn}>Seen it</button>
        </div>
      )}
      {!closed && revisitOf(item) && revisitOf(item)! > on && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--t2)' }}>
          <Sym name="notifications" size={17} style={{ color: 'var(--t3)' }} />
          <span style={{ flex: 1 }}>Back {item.revisitPayday ? `after payday · ${dayLabel(revisitOf(item)!)}` : `on ${dayLabel(revisitOf(item)!)}`}</span>
          <button type="button" onClick={() => setOpen({ s: 'notnow' })} style={linkBtn}>Change</button>
        </div>
      )}

      {single && (item.upcomingId || (item.repeats && !closed)) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--t2)' }}>
          <Sym name="autorenew" size={17} style={{ color: 'var(--t3)' }} />
          <span style={{ flex: 1 }}>
            {item.upcomingId ? 'Renews. The next one is in Upcoming.' : `Renews ${item.repeats === 'monthly' ? 'monthly' : item.repeats === 'quarterly' ? 'every 3 months' : 'yearly'}. When it’s done, the next one goes to Upcoming.`}
          </span>
          {item.upcomingId && <Link href="/upcoming" style={{ ...linkBtn, textDecoration: 'none' }}>Open</Link>}
        </div>
      )}

      <History item={item} />

      {/* Actions */}
      {single && !closed && !item.pocket && (
        <div style={{ display: 'flex', gap: 10, marginTop: panel ? 'auto' : 4 }}>
          {inTrip && kind === 'buy' ? (
            <>
              <button type="button" onClick={() => setOpen({ s: 'booked' })} style={btn('light', { flex: 1, height: panel ? 44 : 50 })}>{item.bookedAmount ? 'Edit booking' : 'Booked, pay later'}</button>
              <button type="button" onClick={() => setOpen({ s: 'bought' })} style={btn('dark', { flex: 1.4, height: panel ? 44 : 50 })}>Paid →</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setOpen({ s: 'notnow' })} style={btn('light', { flex: 1, height: panel ? 44 : 50 })}>Not now</button>
              <button type="button" onClick={finish} style={btn('dark', { flex: 1.6, height: panel ? 44 : 50, minWidth: 0 })} aria-label={isGet(item) ? 'Received, link the money' : undefined}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {kind === 'buy' ? `Bought ${leaningOption(item) ? leaningOption(item)!.name : 'it'}` : kind === 'save' ? `Started ${leaningOption(item) ? leaningOption(item)!.name : 'it'}` : isGet(item) ? 'Received' : 'Done'}
                </span> →
              </button>
            </>
          )}
        </div>
      )}
      {closed && (
        <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
          <button type="button" onClick={reopen} style={btn('light', { flex: 1 })}><Sym name="undo" size={18} />Reopen</button>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'center', gap: 24, marginTop: -2 }}>
        {!closed && <button type="button" onClick={() => setOpen({ s: 'drop' })} style={{ ...linkBtn, color: 'var(--t3)', display: 'flex', alignItems: 'center', gap: 4, padding: '6px 4px' }}><Sym name="block" size={16} />Drop</button>}
        <button type="button" onClick={() => setOpen({ s: 'delete' })} style={{ ...linkBtn, color: 'var(--bad-ink)', display: 'flex', alignItems: 'center', gap: 4, padding: '6px 4px' }}><Sym name="delete" size={16} />Delete</button>
      </div>

      {open?.s === 'menu' && <MenuSheet title={item.title} actions={menu} onClose={close} />}
      {open?.s === 'edit' && <EditSheet item={item} onClose={close} />}
      {open?.s === 'stage' && <StageSheet item={item} onClose={close} />}
      {open?.s === 'option' && <OptionSheet item={item} option={open.option} onClose={close} />}
      {open?.s === 'bought' && <BoughtSheet item={item} ctx={ctx} onClose={close} mode={open.part ? 'part' : 'done'} />}
      {open?.s === 'booked' && <BookedSheet item={item} onClose={close} />}
      {open?.s === 'notnow' && <BringBackSheet item={item} onClose={close} title={closed ? 'Bring it back' : 'Not now'} />}
      {open?.s === 'drop' && <DropSheet item={item} onClose={close} onDelete={() => setOpen({ s: 'delete' })} />}
      {open?.s === 'make' && <MakePlanSheet item={item} onClose={close} />}
      {open?.s === 'addto' && <AddToSheet item={item} ctx={ctx} onClose={close} />}
      {open?.s === 'add' && <CaptureSheet parentId={item.id} onClose={close} pocketDefault={open.pocket} />}
      {open?.s === 'paste' && <PasteSheet group={item} onClose={close} />}
      {open?.s === 'pay' && <OrderPaySheet group={item} ctx={ctx} onClose={close} />}
      <ConfirmSheet open={open?.s === 'closeall'} tone="positive" confirmLabel="Mark done" title={`Mark ${item.title} done?`}
        message={(() => {
          const unpaid = openKids.filter(k => k.bookedAmount)
          const paid = openKids.filter(k => !unpaid.includes(k) && (k.linkedTxnIds?.length || k.pocket))
          const rest = openKids.filter(k => !paid.includes(k) && !unpaid.includes(k))
          return [
            unpaid.length ? `${unpaid.map(k => `${k.title} (${money(k.bookedAmount!)} booked, payment not linked)`).join(', ')} will be marked done. If you’ve paid, link the payment first so it’s counted.` : '',
            paid.length ? `${paid.map(k => k.title).join(', ')} will be marked done.` : '',
            rest.length ? `${rest.map(k => k.title).join(', ')} ${rest.length === 1 ? 'is' : 'are'} still open and will be dropped.` : '',
          ].filter(Boolean).join(' ')
        })()}
        onConfirm={closeAll} onClose={close} />
      <ConfirmSheet open={open?.s === 'delete'} title={`Delete ${item.title}?`}
        message={kids.length ? `This deletes it and the ${kids.length} thing${kids.length === 1 ? '' : 's'} inside. Linked payments stay in Activity.` : 'This can’t be undone. Linked payments stay in Activity.'}
        onConfirm={async () => { await deleteItem(item, ctx.all); toast.success('Deleted'); onBack() }} onClose={close} />
      {tx && <TransactionDetailModal tx={tx} onClose={() => setTx(null)} />}
    </div>
  )
}

const iconPlain: CSSProperties = { width: 34, height: 34, borderRadius: 10, border: 0, background: 'transparent', color: 'var(--t3)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }

// ── Heads ────────────────────────────────────────────────────────────────────

function Head({ item, panel, onStage, onEdit, count }: { item: Task; panel?: boolean; onStage?: () => void; onEdit: () => void; count: number }) {
  const kind = kindOf(item)
  const stage = stageOf(item)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {kind === 'group' ? (
        <span style={{ fontSize: 12.5, color: 'var(--t3)', fontWeight: 600 }}>{count} thing{count === 1 ? '' : 's'} · started {format(parseISO(item.createdAt), 'MMM')}</span>
      ) : !panel && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <StagePill stage={stage} onClick={onStage} />
          {item.stageAt && <span style={{ fontSize: 12, color: 'var(--t3)' }}>since {dayLabel(item.stageAt)}</span>}
        </div>
      )}
      <h1 style={{ margin: 0, fontSize: panel ? 22 : 28, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.1, overflowWrap: 'anywhere' }}>{item.title}</h1>
      {kind === 'group' && !panel && (
        <div><StagePill stage={stage} onClick={onStage} /></div>
      )}
      <NeededLine item={item} onEdit={onEdit} />
      {(kind === 'save' || kind === 'do' || kind === 'get') && item.estimate && !item.options?.length ? (
        <div style={{ fontSize: 12.5, color: 'var(--t2)' }}>
          <button type="button" onClick={onEdit} style={metaBtn}>{kind === 'save' ? 'Amount' : isGet(item) ? 'Expecting' : 'Cost'} <span style={{ fontFamily: MONO, color: 'var(--t1)' }}>~{money(item.estimate)}</span></button>
        </div>
      ) : null}
      {kind === 'buy' && (
        <div style={{ display: 'flex', gap: 16, fontSize: 12.5, color: 'var(--t2)', flexWrap: 'wrap', alignItems: 'center' }}>
          {item.budget ? <button type="button" onClick={onEdit} style={metaBtn}>Budget <span style={{ fontFamily: MONO, color: 'var(--t1)' }}>{money(item.budget)}</span></button> : null}
          {item.target ? <button type="button" onClick={onEdit} style={metaBtn}>Target <span style={{ fontFamily: MONO, color: 'var(--t1)' }}>{money(item.target)}</span></button> : null}
          {!item.options?.length && item.estimate ? <button type="button" onClick={onEdit} style={metaBtn}>Rough cost <span style={{ fontFamily: MONO, color: 'var(--t1)' }}>~{money(item.estimate)}</span></button> : null}
          {!item.budget && !item.target && !isClosed(item) && <button type="button" onClick={onEdit} style={linkBtn}>+ Budget or target price</button>}
        </div>
      )}
    </div>
  )
}

const metaBtn: CSSProperties = { background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'var(--t2)', fontSize: 12.5, fontFamily: 'inherit', display: 'inline-flex', gap: 5 }

function TripHead({ item, on, panel, onStage }: { item: Task; on: string; panel?: boolean; onStage?: () => void }) {
  const start = item.startDate
  const days = start ? daysBetween(on, start) : null
  const len = start ? daysBetween(start, item.endDate ?? start) + 1 : 0
  const dayN = start ? daysBetween(start, on) + 1 : 0
  const big = days == null ? null : days > 0 ? { n: String(days), l: days === 1 ? 'day to go' : 'days to go' }
    : dayN <= len ? { n: `${dayN}/${len}`, l: 'day of trip' } : null
  const dates = start ? `${format(parseISO(start), 'EEE d')}${item.endDate && item.endDate !== start ? ` – ${format(parseISO(item.endDate), 'EEE d MMM')}` : ` ${format(parseISO(start), 'MMM')}`}` : 'No dates yet'
  return (
    <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {!panel && <div><StagePill stage={stageOf(item)} onClick={onStage} /></div>}
        <h1 style={{ margin: 0, fontSize: panel ? 22 : 28, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.1, overflowWrap: 'anywhere' }}>{item.title}</h1>
        <span style={{ fontSize: 12.5, color: 'var(--t2)' }}>{dates}{item.people ? ` · ${item.people} ${item.people === 1 ? 'person' : 'people'}` : ''}</span>
      </div>
      {big && (
        <div style={{ ...card, padding: '10px 14px', textAlign: 'center', flex: 'none' }}>
          <div style={{ fontFamily: MONO, fontSize: 26, fontWeight: 600, lineHeight: 1 }}>{big.n}</div>
          <div style={{ fontSize: 11, color: 'var(--t3)', marginTop: 4 }}>{big.l}</div>
        </div>
      )}
    </div>
  )
}

// ── Buy ──────────────────────────────────────────────────────────────────────

function BuyBody({ item, ctx, on, panel, inTrip, onEdit, onOption, onBooked, onTx, onPart }: {
  item: Task; ctx: AheadCtx; on: string; panel?: boolean; inTrip: boolean; onEdit: () => void; onPart: () => void
  onOption: (o?: AheadOption) => void; onBooked: () => void; onTx: (t: Transaction) => void
}) {
  const closed = isClosed(item)
  const opts = [...(item.options ?? [])]
  const lean = leaningOption(item)
  const over = (o: AheadOption) => !!item.budget && o.price > item.budget
  opts.sort((a, b) => (a.id === item.leaningId ? -1 : b.id === item.leaningId ? 1 : 0) || Number(over(a)) - Number(over(b)) || a.price - b.price)
  const price = expectedPrice(item)
  const links = linkedTxns(item, ctx)
  const pocket = item.pocket && item.parentId ? pocketTxns(ctx.byId.get(item.parentId)!, ctx) : []

  return (
    <>
      {item.bookedAmount && !item.linkedTxnIds?.length ? (
        <button type="button" onClick={onBooked} style={{ ...card, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', textAlign: 'left', background: 'var(--info-soft)', border: 0, color: 'var(--info-ink)', fontFamily: 'inherit' }}>
          <Sym name="event_available" size={20} />
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: 14, fontWeight: 700 }}>Booked · {money(item.bookedAmount)} to pay</span>
            <span style={{ fontSize: 12 }}>{[item.bookedPayOn ? `Pay on ${dayLabel(item.bookedPayOn)}` : 'Pay later', item.bookedRef].filter(Boolean).join(' · ')}</span>
          </span>
          <Sym name="edit" size={18} />
        </button>
      ) : null}

      {item.pocket && (
        <div style={{ ...card, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={eyebrow}>Tagged spends</span>
          {pocket.length === 0 ? <span style={{ fontSize: 13, color: 'var(--t3)' }}>Nothing yet. Spends tagged during the trip land here.</span>
            : pocket.slice(0, 8).map(x => <button key={x.id} type="button" onClick={() => onTx(x)} style={{ all: 'unset', cursor: 'pointer' }}><TxnPick tx={x} /></button>)}
        </div>
      )}

      {!item.pocket && (opts.length > 0 || (!closed && kindOf(item) !== 'do')) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {opts.map(o => <OptionCard key={o.id} item={item} o={o} lean={o.id === item.leaningId} over={over(o)} on={on} compact={panel} onClick={() => onOption(o)} />)}
          {!closed && (
            <button type="button" onClick={() => onOption()} style={{ background: 'none', border: 0, padding: '4px 2px', textAlign: 'left', cursor: 'pointer', fontSize: 13, fontWeight: 600, color: 'var(--t3)', fontFamily: 'inherit' }}>
              + Add option{opts.length === 0 ? ' to compare (paste a link)' : ' (paste a link)'}
            </button>
          )}
        </div>
      )}

      {!closed && !item.pocket && !isGet(item) && <BudgetFit item={item} ctx={ctx} price={price} lean={lean?.name} onEdit={onEdit} />}
      {!closed && !item.pocket && (
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <button type="button" onClick={onPart} style={{ ...linkBtn, color: 'var(--t2)', fontSize: 13 }}>+ {isGet(item) ? 'Got part of it' : 'Paid part of it'}</button>
          {!inTrip && (kindOf(item) === 'buy' || kindOf(item) === 'do') && !item.bookedAmount && <button type="button" onClick={onBooked} style={{ ...linkBtn, color: 'var(--t2)', fontSize: 13 }}>+ Booked, pay later</button>}
        </div>
      )}
      {!closed && kindOf(item) === 'save' && (
        <div style={{ fontSize: 12, color: 'var(--t3)', display: 'flex', gap: 8, lineHeight: 1.45 }}>
          <Sym name="savings" size={17} />
          <span>Savings stay apart from spending. When you start, link the savings transfer. For a monthly SIP, add it to Upcoming too so each month is planned.</span>
        </div>
      )}

      {links.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={eyebrow}>{isGet(item) ? 'Received' : kindOf(item) === 'save' ? 'Put in' : 'Paid'}{closed ? '' : ' so far'} · linked from Activity</span>
          {!closed && (() => {
            const m = leafMoney(item, ctx)
            const rest = m.booked + m.estimate
            const get = isGet(item)
            return (
              <span style={{ fontSize: 13.5, fontWeight: 700 }}>
                {money(m.spent)} {get ? 'received' : 'paid'}
                {rest > 0 && <span style={{ color: m.booked ? 'var(--info-ink)' : 'var(--t3)', fontWeight: 600 }}> · {m.booked ? '' : '~'}{money(rest)} {get ? 'still to come' : m.booked ? `still due${item.bookedPayOn ? ` ${dayLabel(item.bookedPayOn)}` : ''}` : 'to go'}</span>}
              </span>
            )
          })()}
          {links.map(x => <button key={x.id} type="button" onClick={() => onTx(x)} style={{ all: 'unset', cursor: 'pointer', display: 'block' }}><TxnPick tx={x} /></button>)}
          {item.budget && closed ? (() => {
            const paid = links.reduce((s, x) => s + x.amount, 0)
            const d = item.budget - paid
            return Math.abs(d) >= 1 ? <span style={{ fontSize: 12.5, fontWeight: 700, color: d > 0 ? 'var(--good-ink)' : 'var(--bad-ink)' }}>{money(Math.abs(d))} {d > 0 ? 'under' : 'over'} your {money(item.budget)} budget</span> : null
          })() : null}
        </div>
      )}
      {stageOf(item) === 'dropped' && item.droppedReason && (
        <div style={{ fontSize: 13.5, color: 'var(--t2)' }}>Dropped · “{item.droppedReason}”</div>
      )}
    </>
  )
}

function OptionCard({ item, o, lean, over, on, compact, onClick }: { item: Task; o: AheadOption; lean: boolean; over: boolean; on: string; compact?: boolean; onClick: () => void }) {
  const under = underTarget(item, o)
  const tag = (txt: string) => <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: 'var(--good-soft)', color: 'var(--good-ink)' }}>{txt}</span>
  const initial = (o.store || o.name).trim().charAt(0).toUpperCase()
  return (
    <div role="button" tabIndex={0} onClick={onClick} onKeyDown={e => { if (e.key === 'Enter') onClick() }}
      style={{ ...card, border: lean ? 0 : card.border, boxShadow: lean ? '0 0 0 2px var(--brand)' : 'none', padding: compact ? 12 : 14, display: 'flex', flexDirection: 'column', gap: 10, cursor: 'pointer', opacity: over ? 0.7 : 1 }}>
      <div style={{ display: 'flex', gap: 12 }}>
        {!compact && (
          <span style={{ width: 52, height: 52, borderRadius: 12, background: 'var(--sunk)', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 800, color: 'var(--t3)' }}>{initial}</span>
        )}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 14.5, fontWeight: 700, minWidth: 0, overflowWrap: 'anywhere' }}>{lean && compact ? '★ ' : ''}{o.name}</span>
            <span style={{ fontFamily: MONO, fontSize: 14.5, fontWeight: 600, color: over ? 'var(--bad-ink)' : 'var(--t1)', flex: 'none' }}>{o.price ? money(o.price) : '—'}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, color: over ? 'var(--bad-ink)' : 'var(--t3)', fontWeight: over ? 600 : 400 }}>
            <span>{over ? `${money(o.price - item.budget!)} over budget` : [o.store, checkedLabel(o.checkedAt, on)].filter(Boolean).join(' · ')}</span>
            {o.prevPrice && o.prevPrice !== o.price && !over ? <span style={{ textDecoration: 'line-through', fontFamily: MONO }}>{money(o.prevPrice).replace('₹', '')}</span> : null}
          </div>
          {o.note && <div style={{ fontSize: 12.5, color: 'var(--t2)', marginTop: 2 }}>{o.note}</div>}
          {(lean && !compact) || under ? <div style={{ marginTop: 4, display: 'flex', gap: 6, flexWrap: 'wrap' }}>{lean && !compact && tag('★ Leaning')}{under && tag('Under target')}</div> : null}
        </div>
      </div>
      {(o.pros?.length || o.cons?.length) ? (
        <div style={{ fontSize: 12.5, color: 'var(--t2)', display: 'grid', gridTemplateColumns: compact ? '1fr' : '1fr 1fr', gap: '4px 12px' }}>
          {(o.pros ?? []).map(p => <span key={`p${p}`}>+ {p}</span>)}
          {(o.cons ?? []).map(c => <span key={`c${c}`}>− {c}</span>)}
        </div>
      ) : null}
      {o.url && (
        <a href={/^https?:\/\//.test(o.url) ? o.url : `https://${o.url}`} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}
          style={{ fontSize: 12, color: 'var(--t3)', display: 'flex', alignItems: 'center', gap: 4, textDecoration: 'none', overflow: 'hidden' }}>
          <Sym name="link" size={15} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.url.replace(/^https?:\/\/(www\.)?/, '')}</span>
        </a>
      )}
    </div>
  )
}

/** How a plan sits against budgets you've set: its own budget, and this month's Planning budget
 *  for its category. No guess at free cash: Planning has already given every rupee a job. */
function BudgetFit({ item, ctx, price, lean, onEdit }: { item: Task; ctx: AheadCtx; price: number; lean?: string; onEdit: () => void }) {
  const own = ownFit(item, ctx)
  const cat = planCategoryFit(item, ctx)
  const save = kindOf(item) === 'save'
  const label = cat ? (save ? cat.name : getCategoryDisplayName(cat.name)) : ''
  const need = cat?.amount ?? 0
  const verdict = (ok: boolean, text: string) => <span style={{ fontWeight: 700, color: ok ? 'var(--good-ink)' : 'var(--bad-ink)' }}>{text}</span>
  if (!own && !cat && kindOf(item) === 'do' && !price) return null
  return (
    <div style={{ ...card, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
      {own && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ color: 'var(--t2)' }}>{lean ? `${lean} against your budget` : 'Against your budget'}</span>
            <span style={{ fontFamily: MONO }}>~{money(own.total)} <span style={{ color: 'var(--t3)' }}>of {money(own.budget)}</span></span>
          </div>
          {Math.abs(own.diff) >= 1 && verdict(own.diff > 0, own.diff > 0 ? `${money(own.diff)} under` : `${money(-own.diff)} over`)}
        </div>
      )}
      {cat ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, borderTop: own ? '1px solid var(--line)' : 0, paddingTop: own ? 10 : 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
            <span style={{ color: 'var(--t2)' }}>{label} on Planning, this month</span>
            <button type="button" onClick={onEdit} style={{ ...linkBtn, color: 'var(--t3)', fontWeight: 600 }}>Change</button>
          </div>
          {cat.planned ? (
            <>
              <span style={{ fontSize: 12.5, color: 'var(--t3)' }}>
                {money(cat.planned)} {save ? 'to save' : 'planned'} · {money(cat.actual)} {save ? 'saved' : 'spent'} · {money(Math.max(0, cat.left))} left
              </span>
              {need > 0 && verdict(cat.after >= 0, cat.after >= 0
                ? `This plan (~${money(need)}) fits, ${money(cat.after)} to spare`
                : `This plan (~${money(need)}) would go ${money(-cat.after)} over`)}
            </>
          ) : (
            <span style={{ fontSize: 12.5, color: 'var(--t3)' }}>No {label} budget this month. <Link href="/planning" style={{ color: 'var(--brand-ink)', fontWeight: 700, textDecoration: 'none' }}>Set one on Planning</Link></span>
          )}
        </div>
      ) : (
        <button type="button" onClick={onEdit} style={{ ...linkBtn, color: 'var(--t2)', alignSelf: 'flex-start', borderTop: own ? '1px solid var(--line)' : 0, paddingTop: own ? 10 : 0, width: '100%', textAlign: 'left' }}>
          + Check against a Planning budget
        </button>
      )}
    </div>
  )
}

// ── Group ────────────────────────────────────────────────────────────────────

function GroupBody({ item, kids, ctx, on, onOpen, onAdd, onEdit, onPaste, onPay }: {
  item: Task; kids: Task[]; ctx: AheadCtx; on: string; onOpen: (id: string) => void; onAdd: () => void; onEdit: () => void; onPaste: () => void; onPay: () => void
}) {
  const m = moneyOf(item, ctx)
  const deliveries = deliveriesOf(item, ctx, on)
  const ordered = unlinkedOrdered(item, ctx)
  const orderPaid = linkedSpent(item, ctx)
  const orderPays = item.linkedTxnIds?.length ?? 0
  const toBuy = m.booked + m.estimate
  const budget = budgetOf(item, ctx)
  const project = projectOf(item, ctx)
  const headroom = budget ? budget - totalOf(m) : null
  const order = (t: Task) => ({ doing: 0, thinking: 1, done: 2, dropped: 3 })[stageOf(t)]
  // what's on its way is listed by delivery day instead
  const sorted = kids.filter(k => !isOrdered(k)).sort((a, b) => order(a) - order(b))
  return (
    <>
      <div style={{ ...card, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <button type="button" onClick={onEdit} style={{ all: 'unset', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span style={{ fontSize: 12.5, color: 'var(--t3)', fontWeight: 600 }}>Budget</span>
          {budget ? <span style={{ fontFamily: MONO, fontSize: 20, fontWeight: 600 }}>{money(budget)}</span> : <span style={linkBtn}>+ Set a budget</span>}
        </button>
        <MoneyBar m={m} budget={budget} />
        <div style={{ display: 'grid', gridTemplateColumns: headroom != null ? '1fr 1fr 1fr' : '1fr 1fr', gap: 8 }}>
          <Fig v={money(m.spent)} l="spent" />
          <Fig v={`${m.estimate ? '~' : ''}${money(toBuy)}`} l="still to buy" muted />
          {headroom != null && <Fig v={money(Math.abs(headroom))} l={headroom >= 0 ? 'headroom' : 'over budget'} tone={headroom >= 0 ? 'good' : 'bad'} />}
        </div>
        {project && (
          <span style={{ fontSize: 12, color: 'var(--t3)', display: 'flex', gap: 6, alignItems: 'center', borderTop: '1px solid var(--line)', paddingTop: 10 }}>
            <Sym name="construction" size={16} />
            Spent includes the {project.name} project’s payments{item.budget ? '' : ', and its budget'}. Each payment counts once.
          </span>
        )}
        {(ordered > 0 || orderPays > 0) && (
          <button type="button" onClick={onPay} style={{ all: 'unset', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, borderTop: '1px solid var(--line)', paddingTop: 10, fontSize: 12.5, color: 'var(--t2)' }}>
            <Sym name="receipt_long" size={17} style={{ color: orderPays ? 'var(--t3)' : 'var(--warn-ink)' }} />
            <span style={{ flex: 1 }}>
              {orderPays
                ? <>Order payments <span style={{ fontFamily: MONO, color: 'var(--t1)' }}>{money(orderPaid)}</span> in {orderPays} linked</>
                : <>Bought <span style={{ fontFamily: MONO, color: 'var(--t1)' }}>{money(ordered)}</span>, payments not linked yet</>}
            </span>
            <span style={linkBtn}>{orderPays ? 'Edit' : 'Link payments'}</span>
          </button>
        )}
      </div>
      {deliveries && <DeliveriesCard d={deliveries} on={on} onOpen={onOpen} />}
      {(sorted.length > 0 || !deliveries) && <div style={{ ...card, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {sorted.length === 0 && <div style={{ padding: '14px 16px', fontSize: 13, color: 'var(--t3)' }}>Nothing in here yet.</div>}
        {sorted.map((k, i) => {
          const km = leafMoney(k, ctx)
          const s = stageOf(k)
          const amt = s === 'dropped' ? null : km.spent + km.booked > 0 ? short(km.spent + km.booked) : km.estimate ? `~${short(km.estimate)}` : null
          return (
            <button key={k.id} type="button" onClick={() => onOpen(k.id)}
              style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', border: 0, borderTop: i ? '1px solid var(--line)' : 0, background: 'transparent', cursor: 'pointer', textAlign: 'left', color: 'var(--t1)', fontFamily: 'inherit', opacity: s === 'dropped' ? 0.6 : 1 }}>
              <StageDot item={k} />
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: 14, fontWeight: 700, textDecoration: s === 'dropped' ? 'line-through' : 'none' }}>{k.title}</span>
                <span style={{ fontSize: 12, color: 'var(--t3)' }}>{s === 'done' || s === 'dropped' ? subOf(k, ctx, on) : `${STAGE_LABEL[s]}${k.options?.length ? ` · ${k.options.length} options` : noteOf(k) ? ` · ${noteOf(k)}` : ''}`}</span>
              </span>
              {amt && <span style={{ fontFamily: MONO, fontSize: 13, color: km.estimate && !km.spent ? 'var(--t3)' : 'var(--t1)' }}>{amt}</span>}
              {s !== 'done' && s !== 'dropped' && <Sym name="chevron_right" size={18} style={{ color: 'var(--t4)' }} />}
            </button>
          )
        })}
      </div>}
      {!isClosed(item) && (
        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
          <button type="button" onClick={onAdd} style={{ ...linkBtn, color: 'var(--t2)', fontSize: 13.5 }}>+ Add item</button>
          <button type="button" onClick={onPaste} style={{ ...linkBtn, color: 'var(--t2)', fontSize: 13.5 }}>Paste a list</button>
        </div>
      )}
    </>
  )
}

// ── Deliveries ───────────────────────────────────────────────────────────────

const dayName = (d: string, on: string) => {
  const n = daysBetween(on, d)
  const date = format(parseISO(d), 'd MMM')
  return n === 0 ? `Today · ${date}` : n === 1 ? `Tomorrow · ${date}` : n === -1 ? `Yesterday · ${date}` : format(parseISO(d), 'EEE d MMM')
}

/** A group's orders by delivery day: what's come, what's still to come and when */
function DeliveriesCard({ d, on, onOpen }: { d: Deliveries; on: string; onOpen: (id: string) => void }) {
  const [showArrived, setShowArrived] = useState(false)
  // days where everything has come fold away at the bottom
  const open = d.days.filter(x => x.left > 0)
  const arrivedDays = d.days.filter(x => x.left === 0)
  const arrivedItems = arrivedDays.reduce((s, x) => s + x.items.length, 0)
  const toggle = (t: Task) => t.arrivedOn
    ? patchItem(t, { arrivedOn: undefined }, 'Not arrived yet')
    : patchItem(t, { arrivedOn: on }, 'Arrived')
  const dayBlock = (x: DeliveryDay) => (
    <div key={x.date} style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '12px 14px 6px', borderTop: '1px solid var(--line)' }}>
        <span style={{ fontSize: 13, fontWeight: 800, color: x.left && x.date < on ? 'var(--warn-ink)' : 'var(--t1)' }}>{dayName(x.date, on)}</span>
        {d.busiest?.date === x.date && <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.04em', textTransform: 'uppercase', color: 'var(--brand-ink)', background: 'var(--brand-soft, var(--sunk))', padding: '2px 7px', borderRadius: 999 }}>Busiest</span>}
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: 'var(--t3)' }}>{x.items.length} item{x.items.length === 1 ? '' : 's'} · <span style={{ fontFamily: MONO }}>{short(x.total)}</span></span>
      </div>
      {x.items.map(t => (
        <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '0 14px 0 6px' }}>
          <button type="button" onClick={() => toggle(t)} aria-label={t.arrivedOn ? `${t.title} arrived. Undo` : `Mark ${t.title} arrived`} aria-pressed={!!t.arrivedOn}
            style={{ width: 40, height: 40, border: 0, background: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flex: 'none', color: t.arrivedOn ? 'var(--good-ink)' : 'var(--line2)' }}>
            <Sym name={t.arrivedOn ? 'check_circle' : 'radio_button_unchecked'} fill={!!t.arrivedOn} size={22} />
          </button>
          <button type="button" onClick={() => onOpen(t.id)} style={{ all: 'unset', cursor: 'pointer', flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0' }}>
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: 13.5, fontWeight: 600, color: t.arrivedOn ? 'var(--t3)' : 'var(--t1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</span>
              {t.arrivedOn ? <span style={{ fontSize: 11.5, color: 'var(--good-ink)' }}>Arrived{t.arrivedOn !== x.date ? ` ${dayLabel(t.arrivedOn)}` : ''}</span>
                : x.date < on ? <span style={{ fontSize: 11.5, color: 'var(--warn-ink)' }}>Late, was due {dayLabel(x.date)}</span> : null}
            </span>
            <span style={{ fontFamily: MONO, fontSize: 13, color: t.arrivedOn ? 'var(--t3)' : 'var(--t1)' }}>{short(expectedPrice(t))}</span>
          </button>
        </div>
      ))}
    </div>
  )
  return (
    <div style={{ ...card, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div style={{ padding: '14px 14px 12px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Sym name="local_shipping" size={19} style={{ color: 'var(--t3)' }} />
          <span style={{ ...eyebrow, flex: 1 }}>Deliveries</span>
          <span style={{ fontSize: 12, color: 'var(--t3)' }}>{d.items.length} items · <span style={{ fontFamily: MONO }}>{money(d.total)}</span></span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
          <Fig v={String(d.items.length)} l="ordered" />
          <Fig v={String(d.arrived)} l="arrived" tone={d.arrived ? 'good' : undefined} muted={!d.arrived} />
          <Fig v={String(d.toCome)} l={d.late ? `to come · ${d.late} late` : 'to come'} tone={d.late ? 'bad' : undefined} />
        </div>
        {(d.next || d.busiest) && (
          <span style={{ fontSize: 12.5, color: 'var(--t2)' }}>
            {d.next && <>Next: {d.next.left} {d.next.date < on ? 'late' : d.next.date === on ? 'today' : `on ${dayLabel(d.next.date)}`}</>}
            {d.next && d.busiest && d.busiest.date !== d.next.date && ' · '}
            {d.busiest && d.busiest.date !== d.next?.date && <>Busiest: {format(parseISO(d.busiest.date), 'EEE d MMM')}, {d.busiest.left} items</>}
            {d.busiest && d.busiest.date === d.next?.date && ' · the busiest day'}
          </span>
        )}
        {d.toCome === 0 && <span style={{ fontSize: 12.5, color: 'var(--good-ink)', fontWeight: 700 }}>Everything has arrived.</span>}
      </div>
      {open.map(dayBlock)}
      {arrivedDays.length > 0 && (
        <>
          <button type="button" onClick={() => setShowArrived(v => !v)} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px', border: 0, borderTop: '1px solid var(--line)', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, color: 'var(--t3)', textAlign: 'left' }}>
            <Sym name="task_alt" size={17} />
            <span style={{ flex: 1 }}>{open.length ? `Arrived · ${arrivedItems} item${arrivedItems === 1 ? '' : 's'}` : `All ${arrivedItems} items`}</span>
            <Sym name={showArrived ? 'expand_less' : 'expand_more'} size={18} />
          </button>
          {showArrived && arrivedDays.map(dayBlock)}
        </>
      )}
    </div>
  )
}

/** On a bought item: when it's due to arrive, and the tick when it has */
function ArrivalLine({ item, on }: { item: Task; on: string }) {
  const set = (d: string) => { if (d) patchItem(item, { arrivesOn: d }, `Arriving ${dayLabel(d)}`) }
  if (!item.arrivesOn) return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--t2)', cursor: 'pointer', position: 'relative' }}>
      <Sym name="local_shipping" size={17} style={{ color: 'var(--t3)' }} />
      <span style={linkBtn}>+ Track delivery</span>
      <input type="date" min={on} onChange={e => set(e.target.value)} aria-label="Delivery date"
        style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', fontSize: 16 }} />
    </label>
  )
  const late = !item.arrivedOn && item.arrivesOn < on
  return (
    <div style={{ ...card, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10, background: item.arrivedOn ? 'var(--good-soft)' : late ? 'var(--warn-soft)' : 'var(--card)', border: item.arrivedOn || late ? 0 : card.border }}>
      <Sym name={item.arrivedOn ? 'check_circle' : 'local_shipping'} fill={!!item.arrivedOn} size={20} style={{ color: item.arrivedOn ? 'var(--good-ink)' : late ? 'var(--warn-ink)' : 'var(--t3)' }} />
      <span style={{ flex: 1, display: 'flex', flexDirection: 'column', fontSize: 13.5, fontWeight: 700, color: item.arrivedOn ? 'var(--good-ink)' : late ? 'var(--warn-ink)' : 'var(--t1)' }}>
        {item.arrivedOn ? `Arrived ${item.arrivedOn === on ? 'today' : dayLabel(item.arrivedOn)}` : late ? `Late, was due ${dayLabel(item.arrivesOn)}` : `Arriving ${item.arrivesOn === on ? 'today' : format(parseISO(item.arrivesOn), 'EEE d MMM')}`}
        {!item.arrivedOn && (
          <label style={{ position: 'relative', fontSize: 12, fontWeight: 600, color: 'var(--t3)', cursor: 'pointer', width: 'fit-content' }}>
            Change date
            <input type="date" value={item.arrivesOn} onChange={e => set(e.target.value)} aria-label="Delivery date"
              style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', fontSize: 16 }} />
          </label>
        )}
      </span>
      <button type="button" onClick={() => patchItem(item, { arrivedOn: item.arrivedOn ? undefined : on }, item.arrivedOn ? 'Not arrived yet' : 'Arrived')}
        style={btn(item.arrivedOn ? 'ghost' : 'dark', { height: 38, padding: '0 14px', fontSize: 13 })}>
        {item.arrivedOn ? 'Undo' : 'Arrived'}
      </button>
    </div>
  )
}

function Fig({ v, l, muted, tone }: { v: string; l: string; muted?: boolean; tone?: 'good' | 'bad' }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
      <span style={{ fontFamily: MONO, fontSize: 15, fontWeight: 600, color: tone ? `var(--${tone}-ink)` : muted ? 'var(--t2)' : 'var(--t1)', whiteSpace: 'nowrap' }}>{v}</span>
      <span style={{ fontSize: 11.5, color: 'var(--t3)' }}>{l}</span>
    </div>
  )
}

function StageDot({ item }: { item: Task }) {
  const s = stageOf(item)
  if (s === 'done') return <Sym name="check_circle" fill size={20} style={{ color: 'var(--good-ink)', flex: 'none' }} />
  const st: Record<string, CSSProperties> = {
    thinking: { border: '2px solid var(--line2)' },
    doing: { border: '2px solid var(--info-ink)', background: 'linear-gradient(90deg, var(--info-ink) 50%, transparent 50%)' },
    dropped: { border: '2px dashed var(--line2)' },
  }
  return <span style={{ width: 14, height: 14, margin: 3, borderRadius: 99, boxSizing: 'border-box', flex: 'none', ...st[s] }} />
}

// ── Trip ─────────────────────────────────────────────────────────────────────

function TripBody({ item, kids, ctx, onOpen, onAdd, onEdit }: { item: Task; kids: Task[]; ctx: AheadCtx; onOpen: (id: string) => void; onAdd: (pocket?: boolean) => void; onEdit: () => void }) {
  const m = moneyOf(item, ctx)
  const total = totalOf(m)
  const when = (k: Task) => linkedTxns(k, ctx)[0]?.date ?? k.bookedPayOn ?? k.createdAt.slice(0, 10)
  const live = kids.filter(k => stageOf(k) !== 'dropped')
  const ordered = [...live.filter(k => !k.pocket).sort((a, b) => when(a).localeCompare(when(b))), ...live.filter(k => k.pocket)]
  const hasPocket = live.some(k => k.pocket)
  return (
    <>
      <div style={{ ...card, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span style={{ fontSize: 12.5, color: 'var(--t3)', fontWeight: 600 }}>Trip total</span>
          <span style={{ fontFamily: MONO, fontSize: 20, fontWeight: 600 }}>{m.estimate ? '~' : ''}{money(total)}</span>
        </div>
        <MoneyBar m={m} />
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--t3)' }}>
          <span>■ Paid {short(m.spent)}</span>
          <span style={{ color: 'var(--info-ink)' }}>■ Pay later {short(m.booked)}</span>
          <span>▨ Est. {short(m.estimate)}</span>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <span style={{ ...eyebrow, marginBottom: 10 }}>Bookings</span>
        {ordered.length === 0 && <span style={{ fontSize: 13, color: 'var(--t3)', marginBottom: 8 }}>Add flights, stay and the rest. They line up by date.</span>}
        <div style={{ display: 'grid', gridTemplateColumns: '20px 1fr auto', columnGap: 12 }}>
          {ordered.map((k, i) => {
            const km = leafMoney(k, ctx)
            const paid = linkedTxns(k, ctx)
            const booked = !!k.bookedAmount && !isClosed(k)
            const last = i === ordered.length - 1
            const dot: CSSProperties = booked ? { background: 'var(--ah-booked)' }
              : paid.length || stageOf(k) === 'done' ? { background: 'var(--t1)' }
              : k.pocket ? { background: 'linear-gradient(90deg, var(--t1) 50%, var(--sheet) 50%)', border: '2px solid var(--t1)' }
              : stageOf(k) === 'doing' ? { border: '2px solid var(--info-ink)', background: 'var(--sheet)' }
              : { border: '2px solid var(--line2)', background: 'var(--sheet)' }
            const sub = booked ? `${km.spent ? `${short(km.spent)} paid · ` : 'Booked · '}${short(k.bookedAmount!)} ${k.bookedPayOn ? `due ${dayLabel(k.bookedPayOn)}` : 'due later'}${k.bookedRef ? ` · ${k.bookedRef}` : ''}`
              : paid.length ? [k.bookedRef, `paid ${dayLabel(paid[paid.length - 1].date)}`].filter(Boolean).join(' · ')
              : k.pocket ? (item.tripTag ? `Pocket money · spends tagged #${item.tripTag} go here` : 'Pocket money · pick a tag for trip spends')
              : `${STAGE_LABEL[stageOf(k)]}${noteOf(k) ? ` · ${noteOf(k)}` : ''}`
            const amt = k.pocket ? `${km.spent ? short(km.spent) + ' of ' : ''}~${short(k.estimate ?? 0)}`
              : booked ? short(km.spent + km.booked) : km.spent && !km.estimate ? short(km.spent) : km.estimate ? `${km.spent ? short(km.spent) + ' + ' : ''}~${short(km.estimate)}` : ''
            return (
              <div key={k.id} role="button" tabIndex={0} onClick={() => onOpen(k.id)} onKeyDown={e => { if (e.key === 'Enter') onOpen(k.id) }} style={{ display: 'contents', cursor: 'pointer' }}>
                <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', cursor: 'pointer' }}>
                  <span style={{ width: 12, height: 12, borderRadius: 99, marginTop: 4, boxSizing: 'border-box', flex: 'none', ...dot }} />
                  {!last && <span style={{ flex: 1, width: 2, background: 'var(--line)' }} />}
                </span>
                <div style={{ paddingBottom: last ? 4 : 16, minWidth: 0, cursor: 'pointer' }}>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{k.title}</div>
                  <div style={{ fontSize: 12, color: booked ? 'var(--info-ink)' : 'var(--t3)', fontWeight: booked ? 600 : 400 }}>{sub}</div>
                </div>
                <span style={{ fontFamily: MONO, fontSize: 13, fontWeight: paid.length ? 600 : 400, color: booked ? 'var(--info-ink)' : paid.length && !km.estimate ? 'var(--t1)' : 'var(--t3)', cursor: 'pointer', textAlign: 'right' }}>{amt}</span>
              </div>
            )
          })}
        </div>
        {!isClosed(item) && (
          <div style={{ display: 'flex', gap: 16, marginTop: 8, flexWrap: 'wrap' }}>
            <button type="button" onClick={() => onAdd()} style={{ ...linkBtn, color: 'var(--t2)', fontSize: 13.5 }}>+ Add booking</button>
            {!hasPocket && <button type="button" onClick={() => onAdd(true)} style={{ ...linkBtn, color: 'var(--t2)', fontSize: 13.5 }}>+ Pocket money</button>}
          </div>
        )}
      </div>

      {hasPocket && !item.tripTag && (
        <button type="button" onClick={onEdit} style={{ ...card, padding: '12px 14px', display: 'flex', gap: 10, alignItems: 'center', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--t2)', fontSize: 12.5 }}>
          <Sym name="sell" size={18} style={{ color: 'var(--t3)' }} />
          <span style={{ flex: 1 }}>Pick a tag (like #goa) and spends with it during the trip count as pocket money.</span>
          <span style={linkBtn}>Pick</span>
        </button>
      )}
    </>
  )
}

// ── Steps ────────────────────────────────────────────────────────────────────

/** A plan's steps: tick them off, the first open one is the next step */
function Steps({ item, closed }: { item: Task; closed: boolean }) {
  const [text, setText] = useState('')
  const [newOn, setNewOn] = useState('')
  const [adding, setAdding] = useState(false)
  const on = today()
  const steps = stepsOf(item)
  const shown = orderedSteps(item, on)
  const next = nextStep(item, on)
  if (closed && steps.length === 0) return null
  const done = steps.filter(x => x.done).length

  async function toggle(id: string) {
    const st = steps.find(x => x.id === id)!
    await patchItem(item, { subtasks: toggleStepIn(item, id) }, st.done ? undefined : `Done: ${st.title}`)
  }
  async function remove(id: string) {
    await patchItem(item, { subtasks: steps.filter(x => x.id !== id) })
  }
  /** Set a step's date; a date written in its title moves into the date, so it isn't said twice */
  async function setDate(x: Subtask, d: string) {
    const v = stepView(x, on)
    const title = !x.on && v.date ? v.label : x.title
    await patchItem(item, { subtasks: steps.map(y => y.id === x.id ? (d ? { ...y, title, on: d } : { id: y.id, title, done: y.done }) : y) },
      d ? `${title}: ${dayLabel(d)}` : undefined)
  }
  async function add(picked?: string) {
    const t = text.trim()
    if (!t) return
    setText('')
    const chosen = picked || newOn
    const f = findDate(t, on)
    const v = f ? stepView({ id: '', title: t, done: false }, on) : null
    const date = chosen || f?.date
    setNewOn('')
    await patchItem(item, { subtasks: [...steps, { id: newId(), title: !chosen && v ? v.label : t, done: false, ...(date ? { on: date } : {}) }] })
  }

  if (steps.length === 0 && !adding) {
    return <button type="button" onClick={() => setAdding(true)} style={{ ...linkBtn, color: 'var(--t2)', fontSize: 13.5, alignSelf: 'flex-start' }}>+ Add steps</button>
  }
  return (
    <div style={{ ...card, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ ...eyebrow, marginBottom: 4 }}>Steps{steps.length ? ` · ${done}/${steps.length}` : ''}</span>
      {shown.map(x => {
        const v = stepView(x, on)
        return (
          <div key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 40 }}>
            <button type="button" onClick={() => toggle(x.id)} aria-pressed={x.done} aria-label={x.done ? `Undo ${v.label}` : `Done: ${v.label}`}
              style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', display: 'flex', color: x.done ? 'var(--good-ink)' : 'var(--line2)' }}>
              <Sym name={x.done ? 'check_circle' : 'radio_button_unchecked'} fill={x.done} size={22} />
            </button>
            <span style={{ flex: 1, minWidth: 0, fontSize: 14, color: x.done ? 'var(--t3)' : 'var(--t1)', textDecoration: x.done ? 'line-through' : 'none', fontWeight: next?.id === x.id ? 700 : 500, overflowWrap: 'anywhere' }}>{v.label}</span>
            {next?.id === x.id && !v.date && <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: 'var(--info-soft)', color: 'var(--info-ink)' }}>Next</span>}
            <StepDate date={v.date} done={x.done} on={on} disabled={closed} onPick={d => setDate(x, d)} />
            {!closed && <button type="button" onClick={() => remove(x.id)} aria-label={`Remove ${v.label}`} style={{ border: 0, background: 'none', padding: 4, cursor: 'pointer', color: 'var(--t4)', display: 'flex' }}><Sym name="close" size={16} /></button>}
          </div>
        )
      })}
      {!closed && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 40 }}>
          <Sym name="add" size={22} style={{ color: 'var(--t4)' }} />
          <input value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() } }}
            onBlur={e => { if (!e.relatedTarget?.closest('[data-step-date]')) add() }}
            autoFocus={adding && steps.length === 0} placeholder={steps.length ? 'Add a step' : 'First step, like “get 3 quotes”'} enterKeyHint="done" aria-label="Add a step"
            style={{ flex: 1, border: 0, background: 'transparent', outline: 'none', fontSize: 16, color: 'var(--t1)', minWidth: 0, fontFamily: 'inherit', padding: 0 }} />
          {/* typed first: the date goes on it now; nothing typed yet: it waits for the next step */}
          <StepDate date={newOn || undefined} on={on} onPick={d => { if (text.trim() && d) add(d); else setNewOn(d) }} />
        </div>
      )}
    </div>
  )
}

/** A step's date chip: tap to pick or change it (the native date picker sits over it) */
function StepDate({ date, done, on, disabled, onPick }: { date?: string; done?: boolean; on: string; disabled?: boolean; onPick: (d: string) => void }) {
  const d = date ? daysBetween(on, date) : null
  const tone = !date || done ? { bg: 'transparent', ink: 'var(--t3)' }
    : d! < 0 ? { bg: 'var(--warn-soft)', ink: 'var(--warn-ink)' }
    : d! <= 1 ? { bg: 'var(--info-soft)', ink: 'var(--info-ink)' }
    : { bg: 'var(--sunk)', ink: 'var(--t2)' }
  const text = !date ? null : done ? dayLabel(date) : d! < 0 ? `Missed · ${dayLabel(date)}` : d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : format(parseISO(date), d! < 7 ? 'EEE d MMM' : 'd MMM')
  if (disabled) return text ? <span style={{ fontSize: 12, fontWeight: 600, color: tone.ink, flex: 'none' }}>{text}</span> : null
  return (
    <label data-step-date="" tabIndex={-1} style={{ position: 'relative', flex: 'none', display: 'flex', alignItems: 'center', gap: 4, height: 28, padding: date ? '0 9px' : '0 4px', borderRadius: 999, background: tone.bg, color: tone.ink, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontVariantNumeric: 'tabular-nums' }}>
      {text ?? <Sym name="calendar_month" size={18} />}
      <input type="date" value={date ?? ''} onChange={e => onPick(e.target.value)} aria-label={date ? `Change date, ${text}` : 'Add a date'}
        style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', fontSize: 16, width: '100%' }} />
    </label>
  )
}

function NeededLine({ item, onEdit }: { item: Task; onEdit: () => void }) {
  const n = neededOf(item)
  if (!n || isClosed(item)) return null
  const d = daysBetween(today(), n)
  const urgent = d <= 14
  return (
    <button type="button" onClick={onEdit} style={{ ...metaBtn, alignItems: 'center', color: urgent ? 'var(--bad-ink)' : 'var(--t2)', fontWeight: urgent ? 700 : 500 }}>
      <Sym name="flag" size={16} />
      Needed by {dayLabel(n)} · {d < 0 ? `${-d} day${d === -1 ? '' : 's'} late` : d === 0 ? 'today' : `in ${d} day${d === 1 ? '' : 's'}`}
    </button>
  )
}

// ── Notes & history ──────────────────────────────────────────────────────────

function Notes({ item }: { item: Task }) {
  const note = noteOf(item)
  if (!note && !item.url) return null
  return (
    <div style={{ ...card, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13.5, color: 'var(--t2)' }}>
      {note && <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{note}</span>}
      {item.url && (
        <a href={/^https?:\/\//.test(item.url) ? item.url : `https://${item.url}`} target="_blank" rel="noopener noreferrer"
          style={{ fontSize: 12.5, color: 'var(--brand-ink)', display: 'flex', alignItems: 'center', gap: 4, overflow: 'hidden', textDecoration: 'none' }}>
          <Sym name="link" size={15} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.url.replace(/^https?:\/\/(www\.)?/, '')}</span>
        </a>
      )}
    </div>
  )
}

function History({ item }: { item: Task }) {
  const [all, setAll] = useState(false)
  const h = [...(item.history ?? [])].reverse()
  if (h.length === 0) return null
  const shown = all ? h : h.slice(0, 4)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, color: 'var(--t2)' }}>
      <span style={eyebrow}>History</span>
      {shown.map((e, i) => <span key={i}>{dayLabel(e.at)} · {e.text}</span>)}
      {h.length > 4 && !all && <button type="button" onClick={() => setAll(true)} style={{ ...linkBtn, color: 'var(--t3)', alignSelf: 'flex-start' }}>Show all {h.length}</button>}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div style={{ ...card, padding: '28px 18px', textAlign: 'center', fontSize: 13.5, color: 'var(--t3)' }}><Cat mood="sleeping" size={96} style={{ margin: '0 auto 10px' }} />{children}</div>
}

