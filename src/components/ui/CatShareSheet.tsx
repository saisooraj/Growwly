'use client'

import { useEffect, useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import toast from 'react-hot-toast'
import { Download, Share2, X } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { OUTFITS, OUTFITS_READY } from '@/lib/catOutfits'
import { finishedMonth } from '@/lib/catMonth'
import { drawShareCard, type ShareCard, type ShareKind } from '@/lib/catShareCard'
import { computeStreak } from '@/components/overview/streak'
import Sheet from './Sheet'
import Cat from './Cat'

const TAB: Record<ShareKind, string> = { streak: 'Streak', saved: 'Savings', budget: 'Budget' }

/** The cards there is something to say on. None of them carries an amount. */
export function useShareCards(): ShareCard[] {
  const transactions = useAppStore(s => s.transactions)
  const budgets = useAppStore(s => s.budgets)
  const settings = useAppStore(s => s.settings)
  const borrowings = useAppStore(s => s.borrowings)
  return useMemo(() => {
    const worn = OUTFITS_READY ? OUTFITS.find(o => o.id === settings?.catOutfit)?.id : undefined
    const cat = (mood: string) => (worn ? `/cats/outfits/${worn}.webp` : `/cats/${mood}.webp`)
    const streak = computeStreak(transactions, new Set(settings?.noSpendDays ?? []))
    const { month, underBy, savedPct } = finishedMonth(transactions, budgets, settings, borrowings)
    const small = format(parseISO(`${month}-01`), 'MMMM yyyy')
    const out: ShareCard[] = []
    if (streak > 0) out.push({ kind: 'streak', big: `${streak} day${streak === 1 ? '' : 's'}`, line: streak === 1 ? 'of keeping track of my money' : 'in a row of keeping track of my money', cat: cat('celebrate') })
    if (savedPct !== null) out.push({ kind: 'saved', big: `${savedPct}%`, line: 'of my income went into savings', small, cat: cat('saving') })
    if (underBy !== null) out.push({ kind: 'budget', big: 'Under budget', line: 'I spent less than I planned', small, cat: cat('celebrate') })
    return out
  }, [transactions, budgets, settings, borrowings])
}

/** Cat theme: a picture to share, with the cat in its outfit and no amounts */
export default function CatShareSheet({ start, onClose }: { start?: ShareKind; onClose: () => void }) {
  const cards = useShareCards()
  const [kind, setKind] = useState<ShareKind | undefined>(start)
  const card = cards.find(c => c.kind === kind) ?? cards[0]
  const key = card ? JSON.stringify(card) : ''
  const [made, setMade] = useState<{ key: string; file: File; url: string } | null>(null)
  const [failed, setFailed] = useState(false)

  // Drawn as soon as it's shown: a phone only opens its share menu straight from the tap
  useEffect(() => {
    if (!key) return
    let on = true, url = ''
    setFailed(false)
    const c = JSON.parse(key) as ShareCard
    drawShareCard(c)
      .then(blob => {
        if (!on) return
        url = URL.createObjectURL(blob)
        setMade({ key, url, file: new File([blob], `growwly-${c.kind}.png`, { type: 'image/png' }) })
      })
      .catch(() => { if (on) setFailed(true) })
    return () => { on = false; if (url) URL.revokeObjectURL(url) }
  }, [key])

  const ready = made && made.key === key ? made : null
  const canShare = !!ready && typeof navigator.canShare === 'function' && navigator.canShare({ files: [ready.file] })

  async function share() {
    if (!ready) return
    try { await navigator.share({ files: [ready.file] }) }
    catch (e) { if ((e as Error)?.name !== 'AbortError') toast.error('Couldn’t open sharing. Try Save instead.') }
  }
  function save() {
    if (!ready) return
    const a = document.createElement('a')
    a.href = ready.url; a.download = ready.file.name
    a.click()
  }

  const btn = (main: boolean): React.CSSProperties => ({
    flex: 1, height: 48, borderRadius: 14, border: main ? 0 : '1px solid var(--border-strong)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
    background: main ? 'var(--brand)' : 'transparent', color: main ? '#fff' : 'var(--text)', fontSize: 14.5, fontWeight: 700, fontFamily: 'inherit',
    cursor: ready ? 'pointer' : 'default', opacity: ready ? 1 : 0.5,
  })

  return (
    <Sheet onClose={onClose} label="Share" maxWidth={440}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 4 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: 'var(--font-serif)', fontSize: 22, lineHeight: 1.1 }}>Share a card</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-2)', marginTop: 4 }}>No amounts on it. Made on your device.</div>
        </div>
        <button onClick={onClose} aria-label="Close" style={{ width: 38, height: 38, borderRadius: '50%', border: 0, display: 'grid', placeItems: 'center', flex: 'none', background: 'var(--surface-2)', color: 'var(--text-2)', cursor: 'pointer' }}><X size={16} /></button>
      </div>

      {!card ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '20px 0', textAlign: 'center' }}>
          <Cat mood="sleeping" size={110} />
          <div style={{ fontSize: 14, color: 'var(--text-2)', maxWidth: 280, lineHeight: 1.45 }}>Nothing to share yet. Log something today and your streak card will be here tomorrow.</div>
        </div>
      ) : (
        <>
          {cards.length > 1 && (
            <div role="tablist" aria-label="Card" style={{ display: 'flex', padding: 3, borderRadius: 12, background: 'var(--surface-2)' }}>
              {cards.map(c => {
                const on = c.kind === card.kind
                return (
                  <button key={c.kind} role="tab" aria-selected={on} onClick={() => setKind(c.kind)} style={{ flex: 1, height: 36, border: 0, borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 700, background: on ? 'var(--surface)' : 'transparent', color: on ? 'var(--text)' : 'var(--text-2)', boxShadow: on ? 'var(--elev)' : 'none' }}>
                    {TAB[c.kind]}
                  </button>
                )
              })}
            </div>
          )}
          <div style={{ width: '100%', maxWidth: 360, aspectRatio: '1', alignSelf: 'center', flex: 'none', borderRadius: 24, overflow: 'hidden', background: 'var(--surface-2)', display: 'grid', placeItems: 'center' }}>
            {ready
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={ready.url} alt={[card.big, card.line, card.small].filter(Boolean).join(' ')} style={{ width: '100%', height: '100%', display: 'block' }} />
              : <div style={{ fontSize: 13, color: 'var(--text-2)', padding: 20, textAlign: 'center' }}>{failed ? 'Couldn’t draw the card. Check your connection, then close this and try again.' : 'Drawing…'}</div>}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {canShare && <button onClick={share} style={btn(true)}><Share2 size={17} />Share</button>}
            <button onClick={save} disabled={!ready} style={btn(!canShare)}><Download size={17} />Save</button>
          </div>
        </>
      )}
    </Sheet>
  )
}
