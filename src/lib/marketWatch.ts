import type { MarketWatchList, WatchItem } from '@/types'

// The Market page's lists of stocks and funds: items watched without owning them (`extra`) and
// holdings taken off a card (`hidden`). Synced on UserSettings.marketWatch. Pure list logic here;
// the hook is components/market/useWatchlist, the write is saveMarketWatch in lib/firestore.

export type WatchKind = 'stocks' | 'mf'
export interface WatchLists { extra: WatchItem[]; hidden: string[] }

/** One write: items to add to and take off each list, so two devices never replace each other's list */
export interface WatchChange {
  addExtra?: WatchItem[]
  removeExtra?: WatchItem[]
  addHidden?: string[]
  removeHidden?: string[]
}

export const toLists = (l?: MarketWatchList | null): WatchLists => ({ extra: l?.extra ?? [], hidden: l?.hidden ?? [] })

/** Both lists together, each item once; `a`'s name wins */
export function mergeLists(a: WatchLists, b: WatchLists): WatchLists {
  const extra = new Map<string, WatchItem>()
  for (const i of [...a.extra, ...b.extra]) if (i.key && !extra.has(i.key)) extra.set(i.key, { key: i.key, name: i.name })
  return { extra: Array.from(extra.values()), hidden: Array.from(new Set([...a.hidden, ...b.hidden])) }
}

/** What this device has that the account doesn't yet */
export function missingFrom(account: WatchLists, device: WatchLists): WatchChange {
  const keys = new Set(account.extra.map(i => i.key))
  return {
    addExtra: mergeLists(device, { extra: [], hidden: [] }).extra.filter(i => !keys.has(i.key)),
    addHidden: Array.from(new Set(device.hidden)).filter(k => !account.hidden.includes(k)),
  }
}

export const isEmptyChange = (c: WatchChange) =>
  !c.addExtra?.length && !c.removeExtra?.length && !c.addHidden?.length && !c.removeHidden?.length

export function applyChange(l: WatchLists, c: WatchChange): WatchLists {
  const gone = new Set(c.removeExtra?.map(i => i.key))
  const unhide = new Set(c.removeHidden)
  return mergeLists(
    { extra: l.extra.filter(i => !gone.has(i.key)), hidden: l.hidden.filter(k => !unhide.has(k)) },
    { extra: c.addExtra ?? [], hidden: c.addHidden ?? [] },
  )
}
