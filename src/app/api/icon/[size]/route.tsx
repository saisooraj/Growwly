import { ImageResponse } from 'next/og'
import { NextRequest } from 'next/server'


// Same artwork as public/icon.svg
const SVG = encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#22c55e"/>
      <stop offset="100%" stop-color="#16a34a"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="url(#g)"/>
  <g transform="translate(86 86) scale(14.167)" fill="none" stroke="white" stroke-opacity="0.95" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/>
    <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>
  </g>
</svg>`)

export async function GET(_: NextRequest, { params }: { params: Promise<{ size: string }> }) {
  // Capped: drawing a huge icon on request would be an easy way to run up the server's time
  const size = Math.min(Math.max(parseInt((await params).size) || 192, 16), 1024)

  return new ImageResponse(
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`data:image/svg+xml,${SVG}`} width={size} height={size} alt="Growwly" />,
    { width: size, height: size }
  )
}
