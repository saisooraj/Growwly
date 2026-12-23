'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import { Copy, Inbox } from 'lucide-react'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { useAiAction } from '@/hooks/useAi'
import { adminFetch } from '@/lib/adminApi'
import type { Feedback } from '@/types'
import type { FeedbackTriage } from '@/lib/ai/features/types'
import AiCard, { AiList, AiRow } from './AiCard'

// Groups the app's feedback into themes and drafts a reply for each open item. Laptop only;
// the feedback is loaded only when you press Triage, and nothing is sent from here — the drafts
// are copied into the admin page's "Notify user".
export default function AiFeedbackTriage() {
  const { result, busy, error, steps, usage, run } = useAiAction<FeedbackTriage>('feedback_triage')
  const [items, setItems] = useState<Feedback[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  if (!LOCAL_AI) return null

  const byId = new Map(items.map(i => [i.id, i]))
  async function triage() {
    setLoadError(null)
    let list: Feedback[]
    try {
      list = (await adminFetch<{ feedback: Feedback[] }>('/api/admin/feedback')).feedback
    } catch (e) {
      const why = e instanceof Error ? e.message : ''
      setLoadError(why === 'Unauthorized' ? 'Open the admin console and enter your PIN first, then try again.' : why || 'Could not load the feedback')
      return
    }
    setItems(list)
    if (list.length === 0) { setLoadError('There is no feedback yet.'); return }
    run({
      items: list.slice(0, 60).map(i => ({ id: i.id, type: i.type, status: i.status, message: i.message.slice(0, 600), page: i.context ?? null })),
    })
  }

  return (
    <AiCard
      icon={Inbox} title="Feedback triage" ask={result}
      busy={busy} steps={steps} usage={usage} error={error ?? loadError}
      onGenerate={triage} generateLabel={result ? 'Triage again' : 'Triage feedback'}
      intro="Groups the app's feedback into themes and drafts a reply for each open item."
    >
      {result && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <AiList limit={4}>
            {result.themes.map(t => (
              <AiRow key={t.name} title={t.name} detail={t.summary} right={<span className="ai-chip">{t.ids.length}</span>} />
            ))}
          </AiList>
          {result.replies.length > 0 && (
            <details style={{ fontSize: 12.5 }}>
              <summary style={{ cursor: 'pointer', fontWeight: 600, color: 'var(--text)' }}>Draft replies ({result.replies.length})</summary>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
                {result.replies.map(r => (
                  <div key={r.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ color: 'var(--text-4)' }}>To: {byId.get(r.id)?.userName ?? byId.get(r.id)?.userEmail ?? r.id} — “{byId.get(r.id)?.message.slice(0, 80) ?? ''}”</div>
                    <div style={{ color: 'var(--text-2)', background: 'var(--surface-2)', padding: '8px 10px', borderRadius: 10, lineHeight: 1.5 }}>{r.reply}</div>
                    <button onClick={() => navigator.clipboard.writeText(r.reply).then(() => toast.success('Copied'))} className="btn btn-sm" style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Copy size={12} /> Copy
                    </button>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </AiCard>
  )
}
