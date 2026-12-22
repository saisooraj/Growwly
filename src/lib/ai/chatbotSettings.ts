import { DEFAULT_GROQ_MODEL, isKnownGroqModel } from './chatbotConfig'
import { DEFAULT_CLAUDE_MODEL, DEFAULT_QUICK_MODEL, isKnownClaudeModel } from './local/models'

export interface ChatbotProviderConfig {
  groqModel: string
  groqApiKey: string       // '' = use server env key
  claudeModel: string      // local Claude path only (see lib/ai/local): chat and analysis
  claudeQuickModel: string // local Claude path only: small parsing jobs
}

export const DEFAULT_CHATBOT_CONFIG: ChatbotProviderConfig = {
  groqModel: DEFAULT_GROQ_MODEL,
  groqApiKey: '',
  claudeModel: DEFAULT_CLAUDE_MODEL,
  claudeQuickModel: DEFAULT_QUICK_MODEL,
}

function storageKey(userId: string) {
  return `groowtt-settings-${userId}`
}

export function loadChatbotSettings(userId: string): ChatbotProviderConfig {
  if (typeof window === 'undefined') return DEFAULT_CHATBOT_CONFIG
  try {
    const raw = localStorage.getItem(storageKey(userId))
    if (!raw) return DEFAULT_CHATBOT_CONFIG
    const saved = { ...DEFAULT_CHATBOT_CONFIG, ...JSON.parse(raw) }
    // A saved model may since have been retired by Groq — fall back to the current default
    if (!isKnownGroqModel(saved.groqModel)) saved.groqModel = DEFAULT_GROQ_MODEL
    if (!isKnownClaudeModel(saved.claudeModel)) saved.claudeModel = DEFAULT_CLAUDE_MODEL
    if (!isKnownClaudeModel(saved.claudeQuickModel)) saved.claudeQuickModel = DEFAULT_QUICK_MODEL
    return saved
  } catch {
    return DEFAULT_CHATBOT_CONFIG
  }
}

export function saveChatbotSettings(userId: string, config: ChatbotProviderConfig): void {
  if (typeof window === 'undefined') return
  localStorage.setItem(storageKey(userId), JSON.stringify(config))
}
