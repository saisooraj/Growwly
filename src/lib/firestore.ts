import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  getDocs,
  query,
  where,
  setDoc,
  getDoc,
  orderBy,
  limit as fsLimit,
  startAfter,
  writeBatch,
  deleteField,
  arrayUnion,
  arrayRemove,
  type QueryDocumentSnapshot,
} from 'firebase/firestore'
import { db } from './firebase'
import { isEmptyChange, type WatchChange, type WatchKind } from './marketWatch'
import { EF_NOT_READY, emergencyFundReady } from '@/store/liveDataStore'
import type {
  Transaction,
  Budget,
  Project,
  Borrowing,
  Contact,
  EmergencyFund,
  UserSettings,
  SavingsGoal,
  UpcomingExpense,
  UpcomingPayment,
  Task,
  Asset,
  Liability,
  HealthRoutine,
  HealthLog,
  Scribble,
  ScribblePadMeta,
} from '@/types'

// ── Transactions ────────────────────────────────────────────────────────────

export async function addTransaction(
  userId: string,
  data: Omit<Transaction, 'id' | 'userId' | 'createdAt'>
): Promise<string> {
  const ref = await addDoc(collection(db, 'transactions'), {
    ...data,
    userId,
    createdAt: new Date().toISOString(),
  })
  return ref.id
}

export async function updateTransaction(
  id: string,
  data: Partial<Transaction>
): Promise<void> {
  await updateDoc(doc(db, 'transactions', id), data)
}

/** Move many transactions to one category (a category rule applied to the past), 450 writes per batch */
export async function setTransactionsCategory(ids: string[], category: string): Promise<void> {
  for (let i = 0; i < ids.length; i += 450) {
    const batch = writeBatch(db)
    for (const id of ids.slice(i, i + 450)) batch.update(doc(db, 'transactions', id), { category })
    await batch.commit()
  }
}

export async function deleteTransaction(id: string): Promise<void> {
  await deleteDoc(doc(db, 'transactions', id))
}

export async function getUserTransactions(
  userId: string
): Promise<Transaction[]> {
  const q = query(collection(db, 'transactions'), where('userId', '==', userId))
  const snap = await getDocs(q)
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() } as Transaction))
    .sort((a, b) => {
      const d = b.date.localeCompare(a.date)
      return d !== 0 ? d : b.createdAt.localeCompare(a.createdAt)
    })
}

/** Refunds logged against one expense — read fresh, without reading every transaction. */
export async function getRefundsOf(userId: string, expenseId: string): Promise<Transaction[]> {
  const q = query(
    collection(db, 'transactions'),
    where('userId', '==', userId),
    where('refundOf', '==', expenseId),
  )
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Transaction))
}

const PAGE_SIZE = 50

export async function getTransactionsPage(
  userId: string,
  cursor?: QueryDocumentSnapshot,
): Promise<{ transactions: Transaction[]; lastDoc: QueryDocumentSnapshot | null; hasMore: boolean }> {
  const q = cursor
    ? query(collection(db, 'transactions'), where('userId', '==', userId), orderBy('date', 'desc'), orderBy('createdAt', 'desc'), startAfter(cursor), fsLimit(PAGE_SIZE))
    : query(collection(db, 'transactions'), where('userId', '==', userId), orderBy('date', 'desc'), orderBy('createdAt', 'desc'), fsLimit(PAGE_SIZE))
  const snap = await getDocs(q)
  const transactions = snap.docs.map(d => ({ id: d.id, ...d.data() } as Transaction))
  return {
    transactions,
    lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
    hasMore: snap.docs.length === PAGE_SIZE,
  }
}

// ── Budgets ──────────────────────────────────────────────────────────────────

export interface BudgetEntry {
  category: string
  planned: number
  kind?: 'savings'
}

