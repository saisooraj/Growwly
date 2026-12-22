// Live prices and headlines for the local AI tools, read through the app's own /api/market/*
// routes on this machine (the same sources the Net Worth and Market pages use). Each URL is
// cached for a few minutes, so a long chat doesn't keep calling the upstream APIs.

import type { LivePrices } from '@/lib/assetValuation'
import type { Asset } from '@/types'

const TTL_MS = 5 * 60_000
const TIMEOUT_MS = 15_000

const globalCache = globalThis as typeof globalThis & {
  __growwlyMarket?: Map<string, { at: number; body: Promise<unknown> }>
}
const cache = (globalCache.__growwlyMarket ??= new Map())

/** GET a /api/market route as JSON; null if it fails. */
export function marketJson<T>(base: string, path: string): Promise<T | null> {
  const url = `${base}${path}`
  const hit = cache.get(url)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.body as Promise<T | null>
  const body = fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null) as Promise<T | null>
  cache.set(url, { at: Date.now(), body })
  body.then(b => { if (b === null) cache.delete(url) })   // don't keep a failure for 5 minutes
  return body
}

const uniq = (xs: (string | undefined)[]) => Array.from(new Set(xs.filter((x): x is string => !!x))).sort().join(',')

/** The prices for what these assets hold, shaped like hooks/useLivePrices so computeValue matches the app. */
export async function livePricesFor(base: string, assets: Asset[]): Promise<LivePrices> {
  const hasGold = assets.some(a => a.kind === 'gold_grams')
  const tickers = uniq(assets.filter(a => a.kind === 'stocks').map(a => a.ticker))
  const mfCodes = uniq(assets.filter(a => a.kind === 'mutual_fund').map(a => a.schemeCode))
  const npsCodes = uniq(assets.filter(a => a.kind === 'nps').flatMap(a => (a.npsHoldings ?? []).map(h => h.schemeCode)))

  type Gold = { price22kPerGram?: number }
  type Stocks = { data?: { symbol: string; price: number; change: number; changePct: number; name: string }[] }
  type Navs<T> = { nav?: Record<string, T> }
  const [gold, stocks, mf, nps] = await Promise.all([
    hasGold ? marketJson<Gold>(base, '/api/market/gold') : null,
    tickers ? marketJson<Stocks>(base, `/api/market/stocks?symbols=${encodeURIComponent(tickers)}`) : null,
    mfCodes ? marketJson<Navs<NonNullable<LivePrices['mf']>[string]>>(base, `/api/market/mf/nav?codes=${encodeURIComponent(mfCodes)}`) : null,
    npsCodes ? marketJson<Navs<NonNullable<LivePrices['nps']>[string]>>(base, `/api/market/nps?codes=${encodeURIComponent(npsCodes)}`) : null,
  ])

  const prices: LivePrices = {}
  if (gold?.price22kPerGram) {
    prices.gold = {
      price22k: gold.price22kPerGram,
      price24k: parseFloat((gold.price22kPerGram * 24 / 22).toFixed(2)),
      price18k: parseFloat((gold.price22kPerGram * 18 / 22).toFixed(2)),
    }
  }
  if (stocks?.data) prices.stocks = Object.fromEntries(stocks.data.map(s => [s.symbol, s]))
  if (mf?.nav) prices.mf = mf.nav
  if (nps?.nav) prices.nps = nps.nav
  return prices
}
