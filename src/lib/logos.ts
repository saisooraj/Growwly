// Logos for holdings, served from /public/logos. Each file is a square that already carries its own
// margin and background, so it just fills a rounded tile. Anything without a logo keeps its usual tile.

// Fund houses, matched on the start of the AMFI scheme name ("HDFC Flexi Cap Fund - Direct Plan …").
// Only the houses held so far; add a line and a file in /public/logos for a new one.
const FUND_HOUSES: [RegExp, string][] = [
  [/^HDFC\b/i, 'hdfc.svg'],
  [/^SBI\b/i, 'sbi.svg'],
  [/^Tata\b/i, 'tata.svg'],
  [/^ICICI\b/i, 'icici.webp'],
  [/^Kotak\b/i, 'kotak.webp'],
  [/^Nippon India\b/i, 'nippon.webp'],
  [/^Parag Parikh\b/i, 'ppfas.webp'],
  [/^quant\b/i, 'quant.webp'],
  [/^Edelweiss\b/i, 'edelweiss.webp'],
]

// Stocks: only the ones picked so far, keyed by symbol without its exchange suffix
const STOCKS: Record<string, string> = {
  HDFCBANK: 'hdfc.svg',
}

const path = (file: string) => `/logos/${file}`

/** The fund house's logo for a scheme name, or null */
export function fundLogo(schemeName?: string | null): string | null {
  const name = schemeName?.trim()
  if (!name) return null
  const hit = FUND_HOUSES.find(([re]) => re.test(name))
  return hit ? path(hit[1]) : null
}

/** A stock's logo by ticker ("HDFCBANK.NS", "HDFCBANK.BO"), or null */
export function stockLogo(ticker?: string | null): string | null {
  const sym = ticker?.trim().toUpperCase().replace(/\.(NS|BO)$/, '')
  return sym && STOCKS[sym] ? path(STOCKS[sym]) : null
}

export const NPS_LOGO = path('nps.webp')
const EPFO_LOGO = path('epfo.webp')
const INDIA_POST_LOGO = path('indiapost.webp')

// Banks, matched anywhere in a name the user typed ("HDFC FD", "Savings – Kotak", "SBI Home Loan").
// They reuse the group marks the fund houses already use, so they add no files.
const BANKS: [RegExp, string][] = [
  [/\bHDFC\b/i, 'hdfc.svg'],
  [/\bSBI\b|\bState Bank\b/i, 'sbi.svg'],
  [/\bICICI\b/i, 'icici.webp'],
  [/\bKotak\b/i, 'kotak.webp'],
]
const POST_OFFICE = /\bpost ?office\b|\bindia ?post\b/i

/** A bank's logo from a free-text name, or null */
export function bankLogo(name?: string | null): string | null {
  if (!name) return null
  const hit = BANKS.find(([re]) => re.test(name))
  return hit ? path(hit[1]) : null
}

// Holdings that usually sit at a bank: FD/RD, savings accounts, PPF, legacy EPF/PPF and Other
const BANK_HELD = new Set(['fd_rd', 'cash', 'ppf', 'epf_ppf', 'other'])

/** The logo for a Net Worth holding: fund house, listed stock, NPS, EPFO, India Post or its bank. */
export function holdingLogo(
  a: { kind: string; name?: string; ticker?: string; schemeCode?: string },
  schemeNameFor?: (code: string) => string | undefined,
): string | null {
  if (a.kind === 'mutual_fund') return fundLogo(a.name) ?? (a.schemeCode ? fundLogo(schemeNameFor?.(a.schemeCode)) : null)
  if (a.kind === 'stocks') return stockLogo(a.ticker)
  if (a.kind === 'nps') return NPS_LOGO
  if (a.kind === 'epf') return EPFO_LOGO
  if (a.kind === 'post_office') return INDIA_POST_LOGO
  if (BANK_HELD.has(a.kind)) return bankLogo(a.name) ?? (a.name && POST_OFFICE.test(a.name) ? INDIA_POST_LOGO : null)
  return null
}

/** A loan or credit card's lender logo, from its name */
export const liabilityLogo = (l: { name?: string }) => bankLogo(l.name)
