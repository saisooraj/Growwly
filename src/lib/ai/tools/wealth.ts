// Wealth tools for the local Claude chat: holdings valued at live prices, loans, net worth,
// market prices and headlines. Holdings come from the app's own copy of the data (no Firestore
// reads); prices and news from this machine's /api/market routes. Laptop only.

import { computeValue } from '@/lib/assetValuation'
import { epfUpdateStatus } from '@/lib/retirement'
import { linkedTransactionIds } from '@/lib/holdingLinks'
import { buildSavingsByVehicle, EMERGENCY_FUND_VEHICLE } from '@/lib/utils'
import { calcEMI, liabilityOutstanding, monthsRemaining } from '@/lib/loans'
import { round, str, type ToolDef, type ToolContext } from './registry'
import { livePricesFor, marketJson } from './market'

function marketBase(ctx: ToolContext): string {
  if (!ctx.marketBase) throw new Error('Market data is only available in the local app.')
  return ctx.marketBase
}

const pct = (n: number | null) => (n === null || !Number.isFinite(n) ? null : round(n))

const getHoldings: ToolDef = {
  name: 'get_holdings',
  description:
    "The user's holdings valued at today's live prices (mutual funds, stocks, gold, NPS, EPF, PPF, FDs, property and more): " +
    'for each the current value, and where the cost is known the amount invested and the gain; the split by kind; savings ' +
    'balances not inside a holding; the emergency fund; loans (liabilities) with EMI, what is still owed and months left; ' +
    'and net worth worked out exactly as the Net Worth page does, with what it includes and leaves out. Holding values ' +
    'move with prices; PPF grows by the app\'s own interest calculation; EPF is the passbook balance the user last entered (with its date), nothing added on top. Money spent on a project (such as house ' +
    'construction) is spending, not an asset, so it is not in net worth unless the user has added the result as a holding.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  readOnly: true,
  async run(_args, ctx) {
    const d = await ctx.load(ctx.userId)
    const assets = d.assets ?? []
    const liabilities = d.liabilities ?? []
    const prices = await livePricesFor(marketBase(ctx), assets)

    const holdings = assets.map(a => {
      const v = computeValue(a, prices)
      const day = a.kind === 'stocks' && a.ticker ? prices.stocks?.[a.ticker]?.changePct
        : a.kind === 'mutual_fund' && a.schemeCode ? prices.mf?.[a.schemeCode]?.changePct
        : undefined
      return {
        name: a.name,
        kind: a.kind,
        invested: v.gainPct !== null ? round(v.currentValue - v.gain) : undefined,   // only where a gain is known
        currentValue: round(v.currentValue),
        gain: v.gain ? round(v.gain) : undefined,
        gainPct: pct(v.gainPct) ?? undefined,
        latestMovePct: day !== undefined ? round(day) : undefined,
        units: a.units, quantity: a.quantity, ticker: a.ticker,
        grams: a.kind === 'gold_grams' ? v.value : undefined,
        balanceEnteredOn: a.kind === 'epf' ? epfUpdateStatus(a).last : undefined,   // EPF: the day its balance was last entered
      }
    }).sort((a, b) => b.currentValue - a.currentValue)
    const holdingsValue = holdings.reduce((s, h) => s + h.currentValue, 0)

    const byKind = Object.entries(holdings.reduce<Record<string, number>>((m, h) => ({ ...m, [h.kind]: (m[h.kind] ?? 0) + h.currentValue }), {}))
      .map(([kind, value]) => ({ kind, value: round(value), share: holdingsValue > 0 ? round((value / holdingsValue) * 100) : 0 }))
      .sort((a, b) => b.value - a.value)

    // Savings money not inside a holding (each rupee is counted once, as on the Net Worth page)
    const linked = linkedTransactionIds(assets)
    const vehicles = buildSavingsByVehicle(d.transactions.filter(t => !linked.has(t.id)), d.settings?.savingsOpeningBalances ?? {})
    const savings = Object.entries(vehicles)
      .filter(([name, v]) => name !== EMERGENCY_FUND_VEHICLE && v.balance > 0)
      .map(([name, v]) => ({ name, balance: round(v.balance) }))
      .sort((a, b) => b.balance - a.balance)
    const savingsTotal = savings.reduce((s, v) => s + v.balance, 0)

    const loans = liabilities.map(l => ({
      name: l.name, kind: l.kind, principal: l.principal, interestRate: l.interestRate,
      emi: round(l.emiAmount ?? calcEMI(l.principal, l.interestRate, l.tenureMonths)),
      outstanding: round(liabilityOutstanding(l)),
      monthsLeft: l.tenureMonths > 0 ? monthsRemaining(l.tenureMonths, l.startDate) : undefined,
    }))
    const owedTotal = loans.reduce((s, l) => s + l.outstanding, 0)
    const emergencyFund = d.emergencyFund?.currentBalance ?? 0

    return {
      holdings,
      byKind,
      totals: (() => {
        // Gain only means something where the cost is known (funds, stocks, gold); FDs, property
        // and the like have a value but no invested amount, so they are kept apart
        const costed = holdings.filter(h => h.invested !== undefined)
        const value = costed.reduce((s, h) => s + h.currentValue, 0)
        const invested = costed.reduce((s, h) => s + (h.invested ?? 0), 0)
        return {
          allHoldingsValue: round(holdingsValue),
          withKnownCost: { currentValue: round(value), invested: round(invested), gain: round(value - invested), gainPct: invested > 0 ? round(((value - invested) / invested) * 100) : null },
          withoutCost: { currentValue: round(holdingsValue - value), holdings: holdings.filter(h => h.invested === undefined).map(h => h.name) },
        }
      })(),
      savings,
      emergencyFund: d.emergencyFund ? { balance: emergencyFund, target: d.emergencyFund.targetAmount } : null,
      loans,
      netWorth: {
        assets: round(holdingsValue + emergencyFund + savingsTotal),
        liabilities: round(owedTotal),
        net: round(holdingsValue + emergencyFund + savingsTotal - owedTotal),
        includes: 'every holding at today\'s value, the emergency fund balance, and savings balances not linked to a holding, minus what is still owed on loans',
        leavesOut: 'money other people owe the user, money spent on projects or anything else, bank or cash balances unless the user added them as a holding (the app does not read a bank balance), and future salary or EPF contributions',
      },
      pricedLive: { gold: !!prices.gold, stocks: !!prices.stocks, mutualFunds: !!prices.mf, nps: !!prices.nps },
      note: 'latestMovePct is today\'s move for stocks; for funds it is the move in the latest published NAV, which comes out once a day after market close.',
    }
  },
}

