// Category rules in the AI chat. The model picks a category without knowing the user's rules, so
// they are applied here, to the proposal, before the confirm card shows. Rules stay on the device.

import type { CategoryRule } from '@/types'
import { findRule, ruleMatches } from '@/lib/categoryRules'
import { getCategoryDisplayName } from '@/lib/categoryIcons'
import type { AddTransactionPayload, PendingAction } from './types'

const CUES = new Set(['under', 'as', 'in', 'into', 'category'])
const FILLER = new Set(['the', 'my', 'is'])

const NOT_WORD = new RegExp('[^\\p{L}\\p{N}]+', 'u')

// Lower-case words, singular, so "gift" finds Gifts and "grocery" finds Groceries
const wordsOf = (s: string) => s.toLowerCase().split(NOT_WORD).filter(Boolean)
  .map(w => (w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 3 ? w.replace(/s$/, '') : w))

/**
 * Did the user name this category themselves? Then their words beat the rule.
 * In the message that has the rule's word, only a clear "under Gifts" or "Gifts category" counts:
 * "swiggy food 300" describes the spend. In a later message ("no, gifts") naming it is enough.
 */
function userNamed(category: string, match: string, said: string[]): boolean {
  const name = new Set(wordsOf(getCategoryDisplayName(category)).filter(w => w.length >= 3))
  for (let i = said.length - 1; i >= 0; i--) {
    const words = wordsOf(said[i])
    if (ruleMatches(match, said[i])) {
      return words.some((w, at) => {
        if (!name.has(w)) return false
        const before = FILLER.has(words[at - 1]) ? words[at - 2] : words[at - 1]
        return CUES.has(before) || words[at + 1] === 'category'
      })
    }
    if (words.some(w => name.has(w))) {
      // Only an answer about this spend counts, not an older question that happened to say "food"
      return i === said.length - 1 || said.slice(0, i).some(s => ruleMatches(match, s))
    }
  }
  return false
}

/** The proposal with the user's rule applied, or unchanged. `said`: the user's messages, latest last. */
export function applyCategoryRule(action: PendingAction, rules: CategoryRule[], said: string[]): PendingAction {
  if (action.type !== 'add_transaction' || !rules.length) return action
  const p = action.payload as AddTransactionPayload
  // The note is what the rule is about; without one, go by what the user typed
  const rule = findRule(p.notes?.trim() || said[said.length - 1] || '', p.type, rules)
  if (!rule || rule.category === p.category || userNamed(p.category, rule.match, said)) return action
  return {
    ...action,
    payload: { ...p, category: rule.category },
    rule: { match: rule.match, category: rule.category },
    preview: action.preview.replace(/^Category: .*$/m, () => `Category: ${getCategoryDisplayName(rule.category)} (your rule for “${rule.match}”)`),
  }
}
