// News topics for the Market page, and how "For you" turns holdings into searches.
// Shared by the News card (which sends only holding names and kinds) and /api/market/news
// (which builds the actual searches, so the route is never an open search proxy).

export type NewsTopic = 'foryou' | 'markets' | 'mf' | 'retirement' | 'gold' | 'policy' | 'global' | 'ipo'

export const NEWS_TOPICS: { id: NewsTopic; label: string }[] = [
  { id: 'foryou', label: 'For you' },
  { id: 'markets', label: 'Markets' },
  { id: 'mf', label: 'Mutual funds' },
  { id: 'retirement', label: 'EPF & retirement' },
  { id: 'gold', label: 'Gold' },
  { id: 'policy', label: 'Economy & policy' },
  { id: 'global', label: 'Global' },
  { id: 'ipo', label: 'IPOs' },
]

export const isNewsTopic = (v: unknown): v is NewsTopic => NEWS_TOPICS.some(t => t.id === v)

// ── Fund houses ──────────────────────────────────────────────────────────────
// Every Indian AMC, matched on the start of a scheme name. `q` is what we search for:
// the house as the press names it, so "Parag Parikh Flexi Cap Fund" finds PPFAS news.

interface FundHouse { re: RegExp; name: string; q: string }

const mf = (...names: string[]) => names.map(n => `"${n} Mutual Fund" OR "${n} MF"`).join(' OR ')

const FUND_HOUSES: FundHouse[] = [
  { re: /^Aditya Birla/i, name: 'Aditya Birla Sun Life', q: mf('Aditya Birla Sun Life', 'ABSL') },
  { re: /^Axis\b/i, name: 'Axis', q: mf('Axis') },
  { re: /^Bajaj Finserv\b/i, name: 'Bajaj Finserv', q: mf('Bajaj Finserv') },
  { re: /^Bandhan\b/i, name: 'Bandhan', q: mf('Bandhan') },
  { re: /^Bank of India\b/i, name: 'Bank of India', q: mf('Bank of India') },
  { re: /^Baroda BNP/i, name: 'Baroda BNP Paribas', q: mf('Baroda BNP Paribas') },
  { re: /^Canara Robeco\b/i, name: 'Canara Robeco', q: mf('Canara Robeco') },
  { re: /^DSP\b/i, name: 'DSP', q: mf('DSP') },
  { re: /^Edelweiss\b/i, name: 'Edelweiss', q: mf('Edelweiss') },
  { re: /^Franklin\b/i, name: 'Franklin Templeton', q: mf('Franklin Templeton') },
  { re: /^Groww\b/i, name: 'Groww', q: mf('Groww') },
  { re: /^HDFC\b/i, name: 'HDFC', q: mf('HDFC') },
  { re: /^Helios\b/i, name: 'Helios', q: mf('Helios') },
  { re: /^HSBC\b/i, name: 'HSBC', q: mf('HSBC') },
  { re: /^ICICI\b/i, name: 'ICICI Prudential', q: mf('ICICI Prudential') },
  { re: /^Invesco\b/i, name: 'Invesco India', q: mf('Invesco India', 'Invesco') },
  { re: /^ITI\b/i, name: 'ITI', q: mf('ITI') },
  { re: /^JM\b/i, name: 'JM Financial', q: mf('JM Financial') },
  { re: /^Jio\s?BlackRock\b/i, name: 'Jio BlackRock', q: mf('Jio BlackRock', 'JioBlackRock') },
  { re: /^Kotak\b/i, name: 'Kotak', q: mf('Kotak') },
  { re: /^LIC\b/i, name: 'LIC', q: mf('LIC') },
  { re: /^Mahindra Manulife\b/i, name: 'Mahindra Manulife', q: mf('Mahindra Manulife') },
  { re: /^Mirae\b/i, name: 'Mirae Asset', q: mf('Mirae Asset') },
  { re: /^Motilal Oswal\b/i, name: 'Motilal Oswal', q: mf('Motilal Oswal') },
  { re: /^Navi\b/i, name: 'Navi', q: mf('Navi') },
  { re: /^Nippon India\b/i, name: 'Nippon India', q: mf('Nippon India') },
  { re: /^NJ\b/i, name: 'NJ', q: mf('NJ') },
  { re: /^Old Bridge\b/i, name: 'Old Bridge', q: mf('Old Bridge') },
  { re: /^Parag Parikh\b|^PPFAS\b/i, name: 'Parag Parikh', q: `${mf('PPFAS')} OR "Parag Parikh"` },
  { re: /^PGIM\b/i, name: 'PGIM India', q: mf('PGIM India') },
  { re: /^quant\b/i, name: 'quant', q: mf('quant') },
  { re: /^Quantum\b/i, name: 'Quantum', q: mf('Quantum') },
  { re: /^Samco\b/i, name: 'Samco', q: mf('Samco') },
  { re: /^SBI\b/i, name: 'SBI', q: mf('SBI') },
  { re: /^Shriram\b/i, name: 'Shriram', q: mf('Shriram') },
  { re: /^Sundaram\b/i, name: 'Sundaram', q: mf('Sundaram') },
  { re: /^Tata\b/i, name: 'Tata', q: mf('Tata') },
  { re: /^Taurus\b/i, name: 'Taurus', q: mf('Taurus') },
  { re: /^Trust\s?MF\b|^TRUSTMF\b|^Trust\b/i, name: 'Trust', q: mf('Trust', 'TRUSTMF') },
  { re: /^Union\b/i, name: 'Union', q: mf('Union') },
  { re: /^Unifi\b/i, name: 'Unifi', q: mf('Unifi') },
  { re: /^UTI\b/i, name: 'UTI', q: mf('UTI') },
  { re: /^WhiteOak\b/i, name: 'WhiteOak Capital', q: mf('WhiteOak Capital') },
  { re: /^Zerodha\b/i, name: 'Zerodha', q: mf('Zerodha') },
  { re: /^360 ONE\b/i, name: '360 ONE', q: mf('360 ONE') },
  { re: /^Angel One\b/i, name: 'Angel One', q: mf('Angel One') },
  { re: /^Capitalmind\b/i, name: 'Capitalmind', q: mf('Capitalmind') },
  { re: /^Choice\b/i, name: 'Choice', q: mf('Choice') },
]

