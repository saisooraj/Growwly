import { deleteField } from 'firebase/firestore'
import { addSavingsGoal, addTask, addUpcoming, deleteTask, updateTask } from '@/lib/firestore'
import { nextRenewal } from '@/lib/subscriptions'
import { formatCurrencyFull } from '@/lib/utils'
import { AHEAD_LAUNCH, event, kindOf, stageOf, today } from '@/lib/ahead'
import { useAppStore } from '@/store/appStore'
import type { AheadStage, BillingCycle, Task, Transaction, UpcomingExpense } from '@/types'

// Plans' writes. Items live in the `tasks` collection; `status` is kept in step with the stage so
// anything still counting pending tasks stays right.
//
// Each write also updates the on-screen list right away (`local`), instead of waiting for the live
// listener: on a phone app resumed from the background, Firestore can take a while to deliver the
// change, and the new item looked missing until the app was reopened. The listener still has the
// last word: its next snapshot replaces the list with what the server holds (and undoes a write
// the server refused).

type Patch = Partial<Omit<Task, 'id' | 'userId' | 'createdAt'>>

const HISTORY_MAX = 40

/** Firestore refuses undefined: a field set to undefined is removed instead */
function toUpdate(patch: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(patch)) out[k] = v === undefined ? deleteField() : v
  return out
}

/** Update the list on screen now; the live listener replaces it with the server's copy later */
function local(fn: (tasks: Task[]) => Task[]) {
  const s = useAppStore.getState()
  s.setTasks(fn(s.tasks ?? []))
}

/** An item with a patch applied as Firestore will: undefined (deleteField) removes the field */
function applied(t: Task, body: Record<string, unknown>): Task {
  const out: Record<string, unknown> = { ...t }
  for (const [k, v] of Object.entries(body)) { if (v === undefined) delete out[k]; else out[k] = v }
  return out as unknown as Task
}

function stripUndefined<T extends Record<string, unknown>>(o: T): T {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(o)) if (v !== undefined) out[k] = v
  return out as T
}

export async function createItem(userId: string, data: Patch & { title: string }, note = 'Noted'): Promise<string> {
  const stage = (data.stage ?? 'thinking') as AheadStage  // new items never use the old stage names
  const body = stripUndefined({
    tags: [],
    subtasks: [],
    ...data,
    kind: data.kind ?? 'thought',
    stage,
    status: stage === 'done' || stage === 'dropped' ? 'done' : 'pending',
    stageAt: today(),
    touchedAt: new Date().toISOString(),
    history: [event(note)],
  }) as Omit<Task, 'id' | 'userId' | 'createdAt'>
  const id = await addTask(userId, body)
  local(ts => ts.some(x => x.id === id) ? ts : [...ts, { ...body, id, userId, createdAt: new Date().toISOString() } as Task])
  // added already bought or under way (an order pasted into a group): the group has started
  if (data.parentId && (stage === 'doing' || stage === 'done')) await startParent(data.parentId, data.title)
  return id
}

/** Save changes to an item, stamping it touched and adding a line to its history */
export async function patchItem(t: Task, patch: Patch, note?: string): Promise<void> {
  // Starting moves a Thinking plan to In progress by itself: the first step ticked, a payment
  // linked, something booked. A stage given in the patch wins.
  const started = !('stage' in patch) && kindOf(t) !== 'thought' && stageOf(t) === 'thinking' && startsIt(t, patch)
  if (started) patch = { ...patch, stage: 'doing' }
  const body: Record<string, unknown> = { ...patch, touchedAt: new Date().toISOString() }
  const notes = [note, started ? 'Started: now In progress' : undefined].filter(Boolean) as string[]
  if (notes.length) body.history = [...(t.history ?? []), ...notes.map(event)].slice(-HISTORY_MAX)
  if (patch.stage) {
    body.status = patch.stage === 'done' || patch.stage === 'dropped' ? 'done' : 'pending'
    if (patch.stage !== stageOf(t)) body.stageAt = today()
    if (patch.stage === 'done' && !t.completedAt) body.completedAt = new Date().toISOString()
    if (patch.stage !== 'done' && patch.stage !== 'dropped') { body.completedAt = undefined; body.droppedReason = undefined }
  }
  // Old tasks become Ahead items the first time they're saved; a due date still ahead carries over
  // as needed-by (after this the item has a kind, and old due dates are no longer read)
  if (!t.kind) {
    if (!patch.kind) body.kind = 'thought'
    if (t.dueDate && !t.neededBy && !('neededBy' in patch) && t.dueDate >= AHEAD_LAUNCH) body.neededBy = t.dueDate
  }
  local(ts => ts.map(x => x.id === t.id ? applied(x, body) : x))
  await updateTask(t.id, toUpdate(body) as Partial<Task>)
  const stage = (patch.stage as AheadStage | undefined) ?? stageOf(t)
  if (t.parentId && (stage === 'doing' || stage === 'done')) await startParent(t.parentId, t.title)
}

