// Which cat to show, worked out from the user's own numbers. Used only by the Cat theme.
// Each mood is a picture: public/cats/<mood>.webp

export type CatMood =
  | 'idle' | 'relaxed' | 'alert' | 'nervous' | 'celebrate' | 'sleeping'
  | 'peek' | 'writing' | 'saving' | 'wave' | 'oops' | 'head'
  // One per page, for when there's nothing to react to
  | 'look' | 'invest' | 'market' | 'retire' | 'fit' | 'lend' | 'calendar' | 'goal' | 'chat' | 'search' | 'receipt'

/** A couple of words beside the Overview cat. No figures: the card's own text carries those. */
const LINES: Partial<Record<CatMood, string[]>> = {
  relaxed:  ['Purring along', 'Nap well earned', 'All calm here'],
  alert:    ['Ears up', 'One eye open', 'Watching this one'],
  nervous:  ['Tail’s all puffed', 'Paws off the wallet', 'Easy does it'],
  sleeping: ['Still napping'],
}

/** The same line all day, a different one tomorrow */
export function catLine(mood: CatMood): string | null {
  const lines = LINES[mood]
  if (!lines) return null
  const d = new Date()
  return lines[(d.getMonth() * 31 + d.getDate()) % lines.length]
}

// What the cat says when it's tapped (components/ui/TapCat)
const TAPS = [
  'Mrrp?', 'A bit to the left. Perfect.', 'I was guarding your wallet.', 'Five more minutes.', 'You may continue.',
  'That’s the spot.', 'I accept payment in naps.', 'Boop received.', 'Is it dinner yet?',
]
const tapStart = Math.floor(Math.random() * TAPS.length)
export const tapLine = (n: number) => TAPS[(tapStart + n) % TAPS.length]

/** Two marks on the user's own spending: `mid` is worth a look, `big` is among their largest */
export function spendMarks(recent: number[]): { mid: number; big: number } {
  // Too little history to know what's normal for them
  if (recent.length < 20) return { mid: 3000, big: 10000 }
  const s = recent.slice().sort((a, b) => a - b)
  const at = (q: number) => s[Math.min(s.length - 1, Math.floor(q * s.length))]
  const median = at(0.5)
  const mid = Math.max(at(0.85), median * 2)
  return { mid, big: Math.max(at(0.95), median * 4, mid) }
}
