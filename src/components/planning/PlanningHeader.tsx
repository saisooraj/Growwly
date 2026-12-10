'use client'

import Link from 'next/link'
import { useEffect, type ReactNode } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import MonthSwitcher from '@/components/layout/MonthSwitcher'
import { usePrivacy } from '@/store/privacyStore'

/** The app-wide "Hide amounts" switch as a plain eye: open when amounts show, closed when hidden */
function EyeToggle() {
  const masked = usePrivacy(s => s.masked)
  const toggle = usePrivacy(s => s.toggle)
  const hydrate = usePrivacy(s => s.hydrate)
  useEffect(() => { hydrate() }, [hydrate])
  const Icon = masked ? EyeOff : Eye
  return (
    <button type="button" onClick={toggle} aria-pressed={masked} aria-label={masked ? 'Show amounts' : 'Hide amounts'} title={masked ? 'Show amounts' : 'Hide amounts'}
      style={{ width: 40, height: 40, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flex: 'none', WebkitTapHighlightColor: 'transparent' }}>
      <Icon size={19} strokeWidth={1.9} />
    </button>
  )
}

/** Planning's header, shared by Budget, Breakdown and Plans so switching tabs keeps it in place:
 *  title + subtitle, the eye (hide amounts), the tabs and (for the month's tabs) the month switcher. Sticks to the top.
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
        <EyeToggle />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <nav aria-label="Planning" className="pl-tabs" style={{ display: 'flex', padding: 3, borderRadius: 13, background: 'var(--surface-3)', gap: 2, boxSizing: 'border-box' }}>
          {tab('plan', '/planning', 'Budget')}
          {tab('breakdown', '/planning/spending', 'Breakdown')}
          {tab('plans', '/planning/plans', 'Plans')}
        </nav>
        {/* Plans aren't tied to a month. On phones the switcher gets its own row under the tabs (pl-ms-phone). */}
        {active !== 'plans' && <span className="pl-ms-row"><MonthSwitcher /></span>}
      </div>
      {active !== 'plans' && <div className="pl-ms-phone"><MonthSwitcher /></div>}
      {children}
    </header>
  )
}