// Savings plans get their own id prefix so a vehicle and an expense category with
// the same name (e.g. Gold) never overwrite each other.
function budgetDoc(userId: string, month: string, { category, planned, kind }: BudgetEntry) {
  const slug = category.replace(/\s+/g, '_').replace(/\//g, '-')
  const id = `${userId}_${month}_${kind === 'savings' ? 'savings_' : ''}${slug}`
  return {
    ref: doc(db, 'budgets', id),
    data: {
      userId,
      month,
      category,
      planned,
      ...(kind ? { kind } : {}),
      createdAt: new Date().toISOString(),
    },
  }
}

export async function setBudget(
  userId: string,
  month: string,
  category: string,
  planned: number,
  kind?: 'savings'
): Promise<void> {
  const { ref, data } = budgetDoc(userId, month, { category, planned, kind })
  await setDoc(ref, data)
}

export async function setBudgetsBatch(
  userId: string,
  month: string,
  entries: BudgetEntry[]
): Promise<void> {
  // Firestore batches cap at 500 writes; a month has far fewer rows than that.
  const batch = writeBatch(db)
  for (const entry of entries) {
    const { ref, data } = budgetDoc(userId, month, entry)
    batch.set(ref, data)
  }
  await batch.commit()
}

export async function getUserBudgets(userId: string): Promise<Budget[]> {
  const q = query(
    collection(db, 'budgets'),
    where('userId', '==', userId)
  )
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Budget))
}

// ── Projects ─────────────────────────────────────────────────────────────────

export async function addProject(
  userId: string,
  data: Omit<Project, 'id' | 'userId' | 'createdAt'>
): Promise<string> {
  const ref = await addDoc(collection(db, 'projects'), {
    ...data,
    userId,
    createdAt: new Date().toISOString(),
  })
  return ref.id
}

/** Partial update where null clears the field (e.g. a removed end date) instead of keeping the old value */
type Clearable<T> = { [K in keyof T]?: T[K] | null }
function withCleared<T extends object>(data: Clearable<T>) {
  return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v === null ? deleteField() : v]))
}

export async function updateProject(
  id: string,
  data: Clearable<Project>
): Promise<void> {
  await updateDoc(doc(db, 'projects', id), withCleared(data))
}

export async function deleteProject(id: string): Promise<void> {
  await deleteDoc(doc(db, 'projects', id))
}

export async function getUserProjects(userId: string): Promise<Project[]> {
  const q = query(collection(db, 'projects'), where('userId', '==', userId))
  const snap = await getDocs(q)
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() } as Project))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

// ── Borrowings ───────────────────────────────────────────────────────────────

export async function addBorrowing(
  userId: string,
  data: Omit<Borrowing, 'id' | 'userId' | 'createdAt'>
): Promise<string> {
  const ref = await addDoc(collection(db, 'borrowings'), {
    ...data,
    userId,
    createdAt: new Date().toISOString(),
  })
  return ref.id
}

export async function updateBorrowing(
  id: string,
  data: Partial<Borrowing>
): Promise<void> {
  await updateDoc(doc(db, 'borrowings', id), data)
}

export async function deleteBorrowing(id: string): Promise<void> {
  await deleteDoc(doc(db, 'borrowings', id))
}

export async function getUserBorrowings(userId: string): Promise<Borrowing[]> {
  const q = query(collection(db, 'borrowings'), where('userId', '==', userId))
  const snap = await getDocs(q)
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() } as Borrowing))
    .sort((a, b) => b.date.localeCompare(a.date))
}

// ── Contacts ────────────────────────────────────────────────────────────────

export async function addContact(
  userId: string,
  data: Omit<Contact, 'id' | 'userId' | 'createdAt'>
): Promise<string> {
  const ref = await addDoc(collection(db, 'contacts'), {
    ...data,
    userId,
    createdAt: new Date().toISOString(),
  })
  return ref.id
}

export async function updateContact(id: string, data: Partial<Contact>): Promise<void> {
  await updateDoc(doc(db, 'contacts', id), data)
}

export async function deleteContact(id: string): Promise<void> {
  await deleteDoc(doc(db, 'contacts', id))
}

