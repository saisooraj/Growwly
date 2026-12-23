'use client'

import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { useAppStore } from '@/store/appStore'
import { computeLongestMoneyStreak } from '@/lib/utils'
import { BADGES, getBadgeEarnedDate, type BadgeDef } from '@/lib/badges'
import { Sym, MONO, SERIF, btnOutline, card, Modal } from './ui'
import Cat, { useIsCat } from '@/components/ui/Cat'
import { useWearOutfit } from '@/components/ui/DressedCat'
import TapCat from '@/components/ui/TapCat'
import CatShareSheet from '@/components/ui/CatShareSheet'
import { OUTFITS, OUTFITS_READY, isUnlocked } from '@/lib/catOutfits'

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`

function BadgeDialog({ badge, best, onClose }: { badge: BadgeDef | null; best: number; onClose: () => void }) {
  const transactions = useAppStore(s => s.transactions)
  const settings = useAppStore(s => s.settings)
  if (!badge) return null
  const { name, Icon, iconColor, description, quote, threshold } = badge
  const earned = best >= threshold
  const left = threshold - best
  const earnedDate = earned ? getBadgeEarnedDate(transactions.map(t => t.date), settings?.noSpendDays ?? [], threshold) : null

  return (
    <Modal open onClose={onClose} label={name} width={400}>
      <Cat mood={earned ? 'celebrate' : 'sleeping'} size={112} style={{ marginTop: -14, marginBottom: 14 }} />
      <div style={{
        width: 96, height: 96, borderRadius: '50%', display: 'grid', placeItems: 'center', marginTop: -14, flex: 'none',
        ...(earned
          ? { background: `color-mix(in oklch, ${iconColor} 18%, transparent)`, border: `2px solid color-mix(in oklch, ${iconColor} 35%, transparent)`, color: iconColor }
          : { border: '2px dashed var(--line2)', color: 'var(--mut)' }),
      }}>
        {earned ? <Icon size={44} /> : <Sym name="lock" size={46} />}
      </div>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontFamily: SERIF, fontSize: 32, lineHeight: 1.1 }}>{name}</div>
        <div style={{ fontFamily: MONO, fontSize: 12.5, fontWeight: 500, color: 'var(--mut)', marginTop: 6 }}>{threshold}-day streak badge</div>
      </div>
      <div style={{ fontSize: 14.5, lineHeight: 1.55, color: 'var(--mut)', textAlign: 'center', maxWidth: 300 }}>{description}</div>
      <div style={{ width: '100%', padding: '14px 16px', borderRadius: 18, background: 'var(--sf2)', border: '1px solid var(--line)', boxSizing: 'border-box' }}>
        {earned ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Sym name="check_circle" size={22} fill style={{ color: 'var(--good)' }} />
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--good)' }}>Badge earned</div>
              {earnedDate && <div style={{ fontSize: 12.5, color: 'var(--mut)', marginTop: 2 }}>Achieved on {format(parseISO(earnedDate), 'd MMM yyyy')}</div>}
            </div>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 500 }}>
              <span>Your best</span><span style={{ fontFamily: MONO }}>{best} / {threshold} days</span>
            </div>
            <div style={{ height: 8, borderRadius: 4, background: 'var(--line)', marginTop: 10, overflow: 'hidden' }}>
              <div style={{ width: `${Math.min(100, (best / threshold) * 100)}%`, height: '100%', borderRadius: 4, background: 'var(--acc)', transition: 'width .4s ease' }} />
            </div>
            <div style={{ fontSize: 13, color: 'var(--acc-txt)', marginTop: 8 }}>{days(left)} more to unlock</div>
          </>
        )}
      </div>
      <div style={{ alignSelf: 'stretch', borderLeft: '3px solid var(--acc)', padding: '2px 0 2px 14px', fontFamily: SERIF, fontStyle: 'italic', fontSize: 19, lineHeight: 1.35, color: 'var(--ink)' }}>{quote}</div>
    </Modal>
  )
}

/** Cat theme only: an outfit for each streak badge, worn on the Overview, the streak card and here */
function Wardrobe({ best }: { best: number }) {
  const settings = useAppStore(s => s.settings)
  const isCat = useIsCat()
  const wear = useWearOutfit()
  if (!isCat || !OUTFITS_READY) return null
  const worn = settings?.catOutfit ?? ''
  const items = OUTFITS.map(o => ({ ...o, on: isUnlocked(o, best, settings?.seenBadges) }))

  return (
    <div style={{ borderTop: '1px solid var(--line)', padding: '20px 24px 24px' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>Outfits</span>
        <span style={{ fontFamily: MONO, fontSize: 12.5, fontWeight: 500, color: 'var(--mut)' }}>{items.filter(o => o.on).length} of {items.length} unlocked</span>
      </div>
      <div style={{ fontSize: 12.5, color: 'var(--mut)', marginTop: 4 }}>Each streak badge unlocks one. Yours to keep, even if the streak ends.</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(124px, 1fr))', gap: 10, marginTop: 14 }}>
        {[{ id: '', name: 'No outfit', threshold: 0, on: true }, ...items].map(o => {
          const wearing = o.on && worn === o.id
          return (
            <button
              key={o.id || 'none'} onClick={() => wear(o.id)} disabled={!o.on} aria-pressed={wearing} className="set-press"
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '14px 10px', borderRadius: 18, textAlign: 'center', color: 'var(--ink)', font: 'inherit',
                cursor: o.on ? 'pointer' : 'default', transition: 'transform .14s',
                border: wearing ? '1.5px solid var(--acc)' : o.on ? '1.5px solid var(--line2)' : '1.5px dashed var(--line2)',
                background: wearing ? 'var(--sf2)' : 'transparent',
              }}
            >
              <Cat mood="idle" outfit={o.id || undefined} size={84} style={o.on ? undefined : { filter: 'grayscale(1)', opacity: 0.4 }} />
              <span>
                <span style={{ display: 'block', fontSize: 13.5, fontWeight: 500, lineHeight: 1.25 }}>{o.name}</span>
                <span style={{ display: 'block', fontFamily: MONO, fontSize: 11.5, fontWeight: 500, marginTop: 4, color: wearing ? 'var(--acc-txt)' : 'var(--mut)' }}>
                  {wearing ? '✓ Wearing' : o.on ? 'Tap to wear' : `${o.threshold}-day streak`}
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default function AchievementsSection() {
  const transactions = useAppStore(s => s.transactions)
  const settings = useAppStore(s => s.settings)
  const best = computeLongestMoneyStreak(transactions, settings?.noSpendDays ?? [])
  const next = BADGES.find(b => b.threshold > best)
  const [open, setOpen] = useState<BadgeDef | null>(null)
  const isCat = useIsCat()
  const [sharing, setSharing] = useState(false)

  return (
    <div style={card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '20px 28px', flexWrap: 'wrap', padding: '22px 24px 20px', borderBottom: '1px solid var(--line)' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <span style={{ fontFamily: SERIF, fontSize: 56, lineHeight: 0.9, letterSpacing: '-0.02em' }}>{best}</span>
          <span style={{ fontSize: 13.5, lineHeight: 1.3, color: 'var(--mut)' }}>Longest streak:<br />{days(best)}</span>
        </div>
        {best === 0 ? <TapCat mood="sleeping" size={76} place="right" /> : <TapCat mood={next ? 'relaxed' : 'celebrate'} dressed size={76} place="right" />}
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          {next ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13.5 }}>
                <span>Next up · <b style={{ fontWeight: 600 }}>{next.name}</b></span>
                <span style={{ fontFamily: MONO, fontSize: 12.5, fontWeight: 500, color: 'var(--mut)' }}>{best} / {next.threshold} days</span>
              </div>
              <div style={{ height: 8, borderRadius: 4, background: 'var(--sf2)', border: '1px solid var(--line)', marginTop: 8, overflow: 'hidden' }}>
                <div style={{ width: `${Math.min(100, (best / next.threshold) * 100)}%`, height: '100%', borderRadius: 4, background: 'var(--acc)' }} />
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--mut)', marginTop: 6 }}>{days(next.threshold - best)} more to unlock</div>
            </>
          ) : (
            <div style={{ fontSize: 13.5, color: 'var(--mut)' }}>Every badge earned. Keep the streak going.</div>
          )}
        </div>
        {isCat && best > 0 && <button onClick={() => setSharing(true)} style={btnOutline(38, 12, 14)}>Share a card</button>}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(136px, 1fr))', gap: 10, padding: '18px 24px 24px' }}>
        {BADGES.map(b => {
          const e = best >= b.threshold
          const col = b.iconColor
          return (
            <button
              key={b.name} onClick={() => setOpen(b)} className="set-press"
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 10, padding: 14, borderRadius: 18, cursor: 'pointer', textAlign: 'left', color: 'inherit',
                border: e ? `1.5px solid color-mix(in oklch, ${col} 35%, transparent)` : '1.5px dashed var(--line2)',
                background: e ? `color-mix(in oklch, ${col} 9%, transparent)` : 'transparent', transition: 'transform .14s',
              }}
            >
              <span style={{ width: 38, height: 38, borderRadius: '50%', display: 'grid', placeItems: 'center', opacity: e ? 1 : 0.6, background: e ? `color-mix(in oklch, ${col} 18%, transparent)` : 'var(--sf2)', color: e ? col : 'var(--mut)' }}>
                <b.Icon size={19} />
              </span>
              <span style={{ opacity: e ? 1 : 0.6 }}>
                <span style={{ display: 'block', fontSize: 13.5, fontWeight: 500, lineHeight: 1.25 }}>{b.name}</span>
                <span style={{ display: 'block', fontFamily: MONO, fontSize: 11.5, fontWeight: 500, marginTop: 4, color: e ? col : 'var(--mut)' }}>
                  {e ? '✓ Earned' : `${days(b.threshold - best)} to go`}
                </span>
              </span>
            </button>
          )
        })}
      </div>

      <Wardrobe best={best} />

      {isCat && sharing && <CatShareSheet onClose={() => setSharing(false)} />}
      <BadgeDialog badge={open} best={best} onClose={() => setOpen(null)} />
    </div>
  )
}
