export type TransactionType = 'income' | 'expense' | 'transfer' | 'refund'

export type TransferKind =
  | 'loan_given'
  | 'loan_repayment_received'
  | 'loan_repayment_paid'
  | 'savings_transfer'        // legacy → savings_contribution
  | 'ef_withdrawal'           // legacy → savings_withdrawal (Emergency Fund)
  | 'savings_contribution'    // cash → a savings vehicle
  | 'savings_withdrawal'      // a savings vehicle → cash

export type Category = string

export type FinancialMode = 'normal' | 'high-expense'

export interface Transaction {
  id: string
  userId: string
  type: TransactionType
  amount: number
  category: Category
  date: string // ISO date string YYYY-MM-DD
  notes: string
  createdAt: string
  tags?: string[]          // free-form labels, e.g. "Christmas" — independent of category, many-to-many
  projectId?: string
  isRecurring?: boolean
  recurringDay?: number // day-of-month to repeat (1–31)
  transferKind?: TransferKind
  savingsVehicle?: string  // for savings transfers: which vehicle (Emergency Fund, SIP, Stocks…)
  efPayback?: boolean      // an Emergency Fund contribution that repays an earlier withdrawal, not a regular top-up
  efNoPayback?: boolean    // an Emergency Fund withdrawal the user chose not to count as owed back
  borrowingId?: string       // optional link to a single Borrowing record
  loanPerson?: string        // person name for loan transfers (used to reverse greedy allocation on delete)
  settledBorrowingId?: string // primary "lent" borrowing this expense offsets (first record in the allocation; kept for back-links)
  settledPerson?: string      // person whose total "lent" balance this expense settles against
  settledAllocation?: Record<string, number> // borrowingId → amount applied, spread greedily across that person's outstanding "lent" records
  settledAmount?: number      // total actually applied to debt (≤ amount); any remainder is a plain expense
  refundOf?: string           // if set (type 'refund'), the id of the expense this refunds
  source?: 'scan' | 'share-target' | 'ios-shortcut' // set when created via the bill scanner or the iPhone quick-add shortcut; absent means manual entry
  splitApplied?: boolean      // true once this expense has had a split saved against it (creating borrowings/absorbed txns) — blocks re-splitting on a later edit, since there's no link back to undo/adjust those records
  // Gold savings transfers (savingsVehicle === 'Gold'): what was bought/sold, synced into the Gold net-worth asset on create
  goldGrams?: number
  goldKarat?: 18 | 22 | 24
  goldPricePerGram?: number
  // Fuel fill-ups (category 'Fuel'): read off the pump. `amount` stays what was actually paid,
  // so litres × price can be higher when the payment app gave a discount.
  vehicleId?: string
  fuelLitres?: number
  fuelPricePerLitre?: number
  odometerKm?: number
  fuelDiscount?: number       // knocked off the pump total at payment: amount = litres × price − discount
  fuelPartial?: boolean       // tank not filled to full — this fill can't close a mileage interval
  fuelMissedBefore?: boolean  // a fill-up before this one wasn't logged — mileage restarts here
}

export interface Vehicle {
  id: string
  name: string
  createdAt: string
}

export interface SavingsGoal {
  id: string
  userId: string
  name: string
  emoji: string
  targetAmount: number
  currentAmount: number
  targetDate?: string // YYYY-MM-DD
  createdAt: string
}

export interface Budget {
  id: string
  userId: string
  month: string // "YYYY-MM"
  category: Category  // expense category, or the savings vehicle when kind is 'savings'
  planned: number
  kind?: 'savings'    // absent = spending limit on an expense category; 'savings' = amount to save into a vehicle
  createdAt: string
}

export interface Project {
  id: string
  userId: string
  name: string
  description: string
  totalBudget: number
  paid: number
  startDate: string
  endDate?: string
  status: 'active' | 'completed' | 'paused'
  createdAt: string
}

// ── Scribbles ────────────────────────────────────────────────────────────────
// A rough note of a spend, kept on a tag's pad until it's logged as real records. Scribbles live
// in their own collection, so nothing that reads transactions (budgets, Pulse, Net Worth) sees them.

