// Draws the Cat theme's share card: a square picture with the cat, one line about the user's
// progress and no amounts. Made on the device; nothing is uploaded.

export type ShareKind = 'streak' | 'saved' | 'budget'

export interface ShareCard {
  kind: ShareKind
  big: string        // "42 days", "22%"
  line: string       // "in a row of keeping track of my money"
  small?: string     // "November 2026"
  cat: string        // picture path
}

const SIZE = 1080
const C = { a: '#E2702F', b: '#F4A765', card: '#FFFBF5', ink: '#3A2A20', soft: '#7A6151', brand: '#D9622B', paw: '#F6E3CC' }
const HEAD = "'Fredoka', 'Nunito', ui-rounded, sans-serif"
const BODY = "'Nunito', ui-rounded, system-ui, sans-serif"

const picture = (src: string) => new Promise<HTMLImageElement>((ok, no) => {
  const img = new Image()
  img.onload = () => ok(img)
  img.onerror = () => no(new Error(`Couldn’t load ${src}`))
  img.src = src
})

function paw(x: CanvasRenderingContext2D, cx: number, cy: number, s: number, turn: number) {
  x.save(); x.translate(cx, cy); x.rotate(turn); x.fillStyle = C.paw
  const dot = (dx: number, dy: number, rx: number, ry: number, r = 0) => { x.beginPath(); x.ellipse(dx * s, dy * s, rx * s, ry * s, r, 0, Math.PI * 2); x.fill() }
  dot(0, 0.35, 0.5, 0.4); dot(-0.62, -0.2, 0.19, 0.27, -0.4); dot(-0.23, -0.55, 0.2, 0.29, -0.1); dot(0.23, -0.55, 0.2, 0.29, 0.1); dot(0.62, -0.2, 0.19, 0.27, 0.4)
  x.restore()
}

function panel(x: CanvasRenderingContext2D, left: number, top: number, w: number, h: number, r: number) {
  x.beginPath(); x.moveTo(left + r, top)
  x.arcTo(left + w, top, left + w, top + h, r); x.arcTo(left + w, top + h, left, top + h, r)
  x.arcTo(left, top + h, left, top, r); x.arcTo(left, top, left + w, top, r); x.closePath()
}

/** Sets the largest font up to `px` that keeps `text` within `max` wide */
function fit(x: CanvasRenderingContext2D, text: string, weight: number, px: number, family: string, max: number) {
  x.font = `${weight} ${px}px ${family}`
  const w = x.measureText(text).width
  if (w > max) x.font = `${weight} ${Math.floor((px * max) / w)}px ${family}`
}

export async function drawShareCard(card: ShareCard): Promise<Blob> {
  const words = `${card.big}${card.line}${card.small ?? ''}Growwly`
  const fonts = Promise.all([document.fonts.load(`600 100px 'Fredoka'`, words), document.fonts.load(`700 40px 'Nunito'`, words)]).catch(() => {})
  const [cat, head] = await Promise.all([
    picture(card.cat), picture('/cats/head.webp'),
    // Offline the fonts may never come: draw with the phone's own rounded one after a moment
    Promise.race([fonts, new Promise(r => setTimeout(r, 2500))]),
  ])

  const el = document.createElement('canvas')
  el.width = el.height = SIZE
  const x = el.getContext('2d')
  if (!x) throw new Error('No canvas')

  const g = x.createLinearGradient(0, 0, SIZE, SIZE)
  g.addColorStop(0, C.a); g.addColorStop(1, C.b)
  x.fillStyle = g; x.fillRect(0, 0, SIZE, SIZE)
  panel(x, 56, 56, SIZE - 112, SIZE - 112, 72); x.fillStyle = C.card; x.fill()
  paw(x, 170, 190, 52, -0.4); paw(x, 262, 330, 40, -0.15); paw(x, 905, 200, 46, 0.45); paw(x, 838, 372, 36, 0.2)

  // The cat stands on one line whatever its outfit's shape
  const k = Math.min(520 / cat.naturalWidth, 450 / cat.naturalHeight)
  const w = cat.naturalWidth * k, h = cat.naturalHeight * k
  x.imageSmoothingQuality = 'high'
  x.drawImage(cat, (SIZE - w) / 2, 575 - h, w, h)

  const max = SIZE - 240
  x.textAlign = 'center'; x.textBaseline = 'alphabetic'
  x.fillStyle = C.brand; fit(x, card.big, 600, 168, HEAD, max); x.fillText(card.big, SIZE / 2, 755)
  x.fillStyle = C.ink; fit(x, card.line, 700, 46, BODY, max); x.fillText(card.line, SIZE / 2, 842)
  if (card.small) { x.fillStyle = C.soft; fit(x, card.small, 700, 36, BODY, max); x.fillText(card.small, SIZE / 2, 896) }

  // Growwly, with the cat's head, centred along the bottom
  x.font = `600 40px ${HEAD}`
  const nameW = x.measureText('Growwly').width
  const headW = 58, headH = headW * (head.naturalHeight / head.naturalWidth), gap = 14
  const from = (SIZE - headW - gap - nameW) / 2
  x.drawImage(head, from, 962 - headH / 2, headW, headH)
  x.textAlign = 'left'; x.fillStyle = C.soft; x.fillText('Growwly', from + headW + gap, 976)

  return new Promise((ok, no) => el.toBlob(b => (b ? ok(b) : no(new Error('No picture'))), 'image/png'))
}
