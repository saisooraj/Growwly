'use client'

import { useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import toast from 'react-hot-toast'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { useAiAction } from '@/hooks/useAi'
import { useAppStore } from '@/store/appStore'
import { setTransactionsCategory } from '@/lib/firestore'
import { pastMoveIds } from '@/lib/categoryRules'
import { formatCurrencyFull } from '@/lib/utils'
import { categoryLists } from '@/lib/ai/features/categories'
import AddTransactionModal from '@/components/transactions/AddTransactionModal'
import type { CleanupIssues, ParsedEntry, SearchAnswer } from '@/lib/ai/features/types'
import type { Transaction } from '@/types'
import { Search, Plus, ShieldCheck } from 'lucide-react'
import AiCard, { AiList } from './AiCard'

function TxRow({ t }: { t: Transaction }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12.5 }}>
      <span style={{ color: 'var(--text-2)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {format(parseISO(t.date), 'd MMM')} · {t.category}{t.notes ? ` · ${t.notes}` : ''}
      </span>
      <span style={{ fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap' }}>{formatCurrencyFull(t.amount)}</span>
    </div>
  )
}

// One box for three jobs on the Transactions page: search in plain words, turn a sentence into a
// transaction, and a clean-up pass. Laptop only.
export default function AiTransactionTools() {
  const transactions = useAppStore(s => s.transactions)
  const settings = useAppStore(s => s.settings)
  const [text, setText] = useState('')
  const search = useAiAction<SearchAnswer>('search_transactions')
  const parse = useAiAction<ParsedEntry>('parse_entry')
  const cleanup = useAiAction<CleanupIssues>('cleanup')
  const [prefill, setPrefill] = useState<ParsedEntry | null>(null)
  const [fixed, setFixed] = useState<Set<string>>(new Set())

  const byId = useMemo(() => new Map(transactions.map(t => [t.id, t])), [transactions])
  if (!LOCAL_AI) return null

  const busy = search.busy || parse.busy || cleanup.busy
  const error = search.error ?? parse.error ?? cleanup.error
  const running = search.busy ? search : parse.busy ? parse : cleanup.busy ? cleanup : null

  async function addFromText() {
    if (!text.trim()) return
    const entry = await parse.run({ text: text.trim(), today: format(new Date(), 'yyyy-MM-dd'), ...categoryLists(settings?.customCategories) })
    if (entry) setPrefill(entry)
  }

  async function fixCategory(ids: string[], category: string, key: string) {
    try {
      // Refunds logged against a moved expense go with it
      await setTransactionsCategory(pastMoveIds(transactions, transactions.filter(t => ids.includes(t.id))), category)
      setFixed(prev => new Set(prev).add(key))
      toast.success(`Moved to ${category}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not update')
    }
  }

  return (
    <>
      <AiCard icon={Search} title="Your transactions" busy={busy} steps={running?.steps} error={error}>
        <input
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && text.trim() && !busy) search.run({ question: text.trim() }) }}
          placeholder="“Swiggy over ₹500 in August” or “300 for food at Paragon”"
          className="input"
          disabled={busy}
        />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button onClick={() => search.run({ question: text.trim() })} disabled={busy || !text.trim()} className="btn btn-sm" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Search size={12} /> Find
          </button>
          <button onClick={addFromText} disabled={busy || !text.trim()} className="btn btn-sm" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Plus size={12} /> Log it
          </button>
          <button onClick={() => { cleanup.run(); setFixed(new Set()) }} disabled={busy} className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 5 }}>
            <ShieldCheck size={12} /> Check for problems
          </button>
        </div>

        {search.result && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.5 }}>{search.result.answer}</div>
            <AiList limit={5} gap={6}>
              {search.result.transactionIds.map(id => byId.get(id)).filter((t): t is Transaction => !!t).slice(0, 30).map(t => <TxRow key={t.id} t={t} />)}
            </AiList>
          </div>
        )}

        {cleanup.result && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {cleanup.result.issues.length === 0 && <div style={{ fontSize: 12.5, color: 'var(--good-ink)' }}>Nothing to fix in the last 90 days.</div>}
            <AiList limit={3}>
            {cleanup.result.issues.map((issue, i) => {
              const key = `${i}:${issue.transactionIds.join(',')}`
              const rows = issue.transactionIds.map(id => byId.get(id)).filter((t): t is Transaction => !!t)
              return (
                <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text)' }}>
                    <span style={{ textTransform: 'capitalize', color: 'var(--warn-ink)' }}>{issue.kind}</span> · {issue.description}
                  </div>
                  {rows.map(t => <TxRow key={t.id} t={t} />)}
                  {issue.kind === 'category' && issue.fixCategory && rows.length > 0 && (
                    <button
                      onClick={() => fixCategory(rows.map(t => t.id), issue.fixCategory, key)}
                      disabled={fixed.has(key)}
                      className="btn btn-sm"
                      style={{ alignSelf: 'flex-start', opacity: fixed.has(key) ? 0.5 : 1 }}
                    >
                      {fixed.has(key) ? 'Fixed' : `Move to ${issue.fixCategory}`}
                    </button>
                  )}
                </div>
              )
            })}
            </AiList>
          </div>
        )}
      </AiCard>

      {prefill && (
        <AddTransactionModal
          open
          onClose={() => { setPrefill(null); setText('') }}
          initialTab={prefill.type}
          initialPrefill={{ amount: prefill.amount || undefined, category: prefill.category, date: prefill.date, notes: prefill.notes }}
        />
      )}
    </>
  )
}
