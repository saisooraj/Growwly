'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard, ArrowLeftRight, CalendarDays, CalendarClock,
  HandCoins, Settings, Leaf, Flame, LineChart,
  Target, TrendingUp, Activity, Sparkles, BrainCircuit, NotebookPen,
} from 'lucide-react'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import ProBadge from '@/components/ai/ProBadge'
import { useAuth } from '@/context/AuthContext'
import { useAppStore } from '@/store/appStore'
import Image from 'next/image'
import { CatOr } from '@/components/ui/Cat'

interface NavItem {
  href: string
  icon: React.ElementType
  label: string
  /** Optional pages: the setting that shows them. `defaultOn` ones stay until switched off, the rest show once switched on */
  settingKey?: 'showScribblesTab' | 'showHealthTab'
  defaultOn?: boolean
}

// Day-to-day money, then what you own and owe, then everything else
const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  { title: 'Money', items: [
    { href: '/',             icon: LayoutDashboard, label: 'Overview' },
    { href: '/transactions', icon: ArrowLeftRight,  label: 'Transactions' },
    { href: '/upcoming',     icon: CalendarClock,   label: 'Upcoming' },
    { href: '/planning',     icon: CalendarDays,    label: 'Planning' },
  ] },
  { title: 'Wealth', items: [
    { href: '/networth',     icon: TrendingUp,      label: 'Net Worth' },
    { href: '/goals',        icon: Target,          label: 'Goals' },
    { href: '/borrowings',   icon: HandCoins,       label: 'Borrowings' },
    { href: '/market',       icon: LineChart,       label: 'Market' },
  ] },
  { title: 'More', items: [
    { href: '/scribbles',    icon: NotebookPen,     label: 'Scribbles', settingKey: 'showScribblesTab', defaultOn: true },
    { href: '/health',       icon: Activity,        label: 'Health', settingKey: 'showHealthTab' },
    { href: '/chat',         icon: Sparkles,        label: 'AI Assistant' },
    // Laptop only (next dev): the Claude-powered AI hub; never in a production build
    ...(LOCAL_AI ? [{ href: '/ai', icon: BrainCircuit, label: 'Growwly x Claude' }] : []),
    { href: '/settings',     icon: Settings,        label: 'Settings' },
  ] },
]

