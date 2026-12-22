// What the daily reminder says to Cat theme users. No figures, and nothing that scolds.

const EVENING = [
  'Any spends today? I saved you a spot on the list.',
  'I sniffed around for today’s receipts. Found none. Care to add one?',
  'Two taps and I’ll go back to my nap.',
  'Today’s page is still blank, and I’m sitting on it.',
  'Quick one before dinner: what did today cost?',
  'I batted today’s receipts under the sofa. Remember them for me?',
  'Your spending list is warm. I’ve been lying on it.',
]

const MORNING = [
  'Stretch, yawn, log. Anything from yesterday to add?',
  'Good morning! I’m up, so the list is open.',
  'First coffee, then the list. I’ll keep it warm.',
  'New day, clean paws. Add spends as they happen.',
  'I’m at the window, watching for today’s first spend.',
]

/** One line a day, in turn, so the same one never comes twice running. `date` is YYYY-MM-DD. */
export function catReminder(date: string, morning: boolean): string {
  const lines = morning ? MORNING : EVENING
  return lines[Math.floor(Date.parse(date) / 86400000) % lines.length]
}
