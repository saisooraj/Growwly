import type { CategoryRule, Transaction, UserSettings } from '@/types'

/**
 * Category rules: "a note containing swiggy is always Food & Dining".
 * They live in settings.categoryRules, are checked before the AI or keyword guesses,
 * and only ever choose a category — amounts and totals are never touched.
 */

export type RuleType = CategoryRule['type']

export const MAX_RULES = 200
const MAX_MATCH = 40

// Words that never make a useful rule on their own
const STOP = new Set([
  'the', 'a', 'an', 'to', 'for', 'at', 'and', 'of', 'in', 'on', 'with', 'from', 'by', 'my', 'me',
  'paid', 'pay', 'payment', 'bill', 'upi', 'via', 'got', 'bought', 'buy', 'new', 'some',
])

export const rulesOf = (settings: Pick<UserSettings, 'categoryRules'> | null | undefined): CategoryRule[] =>
  settings?.categoryRules ?? []

/**
 * May a note be sent to the AI for a category? On unless switched off in Settings → Data & privacy.
 * Until the settings have loaded the choice isn't known, so nothing is sent.
 */
export const mayAskAi = (loaded: boolean, settings: Pick<UserSettings, 'aiSuggestions'> | null | undefined): boolean =>
  loaded && settings?.aiSuggestions !== false

export function normaliseMatch(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, MAX_MATCH)
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Whole words only: "ola" matches "Ola to office" but not "granola" */
export function ruleMatches(match: string, text: string): boolean {
  const m = normaliseMatch(match)
  if (!m || !text) return false
  const hay = text.toLowerCase().replace(/\s+/g, ' ')
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(m)}($|[^\\p{L}\\p{N}])`, 'u').test(hay)
}

/** The rule for this note, if any. The longest match wins, so "uber eats" beats "uber". */
export function findRule(text: string, type: string, rules: CategoryRule[]): CategoryRule | null {
  if (type !== 'expense' && type !== 'income') return null
  let best: CategoryRule | null = null
  for (const r of rules) {
    if (r.type !== type || !ruleMatches(r.match, text)) continue
    if (!best || r.match.length > best.match.length) best = r
  }
  return best
}

/** A first guess at the word to make a rule from: the first word that isn't filler */
const WORD_SPLIT = new RegExp("[^\\p{L}\\p{N}'&.]+", 'u')
const EDGE_PUNCT = new RegExp('^[^\\p{L}\\p{N}]+|[^\\p{L}\\p{N}]+$', 'gu')

export function suggestMatch(notes: string): string {
  const words = notes.toLowerCase().split(WORD_SPLIT).map(w => w.replace(EDGE_PUNCT, ''))
  return words.find(w => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w)) ?? ''
}

/** Add a rule, or replace the one with the same words and type */
export function upsertRule(rules: CategoryRule[], next: { match: string; category: string; type: RuleType }): CategoryRule[] {
  const match = normaliseMatch(next.match)
  const existing = rules.find(r => r.type === next.type && r.match === match)
  if (existing) return rules.map(r => (r === existing ? { ...r, category: next.category } : r))
  const rule: CategoryRule = {
    id: Math.random().toString(36).slice(2, 10),
    match,
    category: next.category,
    type: next.type,
    createdAt: new Date().toISOString(),
  }
  return [...rules, rule].slice(-MAX_RULES)
}

/**
 * Past transactions the rule would move: same type, note matches, a different category.
 * Fuel fill-ups are left alone unless the rule is for Fuel, so their litres and mileage
 * never end up on a non-fuel expense.
 */
export function pastMatches(transactions: Transaction[], rule: Pick<CategoryRule, 'match' | 'category' | 'type'>): Transaction[] {
  return transactions.filter(t =>
    t.type === rule.type &&
    !t.transferKind &&
    t.category !== rule.category &&
    (rule.category === 'Fuel' || t.fuelLitres == null) &&
    ruleMatches(rule.match, t.notes ?? ''),
  )
}

/**
 * Every write needed to move those transactions: each one, plus any refunds logged
 * against a moved expense, since a refund comes off the total of its own category.
 */
export function pastMoveIds(transactions: Transaction[], moved: Transaction[]): string[] {
  const ids = new Set(moved.map(t => t.id))
  for (const t of transactions) if (t.type === 'refund' && t.refundOf && ids.has(t.refundOf)) ids.add(t.id)
  return Array.from(ids)
}