export type ScribbleStatus = 'pending' | 'logged' | 'archived' | 'settled' // settled: closed unlogged when its pad was settled
export type ScribbleLoggedAs = 'mine' | 'split' | 'lent' | 'borrowed'

export interface Scribble {
  id: string
  userId: string
  tag: string               // the pad: one of the transaction tags (stored without the #)
  amount: number
  paidByMe: boolean
  payer?: string            // who paid, when it wasn't you
  note: string
  date: string              // YYYY-MM-DD
  createdAt: string
  status: ScribbleStatus
  // Set when logged
  loggedAs?: ScribbleLoggedAs
  loggedAt?: string
  loggedSummary?: string    // "Split · 3 ways", "Mine · you owe Rahul"
  category?: string
  myShare?: number          // what landed as your spend (0 for lent / borrowed cash)
  splitWith?: string[]      // the other people in a split, remembered as the pad's group
  transactionIds?: string[] // records this scribble created
  borrowingIds?: string[]
  settledAt?: string        // set when its pad was settled while it was still pending
}

/** A pad's own settings, kept on UserSettings.scribblePads under the pad's tag */
export interface ScribblePadMeta {
  people?: number           // how many share the pad's total (default: you + everyone named on the pad)
  // Set when the pad is settled
  settledAt?: string
  settleTxIds?: string[]    // the transactions picked as what settled your share
  total?: number            // the pad's total, your share and what was left at the time
  share?: number
  left?: number             // + short of your share, − over it (0 when it matched)
}

export interface Contact {
  id: string
  userId: string
  name: string
  phone?: string
  createdAt: string
}

export interface Borrowing {
  id: string
  userId: string
  type: 'borrowed' | 'lent'
  amount: number
  person: string
  description: string
  date: string
  dueDate?: string
  repaidAmount: number
  status: 'pending' | 'partial' | 'repaid'
  createdAt: string
  // Optional loan/EMI fields — only shown when isLoan is true
  isLoan?: boolean
  interestRate?: number   // annual % (e.g. 8.5)
  tenureMonths?: number   // total loan tenure
  emiAmount?: number      // monthly EMI
}

export interface EmergencyFund {
  id: string
  userId: string
  targetAmount: number
  currentBalance: number
  usedAmount: number
  lastUpdated: string
}

export interface WeeklyBudget {
  id: string
  userId: string
  amount: number
  createdAt: string
}

/** A user's own category rule: a note containing `match` (whole words) gets `category` */
export interface CategoryRule {
  id: string
  match: string                  // lower-case word or phrase looked for in the note, e.g. "swiggy", "uber eats"
  category: string
  type: 'expense' | 'income'
  createdAt: string
}

/** A stock (Yahoo symbol) or fund (scheme code) on a Market card */
export interface WatchItem { key: string; name: string }

/** One Market card's list: items watched without owning them, and holdings taken off the card */
export interface MarketWatchList { extra?: WatchItem[]; hidden?: string[] }

