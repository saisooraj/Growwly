'use client'

import { useEffect, useState } from 'react'
import { Check, UserRound } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { MAX_PROFILE_CHARS } from '@/lib/ai/local/profile'
import { fetchMemory, saveMemory } from '@/lib/ai/local/memoryClient'
import AiCard, { AiNote } from './AiCard'

const PLACEHOLDER = [
  'Goals: e.g. buy a home in 3 years, retire at 50',
  'Risk appetite: e.g. moderate, no crypto',
  'Tax: e.g. new regime, salaried',
  'Family: e.g. support parents ₹15,000 a month',
  'Elsewhere: e.g. ₹2L in an FD at another bank, term insurance',
].join('\n')

// "About you": what Claude can't see in the app. Every card and the Claude chat get it as
// context. Kept in the memory file on this laptop, so clearing the browser doesn't lose it.
export default function AiProfileCard() {
  const { user } = useAuth()
  const [text, setText] = useState('')
  const [saved, setSaved] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    let live = true
    user.getIdToken()
      .then(token => fetchMemory(token, user.uid))
      .then(m => { if (live) { setText(m.about); setSaved(m.about) } })
      .catch(e => { if (live) setError(e instanceof Error ? e.message : 'Could not load') })
    return () => { live = false }
  }, [user])

  const save = async () => {
    if (!user) return
    try {
      const m = await saveMemory(await user.getIdToken(), { about: text })
      setText(m.about)
      setSaved(m.about)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
    }
  }

  const dirty = text.trim() !== saved.trim()

  return (
    <AiCard icon={UserRound} title="About you">
      <AiNote>
        What Claude can&apos;t see in the app. Every card and the chat use it. It&apos;s kept on this laptop, not in the browser.
      </AiNote>
      <textarea
        value={text}
        onChange={e => setText(e.target.value.slice(0, MAX_PROFILE_CHARS))}
        placeholder={PLACEHOLDER}
        rows={5}
        className="input"
        style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.5 }}
      />
      {error && <div style={{ fontSize: 12, color: 'var(--bad-ink)' }}>{error}</div>}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 11, color: 'var(--text-4)' }}>{text.length} / {MAX_PROFILE_CHARS}</span>
        <button
          onClick={() => void save()}
          disabled={!dirty}
          className="btn btn-sm"
          style={{ display: 'flex', alignItems: 'center', gap: 5, opacity: dirty ? 1 : 0.5 }}
        >
          <Check size={13} /> {dirty ? 'Save' : 'Saved'}
        </button>
      </div>
    </AiCard>
  )
}
