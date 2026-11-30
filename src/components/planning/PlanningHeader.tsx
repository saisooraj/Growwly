'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import MonthSwitcher from '@/components/layout/MonthSwitcher'
import { PrivacySwitch } from '@/components/networth/nwUi'

/** Planning's header, shared by Plan and Breakdown so switching tabs keeps it in place:
 *  title + cycle line, the privacy switch, the Plan / Breakdown tabs and the month switcher. Sticks to the top.
 *  `children` sit at the bottom of the header and stay pinned with it (Breakdown's category filter). */
export default function PlanningHeader({ active, sub, children }: { active: 'plan' | 'breakdown'; sub: string; children?: ReactNode }) {
  const tab = (key: 'plan' | 'breakdown', href: string, label: string) => {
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
        <PrivacySwitch />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <nav aria-label="Planning" className="pl-tabs" style={{ display: 'flex', padding: 3, borderRadius: 13, background: 'var(--surface-3)', gap: 2, boxSizing: 'border-box' }}>
          {tab('plan', '/planning', 'Plan')}
          {tab('breakdown', '/planning/spending', 'Breakdown')}
        </nav>
        <MonthSwitcher />
      </div>
      {children}
    </header>
  )
}