export interface UserSettings {
  id: string
  userId: string
  financialMode: FinancialMode
  currency: string
  monthlyIncomeTarget: number
  emergencyFundTarget: number
  weeklyBudget: number
  notificationsEnabled: boolean
  pushReminderEnabled?: boolean
  pushReminderHour?: number   // 0–23, hour in user's local time
  // Salary cycle
  salaryCycleRule?: 'none' | 'last-working-day' | 'fixed-day'
  salaryCycleFixedDay?: number                    // 1–31, used when rule = 'fixed-day'
  cycleOverrides?: Record<string, string>         // { "2026-06": "2026-05-30" } per-month overrides
  spendingRule?: { needs: number; wants: number; savings: number }
  categoryBuckets?: { needs: string[]; savings: string[] }
  customCategories?: string[]                     // user-defined categories saved for reuse
  iosShortcut?: { tokenHash: string; createdAt: string } // iPhone quick-add: SHA-256 hash only, never the plaintext token
  customTags?: string[]                            // user-defined transaction tags saved for reuse
  customSavingsVehicles?: string[]                // user-defined savings vehicles saved for reuse
  savingsOpeningBalances?: Record<string, number> // prior balance per vehicle before tracking started
  noSpendDays?: string[]                           // YYYY-MM-DD dates user marked as no-spend (counts for streak)
  showHealthTab?: boolean                         // show Health tab in navigation (default: false)
  showScribblesTab?: boolean                      // show Scribbles in navigation and the + menus (default: true)
  scribblePads?: Record<string, ScribblePadMeta>  // per-pad people count and settle-up, keyed by tag
  marketWatch?: { stocks?: MarketWatchList; mf?: MarketWatchList }  // Market's watchlists, the same on every device
  accentColor?: 'green' | 'purple' | 'orange' | 'pink' | 'blue' | 'black' | 'cat'  // brand accent (default: green); cat also swaps surfaces and fonts
  seenBadges?: number[]                            // badge thresholds the user has already seen (cross-device)
  cheeredMonth?: string                            // Cat theme: YYYY-MM of the last month celebrated for ending under budget
  catOutfit?: string                               // Cat theme: outfit worn, an id from lib/catOutfits ('' = none)
  seenAnnouncements?: string[]                     // announcement ids already shown — "id:platform" when the announcement is oncePerPlatform, else just "id" (cross-device)
  featureUsage?: Record<string, { useCount: number; lastUsedAt: string }>  // per-feature usage counters, used to trigger nudges for unused features
  dashboardCardOrder?: string[]                   // ordered list of dashboard block IDs
  dashboardHiddenCards?: string[]                 // dashboard block IDs the user turned off
  vehicles?: Vehicle[]                             // for fuel fill-ups
  defaultVehicleId?: string                        // preselected on the next fill-up — the last one used
  dismissedSubscriptions?: string[]                // keys of spotted subscriptions the user said aren't subscriptions
  aiSuggestions?: boolean                          // false = notes are never sent to Groq for a category; missing means on
  categoryRules?: CategoryRule[]                   // "notes containing X always get category Y" — see lib/categoryRules
  dateOfBirth?: string                             // YYYY-MM-DD, used by the FIRE planner for ages
  fire?: FireSettings                              // FIRE planner assumptions and overrides
  createdAt: string
  updatedAt: string
}

// FIRE planner settings. Rates are stored as percentages (6 = 6%), as the user types them.
// Anything missing falls back to the planner's defaults or to values worked out from the data.
export interface FireSettings {
  inflation?: number
  stepUp?: number
  withdrawalTax?: number
  healthcareMonthly?: number
  healthcareInflation?: number | null              // null = follow general inflation
  returns?: { conservative: number; moderate: number; optimistic: number }
  withdrawalRates?: { conservative: number; moderate: number; optimistic: number }
  // Manual overrides of the auto-calculated inputs (₹, monthly except portfolio)
  overrides?: { monthlyExpenses?: number; monthlyIncome?: number; monthlyInvestment?: number; portfolio?: number }
  excludedCategories?: string[]                    // expense categories left out of retirement spending
  include?: { cash?: boolean; gold?: boolean; realEstate?: boolean; otherAssets?: boolean; subtractLoans?: boolean; emergencyFund?: boolean }
  lifestyles?: { lean?: number; fat?: number }     // monthly retirement budgets, today's ₹ (regular = expenses)
  targetRetirementAge?: number
  targetYears?: number                             // used instead of an age when no date of birth is set
  targetAllocation?: { equity: number; debt: number; cash: number; other: number }
  scenario?: 'conservative' | 'moderate' | 'optimistic' // the scenario shown as the headline
}

// ── Announcements ─────────────────────────────────────────────────────────────
// Admin-authored in-app messaging: onboarding tours and one-off feature spotlights.
// Definitions live in the `announcements` collection (admin-SDK only); delivery
// state (what a user has seen) lives on UserSettings.seenAnnouncements.

export type AnnouncementType = 'onboarding_tour' | 'feature_spotlight'
export type AnnouncementStatus = 'draft' | 'active' | 'archived'
export type AnnouncementAudience = 'all' | 'new_users'
export type AnnouncementPlatformTarget = 'mobile' | 'desktop'
// 'app_load' (default): evaluated once per session, like the get-started tour.
// 'salary_logged': evaluated right after the user adds a Salary-category income
// transaction — the delivery mechanism for feature nudges tied to a real action.
export type AnnouncementTrigger = 'app_load' | 'salary_logged'

export interface AnnouncementStep {
  iconKey: string
  title: string
  body: string
}

