'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useAppStore } from '@/store/appStore'
import { usePrivacy } from '@/store/privacyStore'
import { catNoticed } from '@/lib/catNoticed'
import { getCycleMonth } from '@/lib/utils'
import { useIsCat } from '@/components/ui/Cat'
import TapCat from '@/components/ui/TapCat'

/** Cat theme only: one true fact from the user's own entries, a different one each day */
export default function CatNoticed() {
  return useIsCat() ? <Noticed /> : null
}

function Noticed() {
  const transactions = useAppStore(s => s.transactions)
  const settings = useAppStore(s => s.settings)
  const borrowings = useAppStore(s => s.borrowings)
  const goals = useAppStore(s => s.savingsGoals)
  const month = useAppStore(s => s.selectedMonth)
  const masked = usePrivacy(s => s.masked)
  const facts = useMemo(() => catNoticed({ transactions, settings, borrowings, goals }), [transactions, settings, borrowings, goals])
  // Starts on a different fact each day; the arrow (or the cat) goes on to the next
  const [step, setStep] = useState(() => Math.floor(Date.now() / 86400000))

  // The facts are about now, so they stay out of the way while looking at another month
  if (!facts.length || month !== getCycleMonth(settings)) return null
  const i = step % facts.length
  const f = facts[i]
  const many = facts.length > 1
  const next = () => setStep(s => s + 1)

  return (
    <div className="ov-card" style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: '12px 16px 12px 14px' }}>
      <TapCat mood={f.mood} size={64} onTap={many ? next : undefined} place="right" label={many ? 'See what else the cat noticed' : undefined} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="ov-eyebrow">The cat noticed</div>
        <div aria-live="polite" style={{ fontSize: 14.5, fontWeight: 700, lineHeight: 1.35, marginTop: 3, overflowWrap: 'anywhere' }}>{f.text(masked)}</div>
        {f.href && <Link href={f.href} className="ov-link" style={{ display: 'inline-block', marginTop: 4 }}>{f.cta} →</Link>}
      </div>
      {many && (
        <button onClick={next} aria-label="Next fact" className="ov-btn" style={{ flex: 'none', height: 36, padding: '0 11px', borderRadius: 12, background: 'var(--surface2)', color: 'var(--ink2)', fontSize: 12, fontWeight: 700 }}>
          {i + 1}/{facts.length} ›
        </button>
      )}
    </div>
  )
}
