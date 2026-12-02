import { NextResponse, type NextRequest } from 'next/server'
import {
  KIND_SEARCH, fundHouseQuery, isNewsKind, isNewsTopic,
  type NewsKind, type NewsTopic,
} from '@/lib/newsTopics'

// Headlines by topic. Without ?topic= it answers the general market feed, as the AI digest expects.
// "For you" takes holding names (s = stock, f = fund house) and kinds (k) and searches Google News
// for each; only those names reach Google, never amounts or anything about the user.

export const dynamic = 'force-dynamic'

interface NewsItem {
  title: string
  link: string
  pubDate: string
  source: string
  description: string
  /** Why it's in "For you": "Your stock · HDFC Bank" */
  tags?: string[]
}

// A feed: an RSS URL with its source name, or a Google News search (source read per item)
type Feed =
  | { kind: 'rss'; url: string; source: string; keep?: RegExp }
  | { kind: 'google'; q: string; tag?: string; limit?: number }

const rss = (url: string, source: string, keep?: RegExp): Feed => ({ kind: 'rss', url, source, keep })
const google = (q: string, tag?: string, limit?: number): Feed => ({ kind: 'google', q, tag, limit })

const ET = 'https://economictimes.indiatimes.com'

const TOPIC_FEEDS: Record<Exclude<NewsTopic, 'foryou'>, Feed[]> = {
  markets: [
    rss('https://feeds.feedburner.com/ndtvprofit-latest', 'NDTV Profit'),
    rss(`${ET}/markets/stocks/rssfeeds/2146842.cms`, 'Economic Times'),
    rss('https://www.livemint.com/rss/markets', 'Mint'),
    rss('https://www.business-standard.com/rss/markets-106.rss', 'Business Standard'),
  ],
  mf: [
    rss(`${ET}/mf/rssfeeds/359241701.cms`, 'Economic Times'),
    google('"mutual fund" (SIP OR AMFI OR SEBI OR NAV OR inflows) when:3d'),
  ],
  retirement: [
    google(KIND_SEARCH.epf.q),
    google(KIND_SEARCH.ppf.q),
    google(KIND_SEARCH.nps.q),
  ],
  gold: [
    rss(`${ET}/markets/commodities/rssfeeds/1808152121.cms`, 'Economic Times', /\bgold\b|bullion|\bSGB\b|sovereign gold/i),
    google(KIND_SEARCH.gold.q),
  ],
  policy: [
    rss(`${ET}/news/economy/policy/rssfeeds/1106944246.cms`, 'Economic Times'),
    google('RBI ("repo rate" OR "monetary policy" OR "new rules" OR guidelines) when:7d'),
  ],
  global: [
    google('(war OR tariff OR tariffs OR sanctions OR geopolitical OR "crude oil" OR "Federal Reserve" OR "US Fed") (Sensex OR Nifty OR "stock market" OR "Indian markets") when:3d'),
  ],
  ipo: [
    rss(`${ET}/markets/ipos/fpos/rssfeeds/14655708.cms`, 'Economic Times'),
    google('IPO (subscription OR GMP OR listing OR "price band") India when:7d'),
  ],
}

// ── Parsing ──────────────────────────────────────────────────────────────────

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…' }

function decode(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
}

/** A tag's text, CDATA unwrapped and entities decoded */
function tag(block: string, name: string): string {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`))
  if (!m) return ''
  return decode(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).trim()
}

// Quote and factsheet pages Google files as news: "Canara Robeco Arbitrage Fund Direct growth",
// "Parag Parikh ELSS Tax Saver Fund(G)-Direct Plan", "HDFC Bank Share Price - Live NSE: … Chart"
const NOT_NEWS = [
  /\b(direct|regular)\b(\s*-?\s*plan)?\s*-?\s*(growth|idcw)\b/i,
  /\((G|IDCW)\)|[-–(]\s*(direct|regular)(\s+plan)?\)?\s*$/i,
  /share price\s*[-–:|]?\s*live\b|stock price\s*(&|and)\s*chart|price, news, quote|quote and history/i,
  /^press note details\b/i,
]

const textOf = (html: string) => decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()

function parseItems(xml: string, feed: Feed): NewsItem[] {
  const items: NewsItem[] = []
  for (const m of Array.from(xml.matchAll(/<item>([\s\S]*?)<\/item>/g))) {
    const block = m[1]
    let title = textOf(tag(block, 'title'))
    // feedburner:origLink has the real article URL (FeedBurner redirect links are dead)
    const link = tag(block, 'feedburner:origLink') || tag(block, 'link') || tag(block, 'guid')
    const pubDate = tag(block, 'pubDate')
    let source = feed.kind === 'rss' ? feed.source : tag(block, 'source')
    let description = ''

    if (feed.kind === 'google') {
      // Titles end " - Publisher"; the description only repeats the title, so leave it out
      if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3)).trim()
      source = source.replace(/^www\./i, '') || 'Google News'
      if (NOT_NEWS.some(re => re.test(title))) continue
    } else {
      description = textOf(tag(block, 'description')).slice(0, 200)
      if (feed.keep && !feed.keep.test(`${title} ${description}`)) continue
    }

    if (title && /^https?:\/\//.test(link)) items.push({ title, link, pubDate, source, description, tags: feed.kind === 'google' && feed.tag ? [feed.tag] : undefined })
  }
  return items.slice(0, feed.kind === 'google' ? feed.limit ?? 25 : 25)
}

async function load(feed: Feed): Promise<NewsItem[]> {
  const url = feed.kind === 'rss'
    ? feed.url
    : `https://news.google.com/rss/search?${new URLSearchParams({ q: feed.q, hl: 'en-IN', gl: 'IN', ceid: 'IN:en' })}`
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/rss+xml, application/xml, text/xml' },
    next: { revalidate: 900 },
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error(`${res.status}`)
  return parseItems(await res.text(), feed)
}