export async function getUserContacts(userId: string): Promise<Contact[]> {
  const q = query(collection(db, 'contacts'), where('userId', '==', userId))
  const snap = await getDocs(q)
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() } as Contact))
    .sort((a, b) => a.name.localeCompare(b.name))
}

// ── Emergency Fund ───────────────────────────────────────────────────────────

export async function getEmergencyFund(
  userId: string
): Promise<EmergencyFund | null> {
  const ref = doc(db, 'emergencyFunds', userId)
  const snap = await getDoc(ref)
  if (!snap.exists()) return null
  return { id: snap.id, ...snap.data() } as EmergencyFund
}

export async function setEmergencyFund(
  userId: string,
  data: Omit<EmergencyFund, 'id' | 'userId'>
): Promise<void> {
  // Replaces the whole balance, so never from one the server hasn't confirmed
  if (!emergencyFundReady()) throw new Error(EF_NOT_READY)
  await setDoc(doc(db, 'emergencyFunds', userId), {
    ...data,
    userId,
    lastUpdated: new Date().toISOString(),
  })
}

// ── User Settings ─────────────────────────────────────────────────────────────

export async function getUserSettings(
  userId: string
): Promise<UserSettings | null> {
  const ref = doc(db, 'userSettings', userId)
  const snap = await getDoc(ref)
  if (!snap.exists()) return null
  return { id: snap.id, ...snap.data() } as UserSettings
}

export async function setUserSettings(
  userId: string,
  data: Partial<UserSettings>
): Promise<void> {
  const ref = doc(db, 'userSettings', userId)
  const existing = await getDoc(ref)
  if (existing.exists()) {
    await updateDoc(ref, { ...data, updatedAt: new Date().toISOString() })
  } else {
    await setDoc(ref, {
      ...data,
      userId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
  }
}

/**
 * Saves a change to one Market watchlist. Only the items that changed are sent, as list adds and
 * removes, so devices saving at the same time never replace each other's list. A list can't be
 * added to and removed from in one write, so each list gets one or the other per change.
 */
export async function saveMarketWatch(userId: string, kind: WatchKind, change: WatchChange): Promise<void> {
  if (isEmptyChange(change)) return
  const { addExtra, removeExtra, addHidden, removeHidden } = change
  const list: Record<string, unknown> = {}
  if (addExtra?.length) list.extra = arrayUnion(...addExtra)
  else if (removeExtra?.length) list.extra = arrayRemove(...removeExtra)
  if (addHidden?.length) list.hidden = arrayUnion(...addHidden)
  else if (removeHidden?.length) list.hidden = arrayRemove(...removeHidden)
  await setDoc(
    doc(db, 'userSettings', userId),
    { userId, marketWatch: { [kind]: list }, updatedAt: new Date().toISOString() },
    { merge: true },
  )
}

// ── Health ────────────────────────────────────────────────────────────────────

export async function addHealthRoutine(
  userId: string,
  data: Omit<HealthRoutine, 'id' | 'userId' | 'createdAt'>
): Promise<string> {
  const ref = await addDoc(collection(db, 'healthRoutines'), {
    ...data, userId, createdAt: new Date().toISOString(),
  })
  return ref.id
}

export async function updateHealthRoutine(id: string, data: Partial<HealthRoutine>): Promise<void> {
  await updateDoc(doc(db, 'healthRoutines', id), data)
}

export async function deleteHealthRoutine(id: string): Promise<void> {
  await deleteDoc(doc(db, 'healthRoutines', id))
}

export async function getUserHealthRoutines(userId: string): Promise<HealthRoutine[]> {
  const q = query(collection(db, 'healthRoutines'), where('userId', '==', userId))
  const snap = await getDocs(q)
  return snap.docs
    .map(d => ({ id: d.id, ...d.data() } as HealthRoutine))
    .sort((a, b) => a.order - b.order)
}

export async function upsertHealthLog(
  userId: string,
  date: string,
  routineId: string,
  count: number,
): Promise<void> {
  const id = `${userId}_${date}_${routineId}`
  await setDoc(doc(db, 'healthLogs', id), {
    userId, date, routineId, count,
    completedAt: count > 0 ? new Date().toISOString() : null,
    createdAt: new Date().toISOString(),
  }, { merge: true })
}

export async function getHealthLogs(userId: string, fromDate: string): Promise<HealthLog[]> {
  // Single where clause (no composite index needed); filter by date in JS
  const q = query(collection(db, 'healthLogs'), where('userId', '==', userId))
  const snap = await getDocs(q)
  return snap.docs
    .map(d => ({ id: d.id, ...d.data() } as HealthLog))
    .filter(l => l.date >= fromDate)
}

// ── Push Subscriptions ────────────────────────────────────────────────────────

export async function savePushSubscription(
  userId: string,
  subscription: PushSubscriptionJSON
): Promise<void> {
  const ref = doc(db, 'pushSubscriptions', userId)
  await setDoc(ref, { userId, subscription, updatedAt: new Date().toISOString() })
}

export async function deletePushSubscription(userId: string): Promise<void> {
  await deleteDoc(doc(db, 'pushSubscriptions', userId))
}

// ── Savings Goals ─────────────────────────────────────────────────────────────

export async function addSavingsGoal(
  userId: string,
  data: Omit<SavingsGoal, 'id' | 'userId' | 'createdAt'>
): Promise<string> {
  const ref = await addDoc(collection(db, 'savingsGoals'), {
    ...data,
    userId,
    createdAt: new Date().toISOString(),
  })
  return ref.id
}

export async function updateSavingsGoal(
  id: string,
  data: Clearable<SavingsGoal>
): Promise<void> {
  await updateDoc(doc(db, 'savingsGoals', id), withCleared(data))
}

export async function deleteSavingsGoal(id: string): Promise<void> {
  await deleteDoc(doc(db, 'savingsGoals', id))
}

export async function getUserSavingsGoals(userId: string): Promise<SavingsGoal[]> {
  const q = query(collection(db, 'savingsGoals'), where('userId', '==', userId))
  const snap = await getDocs(q)
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() } as SavingsGoal))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

