'use client'

import { useState, type ReactNode } from 'react'

/**
 * A holding's logo on a rounded white tile (white in dark mode too, so every mark stays legible).
 * If the image can't load, `fallback` (the usual monogram or arrow tile) shows instead.
 * `corner` sits on the bottom-right edge, e.g. the market's up/down dot.
 */
export default function LogoTile({ src, size, radius, fallback, corner }: {
  src: string | null
  size: number
  radius: number
  fallback: ReactNode
  corner?: ReactNode
}) {
  const [failed, setFailed] = useState<string | null>(null)
  if (!src || failed === src) return <>{fallback}</>
  return (
    <span style={{ position: 'relative', width: size, height: size, flex: 'none', display: 'block' }}>
      <span style={{ position: 'relative', display: 'block', width: size, height: size, borderRadius: radius, overflow: 'hidden', background: '#fff' }}>
        <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" draggable={false}
          onError={() => setFailed(src)} style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }} />
        {/* Hairline on top of the image so white logos still have an edge on a white card */}
        <span style={{ position: 'absolute', inset: 0, borderRadius: radius, boxShadow: 'inset 0 0 0 1px var(--border)', pointerEvents: 'none' }} />
      </span>
      {corner && <span style={{ position: 'absolute', right: -4, bottom: -4 }}>{corner}</span>}
    </span>
  )
}