/** Does this change mean the plan has started? */
function startsIt(t: Task, patch: Patch): boolean {
  const doneSteps = (s?: Task['subtasks']) => (s ?? []).filter(x => x.done).length
  return (patch.linkedTxnIds?.length ?? 0) > (t.linkedTxnIds?.length ?? 0)
    || (!!patch.bookedAmount && !t.bookedAmount)
    || (!!patch.subtasks && doneSteps(patch.subtasks) > doneSteps(t.subtasks))
}

/** Something inside a group or trip was bought, booked or started: the group is under way too */
async function startParent(id: string, what: string): Promise<void> {
  const p = (useAppStore.getState().tasks ?? []).find(x => x.id === id)
  if (p && stageOf(p) === 'thinking') await patchItem(p, { stage: 'doing' }, `Started with ${what}: now In progress`)
}

const STAGE_NOTE: Record<AheadStage, string> = {
  thinking: 'Moved to Thinking', doing: 'Moved to In progress', done: 'Marked done', dropped: 'Dropped',
}

export async function setStage(t: Task, stage: AheadStage, extra: Patch = {}, note?: string): Promise<void> {
  await patchItem(t, { ...extra, stage }, note ?? STAGE_NOTE[stage])
}

export async function dropItem(t: Task, reason?: string): Promise<void> {
  await patchItem(t, { stage: 'dropped', droppedReason: reason?.trim() || undefined }, reason?.trim() ? `Dropped · “${reason.trim()}”` : 'Dropped')
}

/** Delete an item; a group or trip takes its items with it */
export async function deleteItem(t: Task, all: Task[]): Promise<void> {
  const kids = all.filter(k => k.parentId === t.id)
  const gone = new Set([t.id, ...kids.map(k => k.id)])
  local(ts => ts.filter(x => !gone.has(x.id)))
  await Promise.all(kids.map(k => deleteTask(k.id)))
  await deleteTask(t.id)
}

/** Link payments without closing the plan: an advance, a token, one sitting of several.
 *  A booked amount goes down by what was paid, so it stays "what's still due". */
export async function linkPart(t: Task, add: Transaction[]): Promise<void> {
  const ids = Array.from(new Set([...(t.linkedTxnIds ?? []), ...add.map(x => x.id)]))
  const paid = add.reduce((s, x) => s + x.amount, 0)
  const patch: Patch = { linkedTxnIds: ids }
  if (t.bookedAmount) {
    const left = t.bookedAmount - paid
    patch.bookedAmount = left > 0.5 ? left : undefined
    if (left <= 0.5) { patch.bookedPayOn = undefined }
  }
  await patchItem(t, patch, `${t.kind === 'get' ? 'Received' : 'Paid'} ${formatCurrencyFull(paid)} (part)`)
}

/** When something that renews is done, put the next one in Upcoming, the way Upcoming adds it:
 *  a subscription renewing on the cycle for spending, a monthly savings plan for Save plans.
 *  Returns the Upcoming item's id (also kept on the plan, so it's added once). */
export async function addRenewal(t: Task, o: { cycle: BillingCycle; amount: number; paidOn: string; label: string; category?: string; savingsVehicle?: string; savings?: boolean }): Promise<string> {
  const base = { label: o.label, amount: o.amount, dueDate: nextRenewal(o.paidOn, o.cycle), notes: 'From Ahead' }
  const data: Omit<UpcomingExpense, 'id' | 'userId' | 'createdAt'> = (o.savings ?? t.kind === 'save')
    ? { ...base, flowType: 'savings', savingsVehicle: o.savingsVehicle || 'Other Savings', isRecurring: o.cycle === 'monthly' }
    : { ...base, flowType: 'expense', isRecurring: true, isSubscription: true, billingCycle: o.cycle, ...(o.category ? { category: o.category } : {}) }
  const id = await addUpcoming(t.userId, data)
  local(ts => ts.map(x => x.id === t.id ? { ...x, upcomingId: id, repeats: o.cycle } : x))
  await updateTask(t.id, { upcomingId: id, repeats: o.cycle })
  return id
}

/** Hand a plan to Goals as a savings goal (something big to save towards) and close it here */
export async function toGoal(t: Task, target: number): Promise<string> {
  const id = await addSavingsGoal(t.userId, {
    name: t.title, emoji: 'IconTarget', targetAmount: target, currentAmount: 0,
    ...(t.neededBy ? { targetDate: t.neededBy } : {}),
  })
  await patchItem(t, { stage: 'done' }, `Moved to Goals as a savings goal of ${formatCurrencyFull(target)}`)
  return id
}

/** Undo a delete: the item comes back as it was (a new id; its age and history kept) */
export async function restoreItem(t: Task): Promise<string> {
  const { id: _id, userId, createdAt, ...rest } = t
  void _id
  const id = await addTask(userId, stripUndefined(rest as Record<string, unknown>) as Omit<Task, 'id' | 'userId' | 'createdAt'>)
  local(ts => ts.some(x => x.id === id) ? ts : [...ts, { ...t, id }])
  if (createdAt) await updateTask(id, { createdAt })
  return id
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10)
}
