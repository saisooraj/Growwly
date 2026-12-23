'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { tapLine, type CatMood } from '@/lib/catMood'
import Cat, { useIsCat } from './Cat'
import DressedCat from './DressedCat'

const MOVES: { frames: Keyframe[]; ms: number; purr?: boolean }[] = [
  // A purr: a fast little shiver, with a buzz on phones that allow it
  { ms: 700, purr: true, frames: Array.from({ length: 15 }, (_, i) => ({ transform: `translateX(${i === 0 || i === 14 ? 0 : i % 2 ? 1 : -1}px)` })) },
  // A hop
  { ms: 480, frames: [{ transform: 'none' }, { transform: 'translateY(-9px) scale(1.03)' }, { transform: 'scale(1.05,.94)' }, { transform: 'none' }] },
  // A head tilt
  { ms: 900, frames: [{ transform: 'none' }, { transform: 'rotate(-7deg)' }, { transform: 'rotate(-7deg)' }, { transform: 'rotate(5deg)' }, { transform: 'none' }] },
]

/**
 * A cat that answers a tap: it purrs, hops or tilts its head, and says something. A napping-eyed
 * cat with no outfit on also opens its eyes for a moment. Shows nothing outside the Cat theme.
 * `onSay` hands the words to the caller (the Month card has its own bubble) instead of showing them;
 * `onTap` replaces the words altogether.
 */
export default function TapCat({ mood, size = 96, sticker, dressed, place = 'up', onSay, onTap, label = 'Pet the cat', style }: {
  mood: CatMood
  size?: number
  sticker?: boolean
  dressed?: boolean
  /** Where the words go: above, lined up with the cat's right edge, or to its right */
  place?: 'up' | 'right'
  onSay?: (line: string | null) => void
  onTap?: () => void
  label?: string
  style?: CSSProperties
}) {
  const isCat = useIsCat()
  const body = useRef<HTMLSpanElement>(null)
  const count = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [line, setLine] = useState<string | null>(null)
  const [awake, setAwake] = useState(false)
  useEffect(() => () => clearTimeout(timer.current), [])
  if (!isCat) return null

  const say = (s: string | null) => { if (onSay) onSay(s); else setLine(s) }

  function tap() {
    const n = count.current++
    const move = MOVES[n % MOVES.length]
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      body.current?.animate(move.frames, { duration: move.ms, easing: 'ease-in-out' })
      if (move.purr) try { navigator.vibrate?.([18, 30, 18, 30, 18]) } catch { /* not allowed here */ }
    }
    if (onTap) { onTap(); return }
    say(move.purr ? 'Purrrr…' : tapLine(n))
    setAwake(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => { say(null); setAwake(false) }, 2600)
  }

  const shown: CatMood = awake && mood === 'relaxed' ? 'idle' : mood
  return (
    <span style={{ position: 'relative', display: 'block', flex: 'none', width: size, height: size, ...style }}>
      <button type="button" onClick={tap} aria-label={label} className="cat-tap" style={{ width: size, height: size }}>
        <span ref={body} style={{ display: 'block', transformOrigin: '50% 100%' }}>
          {dressed ? <DressedCat mood={shown} size={size} sticker={sticker} /> : <Cat mood={shown} size={size} sticker={sticker} />}
        </span>
      </button>
      {!onSay && line && <span role="status" className={`cat-say cat-say-${place}`}>{line}</span>}
    </span>
  )
}
