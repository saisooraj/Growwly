// "About you": a short note the owner writes for Claude — goals, risk appetite, tax regime,
// dependants, money outside Growwly. Kept only in this browser (localStorage), sent with each
// local AI request, and added to the system prompt as context.

export const MAX_PROFILE_CHARS = 1500

const key = (userId: string) => `growwly-ai-profile-${userId}`

export function loadAiProfile(userId: string): string {
  if (typeof window === 'undefined') return ''
  try {
    return localStorage.getItem(key(userId)) ?? ''
  } catch {
    return ''
  }
}

export function saveAiProfile(userId: string, text: string): void {
  try {
    const trimmed = text.trim().slice(0, MAX_PROFILE_CHARS)
    if (trimmed) localStorage.setItem(key(userId), trimmed)
    else localStorage.removeItem(key(userId))
  } catch { /* storage blocked: the profile just isn't kept */ }
}