const getMarketPrices: ToolDef = {
  name: 'get_market_prices',
  description:
    "Today's market: NIFTY 50, SENSEX and BANK NIFTY with the day's change, gold per gram (18k, 22k, 24k), and the " +
    "latest price or NAV with the day's change for every stock, mutual fund and NPS scheme the user holds. " +
    'Optionally also quotes other NSE/BSE stocks by Yahoo symbol (e.g. "TCS.NS").',
  inputSchema: {
    type: 'object',
    properties: {
      symbols: { type: 'array', items: { type: 'string' }, maxItems: 10, description: 'Extra stock symbols to quote, e.g. ["INFY.NS"].' },
    },
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const base = marketBase(ctx)
    const d = await ctx.load(ctx.userId)
    const assets = d.assets ?? []
    const extra = Array.isArray(args.symbols)
      ? args.symbols.filter((s): s is string => typeof s === 'string' && /^[\w.^&-]{1,20}$/.test(s)).slice(0, 10)
      : []

    type Indices = { data?: { label: string; value: number; change: number; changePct: number; error?: boolean }[] }
    type Gold = { price22kPerGram?: number; price24kPerGram?: number }
    type Stocks = { data?: { symbol: string; name: string; price: number; change: number; changePct: number }[] }
    const [indices, held, gold, quotes] = await Promise.all([
      marketJson<Indices>(base, '/api/market/indices'),
      livePricesFor(base, assets),
      marketJson<Gold>(base, '/api/market/gold'),
      extra.length ? marketJson<Stocks>(base, `/api/market/stocks?symbols=${encodeURIComponent(extra.join(','))}`) : null,
    ])

    const nameOf = (match: (a: (typeof assets)[number]) => boolean) => assets.find(match)?.name
    return {
      indices: (indices?.data ?? []).filter(i => !i.error).map(i => ({ name: i.label, value: i.value, change: i.change, changePct: i.changePct })),
      goldPerGram: gold?.price22kPerGram
        ? { '22k': round(gold.price22kPerGram), '24k': round(gold.price24kPerGram ?? gold.price22kPerGram * 24 / 22), '18k': round(gold.price22kPerGram * 18 / 22) }
        : null,
      yourStocks: Object.entries(held.stocks ?? {}).map(([symbol, s]) => ({ holding: nameOf(a => a.ticker === symbol), symbol, name: s.name, price: s.price, changePct: s.changePct })),
      // Fund NAVs are published once a day after the close, so their change is the latest NAV's, not today's
      yourFunds: Object.entries(held.mf ?? {}).map(([code, f]) => ({ holding: nameOf(a => a.schemeCode === code), scheme: f.schemeName, nav: f.nav, latestNavChangePct: f.changePct })),
      yourNps: Object.entries(held.nps ?? {}).map(([code, f]) => ({ scheme: f.schemeName, code, nav: f.nav, latestNavChangePct: f.changePct })),
      otherQuotes: (quotes?.data ?? []).map(s => ({ symbol: s.symbol, name: s.name, price: s.price, changePct: s.changePct })),
      unavailable: [!indices && 'indices', !gold && 'gold'].filter(Boolean),
    }
  },
}

const getMarketNews: ToolDef = {
  name: 'get_market_news',
  description: "Today's Indian market and business headlines (title, source, time, link), newest first. Optionally filtered by a word.",
  inputSchema: {
    type: 'object',
    properties: {
      contains: { type: 'string', description: 'Only headlines containing this word, e.g. a company or "gold".' },
      limit: { type: 'number', description: 'How many, up to 25. Default 12.' },
    },
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    type News = { articles?: { title: string; link: string; source: string; pubDate?: string }[] }
    const news = await marketJson<News>(marketBase(ctx), '/api/market/news')
    if (!news?.articles) throw new Error('Headlines could not be loaded right now.')
    const word = str(args, 'contains')?.toLowerCase()
    const limit = Math.min(Math.max(Math.round(typeof args.limit === 'number' ? args.limit : 12), 1), 25)
    return news.articles
      .filter(a => !word || a.title.toLowerCase().includes(word))
      .slice(0, limit)
      .map(a => ({ title: a.title, source: a.source, published: a.pubDate, link: a.link }))
  },
}

export const WEALTH_TOOLS: ToolDef[] = [getHoldings, getMarketPrices, getMarketNews]
