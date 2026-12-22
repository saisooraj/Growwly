'use client'

import { useEffect, useState } from 'react'
import { CloudOff, RefreshCw, X } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useAppStore } from '@/store/appStore'
import { useLiveData } from '@/store/liveDataStore'
import { REQUIRED, restartLive } from '@/hooks/useData'
import { CatOr } from './Cat'

const NAMES: Record<string, string> = {
  transactions: 'transactions', budgets: 'budgets', projects: 'projects', borrowings: 'borrowings',
  contacts: 'contacts', emergencyFunds: 'emergency fund', userSettings: 'settings', savingsGoals: 'goals',
  upcoming: 'upcoming bills', upcomingPayments: 'bill payments', tasks: 'tasks', assets: 'holdings',
  liabilities: 'loans', healthRoutines: 'health routines', healthLogs: 'health logs', scribbles: 'scribbles',
}

// Says when the data couldn't be loaded, so missing data never looks like an empty account.
// Before the first load it covers the page, because anything entered would start from nothing;
// after it, a bar at the bottom names what may be missing or out of date.
export default function LiveDataStatus() {
  const { user, logout } = useAuth()
  const initialized = useAppStore(s => s.initialized)
  const { slow, failed } = useLiveData()
  const [hidden, setHidden] = useState('')   // the failure the user dismissed
  const [online, setOnline] = useState(true)

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update) }
  }, [])

  if (!user) return null
  const retry = () => { setHidden(''); restartLive(user.uid) }

  if (!initialized) {
    const refused = failed.some(n => REQUIRED.has(n))
    if (!slow && !refused) return null
    const title = !online ? 'You’re offline' : refused ? 'Your data couldn’t be loaded' : 'This is taking longer than usual'
    const detail = !online
      ? 'Your data isn’t on this device yet. It will load as soon as you’re back online.'
      : 'Nothing has been lost. Growwly keeps trying, and opens as soon as your data arrives.'
    return (
      <div role="alertdialog" aria-modal="true" aria-labelledby="live-title" aria-describedby="live-detail" style={{ position: 'fixed', inset: 0, zIndex: 400, background: 'var(--bg)', display: 'grid', placeItems: 'center', padding: 24 }}>
        <div style={{ maxWidth: 360, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <CatOr mood="oops" size={124}><div style={{ width: 56, height: 56, borderRadius: 18, background: 'var(--warn-soft)', color: 'var(--warn-ink)', display: 'grid', placeItems: 'center' }}><CloudOff size={26} /></div></CatOr>
          <div id="live-title" style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)' }}>{title}</div>
          <div id="live-detail" style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--text-2)' }}>{detail}</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button onClick={logout} className="btn btn-ghost">Sign out</button>
            <button onClick={retry} className="btn btn-brand"><RefreshCw size={15} /> Try again</button>
          </div>
        </div>
      </div>
    )
  }

  const key = failed.slice().sort().join()
  if (!failed.length || hidden === key) return null
  return (
    <div role="status" style={{ position: 'fixed', left: 16, right: 16, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 96px)', zIndex: 190, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
      <div style={{ pointerEvents: 'auto', maxWidth: 520, display: 'flex', alignItems: 'center', gap: 10, padding: '10px 8px 10px 14px', borderRadius: 14, background: 'var(--warn-soft)', color: 'var(--warn-ink)', border: '1px solid var(--border)', fontSize: 13, lineHeight: 1.4 }}>
        <CloudOff size={16} style={{ flexShrink: 0 }} />
        <span>Couldn’t update your {failed.map(n => NAMES[n] ?? n).join(', ')}. They may be missing or out of date.</span>
        <button onClick={retry} className="btn btn-sm">Try again</button>
        <button onClick={() => setHidden(key)} aria-label="Dismiss" className="btn btn-ghost btn-sm"><X size={14} /></button>
      </div>
    </div>
  )
}
