'use client'

import { useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import toast from 'react-hot-toast'
import { Copy, Languages, MessageCircle } from 'lucide-react'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { runAiFeature } from '@/lib/ai/local/runFeature'
import { useAppStore } from '@/store/appStore'
import { formatCurrencyFull } from '@/lib/utils'
import type { ReminderDraft } from '@/lib/ai/features/types'
import { Send } from 'lucide-react'
import AiCard from './AiCard'

interface Owed { person: string; outstanding: number; since: string; dueDate?: string; descriptions: string[] }
type Language = 'english' | 'manglish'
interface Draft { message: string; language: Language }

// Drafts a friendly reminder for each person who owes you, to copy or send on WhatsApp.
export default function AiReminderDrafts() {
  const borrowings = useAppStore(s => s.borrowings)
  const contacts = useAppStore(s => s.contacts)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const owed = useMemo(() => {
    const byPerson = new Map<string, Owed>()
    for (const b of borrowings) {
      if (b.type !== 'lent' || b.status === 'repaid') continue
      const o = byPerson.get(b.person) ?? { person: b.person, outstanding: 0, since: b.date, descriptions: [] }
      o.outstanding += b.amount - b.repaidAmount
      if (b.date < o.since) o.since = b.date
      if (b.dueDate && (!o.dueDate || b.dueDate < o.dueDate)) o.dueDate = b.dueDate
      if (b.description) o.descriptions.push(b.description)
      byPerson.set(b.person, o)
    }
    return Array.from(byPerson.values()).filter(o => o.outstanding > 0).sort((a, b) => b.outstanding - a.outstanding)
  }, [borrowings])

  if (!LOCAL_AI || owed.length === 0) return null

  // A fresh draft, or the current one rewritten in the other language (keeping its meaning).
  async function draft(o: Owed, language: Language = drafts[o.person]?.language ?? 'english', previous?: string) {
    setBusy(o.person)
    setError(null)
    try {
      const { result } = await runAiFeature<ReminderDraft>('borrowing_reminder', {
        person: o.person, outstanding: Math.round(o.outstanding), since: o.since, dueDate: o.dueDate ?? null,
        for: o.descriptions.slice(0, 3), tone: o.dueDate && o.dueDate < format(new Date(), 'yyyy-MM-dd') ? 'friendly but clear, it is overdue' : 'light and friendly',
        language, previous,
      })
      setDrafts(prev => ({ ...prev, [o.person]: { message: result.message, language } }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not draft it')
    } finally {
      setBusy(null)
    }
  }

  const whatsapp = (person: string, message: string) => {
    const phone = contacts.find(c => c.name.toLowerCase() === person.toLowerCase())?.phone?.replace(/\D/g, '')
    return `https://wa.me/${phone ?? ''}?text=${encodeURIComponent(message)}`
  }

  return (
    <AiCard icon={Send} title="Nudge people who owe you" error={error}>
      {owed.map(o => (
        <div key={o.person} style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12, borderRadius: 14, background: 'var(--surface-2)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text)' }}>
              {o.person} · {formatCurrencyFull(Math.round(o.outstanding))}
              {o.dueDate && <span style={{ fontWeight: 400, color: 'var(--text-4)' }}> · due {format(parseISO(o.dueDate), 'd MMM')}</span>}
            </div>
            <button onClick={() => draft(o)} disabled={busy !== null} className="btn btn-sm" style={{ flexShrink: 0 }}>
              {busy === o.person ? 'Writing…' : drafts[o.person] ? 'Rewrite' : 'Draft'}
            </button>
          </div>
          {drafts[o.person] && (() => { const d = drafts[o.person]; const other: Language = d.language === 'manglish' ? 'english' : 'manglish'; return (
            <>
              <div style={{ fontSize: 13, color: 'var(--text)', background: 'var(--surface)', padding: '10px 12px', borderRadius: '4px 14px 14px 14px', lineHeight: 1.55, opacity: busy === o.person ? 0.4 : 1, transition: 'opacity .2s' }}>
                {d.message}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  onClick={() => navigator.clipboard.writeText(d.message).then(() => toast.success('Copied'))}
                  className="btn btn-sm" style={{ display: 'flex', alignItems: 'center', gap: 5 }}
                >
                  <Copy size={12} /> Copy
                </button>
                <a href={whatsapp(o.person, d.message)} target="_blank" rel="noopener noreferrer" className="btn btn-sm" style={{ display: 'flex', alignItems: 'center', gap: 5, textDecoration: 'none' }}>
                  <MessageCircle size={12} /> WhatsApp
                </a>
                <button
                  onClick={() => draft(o, other, d.message)}
                  disabled={busy !== null}
                  className="btn btn-sm" style={{ display: 'flex', alignItems: 'center', gap: 5 }}
                >
                  <Languages size={12} /> {other === 'manglish' ? 'In Manglish' : 'In English'}
                </button>
              </div>
            </>
          ) })()}
        </div>
      ))}
    </AiCard>
  )
}
