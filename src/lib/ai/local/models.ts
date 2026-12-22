import type { ModelOption } from '../chatbotConfig'

// Full model ids, not CLI aliases: an alias such as `opus` resolves to whatever the installed
// CLI version maps it to, which on an older CLI is an older model.
export const CLAUDE_MODELS: ModelOption[] = [
  { id: 'claude-opus-5-5',           label: 'Opus 5.5',   description: 'Best all-round · Default' },
  { id: 'claude-sonnet-5-5',         label: 'Sonnet 5.5', description: 'Faster replies' },
  { id: 'claude-haiku-5-5',          label: 'Haiku 5.5',  description: 'Fastest · lightest on plan usage' },
  { id: 'claude-fable-5-1',          label: 'Fable 5.1',  description: 'Most capable · heaviest on plan usage' },
]

export const DEFAULT_CLAUDE_MODEL = 'claude-opus-5-5'

// Small parsing jobs (one-line entry, receipts, search, the command bar) don't need the main
// model; the quick one answers faster and uses less of the plan.
// A saved Haiku 4.5 choice is no longer in the list, so it resets to this on the next load.
export const DEFAULT_QUICK_MODEL = 'claude-haiku-5-5'

export function isKnownClaudeModel(id: unknown): id is string {
  return CLAUDE_MODELS.some(m => m.id === id)
}

export function claudeModelLabel(id: string): string {
  return CLAUDE_MODELS.find(m => m.id === id)?.label ?? id
}
