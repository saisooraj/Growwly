import { NextRequest, NextResponse } from 'next/server'
import { ddmmyyyyToIso, isIsoDay, yahooDailyCloses } from '@/lib/priceHistory'

// Daily price history for the net worth chart, oldest first, from `from` to today.
//   ?from=YYYY-MM-DD&mf=CODE,CODE&nps=CODE&stocks=SYM.NS,SYM.NS
//   → { mf: { CODE: { dates, values } }, nps: { … }, stocks: { … } }
// Gold history comes from /api/market/gold?historyFrom=, which already blends IBJA with GOLDBEES.
// A source that fails is left out; the chart then holds that holding at today's value.

interface Series { dates: string[]; values: number[] }

const NPS_UA = 'Mozilla/5.0 (compatible; Growwly/1.0)'
const list = (s: string | null) => (s ?? '').split(',').map(x => x.trim()).filter(Boolean).slice(0, 30)

// Newest-first rows in dd-mm-yyyy → oldest-first series from `from`
function fromRows(rows: { date: string; nav: string | number }[], from: string): Series {
  const out: Series = { dates: [], values: [] }
  for (let i = rows.length - 1; i >= 0; i--) {
    const date = ddmmyyyyToIso(rows[i].date)
    const value = Number(rows[i].nav)
    if (date < from || !(value > 0)) continue
    out.dates.push(date)
    out.values.push(value)
  }
  return out
}

async function collect(codes: string[], load: (code: string) => Promise<Series>): Promise<Record<string, Series>> {
  const results = await Promise.allSettled(codes.map(load))
  const out: Record<string, Series> = {}
  results.forEach((r, i) => { if (r.status === 'fulfilled' && r.value.dates.length) out[codes[i]] = r.value })
  return out
}

export async function GET(req: NextRequest) {
  const from = req.nextUrl.searchParams.get('from')
  if (!isIsoDay(from)) return NextResponse.json({ error: 'from must be YYYY-MM-DD' }, { status: 400 })

  const [mf, nps, stocks] = await Promise.all([
    collect(list(req.nextUrl.searchParams.get('mf')), async code => {
      const json = await fetch(`https://api.mfapi.in/mf/${encodeURIComponent(code)}`, { next: { revalidate: 3600 } }).then(r => r.json())
      return fromRows(Array.isArray(json.data) ? json.data : [], from)
    }),
    collect(list(req.nextUrl.searchParams.get('nps')), async code => {
      const json = await fetch(`https://npsnav.in/api/historical/${encodeURIComponent(code)}`, {
        headers: { 'User-Agent': NPS_UA }, next: { revalidate: 21600 },
      }).then(r => r.json())
      return fromRows(Array.isArray(json.data) ? json.data : [], from)
    }),
    collect(list(req.nextUrl.searchParams.get('stocks')), async symbol => {
      const { closes } = await yahooDailyCloses(symbol, from)
      return { dates: closes.map(c => c.date), values: closes.map(c => c.close) }
    }),
  ])

  return NextResponse.json({ mf, nps, stocks })
}