export interface Announcement {
  id: string
  type: AnnouncementType
  status: AnnouncementStatus
  priority: number                          // higher shows first when multiple are due
  platforms: AnnouncementPlatformTarget[]   // empty = all platforms
  audience: AnnouncementAudience
  oncePerPlatform: boolean                  // true: shown once per platform; false: shown once, ever
  startAt?: string                          // ISO — omitted means "always started"
  endAt?: string                            // ISO — omitted means "never ends"
  triggerPoint?: AnnouncementTrigger        // omitted = 'app_load'
  featureKey?: string                       // e.g. 'salary_cycle' — matches a specific triggerPoint context
  targetUserId?: string                     // when set, only this user gets it — overrides `audience` (used for feedback replies)
  // onboarding_tour content
  steps?: AnnouncementStep[]
  // feature_spotlight content
  title?: string
  body?: string
  iconKey?: string
  ctaLabel?: string
  ctaHref?: string
  createdAt: string
  updatedAt: string
}

// ── Feedback ─────────────────────────────────────────────────────────────────
// User-submitted bug reports / feature requests / general feedback, triaged in
// /admin/feedback. Once addressed, the admin can reply via a targeted Announcement
// (Announcement.targetUserId) so the specific user sees it on next app load.

export type FeedbackType = 'bug' | 'feature_request' | 'other'
export type FeedbackStatus = 'new' | 'in_progress' | 'resolved' | 'wont_fix'

export interface Feedback {
  id: string
  userId: string
  userEmail: string | null
  userName: string | null
  type: FeedbackType
  message: string
  context?: string      // page/route the user was on when they submitted it
  status: FeedbackStatus
  adminNote?: string
  createdAt: string
  updatedAt: string
}

export interface UpcomingPayment {
  id: string
  userId: string
  upcomingId: string
  amount: number
  date: string       // YYYY-MM-DD
  notes?: string
  linkedTransactionId?: string
  efAmount?: number  // part of this payment taken from the Emergency Fund
  createdAt: string
}

export interface UpcomingExpense {
  id: string
  userId: string
  flowType?: UpcomingFlow  // defaults to 'expense' for legacy records
  label: string
  amount: number
  dueDate: string       // YYYY-MM-DD
  category?: Category
  projectId?: string
  notes?: string
  isRecurring?: boolean
  nextUpcomingId?: string  // next month's copy of a recurring item, once added
  // Subscriptions: a recurring item shown on Upcoming's Subscriptions tab. Each renewal is its own
  // item, chained through nextUpcomingId; the newest one carries the subscription's current state.
  isSubscription?: boolean
  billingCycle?: BillingCycle  // how often it renews (default monthly)
  isTrial?: boolean            // this item's due date is when a free trial ends and the first charge lands
  cancelledOn?: string         // YYYY-MM-DD the subscription was stopped; no more renewals are added
  pastCharge?: boolean         // a past renewal added by linking an old transaction to the subscription
  // Savings (a SIP, RD, PPF deposit…): money planned into a savings vehicle. Logging it adds a
  // savings contribution transaction, not an expense, linked to the holding when one is set.
  savingsVehicle?: string
  holdingId?: string           // Net Worth holding the contribution goes into (never the Emergency Fund)
  createdAt: string
}

/** expense: a bill · income: money expected in · savings: money planned into a savings vehicle */
export type UpcomingFlow = 'expense' | 'income' | 'savings'

export type BillingCycle = 'monthly' | 'quarterly' | 'yearly'

export interface MonthlySummary {
  month: string
  totalIncome: number
  totalExpenses: number
  net: number           // P&L net: income − expenses (no borrowings)
  cashNet: number       // True cashflow: net − lent + borrowed
  totalLent: number
  totalBorrowed: number
  lentOutstanding: number
  borrowedOutstanding: number
  repaymentReceived: number
  repaymentPaid: number
  lentOut: number       // cash lent this cycle that didn't come back this cycle (netted per person)
  repaymentIn: number   // repayments this cycle beyond what was lent to that person this cycle — money in
  savingsContributed: number   // cash moved into savings vehicles this period
  savingsWithdrawn: number     // cash pulled back out of savings this period
  byCategory: Record<Category, number>
}

