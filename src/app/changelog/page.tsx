import type { CSSProperties } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { format, parseISO } from 'date-fns'
import { CHANGELOG, type Change, type ChangeKind } from '@/lib/changelog'
import BackButton from './BackButton'

// Public, signed in or not. Entries live in lib/changelog.
export const metadata: Metadata = {
  title: 'What’s new – Growwly',
  description: 'What has changed in Growwly, and why.',
}

const KIND: Record<ChangeKind, { label: string; style: CSSProperties }> = {
  new:    { label: 'New',      style: { background: 'var(--brand-soft)', color: 'var(--brand-ink)' } },
  better: { label: 'Improved', style: { background: 'var(--surface-2)', color: 'var(--text-2)' } },
  fixed:  { label: 'Fixed',    style: { background: 'var(--surface-2)', color: 'var(--text-2)' } },
}

const LINK: CSSProperties = { color: 'var(--brand-ink)', fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 2 }

function months(): [string, Change[]][] {
  const out = new Map<string, Change[]>()
  for (const c of CHANGELOG) {
    const key = c.date.slice(0, 7)
    out.set(key, [...(out.get(key) ?? []), c])
  }
  return Array.from(out)
}

function Entry({ change: c }: { change: Change }) {
  return (
    <article style={{
      background: 'var(--surface)', borderRadius: 20, padding: '18px 18px 20px',
      boxShadow: '0 1px 2px rgba(28,27,24,0.05), 0 12px 32px -14px rgba(28,27,24,0.14)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600, color: 'var(--text-3)' }}>
        <span style={{ ...KIND[c.kind].style, display: 'inline-flex', alignItems: 'center', height: 22, padding: '0 9px', borderRadius: 999, fontSize: 11.5, fontWeight: 700 }}>
          {KIND[c.kind].label}
        </span>
        <time dateTime={c.date}>{format(parseISO(c.date), 'd MMM')}</time>
      </div>
      <h3 style={{ margin: '10px 0 4px', fontSize: 17, fontWeight: 700, letterSpacing: '-0.015em', lineHeight: 1.3, color: 'var(--text)' }}>{c.title}</h3>
      <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.55, color: 'var(--text)' }}>{c.why}</p>
      <ul style={{ margin: '10px 0 0', paddingLeft: 20, listStyle: 'disc', display: 'flex', flexDirection: 'column', gap: 5, fontSize: 14, lineHeight: 1.55, color: 'var(--text-2)' }}>
        {c.what.map(w => <li key={w}>{w}</li>)}
      </ul>
    </article>
  )
}

export default function ChangelogPage() {
  return (
    <main style={{ minHeight: '100dvh', background: 'var(--bg)', color: 'var(--text)', padding: 'calc(env(safe-area-inset-top, 0px) + 16px) 16px calc(env(safe-area-inset-bottom, 0px) + 40px)' }}>
      <div style={{ maxWidth: 680, margin: '0 auto' }}>
        <BackButton />
        <h1 className="page-title">What&apos;s new</h1>
        <p style={{ margin: '6px 0 0', fontSize: 14.5, lineHeight: 1.5, color: 'var(--text-2)' }}>What has changed in Growwly, and why.</p>

        {months().map(([key, changes]) => (
          <section key={key} aria-labelledby={`m-${key}`} style={{ marginTop: 32 }}>
            <h2 id={`m-${key}`} style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700, color: 'var(--text-2)' }}>{format(parseISO(`${key}-01`), 'MMMM yyyy')}</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {changes.map(c => <Entry key={`${c.date}-${c.title}`} change={c} />)}
            </div>
          </section>
        ))}

        <p style={{ margin: '32px 0 0', fontSize: 13.5, lineHeight: 1.6, color: 'var(--text-3)' }}>
          Something missing? Send it from <Link href="/settings?s=help" style={LINK}>Settings, Help &amp; about</Link>. See also our <Link href="/privacy" style={LINK}>privacy policy</Link>.
        </p>
      </div>
    </main>
  )
}
