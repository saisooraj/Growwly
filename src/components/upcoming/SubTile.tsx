'use client'

import type { JSX } from 'react'
import {
  IconBrandAdobe, IconBrandAmazon, IconBrandApple, IconBrandAudible, IconBrandBumble, IconBrandDiscord,
  IconBrandDropbox, IconBrandGithub, IconBrandGoogle, IconBrandGrammarly, IconBrandLinkedin, IconBrandMedium,
  IconBrandNetflix, IconBrandNotion, IconBrandOffice, IconBrandOpenai, IconBrandSpotify, IconBrandTinder,
  IconBrandXbox, IconBrandYoutube, IconBrandZoom, type Icon as TablerIcon,
} from '@tabler/icons-react'
import { matchService, type Service } from '@/lib/subscriptions'
import { catColor } from './upView'

// Services with a Tabler brand mark; the rest get their initial on the brand colour
const ICONS: Record<string, TablerIcon> = {
  netflix: IconBrandNetflix, spotify: IconBrandSpotify, youtube: IconBrandYoutube, prime: IconBrandAmazon,
  applemusic: IconBrandApple, appletv: IconBrandApple, icloud: IconBrandApple, googleone: IconBrandGoogle,
  chatgpt: IconBrandOpenai, microsoft365: IconBrandOffice, adobe: IconBrandAdobe, notion: IconBrandNotion,
  github: IconBrandGithub, linkedin: IconBrandLinkedin, bumble: IconBrandBumble, tinder: IconBrandTinder,
  audible: IconBrandAudible, xbox: IconBrandXbox, dropbox: IconBrandDropbox, zoom: IconBrandZoom,
  discord: IconBrandDiscord, grammarly: IconBrandGrammarly, medium: IconBrandMedium,
}

