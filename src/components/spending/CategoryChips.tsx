'use client'

import { CategoryIcon, getCategoryDisplayName } from '@/lib/categoryIcons'
import { CATEGORY_COLORS } from '@/lib/utils'

/** Spending Breakdown's category filter: a scrolling chip row in the pinned header.
 *  "All" shows every category; tapping a category narrows to it; more taps add or remove. */
export default function CategoryChips({ categories, selected, onPick, onAll }: {
  categories: string[]
  selected: Set<string> | 'all'
  onPick: (category: string) => void
  onAll: () => void
}) {
  const all = selected === 'all'
  const chip = (on: boolean): React.CSSProperties => ({
    flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 6, height: 34, padding: '0 12px', borderRadius: 999,
    border: `1px solid ${on ? 'var(--brand)' : 'var(--border)'}`, background: on ? 'var(--brand-soft)' : 'var(--surface)',
    color: on ? 'var(--brand-ink)' : 'var(--text-2)', fontSize: 13, fontWeight: on ? 700 : 600, cursor: 'pointer',
    fontFamily: 'inherit', whiteSpace: 'nowrap', WebkitTapHighlightColor: 'transparent',
  })
  return (
    <div role="group" aria-label="Filter by category" className="txn-noscroll"
      style={{ display: 'flex', gap: 6, overflowX: 'auto', margin: '0 -16px', padding: '2px 16px' }}>
      <button type="button" onClick={onAll} aria-pressed={all} style={chip(all)}>All</button>
      {categories.map(cat => {
        const on = !all && selected.has(cat)
        const color = CATEGORY_COLORS[cat] ?? '#94a3b8'
        return (
          <button key={cat} type="button" onClick={() => onPick(cat)} aria-pressed={on} style={chip(on)}>
            <CategoryIcon category={cat} size={14} color={on ? 'var(--brand-ink)' : color} />
            {getCategoryDisplayName(cat)}
          </button>
        )
      })}
    </div>
  )
}