export interface Subtask {
  id: string
  title: string
  done: boolean
  on?: string   // YYYY-MM-DD the step is for (a Plans step: a vaccine shot, an appointment)
}

export type TaskPriority = 'immediate' | 'this-week' | 'later' | 'someday'

// ── Ahead ────────────────────────────────────────────────────────────────────
// Ahead (the old Tasks page) keeps what you might buy, book or do. Its items live in the `tasks`
// collection: a doc without `kind` is an old task, read as a loose thought in the inbox.

/** thought: a loose note in the inbox · buy: one purchase · save (older plans only; new ones are a Do
 *  or a Goal): money going into savings (SIP, FD…),
 *  kept off spending · do: something to get done, cost optional (or money coming in, flow 'in') ·
 *  get (older plans only, now a Do with flow 'in'): money coming in, kept off spending · trip: dated group of bookings · group: items sharing one budget */
export type AheadKind = 'thought' | 'buy' | 'save' | 'do' | 'get' | 'trip' | 'group'
/** Thinking → In progress (`doing`) → Done, like a ticket; Dropped is the way out */
export type AheadStage = 'thinking' | 'doing' | 'done' | 'dropped'
/** As stored: plans saved before Dec 2026 can still say Deciding (now read as Thinking) or Ready (In progress) */
export type AheadStageStored = AheadStage | 'deciding' | 'ready'

/** One product being compared on a buy plan. Prices are typed in by hand when checked. */
export interface AheadOption {
  id: string
  name: string
  price: number
  prevPrice?: number     // the price before the last check, shown struck through
  store?: string
  url?: string
  checkedAt: string      // YYYY-MM-DD the price was last checked
  pros?: string[]
  cons?: string[]
  note?: string
}

export interface AheadEvent {
  at: string             // YYYY-MM-DD
  text: string
}

export interface Task {
  id: string
  userId: string
  title: string
  nextAction?: string    // old tasks: shown as the thought's note
  dueDate?: string       // old tasks: YYYY-MM-DD, read as "bring it back on"
  priority?: TaskPriority // old tasks only
  status: 'pending' | 'done' // kept in step with stage: done/dropped → 'done'
  tags: string[]
  subtasks: Subtask[]    // Ahead: the plan's steps (old tasks' checklists carry over)
  createdAt: string
  completedAt?: string
  // Ahead
  kind?: AheadKind
  stage?: AheadStageStored
  stageAt?: string       // YYYY-MM-DD the stage last changed ("since 12 Nov")
  touchedAt?: string     // ISO, last edit: drives "untouched for N days"
  note?: string
  url?: string
  parentId?: string      // the group or trip this item belongs to
  estimate?: number      // rough cost
  budget?: number
  target?: number        // target price: an option at or under it is flagged
  options?: AheadOption[]
  leaningId?: string     // the option you're leaning towards
  bookedAmount?: number  // booked and still to pay (what's left after any part payments)
  bookedPayOn?: string   // YYYY-MM-DD the booked amount is due
  bookedRef?: string     // PNR, booking id…
  arrivesOn?: string     // YYYY-MM-DD an order is due to be delivered (bought online, on its way)
  arrivedOn?: string     // YYYY-MM-DD it was delivered
  linkedTxnIds?: string[] // the payments made for it (part payments too, while it's open); amounts are read live from Activity
  repeats?: BillingCycle // renews: when it's done, the next one is added to Upcoming
  flow?: 'in'            // a Do whose money comes in (selling something, a claim): kept off spending, linked to income
  upcomingId?: string    // the renewal added to Upcoming
  pocket?: boolean       // a trip's spending money: spends with the trip's tag during its dates count here
  startDate?: string     // trips
  endDate?: string
  people?: number
  tripTag?: string       // trips: transaction tag (without #) whose spends count as pocket money
  neededBy?: string      // YYYY-MM-DD it has to be sorted by (old tasks' due date)
  projectId?: string     // groups: the Project whose payments count as the group's spent
  category?: string      // Planning category (a savings vehicle for Save plans): the estimate is checked against this month's budget for it
  revisitOn?: string     // YYYY-MM-DD "bring it back"
  revisitPayday?: boolean // revisitOn is the next payday
  snoozedUntil?: string  // YYYY-MM-DD: hidden from the inbox / "Still want it?" until then
  droppedReason?: string
  history?: AheadEvent[]
}

