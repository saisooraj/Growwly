export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: number
  action?: PendingAction
  isError?: boolean
  imageUrl?: string   // a photo the user attached (local Claude chat), as a data URL for display
  usage?: { inputTokens: number; outputTokens: number; costUsd: number }  // this reply's share (local Claude chat)
  divider?: boolean   // "context cleared" marker: Claude remembers nothing above it
  suggestions?: string[]  // next questions to tap (local Claude chat)
  thought?: { steps: string[]; ms: number }  // what Claude did before this reply, and how long (local Claude chat)
}

export type ActionType =
  | 'add_transaction'
  | 'update_transaction'
  | 'delete_transaction'
  | 'set_budget'
  | 'create_goal'
  | 'create_project'
  | 'add_borrowing'
  | 'add_upcoming'
  | 'savings_transfer'
  | 'add_refund'
  | 'add_task'

export interface AddTransactionPayload {
  type: 'income' | 'expense'
  amount: number
  category: string
  date: string // YYYY-MM-DD
  notes?: string
}

export interface UpdateTransactionPayload {
  id: string
  amount?: number
  category?: string
  date?: string
  notes?: string
  description?: string // human-readable for preview
}

export interface DeleteTransactionPayload {
  id: string
  description: string // human-readable for preview
}

export interface SetBudgetPayload {
  category: string
  amount: number
  month: string // YYYY-MM
  description: string
}

export interface CreateGoalPayload {
  name: string
  targetAmount: number
  targetDate?: string
  description: string
}

export interface CreateProjectPayload {
  name: string
  totalBudget: number
  description?: string
  endDate?: string
  projectDescription: string
}

export interface AddBorrowingPayload {
  type: 'lent' | 'borrowed'
  person: string
  amount: number
  date: string       // YYYY-MM-DD
  dueDate?: string
  description: string
}

export interface AddUpcomingPayload {
  flowType: 'expense' | 'income' | 'savings'
  label: string
  amount: number
  dueDate: string    // YYYY-MM-DD
  category?: string        // bills and income
  savingsVehicle?: string  // planned savings
  isRecurring: boolean
}

export interface SavingsTransferPayload {
  direction: 'contribution' | 'withdrawal'
  vehicle: string    // e.g. Emergency Fund, SIP / Investments, a goal's name
  amount: number
  date: string
  notes?: string
}

export interface AddRefundPayload {
  expenseId: string
  amount: number
  date: string
  notes?: string
  description: string
}

/** A thought noted in the Plans inbox (Planning → Plans; the action kept its old add_task id) */
export interface AddTaskPayload {
  title: string
  note?: string
  bringBackOn?: string   // YYYY-MM-DD: shows in Plans' Revisit on this day
}

export type ActionPayload =
  | AddTransactionPayload
  | UpdateTransactionPayload
  | DeleteTransactionPayload
  | SetBudgetPayload
  | CreateGoalPayload
  | CreateProjectPayload
  | AddBorrowingPayload
  | AddUpcomingPayload
  | SavingsTransferPayload
  | AddRefundPayload
  | AddTaskPayload

export interface PendingAction {
  type: ActionType
  payload: ActionPayload
  preview: string
  edited?: boolean   // the user changed the proposal on the confirm card; `preview` no longer matches
  rule?: { match: string; category: string }   // the user's category rule that set the category (see chatRules)
}

/** Where a budget month's cash went, as the app shows it (Pulse and Net cashflow). */
export interface MonthFlows {
  savedIn: number         // moved into savings
  savedOut: number        // taken back out of savings
  savedInto: Record<string, number>   // savedIn, split by where it went
  lentNotBack: number     // lent this month and not returned within it
  repaidToYou: number     // returned to you on loans from earlier months
  borrowed: number
  youRepaid: number
  carryForward: number    // left over from earlier months
  netCashflow: number     // carry forward included
}

export interface FinancialSnapshot {
  userId: string
  currency: string
  today: string
  currentMonth: string
  settings: {
    monthlyIncomeTarget: number
    weeklyBudget: number
    emergencyFundTarget: number
  }
  thisMonth: {
    income: number
    expenses: number
    net: number
    byCategory: Record<string, number>
    start: string      // salary-cycle dates this "month" covers (yyyy-MM-dd)
    end: string
    daysLeft: number   // days after today until the cycle ends
    flows?: MonthFlows // optional, like the other `?` fields: an app version cached on a phone may not send them yet
  }
  lastMonth: {
    income: number
    expenses: number
    net: number
    byCategory: Record<string, number>
    start: string
    end: string
    flows?: MonthFlows
  }
  /** Spendable now: net cashflow minus dueTotal, never below 0 (shortBy says by how much it falls short) */
  freeCash?: { amount: number; shortBy: number; perDay: number; days: number; dueTotal: number }
  /** Due in the next 30 days or overdue. Only bills and planned savings are part of dueTotal. */
  due?: Array<{ label: string; kind: 'bill' | 'saving' | 'expected in' | 'loan'; amount: number; date: string; overdue: boolean }>
  /** Months before last month, newest first */
  earlierMonths?: Array<{ month: string; income: number; spent: number; saved: number; byCategory: Record<string, number> }>
  projects?: Array<{ name: string; budget: number; paid: number }>
  /** Jotted in Scribbles and not logged, so missing from every figure */
  scribblesWaiting?: { count: number; total: number }
  recentTransactions: Array<{
    id: string
    type: string
    amount: number
    category: string
    date: string
    notes: string
  }>
  budgets: Array<{
    category: string
    month: string
    planned: number
    spent: number          // saved so far, for a savings budget
    saving?: boolean
  }>
  savingsGoals: Array<{
    name: string
    emoji: string
    target: number
    current: number
    pct: number
  }>
  emergencyFund: {
    target: number
    current: number
    pct: number
  } | null
  activeBorrowings: Array<{
    type: 'borrowed' | 'lent'
    person: string
    amount: number
    outstanding: number
    dueDate?: string
  }>
  availableCategories: string[]
}