// ── For you ──────────────────────────────────────────────────────────────────

const MAX_NAMES = 12

/** A holding name as typed into a search: letters, digits and a little punctuation, quotes removed */
function cleanName(v: string): string {
  return v.replace(/[^A-Za-z0-9\u00C0-\u024F&.'\- ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50)
}

function forYouFeeds(params: URLSearchParams): Feed[] {
  const names = (key: string) => Array.from(new Set(params.getAll(key).map(cleanName).filter(n => n.length >= 2))).slice(0, MAX_NAMES)
  const kinds = Array.from(new Set(params.getAll('k').filter(isNewsKind))) as NewsKind[]
  return [
    // A few headlines per holding so one busy stock doesn't crowd out the rest
    ...names('s').map(n => google(`"${n}" (share OR shares OR stock) when:7d`, `Your stock · ${n}`, 6)),
    ...names('f').map(n => google(`(${fundHouseQuery(n)}) when:14d`, `Your fund house · ${n}`, 6)),
    // Gold, EPF and the like are general topics, so fewer each than a named holding
    ...kinds.map(k => google(KIND_SEARCH[k].q, KIND_SEARCH[k].label, 4)),
  ]
}

// ── Route ────────────────────────────────────────────────────────────────────

const titleKey = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 70)
const timeOf = (d: string) => { const t = d ? new Date(d).getTime() : NaN; return Number.isFinite(t) ? t : 0 }

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams
  const raw = params.get('topic') ?? 'markets'
  const topic: NewsTopic = isNewsTopic(raw) ? raw : 'markets'
  const feeds = topic === 'foryou' ? forYouFeeds(params) : TOPIC_FEEDS[topic]

  const results = await Promise.allSettled(feeds.map(load))

  // Newest first; the same story from two publishers or two holdings shows once, with both reasons
  const byKey = new Map<string, NewsItem>()
  for (const r of results) {
    if (r.status !== 'fulfilled') continue
    for (const item of r.value) {
      const key = titleKey(item.title)
      const seen = byKey.get(key)
      if (!seen) { byKey.set(key, item); continue }
      if (item.tags) seen.tags = Array.from(new Set([...(seen.tags ?? []), ...item.tags]))
    }
  }
  const sorted = Array.from(byKey.values()).sort((a, b) => timeOf(b.pubDate) - timeOf(a.pubDate))

  // Share the list out: a fast-posting feed can't push a slower one off the end, and no single
  // publisher found through Google (say, a site posting gold rates city by city) takes over
  const limit = topic === 'foryou' ? 60 : 40
  const rssNames = new Set(feeds.flatMap(f => (f.kind === 'rss' ? [f.source] : [])))
  const rssCap = Math.ceil(limit / Math.max(1, feeds.length)) + 2
  const perSource = new Map<string, number>()
  const articles = sorted.filter(a => {
    const n = (perSource.get(a.source) ?? 0) + 1
    perSource.set(a.source, n)
    return n <= (rssNames.has(a.source) ? rssCap : topic === 'foryou' ? 8 : 3)
  })

  return NextResponse.json({
    topic,
    articles: articles.slice(0, limit),
    sourcesFailed: results.filter(r => r.status === 'rejected').length,
    updatedAt: new Date().toISOString(),
  })
}