// ── Financial Pulse ──────────────────────────────────────────────────────────

export interface PulseHealthScore {
  score: number   // 0–100
  label: 'excellent' | 'good' | 'caution' | 'critical'
  breakdown: {
    spendingControl: number   // max 30
    efProgress: number        // max 20
    savingsMomentum: number   // max 20
    goalsProgress: number     // max 15
    borrowingHealth: number   // max 15
  }
  notes: Record<keyof PulseHealthScore['breakdown'], string>  // one-line reason per part
}

export interface PulseCashPosition {
  monthIncome: number
  borrowedIncome: number  // portion of monthIncome that is borrowed
  monthExpenses: number
  savingsContributed: number
  savingsWithdrawn: number   // cash pulled back out of savings this cycle
  totalLent: number
  lentOut: number         // cash lent this cycle that didn't come back this cycle
  repaymentIn: number     // money you lent earlier that came back this cycle (real cash inflow)
  repaymentPaid: number   // borrowed money you paid back this month (real cash outflow)
  upcomingTotal: number   // bills and planned savings still owed in next 30 days (set aside from free cash)
  upcomingIncome: number  // income still pending to arrive in next 30 days
  carryForward: number    // previous cycle's positive cashNet
  surplusNet: number      // cashNet + carryForward — matches Net cashflow everywhere else
  freeCash: number        // surplusNet − savings − upcoming (daily-budget base)
  daysLeft: number
  dailyBudget: number     // freeCash / daysLeft
}

export interface PulseUpcoming {
  label: string
  amount: number
  dueDate: string
  daysUntil: number      // negative when overdue
  isOverdue: boolean
  type: 'expense' | 'income' | 'savings' | 'borrowing'
}

export interface PulseAllocation {
  label: string
  amount: number
  reason: string
  type: 'ef' | 'project' | 'sip' | 'buffer' | 'discretionary' | 'repayment' | 'custom'
}

export interface PulseSpendCategory {
  category: string
  amount: number
  prevAmount: number
  changePct: number | null   // null if no prior month data
}

export interface PulseGoal {
  label: string
  emoji: string
  current: number
  target: number
  pct: number
  dueDate?: string
  type: 'ef' | 'savings' | 'project'
}

export interface PulseBorrowingAlert {
  person: string
  amount: number
  outstanding: number
  type: 'borrowed' | 'lent'
  dueDate?: string
  isOverdue: boolean
  daysOverdue?: number
}

export interface FinancialPulse {
  month: string
  generatedAt: string
  triggerType: 'month-start' | 'payday' | 'manual'
  headline: string
  health: PulseHealthScore
  cashPosition: PulseCashPosition
  upcoming: PulseUpcoming[]
  allocations: PulseAllocation[]
  spendAnalysis: PulseSpendCategory[]
  goals: PulseGoal[]
  borrowingAlerts: PulseBorrowingAlert[]
}

// ── Health ────────────────────────────────────────────────────────────────────

export type HealthCategory = 'legs' | 'back' | 'neck' | 'strength' | 'full-body'
export type HealthScheduleType = 'daily' | 'hourly-window' | 'weekly'

export interface HealthRoutine {
  id: string
  userId: string
  name: string
  subtitle?: string         // e.g. "1.8km · legs"
  category: HealthCategory
  scheduleType: HealthScheduleType
  reminderTime?: string     // "HH:MM" — informational for now
  daysOfWeek?: string[]     // ['mon','wed','fri'] — for weekly scheduleType
  targetCount?: number      // for hourly-window: how many breaks per day
  order: number
  active: boolean
  createdAt: string
}

export interface HealthLog {
  id: string
  userId: string
  date: string              // YYYY-MM-DD
  routineId: string
  count: number             // 1 for daily/weekly; increments for hourly-window
  completedAt?: string      // ISO timestamp of last tap
  createdAt: string
}

// ── Net Worth ─────────────────────────────────────────────────────────────────