/** The fund house behind a scheme name, as the card shows it ("Parag Parikh"); unknown houses give their first two words */
export function fundHouseOf(schemeName?: string | null): string | null {
  const name = schemeName?.trim()
  if (!name) return null
  const hit = FUND_HOUSES.find(h => h.re.test(name))
  if (hit) return hit.name
  const words = name.split(/\s+/).filter(w => /^[A-Za-z0-9&.'-]+$/.test(w)).slice(0, 2)
  return words.length ? words.join(' ') : null
}

/** The search for a fund house name sent by the card */
export function fundHouseQuery(house: string): string {
  const hit = FUND_HOUSES.find(h => h.name.toLowerCase() === house.toLowerCase())
  return hit ? hit.q : mf(house)
}

/** "HDFC Bank Limited" → "HDFC Bank"; falls back to the ticker's symbol */
export function stockNameOf(name?: string | null, ticker?: string | null): string | null {
  const clean = name?.replace(/\b(limited|ltd\.?|inc\.?|corporation|corp\.?)\s*$/i, '').replace(/[.,]+$/, '').trim()
  if (clean) return clean
  const sym = ticker?.trim().toUpperCase().replace(/\.(NS|BO)$/, '')
  return sym || null
}

// ── Holding kinds with news of their own ─────────────────────────────────────

export type NewsKind = 'epf' | 'ppf' | 'nps' | 'gold' | 'fd' | 'post_office'

export const KIND_SEARCH: Record<NewsKind, { label: string; q: string }> = {
  epf: { label: 'Your EPF', q: '(EPFO OR "EPF interest" OR "provident fund") when:14d' },
  ppf: { label: 'Your PPF', q: '"PPF" ("interest rate" OR "small savings") when:30d' },
  // India's National Pension System; a bare "NPS" also matches Korea's National Pension Service
  nps: { label: 'Your NPS', q: '("National Pension System" OR PFRDA OR "NPS Vatsalya" OR "NPS subscribers" OR "NPS withdrawal" OR "NPS Tier") -Korea -Korean when:14d' },
  gold: { label: 'Your gold', q: '("gold price" OR "gold rate") India when:3d' },
  fd: { label: 'Your FD', q: '("FD rates" OR "fixed deposit rates" OR "FD interest") when:14d' },
  post_office: { label: 'Your Post Office', q: '"post office" ("small savings" OR scheme OR "interest rate") when:30d' },
}

const KIND_OF: Record<string, NewsKind[]> = {
  epf: ['epf'],
  ppf: ['ppf'],
  epf_ppf: ['epf', 'ppf'],
  nps: ['nps'],
  gold_grams: ['gold'],
  fd_rd: ['fd'],
  post_office: ['post_office'],
}

export const isNewsKind = (v: string): v is NewsKind => v in KIND_SEARCH

export interface ForYouRequest { stocks: string[]; funds: string[]; kinds: NewsKind[] }

/** What "For you" follows, from Net Worth holdings: names and kinds only, never amounts */
export function forYouFrom(assets: { kind: string; name?: string; ticker?: string }[]): ForYouRequest {
  const stocks = new Set<string>(), funds = new Set<string>(), kinds = new Set<NewsKind>()
  for (const a of assets) {
    if (a.kind === 'stocks') { const n = stockNameOf(a.name, a.ticker); if (n) stocks.add(n) }
    else if (a.kind === 'mutual_fund') { const h = fundHouseOf(a.name); if (h) funds.add(h) }
    else for (const k of KIND_OF[a.kind] ?? []) kinds.add(k)
  }
  const sort = (s: Set<string>) => Array.from(s).sort((x, y) => x.localeCompare(y))
  return { stocks: sort(stocks), funds: sort(funds), kinds: Array.from(kinds).sort() as NewsKind[] }
}

export const followsAnything = (r: ForYouRequest) => r.stocks.length + r.funds.length + r.kinds.length > 0

/** The query string for /api/market/news */
export function newsQuery(topic: NewsTopic, r?: ForYouRequest): string {
  const p = new URLSearchParams({ topic })
  if (topic === 'foryou' && r) {
    r.stocks.forEach(s => p.append('s', s))
    r.funds.forEach(f => p.append('f', f))
    r.kinds.forEach(k => p.append('k', k))
  }
  return p.toString()
}
