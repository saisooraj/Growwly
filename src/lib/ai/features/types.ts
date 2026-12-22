// What each AI feature returns. Shared by the server (schemas) and the screens that show them.

export type AiFeatureId =
  | 'daily_insights' | 'monthly_recap' | 'payday_plan' | 'budget_suggestions' | 'spending_explanation'
  | 'recurring_bills' | 'net_worth_review' | 'market_digest'
  | 'can_i_afford' | 'parse_entry' | 'scan_receipt' | 'search_transactions' | 'cleanup'
  | 'goal_coach' | 'borrowing_reminder' | 'command' | 'feedback_triage'

/** Results saved to Firestore and shown read-only in production (see lib/ai/outputs). */
export type SavedAiFeature =
  | 'daily_insights' | 'monthly_recap' | 'payday_plan' | 'budget_suggestions'
  | 'spending_explanation' | 'recurring_bills' | 'net_worth_review' | 'market_digest'

export const APP_LINKS = ['', '/transactions', '/planning', '/planning/spending', '/upcoming', '/goals', '/borrowings', '/networth', '/market', '/chat', '/settings'] as const
export type AppLink = typeof APP_LINKS[number]

export interface DailyInsights {
  insights: { title: string; detail: string; severity: 'act' | 'watch' | 'good'; href: AppLink; cta?: string }[]  // cta: absent in results saved before it existed
}

export interface MonthlyRecap {
  month: string
  headline: string
  changes: string[]
  why: string
  oneThing: string
}

export interface PaydayPlan {
  freeCash: number
  summary: string
  allocations: { label: string; amount: number; reason: string }[]
  warnings: string[]
}

export interface BudgetSuggestions {
  month: string
  suggestions: { category: string; amount: number; current: number; reason: string }[]
  note: string
}

export interface SpendingExplanation {
  month: string
  summary: string
  highlights: string[]
  buckets: { category: string; bucket: 'need' | 'want'; reason: string }[]
}

export interface RecurringBills {
  bills: { label: string; amount: number; dayOfMonth: number; category: string; evidence: string; alreadyTracked: boolean }[]
  crunch: { date: string; reason: string }[]
}

export interface NetWorthReview {
  summary: string
  points: { title: string; detail: string }[]
}

export interface MarketDigest {
  summary: string
  items: { title: string; link: string; why: string }[]
}

export interface AffordAnswer {
  verdict: 'yes' | 'wait' | 'no'
  headline: string
  reasons: string[]
}

export interface ParsedEntry {
  type: 'expense' | 'income'
  amount: number
  category: string
  date: string
  notes: string
}

export interface ScannedReceipt {
  type: 'expense' | 'income'
  amount: number
  date: string
  merchant: string
  category: string
}

export interface SearchAnswer {
  answer: string
  transactionIds: string[]
}

export interface CleanupIssues {
  issues: { kind: 'duplicate' | 'category' | 'recurring' | 'other'; transactionIds: string[]; description: string; fixCategory: string }[]
}

export interface GoalCoaching {
  summary: string
  goals: { name: string; monthlyNeeded: number; onTrack: boolean; advice: string }[]
  fundFirst: string
}

export interface ReminderDraft {
  message: string
}

export interface CommandResult {
  kind: 'navigate' | 'add' | 'answer' | 'chat'
  href: AppLink
  answer: string
  entry: ParsedEntry
}

export interface FeedbackTriage {
  themes: { name: string; summary: string; ids: string[] }[]
  replies: { id: string; reply: string }[]
}