// ── Scribbles ────────────────────────────────────────────────────────────────

export async function addScribble(
  userId: string,
  data: Omit<Scribble, 'id' | 'userId' | 'createdAt'>
): Promise<string> {
  const ref = await addDoc(collection(db, 'scribbles'), {
    ...data,
    userId,
    createdAt: new Date().toISOString(),
  })
  return ref.id
}

export async function updateScribble(id: string, data: Partial<Scribble>): Promise<void> {
  await updateDoc(doc(db, 'scribbles', id), data)
}

/** Sends a logged scribble back to pending, forgetting how it was logged */
export async function reopenScribble(id: string): Promise<void> {
  await updateDoc(doc(db, 'scribbles', id), {
    status: 'pending',
    loggedAs: deleteField(), loggedAt: deleteField(), loggedSummary: deleteField(), category: deleteField(),
    myShare: deleteField(), transactionIds: deleteField(), borrowingIds: deleteField(),
  })
}

export async function deleteScribble(id: string): Promise<void> {
  await deleteDoc(doc(db, 'scribbles', id))
}

export async function getUserScribbles(userId: string): Promise<Scribble[]> {
  const q = query(collection(db, 'scribbles'), where('userId', '==', userId))
  const snap = await getDocs(q)
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() } as Scribble))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
}

/**
 * Logs a scribble: writes its transactions and borrowings and marks it logged, all in one batch,
 * so a failure leaves nothing half-written. Returns the new ids.
 */