export type AssetKind =
  | 'cash'
  | 'fd_rd'
  | 'gold_grams'
  | 'mutual_fund'
  | 'stocks'
  | 'real_estate'
  | 'vehicle'
  | 'epf_ppf'            // legacy — split into epf / ppf / nps; still rendered for old records
  | 'epf'
  | 'ppf'
  | 'nps'
  | 'post_office'
  | 'other'

export interface NpsHolding {
  schemeCode: string     // npsnav.in scheme code, e.g. "SM008003"
  schemeName: string
  units: number
}

export interface PpfDeposit {
  date: string           // ISO date the deposit was credited
  amount: number
  transactionId?: string // set when this deposit came from a linked savings transaction
  included?: boolean     // linked as money the balance already contained (see AssetContribution.included)
  interest?: boolean     // interest already credited in the passbook: part of the balance, not of what was invested
}

// A savings transaction linked to a holding. Gold buys and PPF deposits carry their link on
// the lot / deposit itself; every other kind (and gold sales) is recorded here.
export interface AssetContribution {
  transactionId: string
  date: string
  amount: number         // signed rupees: + contributed, − withdrawn
  units?: number         // signed mutual fund / NPS units
  schemeCode?: string    // NPS scheme the units belong to
  grams?: number         // gold sold
  karat?: 18 | 22 | 24
  // true: the holding's balance already contained this money when it was linked, so linking and
  // unlinking leave the total alone. false: linking added it, unlinking takes it back out.
  // Entries written before this flag existed have none, and were all already-in-balance links.
  included?: boolean
}

export interface GoldPurchase {
  id: string
  date: string           // ISO date of the buy
  grams: number
  karat: 18 | 22 | 24
  pricePerGram: number
  transactionId?: string // links back to the Transaction that logged this buy, when synced automatically
  included?: boolean     // linked as gold the holding already contained (see AssetContribution.included)
}

/** One EPF passbook balance, as entered on a day */
export interface EpfBalanceEntry {
  date: string    // ISO day
  balance: number
}

export interface Asset {
  id: string
  userId: string
  name: string
  kind: AssetKind
  value: number          // grams for gold_grams (legacy/manual, ignored once goldPurchases is set); invested amount for MF/stocks; current value for rest
  // Gold — a lot-by-lot purchase history (karat can vary per lot); value/karat/investedAmount below
  // stay as a fallback for assets created before this existed.
  karat?: 18 | 22 | 24
  goldPurchases?: GoldPurchase[]
  // Mutual Fund
  schemeCode?: string    // AMFI scheme code
  units?: number         // units held
  // Stocks
  ticker?: string        // e.g. "RELIANCE.NS"
  quantity?: number      // number of shares
  avgBuyPrice?: number   // average buy price per share
  // Common for MF + stocks (what was put in)
  investedAmount?: number
  // EPF — the passbook balance as last entered; it doesn't grow on its own between updates
  balanceAsOf?: string       // ISO date the `value` balance was accurate
  balanceHistory?: EpfBalanceEntry[] // every balance entered, oldest first (drives the chart)
  monthlyContribution?: number // total credited each month (employee + employer); FIRE planning only
  annualRate?: number        // PPF rate override (% p.a.); older EPF holdings may still carry one, unused
  // PPF — value computed from deposit history + statutory quarterly rates
  ppfStartDate?: string
  ppfDeposits?: PpfDeposit[]
  // NPS — valued live from daily scheme NAVs
  npsHoldings?: NpsHolding[]
  // Post Office — which small savings scheme (see POST_OFFICE_SCHEMES); valued manually
  postOfficeScheme?: string
  // Savings transactions linked to this holding (see AssetContribution)
  contributions?: AssetContribution[]
  createdAt: string
  updatedAt: string
}

export type LiabilityKind =
  | 'home_loan'
  | 'car_loan'
  | 'personal_loan'
  | 'credit_card'
  | 'other'

export interface Liability {
  id: string
  userId: string
  name: string
  kind: LiabilityKind
  principal: number       // original loan amount (or current balance for credit card)
  interestRate: number    // annual % (0 for credit card or if unknown)
  tenureMonths: number    // original tenure (0 for credit card)
  startDate: string       // YYYY-MM-DD
  emiAmount?: number      // auto-calculated or manually overridden
  createdAt: string
  updatedAt: string
}
