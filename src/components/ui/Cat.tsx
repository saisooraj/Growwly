'use client'

import { useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import type { CatMood } from '@/lib/catMood'

// ── Is the Cat theme on? ──────────────────────────────────────────────────────
// Read from <html data-accent>, the one thing every part of the theme follows: it is set before
// first paint (layout.tsx), and changes the moment the swatch is tapped in Settings.

function subscribe(onChange: () => void) {
  const mo = new MutationObserver(onChange)
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-accent'] })
  return () => mo.disconnect()
}
const isCat = () => document.documentElement.getAttribute('data-accent') === 'cat'

export const useIsCat = () => useSyncExternalStore(subscribe, isCat, () => false)

// ── The cat ───────────────────────────────────────────────────────────────────

export interface CatProps {
  mood: CatMood
  size?: number
  /** On a ginger hero card: a cream sticker edge keeps the ginger cat from blending in */
  sticker?: boolean
  /** Shown in place of the mood's picture (see DressedCat) */
  outfit?: string
  style?: CSSProperties
}

/** Shows nothing unless the Cat theme is on. Decorative: the words beside it carry the meaning. */
export default function Cat({ mood, size = 96, sticker, outfit, style }: CatProps) {
  if (!useIsCat()) return null
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={outfit ?? mood} src={outfit ? `/cats/outfits/${outfit}.webp` : `/cats/${mood}.webp`} alt="" aria-hidden draggable={false} width={size} height={size}
      className={`cat-img cat-${mood}${sticker ? ' cat-sticker' : ''}`} style={{ width: size, height: size, ...style }}
    />
  )
}

/** The cat in the Cat theme, the usual icon in every other one */
export function CatOr({ children, ...cat }: CatProps & { children: ReactNode }) {
  return useIsCat() ? <Cat {...cat} /> : <>{children}</>
}