export async function logScribble(
  userId: string,
  scribbleId: string,
  records: {
    transactions: Omit<Transaction, 'id' | 'userId' | 'createdAt'>[]
    borrowings: Omit<Borrowing, 'id' | 'userId' | 'createdAt'>[]
  },
  logged: Pick<Scribble, 'loggedAs' | 'loggedSummary' | 'myShare'> & Partial<Pick<Scribble, 'category' | 'splitWith'>>,
): Promise<{ transactionIds: string[]; borrowingIds: string[] }> {
  const now = new Date().toISOString()
  const batch = writeBatch(db)
  const transactionIds = records.transactions.map(t => {
    const ref = doc(collection(db, 'transactions'))
    batch.set(ref, { ...t, userId, createdAt: now })
    return ref.id
  })
  const borrowingIds = records.borrowings.map(b => {
    const ref = doc(collection(db, 'borrowings'))
    batch.set(ref, { ...b, userId, createdAt: now })
    return ref.id
  })
  const body: Record<string, unknown> = { status: 'logged', loggedAt: now, transactionIds, borrowingIds }
  for (const [k, v] of Object.entries(logged)) if (v !== undefined) body[k] = v
  batch.update(doc(db, 'scribbles', scribbleId), body)
  await batch.commit()
  return { transactionIds, borrowingIds }
}

/**
 * Settles a pad, or reopens it: flips its scribbles (pending → settled, or back) and saves the
 * pad map on settings in one batch. `scribblePads` replaces the whole map, so a reopened pad's
 * settle fields are really gone.
 */
export async function setScribblePadSettled(
  userId: string,
  settled: boolean,
  scribbleIds: string[],
  scribblePads: Record<string, ScribblePadMeta>,
): Promise<void> {
  const now = new Date().toISOString()
  const batch = writeBatch(db)
  for (const id of scribbleIds) {
    batch.update(doc(db, 'scribbles', id), settled ? { status: 'settled', settledAt: now } : { status: 'pending', settledAt: deleteField() })
  }
  batch.set(doc(db, 'userSettings', userId), { scribblePads, updatedAt: now }, { mergeFields: ['scribblePads', 'updatedAt'] })
  await batch.commit()
}

// ── Backup / Restore ─────────────────────────────────────────────────────────

// Everything the user owns except AI outputs (regenerable) and account plumbing
// (consent flag, profile mirrored from Auth, push / shortcut / connector tokens).
export async function exportAllUserData(userId: string) {
  const [
    transactions, budgets, projects, borrowings, contacts, savingsGoals,
    upcoming, upcomingPayments, tasks, assets, liabilities,
    healthRoutines, healthLogs, scribbles, emergencyFund, settings,
  ] = await Promise.all([
    getUserTransactions(userId),
    getUserBudgets(userId),
    getUserProjects(userId),
    getUserBorrowings(userId),
    getUserContacts(userId),
    getUserSavingsGoals(userId),
    getUserUpcoming(userId),
    getUserUpcomingPayments(userId),
    getUserTasks(userId),
    getUserAssets(userId),
    getUserLiabilities(userId),
    getUserHealthRoutines(userId),
    getHealthLogs(userId, ''), // '' = from the beginning
    getUserScribbles(userId),
    getEmergencyFund(userId),
    getUserSettings(userId),
  ])
  return {
    exportedAt: new Date().toISOString(),
    userId,
    transactions,
    budgets,
    projects,
    borrowings,
    contacts,
    savingsGoals,
    upcoming,
    upcomingPayments,
    tasks,
    assets,
    liabilities,
    healthRoutines,
    healthLogs,
    scribbles,
    emergencyFund,
    settings,
  }
}

type FullBackup = Awaited<ReturnType<typeof exportAllUserData>>
// Backups made before a collection was added simply lack it.
type BackupFile = Pick<FullBackup, 'userId' | 'transactions' | 'budgets' | 'projects' | 'borrowings' | 'emergencyFund' | 'settings'>
  & Partial<Omit<FullBackup, 'userId' | 'transactions' | 'budgets' | 'projects' | 'borrowings' | 'emergencyFund' | 'settings'>>

// Collections restored doc-by-doc, keeping their original ids.
const BACKUP_COLLECTIONS = [
  'transactions', 'budgets', 'projects', 'borrowings', 'contacts', 'savingsGoals',
  'upcoming', 'upcomingPayments', 'tasks', 'assets', 'liabilities',
  'healthRoutines', 'healthLogs', 'scribbles',
] as const

