'use client'

import { useState } from 'react'
import { LOCAL_AI } from '@/lib/ai/local/flag'
import { useSavedAi } from '@/hooks/useAi'
import { useAppStore } from '@/store/appStore'
import type { MarketDigest } from '@/lib/ai/features/types'
import { Newspaper, ArrowUpRight } from 'lucide-react'
import AiCard, { AiLead, AiList, AiRow } from './AiCard'

interface Article { title: string; link: string; source: string }

// The market news that touches what you hold, each with one line on why it matters.
export default function AiMarketDigest() {
  const assets = useAppStore(s => s.assets)
  const { output, busy, error, steps, usage, generate } = useSavedAi<MarketDigest>('market_digest')
  const [fetchError, setFetchError] = useState<string | null>(null)
  if (!LOCAL_AI && !output) return null
  const data = output?.data

  async function run() {
    setFetchError(null)
    try {
      const res = await fetch('/api/market/news')
      const body = await res.json()
      const articles: Article[] = (Array.isArray(body) ? body : body.articles ?? body.items ?? []) as Article[]
      if (!articles.length) throw new Error('No headlines to read right now')
      await generate({
        headlines: articles.slice(0, 30).map(a => ({ title: a.title, link: a.link, source: a.source })),
        holdings: assets.map(a => ({ name: a.name, kind: a.kind, ticker: a.ticker })),
      })
    } catch (e) {
      setFetchError(e instanceof Error ? e.message : 'Could not load headlines')
    }
  }

  return (
    <AiCard
      icon={Newspaper} title="News for your holdings" ask={data} loading={output === undefined}
      generatedAt={output?.generatedAt} model={output?.model}
      busy={busy} steps={steps} usage={usage} error={error ?? fetchError}
      onGenerate={run} generateLabel={data ? 'Refresh' : 'Read today’s news'}
      intro="Today's market headlines, cut down to the few that touch what you hold."
    >
      {data && (
        <>
          <AiLead>{data.summary}</AiLead>
          <AiList limit={3}>
            {data.items.map((n, i) => (
              <a key={i} href={n.link} target="_blank" rel="noopener noreferrer" className="ai-link-row">
                <AiRow title={n.title} detail={n.why} right={<ArrowUpRight size={14} style={{ color: 'var(--text-4)' }} />} />
              </a>
            ))}
          </AiList>
        </>
      )}
    </AiCard>
  )
}
