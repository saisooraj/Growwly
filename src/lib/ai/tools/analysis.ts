// Tools that work numbers out exactly, so Claude never does arithmetic in its head: a calculator,
// a growth projection, and the fuel log with the app's own mileage maths. Laptop only.

import { addMonths, differenceInCalendarDays, format, parseISO } from 'date-fns'
import { buildFuelLog } from '@/lib/fuel'
import { monthlyRate } from '@/lib/fire'
import { num, round, str, type ToolDef } from './registry'

const MONTH_RE = /^\d{4}-\d{2}$/

// ── Calculator ───────────────────────────────────────────────────────────────
// A small expression parser: numbers, + − × ÷ % ^, brackets and a few functions. No eval.

const FUNCTIONS: Record<string, (...a: number[]) => number> = {
  min: Math.min,
  max: Math.max,
  abs: Math.abs,
  sqrt: Math.sqrt,
  pow: Math.pow,
  floor: Math.floor,
  ceil: Math.ceil,
  ln: Math.log,
  round: (x, digits = 0) => { const f = 10 ** digits; return Math.round(x * f) / f },
}

export function evaluate(expression: string): number {
  const text = expression.replace(/[₹_\s]/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
  let i = 0
  const peek = () => text[i]
  const fail = (why: string): never => { throw new Error(`${why} at position ${i + 1} of "${text}"`) }

  function number(): number {
    const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(text.slice(i))
    if (!m) return fail('Expected a number')
    i += m[0].length
    return Number(m[0])
  }
  function primary(): number {
    const c = peek()
    if (c === '(') { i++; const v = sum(); if (peek() !== ')') fail('Missing )'); i++; return v }
    if (c === '-') { i++; return -power() }
    if (c === '+') { i++; return power() }
    const name = /^[a-z]+/i.exec(text.slice(i))?.[0]
    if (name) {
      const fn = FUNCTIONS[name.toLowerCase()]
      if (!fn) fail(`Unknown function "${name}"`)
      i += name.length
      if (peek() !== '(') fail(`${name} needs brackets`)
      i++
      const args = [sum()]
      while (peek() === ',') { i++; args.push(sum()) }
      if (peek() !== ')') fail('Missing )')
      i++
      return fn(...args)
    }
    return number()
  }
  function power(): number {
    const base = primary()
    if (peek() === '^') { i++; return base ** power() }
    return base
  }
  function product(): number {
    let v = power()
    for (;;) {
      const c = peek()
      if (c === '*') { i++; v *= power() }
      else if (c === '/') { i++; const r = power(); if (r === 0) fail('Division by zero'); v /= r }
      else if (c === '%') { i++; v %= power() }
      else return v
    }
  }
  function sum(): number {
    let v = product()
    for (;;) {
      const c = peek()
      if (c === '+') { i++; v += product() }
      else if (c === '-') { i++; v -= product() }
      else return v
    }
  }

  if (!text) throw new Error('Empty expression')
  const v = sum()
  if (i < text.length) fail(`Unexpected "${text[i]}"`)
  if (!Number.isFinite(v)) throw new Error(`"${expression}" does not give a finite number`)
  return v
}

const calculate: ToolDef = {
  name: 'calculate',
  description:
    'Exact arithmetic. Give one or more labelled expressions and get each value back, worked out in code. Use it for ' +
    'every sum, difference, average, percentage, per-month split or ratio in a reply that is not already a figure from ' +
    'another tool, so the numbers in the reply are exact. Supports + - * / % ^, brackets, and min, max, abs, sqrt, pow, ' +
    'floor, ceil, ln and round(x, digits). Write plain numbers without digit-grouping commas (124500, not 1,24,500); a ' +
    'comma only separates function arguments. One failing expression returns its error without stopping the others.',
  inputSchema: {
    type: 'object',
    properties: {
      expressions: {
        type: 'array',
        maxItems: 40,
        items: {
          type: 'object',
          properties: {
            label: { type: 'string', description: 'What this is, e.g. "average saved, Aug to Oct"' },
            expr: { type: 'string', description: 'e.g. "(34960 + 44500 + 69023) / 3"' },
          },
          required: ['label', 'expr'],
          additionalProperties: false,
        },
      },
    },
    required: ['expressions'],
    additionalProperties: false,
  },
  readOnly: true,
  async run(args) {
    const list = Array.isArray(args.expressions) ? args.expressions.slice(0, 40) : []
    if (!list.length) throw new Error('Give at least one expression')
    return list.map(item => {
      const { label, expr } = (item ?? {}) as { label?: unknown; expr?: unknown }
      const name = typeof label === 'string' ? label : ''
      if (typeof expr !== 'string') return { label: name, error: 'expr must be text' }
      try {
        const value = evaluate(expr)
        return { label: name, expr, value: Math.round(value * 10000) / 10000 }
      } catch (e) {
        return { label: name, expr, error: e instanceof Error ? e.message : 'Could not work this out' }
      }
    })
  },
}

// ── Growth projection ────────────────────────────────────────────────────────

interface Segment { from: string; monthly: number }
interface Lump { month: string; amount: number; label?: string }

const projectGrowth: ToolDef = {
  name: 'project_growth',
  description:
    'Projects a balance forward month by month, worked out in code: a starting amount, monthly contributions that can ' +
    'change over time, one-off additions or withdrawals in given months, an optional yearly step-up of the contribution, ' +
    'and one or more annual return rates as scenarios (use 0 for "no growth"). Each month the balance grows at the ' +
    'monthly equivalent of the annual rate, then that month\'s contribution and any one-off amount are added. Returns, ' +
    'for every scenario, the balance at the end of each December and at endMonth, with the total contributed and the ' +
    'growth earned, plus the assumptions it used so they can be stated in the reply. Use it for "what will I have by", ' +
    'net worth or savings projections, and goal timelines, instead of estimating. Takes the figures as given: get the ' +
    'starting amount and the contribution from the data tools first, and ask the user when an assumption is theirs to make.',
  inputSchema: {
    type: 'object',
    properties: {
      start: { type: 'number', description: 'Balance at the start, e.g. today\'s net worth or savings balance' },
      firstMonth: { type: 'string', description: 'YYYY-MM of the first month that grows and gets a contribution. Default: next calendar month.' },
      endMonth: { type: 'string', description: 'YYYY-MM of the last month, inclusive' },
      contributions: {
        type: 'array',
        description: 'Monthly amounts, each applying from its month until the next one starts. Months before the first get nothing.',
        items: {
          type: 'object',
          properties: { from: { type: 'string', description: 'YYYY-MM' }, monthly: { type: 'number' } },
          required: ['from', 'monthly'],
          additionalProperties: false,
        },
      },
      stepUpPctYearly: { type: 'number', description: 'Raise the contribution by this percent every 12 months from firstMonth. Default 0.' },
      lumpSums: {
        type: 'array',
        description: 'One-off amounts: positive adds, negative takes out (e.g. -300000 for a wedding)',
        items: {
          type: 'object',
          properties: { month: { type: 'string', description: 'YYYY-MM' }, amount: { type: 'number' }, label: { type: 'string' } },
          required: ['month', 'amount'],
          additionalProperties: false,
        },
      },
      annualReturnPct: {
        type: 'array', items: { type: 'number' }, maxItems: 5,
        description: 'Scenarios as yearly percentages, e.g. [0, 8]. Default [0].',
      },
    },
    required: ['start', 'endMonth'],
    additionalProperties: false,
  },
  readOnly: true,
  async run(args) {
    const start = num(args, 'start')
    if (start === undefined) throw new Error('start is required')
    const nextMonth = format(addMonths(new Date(), 1), 'yyyy-MM')
    const firstMonth = str(args, 'firstMonth') ?? nextMonth
    const endMonth = str(args, 'endMonth')
    if (!MONTH_RE.test(firstMonth)) throw new Error('firstMonth must be YYYY-MM')
    if (!endMonth || !MONTH_RE.test(endMonth)) throw new Error('endMonth must be YYYY-MM')
    if (endMonth < firstMonth) throw new Error('endMonth is before firstMonth')

    const segments = (Array.isArray(args.contributions) ? args.contributions as Segment[] : [])
      .filter(s => s && MONTH_RE.test(s.from) && Number.isFinite(s.monthly))
      .sort((a, b) => a.from.localeCompare(b.from))
    const lumps = (Array.isArray(args.lumpSums) ? args.lumpSums as Lump[] : [])
      .filter(l => l && MONTH_RE.test(l.month) && Number.isFinite(l.amount))
    const stepUp = (num(args, 'stepUpPctYearly') ?? 0) / 100
    const rates = (Array.isArray(args.annualReturnPct) ? args.annualReturnPct : [0])
      .filter((r): r is number => typeof r === 'number' && Number.isFinite(r) && r > -100 && r < 100)
      .slice(0, 5)
    if (!rates.length) rates.push(0)

    const months: string[] = []
    for (let m = parseISO(`${firstMonth}-01`); format(m, 'yyyy-MM') <= endMonth; m = addMonths(m, 1)) {
      months.push(format(m, 'yyyy-MM'))
      if (months.length > 600) throw new Error('At most 50 years')
    }
    const contributionFor = (month: string, index: number) => {
      const seg = [...segments].reverse().find(s => s.from <= month)
      return seg ? seg.monthly * (1 + stepUp) ** Math.floor(index / 12) : 0
    }

    const scenarios = rates.map(rate => {
      const r = monthlyRate(rate / 100)
      let balance = start
      let contributed = 0
      let oneOffs = 0
      const snapshots: { month: string; balance: number; contributed: number; oneOffs: number; growth: number }[] = []
      months.forEach((month, index) => {
        balance = balance * (1 + r)
        const c = contributionFor(month, index)
        const lump = lumps.filter(l => l.month === month).reduce((s, l) => s + l.amount, 0)
        balance += c + lump
        contributed += c
        oneOffs += lump
        if (month.endsWith('-12') || month === endMonth) {
          snapshots.push({
            month, balance: round(balance), contributed: round(contributed), oneOffs: round(oneOffs),
            growth: round(balance - start - contributed - oneOffs),
          })
        }
      })
      return { annualReturnPct: rate, endBalance: round(balance), snapshots }
    })

    return {
      assumptions: {
        start: round(start), firstMonth, endMonth, months: months.length,
        contributions: segments, stepUpPctYearly: stepUp * 100, lumpSums: lumps,
        compounding: 'monthly, at the monthly equivalent of each annual rate; contributions added at the end of each month',
      },
      scenarios,
    }
  },
}

// ── Fuel ─────────────────────────────────────────────────────────────────────

const getFuelLog: ToolDef = {
  name: 'get_fuel_log',
  description:
    'Fuel fill-ups per vehicle with the mileage worked out exactly as the app does it: for each fill the date, amount ' +
    'paid, litres, price per litre, discount, odometer, days since the previous fill, and for a full tank that closes a ' +
    'full-to-full stretch the km covered and km per litre. Per vehicle: average km per litre and cost per km over the ' +
    'tracked stretches, the last odometer reading, totals, and how many fills are missing litres or an odometer reading ' +
    '(mileage needs both). Partial fills and fills marked as following a missed one restart the count, as in the app.',
  inputSchema: {
    type: 'object',
    properties: {
      vehicle: { type: 'string', description: 'Vehicle name, case-insensitive. Default: every vehicle.' },
      from: { type: 'string', description: 'Only fills on or after this date, YYYY-MM-DD (mileage still uses earlier fills)' },
    },
    additionalProperties: false,
  },
  readOnly: true,
  async run(args, ctx) {
    const d = await ctx.load(ctx.userId)
    const vehicles = d.settings?.vehicles ?? []
    const wanted = str(args, 'vehicle')?.toLowerCase()
    const from = str(args, 'from')
    const targets = vehicles.length
      ? vehicles.filter(v => !wanted || v.name.toLowerCase() === wanted)
      : [{ id: undefined as string | undefined, name: 'Vehicle' }]
    if (wanted && !targets.length) throw new Error(`No vehicle named "${str(args, 'vehicle')}". Vehicles: ${vehicles.map(v => v.name).join(', ') || 'none set up'}`)

    return targets.map(v => {
      const log = buildFuelLog(d.transactions, v.id, vehicles)
      const fills = log.fills.map((f, i) => {
        const prev = log.fills[i - 1]
        return {
          id: f.tx.id,
          date: f.tx.date,
          paid: round(f.paid),
          litres: f.litres || undefined,
          pricePerLitre: f.pricePerLitre || undefined,
          discount: f.saved ? round(f.saved) : undefined,
          odometerKm: f.tx.odometerKm,
          partialFill: f.tx.fuelPartial || undefined,
          daysSincePreviousFill: prev ? differenceInCalendarDays(parseISO(f.tx.date), parseISO(prev.tx.date)) : undefined,
          km: f.km ? round(f.km) : undefined,
          kmPerLitre: f.kmPerLitre ? round(f.kmPerLitre) : undefined,
          notes: f.tx.notes || undefined,
        }
      }).filter(f => !from || f.date >= from)
      const gaps = fills.map(f => f.daysSincePreviousFill).filter((n): n is number => n !== undefined)
      return {
        vehicle: v.name,
        fills,
        totals: {
          fills: fills.length,
          paid: round(fills.reduce((s, f) => s + f.paid, 0)),
          litres: round(fills.reduce((s, f) => s + (f.litres ?? 0), 0)),
          averageDaysBetweenFills: gaps.length ? round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : null,
        },
        mileage: {
          averageKmPerLitre: log.avgKmPerLitre ? round(log.avgKmPerLitre) : null,
          costPerKm: log.costPerKm ? round(log.costPerKm) : null,
          trackedKm: round(log.trackedKm),
          lastOdometer: log.lastOdometer,
          fillsMissingLitres: fills.filter(f => !f.litres).length,
          fillsMissingOdometer: fills.filter(f => !f.odometerKm).length,
        },
      }
    })
  },
}

export const ANALYSIS_TOOLS: ToolDef[] = [calculate, projectGrowth, getFuelLog]