export async function importAllUserData(userId: string, data: BackupFile): Promise<void> {
  const writes: { col: string; id: string; body: Record<string, unknown> }[] = []
  for (const col of BACKUP_COLLECTIONS) {
    for (const row of (data[col] ?? []) as { id: string }[]) {
      const { id, ...rest } = row
      // Health log ids embed the owner's uid; re-key them when restoring into another account
      const docId = col === 'healthLogs' && data.userId && id.startsWith(`${data.userId}_`)
        ? `${userId}${id.slice(data.userId.length)}`
        : id
      writes.push({ col, id: docId, body: { ...rest, userId } })
    }
  }

  // Firestore batches cap at 500 writes
  for (let i = 0; i < writes.length; i += 450) {
    const batch = writeBatch(db)
    for (const w of writes.slice(i, i + 450)) batch.set(doc(db, w.col, w.id), w.body)
    await batch.commit()
  }

  if (data.emergencyFund) await setEmergencyFund(userId, data.emergencyFund)
  if (data.settings) await setUserSettings(userId, data.settings)
}

// ── Upcoming Expenses ─────────────────────────────────────────────────────────

export async function getUserUpcoming(userId: string): Promise<UpcomingExpense[]> {
  const q = query(collection(db, 'upcoming'), where('userId', '==', userId))
  const snap = await getDocs(q)
  return snap.docs.map(d => ({ id: d.id, ...d.data() }) as UpcomingExpense)
}

export async function addUpcoming(
  userId: string,
  data: Omit<UpcomingExpense, 'id' | 'userId' | 'createdAt'>
): Promise<string> {
  const ref = await addDoc(collection(db, 'upcoming'), {
    ...data,
    userId,
    createdAt: new Date().toISOString(),
  })
  return ref.id
}

export async function updateUpcoming(
  id: string,
  data: Partial<UpcomingExpense>
): Promise<void> {
  await updateDoc(doc(db, 'upcoming', id), data)
}

export async function deleteUpcoming(id: string): Promise<void> {
  await deleteDoc(doc(db, 'upcoming', id))
}

// ── Upcoming Payments ─────────────────────────────────────────────────────────

export async function getUserUpcomingPayments(userId: string): Promise<UpcomingPayment[]> {
  const q = query(collection(db, 'upcomingPayments'), where('userId', '==', userId))
  const snap = await getDocs(q)
  return snap.docs.map(d => ({ id: d.id, ...d.data() }) as UpcomingPayment)
}

export async function addUpcomingPayment(
  userId: string,
  data: Omit<UpcomingPayment, 'id' | 'userId' | 'createdAt'>
): Promise<string> {
  const ref = await addDoc(collection(db, 'upcomingPayments'), {
    ...data,
    userId,
    createdAt: new Date().toISOString(),
  })
  return ref.id
}

export async function updateUpcomingPayment(
  id: string,
  data: Partial<UpcomingPayment>
): Promise<void> {
  await updateDoc(doc(db, 'upcomingPayments', id), data)
}

export async function deleteUpcomingPayment(id: string): Promise<void> {
  await deleteDoc(doc(db, 'upcomingPayments', id))
}

// ── Tasks ────────────────────────────────────────────────────────────────────

export async function getUserTasks(userId: string): Promise<Task[]> {
  const q = query(collection(db, 'tasks'), where('userId', '==', userId))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Task))
}

export async function addTask(
  userId: string,
  data: Omit<Task, 'id' | 'userId' | 'createdAt'>
): Promise<string> {
  const ref = await addDoc(collection(db, 'tasks'), {
    ...data,
    userId,
    createdAt: new Date().toISOString(),
  })
  return ref.id
}

export async function updateTask(id: string, data: Partial<Task>): Promise<void> {
  await updateDoc(doc(db, 'tasks', id), data)
}

export async function deleteTask(id: string): Promise<void> {
  await deleteDoc(doc(db, 'tasks', id))
}

// ── Net Worth — Assets ─────────────────────────────────────────────────────────

