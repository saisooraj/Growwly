'use client'

import Link from 'next/link'
import { formatDistanceToNow } from 'date-fns'
import { NEWS_TOPICS } from '@/lib/newsTopics'
import { useNews } from '@/components/market/useMarketData'
import Cat from '@/components/ui/Cat'

// The top three headlines from the topic last picked on Market (For you by default).
// A tap opens the story on its site in a new tab.
export default function NewsCard() {
  const news = useNews()
  const label = NEWS_TOPICS.find(t => t.id === news.topic)?.label
  const top = news.articles.slice(0, 3)

  return (
    <div className="ov-card" style={{ gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <div className="ov-title">News</div>
        {label && <div style={{ fontSize: 12, color: 'var(--ink2)' }}>{label}</div>}
      </div>

      {news.loading && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '4px 0' }}>
          {[0, 1, 2].map(i => (
            <div key={i}>
              <div style={{ height: 12, borderRadius: 6, background: 'var(--surface2)' }} />
              <div style={{ width: '62%', height: 12, borderRadius: 6, background: 'var(--surface2)', marginTop: 6 }} />
            </div>
          ))}
        </div>
      )}

      {!news.loading && top.length === 0 && (
        <div style={{ fontSize: 13, color: 'var(--ink2)', lineHeight: 1.5 }}>
          <Cat mood="sleeping" size={80} style={{ marginBottom: 8 }} />
          {news.nothingToFollow
            ? <>Add holdings in <Link href="/networth" className="ov-link">Net Worth</Link> to see news about them.</>
            : 'No headlines right now. Check back in a bit.'}
        </div>
      )}

      {top.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {top.map(a => (
            <a
              key={a.link} href={a.link} target="_blank" rel="noopener noreferrer" className="ov-btn ov-row"
              style={{ display: 'block', padding: '8px 0', color: 'inherit', borderRadius: 8 }}
            >
              {a.tags?.[0] && (
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--brand-ink)', marginBottom: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {a.tags[0]}
                </div>
              )}
              <div style={{ fontSize: 13.5, fontWeight: 700, lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                {a.title}
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink2)', marginTop: 3, display: 'flex', gap: 5, minWidth: 0 }}>
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.source}</span>
                {a.pubDate && <>·<span style={{ whiteSpace: 'nowrap' }}>{timeAgo(a.pubDate)}</span></>}
              </div>
            </a>
          ))}
        </div>
      )}

      <Link href="/market" className="ov-link">More news on Market →</Link>
    </div>
  )
}

function timeAgo(pubDate: string) {
  try { return formatDistanceToNow(new Date(pubDate), { addSuffix: true }) } catch { return '' }
}