// Claude's starburst symbol (Tabler has no mark for it); drawn in currentColor so it sits white on the tile
function ClaudeMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="currentColor" aria-hidden>
      <path d="m19.6 66.5 19.7-11 .3-1-.3-.5h-1l-3.3-.2-11.2-.3L14 53l-9.5-.5-2.4-.5L0 49l.2-1.5 2-1.3 2.9.2 6.3.5 9.5.6 6.9.4L38 49.1h1.6l.2-.7-.5-.4-.4-.4L29 41l-10.6-7-5.6-4.1-3-2-1.5-2-.6-4.2 2.7-3 3.7.3.9.2 3.7 2.9 8 6.1L37 36l1.5 1.2.6-.4.1-.3-.7-1.1L33 25l-6-10.4-2.7-4.3-.7-2.6c-.3-1-.4-2-.4-3l3-4.2L28 0l4.2.6L33.8 2l2.6 6 4.1 9.3L47 29.9l2 3.8 1 3.4.3 1h.7v-.5l.5-7.2 1-8.7 1-11.2.3-3.2 1.6-3.8 3-2L61 2.6l2 2.9-.3 1.8-1.1 7.7L59 27.1l-1.5 8.2h.9l1-1.1 4.1-5.4 6.9-8.6 3-3.5L77 13l2.3-1.8h4.3l3.1 4.7-1.4 4.9-4.4 5.6-3.7 4.7-5.3 7.1-3.2 5.7.3.4h.7l12-2.6 6.4-1.1 7.6-1.3 3.5 1.6.4 1.6-1.4 3.4-8.2 2-9.6 2-14.3 3.3-.2.1.2.3 6.4.6 2.8.2h6.8l12.6 1 3.3 2 1.9 2.7-.3 2-5.1 2.6-6.8-1.6-16-3.8-5.4-1.3h-.8v.4l4.6 4.5 8.3 7.5L89 80.1l.5 2.4-1.3 2-1.4-.2-9.2-7-3.6-3-8-6.8h-.5v.7l1.8 2.7 9.8 14.7.5 4.5-.7 1.4-2.6 1-2.7-.6-5.8-8-6-9-4.7-8.2-.5.4-2.9 30.2-1.3 1.5-3 1.2-2.5-2-1.4-3 1.4-6.2 1.6-8 1.3-6.4 1.2-7.9.7-2.6v-.2H49L43 72l-9 12.3-7.2 7.6-1.7.7-3-1.5.3-2.8L24 86l10-12.8 6-7.9 4-4.6-.1-.5h-.3L17.2 77.4l-4.7.6-2-2 .2-3 1-1 8-5.5Z" />
    </svg>
  )
}
// Airtel's symbol (dashboard-icons' airtel.svg), kept inline so it works offline; white on the red tile
function AirtelMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 972 1056" fill="currentColor" aria-hidden>
      <path d="M289.6 1055.9c-45.3 0-78.2-16.7-97.9-49.7C142.3 923.8 193 820.5 217 780c16.6-27.9 41.5-57.8 64.9-77.7 23.4-19.6 59.2-43.2 96.9-43.2h2.9c39.4 1.2 81.1 28.5 82.9 72.2 1.3 32.8-20.3 55.7-36.1 72.5l-2.8 3.1c-12.8 13.5-25.4 26-37.6 38.2-21.6 21.1-41.8 41.3-61.7 66.4 0 0-55.1 84.4 35.3 58.7 5-1.7 10.5-4 16.9-6.5l2.9-1.2c21.5-8.5 41.8-20.4 60-31l3.5-2c38.7-22.2 82.2-55.2 129.4-97.9 92.3-83.8 159-171.3 197.7-260 28.4-65.2 33.4-136.3 12.6-181.5-12-25.9-32-42.4-59.4-49-8.7-2.3-17.8-3.1-27.1-3.1-18.8 0-39.2 4-62.6 12.5-90 33.1-170 90-247.2 144.8l-9.2 6.7c-9.6 6.8-18.9 13.5-28.5 20.1-3.5 2.2-6.9 4.7-10.3 7.4-54.4 35.3-133.8 77.1-206.3 77.1-35.4 0-65.7-10.1-89.8-30.2C17.4 554.1 2.8 523.9 1 487c-4.1-87.1 64-189.6 123.8-250.9 25.6-24.1 53.4-46.7 82.3-67.5 4.1-2.5 7.6-5 10.9-7.6 4.5-3.2 8.5-5.9 12.6-8.6l.7-.5 4.5-3C377.3 50.5 510.8.8 632.6.8c133.3 0 203.8 59.8 210.3 65.6 56.6 42.3 95.5 98.5 115.7 166.5 27.4 93.5 5.1 193-10.8 244.3-39 125.9-107.2 229.2-220.6 334.4C675.9 859.1 626 898.9 575 933l-13.1 8.7c-48.2 32.3-98.3 65.8-161.3 89.9-42.1 16.2-79.5 24.3-111 24.3" />
    </svg>
  )
}
// Jio's wordmark (uxwing's jio-logo-icon.svg without its blue circle), cropped to the letters; white on the blue tile
function JioMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="44 29 432 432" fill="currentColor" aria-hidden>
      <path d="M375.19 310.59c-18.84 0-31.79-13.82-31.79-33.58 0-19.45 13.23-33.28 31.79-33.28S407 257.56 407 277.29c0 19.13-13.53 33.28-31.79 33.28l-.02.02zm.64-109.91c-48.32 0-80.47 30.66-80.47 76.29 0 46.83 30.96 76.89 79.55 76.89 48.3 0 80.11-30.06 80.11-76.59 0-45.93-31.47-76.59-79.21-76.59h.02zm-124.52-66.87c-18.27 0-29.76 10.3-29.76 26.51 0 16.52 11.78 26.82 30.61 26.82 18.28 0 29.76-10.3 29.76-26.82 0-16.48-11.78-26.51-30.61-26.51zm3.24 68.35h-5.91c-14.4 0-25.33 6.76-25.33 27.41v94.3c0 20.9 10.58 27.39 25.94 27.39h5.88c14.44 0 24.74-7.04 24.74-27.42v-94.27c0-21.23-10.03-27.41-25.32-27.41zm-77.14-44.46h-8.54c-16.21 0-25.04 9.17-25.04 27.41v88.1c0 22.69-7.69 30.64-25.6 30.64-14.13 0-25.63-6.19-34.78-17.41-.89-1.15-19.45 7.66-19.45 29.51 0 23.55 22.07 37.99 63.03 37.99 49.79 0 76.01-25.03 76.01-79.83l.01-89.04c0-18.26-8.81-27.37-25.64-27.37z" />
    </svg>
  )
}
const CUSTOM: Record<string, (p: { size: number }) => JSX.Element> = { claude: ClaudeMark, airtel: AirtelMark, jio: JioMark }

/** A rounded square with the service's mark, or the name's first letter on its category colour */
export default function SubTile({ label, service, category, size = 44, muted = false }: {
  label: string; service?: Service; category?: string; size?: number; muted?: boolean
}) {
  const svc = service ?? matchService(label)
  const Icon = svc ? ICONS[svc.id] : undefined
  const Custom = svc ? CUSTOM[svc.id] : undefined
  const bg = svc?.color ?? catColor(category)
  const letter = (svc?.name ?? label).trim().charAt(0).toUpperCase() || '•'
  return (
    <span
      aria-hidden
      style={{
        width: size, height: size, borderRadius: Math.round(size * 0.28), flexShrink: 0,
        background: bg, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontWeight: 700, fontSize: Math.round(size * 0.42), lineHeight: 1,
        filter: muted ? 'grayscale(1)' : undefined, opacity: muted ? 0.55 : 1,
        boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.12)',
      }}
    >
      {Custom ? <Custom size={Math.round(size * 0.58)} /> : Icon ? <Icon size={Math.round(size * 0.56)} stroke={1.8} /> : letter}
    </span>
  )
}
