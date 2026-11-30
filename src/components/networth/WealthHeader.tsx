'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import WealthTabs from './WealthTabs'
import { PrivacySwitch } from './nwUi'

/** The Wealth section's header, shared by Net worth and the FIRE plan so switching tabs keeps it in
 *  place: title, page extras (`right`), the privacy switch and the tabs. Sticks to the top; its height
 *  is published as --wealth-head so a bar below it (FIRE's section nav) can stick underneath. */
export default function WealthHeader({ active, right }: { active: 'networth' | 'fire'; right?: ReactNode }) {
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const root = document.documentElement
    const publish = () => root.style.setProperty('--wealth-head', `${el.offsetHeight}px`)
    publish()
    const ro = new ResizeObserver(publish)
    ro.observe(el)
    return () => { ro.disconnect(); root.style.removeProperty('--wealth-head') }
  }, [])

  return (
    <header ref={ref} className="nw-head">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <h1 className="page-title">Wealth</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          {right}
          <PrivacySwitch />
        </div>
      </div>
      <WealthTabs active={active} />
    </header>
  )
}