export async function getUserAssets(userId: string): Promise<Asset[]> {
  const q = query(collection(db, 'assets'), where('userId', '==', userId))
  const snap = await getDocs(q)
  return snap.docs.map(d => ({ id: d.id, ...d.data() }) as Asset)
}

export async function addAsset(userId: string, data: Omit<Asset, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const now = new Date().toISOString()
  const ref = await addDoc(collection(db, 'assets'), { ...data, userId, createdAt: now, updatedAt: now })
  return ref.id
}

export async function updateAsset(id: string, data: Partial<Asset>): Promise<void> {
  await updateDoc(doc(db, 'assets', id), { ...data, updatedAt: new Date().toISOString() })
}

export async function deleteAsset(id: string): Promise<void> {
  await deleteDoc(doc(db, 'assets', id))
}

// ── Net Worth — Liabilities ────────────────────────────────────────────────────

export async function getUserLiabilities(userId: string): Promise<Liability[]> {
  const q = query(collection(db, 'liabilities'), where('userId', '==', userId))
  const snap = await getDocs(q)
  return snap.docs.map(d => ({ id: d.id, ...d.data() }) as Liability)
}

export async function addLiability(userId: string, data: Omit<Liability, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const now = new Date().toISOString()
  const ref = await addDoc(collection(db, 'liabilities'), { ...data, userId, createdAt: now, updatedAt: now })
  return ref.id
}

export async function updateLiability(id: string, data: Partial<Liability>): Promise<void> {
  await updateDoc(doc(db, 'liabilities', id), { ...data, updatedAt: new Date().toISOString() })
}

export async function deleteLiability(id: string): Promise<void> {
  await deleteDoc(doc(db, 'liabilities', id))
}

// ── Account deletion ──────────────────────────────────────────────────────────

/** Thrown by deleteAllUserData when the data is gone but removing the login failed */
export const LOGIN_NOT_DELETED = 'login-not-deleted'

/**
 * Deletes all Firestore data for the given user across every collection,
 * then the login itself. Works however long ago the user signed in.
 * Throws LOGIN_NOT_DELETED if only the last step failed; running it again finishes the job.
 */
export async function deleteAllUserData(userId: string, firebaseUser: import('firebase/auth').User): Promise<void> {
  // First the data only the server can reach (shortcut / connector tokens, feedback…).
  // Done first so a failure stops before anything is gone, and while the sign-in is still valid.
  const res = await fetch('/api/account', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${await firebaseUser.getIdToken()}` },
  })
  if (!res.ok) throw new Error(`account delete ${res.status}`)

  // Collections with documents queried by userId field
  const userCollections = [
    'transactions', 'budgets', 'projects', 'borrowings', 'contacts',
    'healthRoutines', 'healthLogs', 'savingsGoals', 'upcoming',
    'upcomingPayments', 'tasks', 'assets', 'liabilities', 'aiOutputs', 'scribbles',
  ]

  await Promise.all(
    userCollections.map(async col => {
      const snap = await getDocs(query(collection(db, col), where('userId', '==', userId)))
      await Promise.all(snap.docs.map(d => deleteDoc(d.ref)))
    })
  )

  // Singleton docs keyed by userId
  await Promise.all([
    deleteDoc(doc(db, 'userSettings', userId)).catch(() => {}),
    deleteDoc(doc(db, 'emergencyFunds', userId)).catch(() => {}),
    deleteDoc(doc(db, 'pushSubscriptions', userId)).catch(() => {}),
    deleteDoc(doc(db, 'users', userId)).catch(() => {}),
    deleteDoc(doc(db, 'userProfiles', userId)).catch(() => {}),
  ])

  // The login goes last, from the server: the browser may only remove it right after signing in,
  // and refusing at this point would leave an empty account behind. Trying again is safe.
  const last = await fetch('/api/account?step=login', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${await firebaseUser.getIdToken()}` },
  }).catch(() => null)
  if (!last?.ok) throw new Error(LOGIN_NOT_DELETED)
}