export default function Sidebar() {
  const pathname = usePathname()
  const { user, logout } = useAuth()
  const settings = useAppStore((s) => s.settings)

  const isHighExpense = settings?.financialMode === 'high-expense'
  const shown = ({ settingKey, defaultOn }: NavItem) =>
    !settingKey || (defaultOn ? settings?.[settingKey] !== false : !!settings?.[settingKey])

  const pendingScribbles = useAppStore(s => s.scribbles.filter(x => x.status === 'pending').length)

  function badge(href: string): number | null {
    if (href === '/scribbles') return pendingScribbles > 0 ? pendingScribbles : null
    return null
  }

  return (
    <aside
      className="hidden lg:flex flex-col flex-shrink-0"
      style={{
        width: 248,
        height: '100dvh',
        position: 'sticky',
        top: 0,
        background: 'var(--sidebar)',
        borderRight: '1px solid var(--hair)',
        padding: '20px 14px 16px',
        gap: 12,
        zIndex: 10,
        overflowY: 'auto',
      }}
    >
      {/* Logo */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '4px 8px 14px' }}>
        <div style={{
          width: 38, height: 38, borderRadius: 13, flexShrink: 0,
          background: 'linear-gradient(150deg, var(--brand-2) 0%, var(--brand) 100%)',
          color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 6px 16px -5px var(--brand), inset 0 1px 0 rgba(255,255,255,.25)',
        }}>
          <CatOr mood="head" size={30} sticker><Leaf size={20} strokeWidth={2} /></CatOr>
        </div>
        <div>
          <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: '-0.03em', color: 'var(--text)', lineHeight: 1.15 }}>
            Growwly
          </div>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--text-4)', marginTop: 1 }}>
            Money OS
          </div>
        </div>
      </div>

      {/* High Expense Mode pill */}
      {isHighExpense && (
        <Link
          href="/settings"
          style={{
            display: 'flex', alignItems: 'center', gap: 9,
            padding: '9px 12px', borderRadius: 13, textDecoration: 'none',
            background: 'var(--warn-soft)', color: 'var(--warn-ink)', marginBottom: 2,
          }}
        >
          <Flame size={15} strokeWidth={2} />
          <span style={{ fontSize: 13, fontWeight: 700 }}>High Expense Mode</span>
        </Link>
      )}

      {/* Nav */}
      <nav aria-label="Main" style={{ display: 'flex', flexDirection: 'column', gap: 14, flex: 1, margin: '0 -2px' }}>
        {NAV_GROUPS.map(({ title, items }) => (
          <div key={title} role="group" aria-label={title}>
            <div aria-hidden style={{ padding: '0 12px 5px', fontSize: 11.5, fontWeight: 600, color: 'var(--text-3)' }}>{title}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              {items.filter(shown).map(({ href, icon: Icon, label }) => {
                // Sub-pages highlight their parent (Spending breakdown → Planning, FIRE plan → Net Worth)
                const active = pathname === href || (href !== '/' && pathname.startsWith(href + '/'))
                const b = badge(href)
                return (
                  <Link
                    key={href}
                    href={href}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 11,
                      padding: '8px 12px', borderRadius: 12,
                      background: active ? 'var(--brand-soft)' : 'transparent',
                      color: active ? 'var(--brand-ink)' : 'var(--text-2)',
                      fontSize: 13.5, fontWeight: active ? 700 : 500,
                      textDecoration: 'none', transition: 'background .12s, color .12s',
                      position: 'relative',
                    }}
                    onMouseEnter={e => { if (!active) (e.currentTarget as HTMLElement).style.background = 'var(--surface-2)' }}
                    onMouseLeave={e => { if (!active) (e.currentTarget as HTMLElement).style.background = 'transparent' }}
                  >
                    {active && (
                      <span style={{
                        position: 'absolute', left: -14, top: 8, bottom: 8, width: 3,
                        background: 'var(--brand)', borderRadius: '0 4px 4px 0',
                      }} />
                    )}
                    <Icon
                      size={17}
                      strokeWidth={active ? 2.2 : 1.7}
                      style={{ color: active ? 'var(--brand)' : 'var(--text-3)', flexShrink: 0 }}
                    />
                    <span style={{ flex: 1 }}>{label}</span>
                    {href === '/ai' && <ProBadge />}
                    {b != null && (
                      <span style={{
                        fontSize: 11, fontWeight: 800,
                        color: 'var(--brand-ink)', background: 'var(--brand-soft)',
                        borderRadius: 999, padding: '1px 7px', flexShrink: 0,
                      }}>{b}</span>
                    )}
                  </Link>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Spacer */}
      <div style={{ flex: 1 }} />

      {/* User card */}
      {user && (
        <div style={{
          padding: '10px 12px', borderRadius: 14,
          border: '1px solid var(--border)',
          background: 'var(--surface-2)',
          display: 'flex', alignItems: 'center', gap: 10,
          marginTop: 8,
        }}>
          {user.photoURL ? (
            <Image
              src={user.photoURL}
              alt={user.displayName ?? 'User'}
              width={34} height={34}
              style={{ borderRadius: '50%', flexShrink: 0 }}
            />
          ) : (
            <div style={{
              width: 34, height: 34, borderRadius: '50%', flexShrink: 0,
              background: 'linear-gradient(140deg, var(--brand-2), var(--brand))',
              color: '#fff', fontSize: 14, fontWeight: 800,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              {user.displayName?.[0]?.toUpperCase() ?? 'U'}
            </div>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {user.displayName ?? 'User'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {user.email}
            </div>
          </div>
          <button
            onClick={logout}
            className="btn-ghost btn btn-sm"
            style={{ padding: '4px 8px', fontSize: 11, flexShrink: 0, whiteSpace: 'nowrap' }}
          >
            Log out
          </button>
        </div>
      )}
    </aside>
  )
}
