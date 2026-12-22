'use client'

import { useEffect, useRef, useState, type CSSProperties, type UIEvent } from 'react'
import Link from 'next/link'
import { formatDistanceToNow } from 'date-fns'
import { NEWS_TOPICS } from '@/lib/newsTopics'
import { CardHeader, CardState, PATH, Svg, cardStyle } from './ui'
import type { useNews } from './useMarketData'
import Cat from '@/components/ui/Cat'

const PAGE_SIZE = 6

function timeAgo(pubDate: string) {
  try { return formatDistanceToNow(new Date(pubDate), { addSuffix: true }) } catch { return pubDate }
}

export default function NewsCard({ news }: { news: ReturnType<typeof useNews> }) {
  const [count, setCount] = useState(PAGE_SIZE)
  const listRef = useRef<HTMLDivElement>(null)
  const { articles, topic } = news
  const visible = articles.slice(0, count)
  const forYou = topic === 'foryou'

  // A new topic starts at its top
  useEffect(() => {
    setCount(PAGE_SIZE)
    listRef.current?.scrollTo({ top: 0 })
  }, [topic])

  // More headlines as the list nears its end
  function onScroll(e: UIEvent<HTMLDivElement>) {
    const el = e.currentTarget
    if (el.scrollTop + el.clientHeight > el.scrollHeight - 40 && count < articles.length) setCount(c => c + PAGE_SIZE)
  }

  const bar = (style: CSSProperties) => <div className="mkt-skel" style={{ background: 'var(--surface-2)', ...style }} />

  return (
    <section style={{ ...cardStyle, overflow: 'hidden' }}>
      <CardHeader
        title="News" padBottom={12}
        cadence="every 15 min" refreshing={news.refreshing} onRefresh={async () => { await news.refresh(); setCount(PAGE_SIZE) }}
      />

      <div role="group" aria-label="News topic" className="mkt-news-chips" style={{ padding: '0 var(--cx) 12px' }}>
        {NEWS_TOPICS.map(t => {
          const on = t.id === topic
          return (
            <button key={t.id} type="button" aria-pressed={on} onClick={() => news.setTopic(t.id)} style={{
              flex: 'none', height: 'var(--hit)', padding: '0 12px', borderRadius: 999, border: 0, cursor: 'pointer',
              fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap',
              background: on ? 'var(--text)' : 'transparent', color: on ? 'var(--bg)' : 'var(--text-2)',
              boxShadow: on ? 'none' : 'inset 0 0 0 1px var(--border)',
            }}>{t.label}</button>
          )
        })}
      </div>

      {news.loading && [0, 1, 2, 3].map(i => (
        <div key={i} style={{ padding: '12px var(--cx)', borderTop: '1px solid var(--border)' }}>
          {bar({ height: 12, borderRadius: 6 })}
          {bar({ width: '70%', height: 12, borderRadius: 6, marginTop: 7 })}
          {bar({ width: '36%', height: 10, borderRadius: 5, marginTop: 10 })}
        </div>
      ))}

      {news.nothingToFollow && (
        <div style={{ padding: '18px var(--cx) 22px', borderTop: '1px solid var(--border)', fontSize: 13.5, color: 'var(--text-2)', lineHeight: 1.5 }}>
          <Cat mood="sleeping" size={96} style={{ marginBottom: 10 }} />
          <div style={{ fontWeight: 600, color: 'var(--text)', marginBottom: 4 }}>Nothing to follow yet</div>
          Add stocks, mutual funds, gold, EPF, PPF, NPS or FDs in <Link href="/networth" style={{ fontWeight: 600, textDecoration: 'none' }}>Net Worth</Link> and news about them shows up here.
        </div>
      )}

      {!news.loading && !news.nothingToFollow && articles.length === 0 && (
        <CardState icon={PATH.offline} bg="var(--surface-2)" ink="var(--text-3)"
          title={forYou ? 'No recent news on your holdings' : 'No news available'}
          text={forYou ? 'Nothing new in the last few days. Try another topic or refresh later.' : 'Check your connection and refresh.'} />
      )}

      {!news.loading && articles.length > 0 && (
        <div ref={listRef} onScroll={onScroll} style={{ maxHeight: 480, overflowY: 'auto', scrollbarWidth: 'thin' }}>
          {visible.map((n, i) => (
            <a key={`${n.link}-${i}`} href={n.link} target="_blank" rel="noopener noreferrer" className="mkt-hov" style={{
              display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 16px', gap: 12, padding: '12px var(--cx)',
              borderTop: '1px solid var(--border)', textDecoration: 'none', color: 'inherit',
            }}>
              <div style={{ minWidth: 0 }}>
                {n.tags && n.tags.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 6 }}>
                    {n.tags.map(t => (
                      <span key={t} style={{
                        fontSize: 11, fontWeight: 600, padding: '2px 7px', borderRadius: 999, maxWidth: '100%',
                        background: 'var(--brand-soft)', color: 'var(--brand-ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                      }}>{t}</span>
                    ))}
                  </div>
                )}
                <div style={{ fontWeight: 600, fontSize: 14, lineHeight: 1.35, color: 'var(--text)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', textWrap: 'pretty' }}>
                  {n.title}
                </div>
                {n.description && (
                  <div style={{ fontSize: 13, color: 'var(--text-3)', marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{n.description}</div>
                )}
                <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 6, display: 'flex', gap: 6, minWidth: 0 }}>
                  <span style={{ fontWeight: 600, color: 'var(--text-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{n.source}</span>
                  {n.pubDate && <>·<span style={{ whiteSpace: 'nowrap' }}>{timeAgo(n.pubDate)}</span></>}
                </div>
              </div>
              <Svg d={PATH.external} size={15} style={{ color: 'var(--text-4)', marginTop: 2 }} />
            </a>
          ))}
          <div style={{ padding: '12px var(--cx) 14px', borderTop: '1px solid var(--border)', fontSize: 12.5, color: 'var(--text-3)', textAlign: 'center' }}>
            {count < articles.length ? 'Scroll for more headlines' : 'You’re all caught up'}
          </div>
        </div>
      )}

      {forYou && !news.loading && articles.length > 0 && (
        <div style={{ padding: '10px var(--cx) 12px', borderTop: '1px solid var(--border)', fontSize: 11.5, color: 'var(--text-3)', lineHeight: 1.45 }}>
          Found by searching Google News for your holdings&rsquo; names. No amounts are shared.
        </div>
      )}
    </section>
  )
}
