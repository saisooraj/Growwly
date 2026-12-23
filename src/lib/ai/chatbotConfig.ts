export interface ModelOption {
  id: string
  label: string
  description: string
}

export const GROQ_MODELS: ModelOption[] = [
  { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B', description: 'Best quality · Recommended' },
  { id: 'openai/gpt-oss-20b',  label: 'GPT-OSS 20B',  description: 'Faster responses' },
  { id: 'qwen/qwen3.8-27b',    label: 'Qwen 3.8 27B', description: 'Alternative model' },
]

export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b'

// Small model for one-shot background tasks (e.g. auto-categorising a transaction)
export const FAST_GROQ_MODEL = 'openai/gpt-oss-20b'

// Tried in order when the chosen model fails with a retryable error (rate limit / unavailable / retired).
// The chosen model is skipped, so listing all of them means every other model gets a turn.
export const GROQ_FALLBACK_CHAIN = [
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',     // before the small model, which made more mistakes with the user's figures
  'openai/gpt-oss-20b',
]

export function isKnownGroqModel(id: unknown): id is string {
  return GROQ_MODELS.some(m => m.id === id)
}

export function groqModelLabel(id: string): string {
  return GROQ_MODELS.find(m => m.id === id)?.label ?? id
}
