'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import MonthSwitcher from '@/components/layout/MonthSwitcher'
import { PrivacySwitch } from '@/components/networth/nwUi'

/** Planning's header, shared by Budget, Breakdown and Plans so switching tabs keeps it in place:
 *  title + subtitle, the privacy switch, the tabs and (for the month's tabs) the month switcher. Sticks to the top.
 *  `children` sit at the bottom of the header and stay pinned with it (Breakdown's category filter). */
type PlanningTab = 'plan' | 'breakdown' | 'plans'
export default function PlanningHeader({ active, sub, children }: { active: PlanningTab; sub: string; children?: ReactNode }) {
  const tab = (key: PlanningTab, href: string, label: string) => {
    const on = key === active
    return (
      <Link href={href} aria-current={on ? 'page' : undefined}
        style={{
          flex: 1, height: 34, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 13.5, fontWeight: on ? 700 : 500, textDecoration: 'none', whiteSpace: 'nowrap',
          background: on ? 'var(--surface)' : 'transparent', color: on ? 'var(--text)' : 'var(--text-2)', boxShadow: on ? 'var(--elev)' : 'none',
        }}>
        {label}
      </Link>
    )
  }
  return (
    <header className="pl-head">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <h1 className="page-title">Planning</h1>
          <div style={{ fontSize: 13, color: 'var(--text-3)', fontWeight: 500, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 'none' }}>
          {active !== 'plans' && <span className="pl-ms-top"><MonthSwitcher /></span>}
          <PrivacySwitch />
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <nav aria-label="Planning" className="pl-tabs" style={{ display: 'flex', padding: 3, borderRadius: 13, background: 'var(--surface-3)', gap: 2, boxSizing: 'border-box' }}>
          {tab('plan', '/planning', 'Budget')}
          {tab('breakdown', '/planning/spending', 'Breakdown')}
          {tab('plans', '/planning/plans', 'Plans')}
        </nav>
        {/* Plans aren't tied to a month. On phones the switcher sits up by the title (pl-ms-top). */}
        {active !== 'plans' && <span className="pl-ms-row"><MonthSwitcher /></span>}
      </div>
      {children}
    </header>
  )
}
