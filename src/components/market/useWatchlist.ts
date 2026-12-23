'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { useAuth } from '@/context/AuthContext'
import { useAppStore } from '@/store/appStore'
import { saveMarketWatch } from '@/lib/firestore'
import { applyChange, mergeLists, missingFrom, isEmptyChange, toLists, type WatchChange, type WatchKind, type WatchLists } from '@/lib/marketWatch'
import type { WatchItem } from '@/types'

export type { WatchItem }
export interface ListedItem extends WatchItem { holding: boolean }

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch { return fallback }
}

function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch {}
}

// Mutual fund entries saved before this hook carry `code` instead of `key`
const toItem = (x: { key?: string; code?: number | string; name?: string }): WatchItem =>
  ({ key: String(x.key ?? x.code ?? ''), name: x.name ?? '' })

const NOTHING: WatchLists = { extra: [], hidden: [] }

/**
 * The list a market card shows: the user's holdings of that kind, plus items added on the card,
 * minus holdings removed from it. Added and removed items are saved on the account
 * (UserSettings.marketWatch), so every device shows the same list, with a copy in this browser.
 * A device's own list from before syncing is added to the account's once, then the account leads.
 * `holdings` must be memoized. `legacy` (module-level, so stable) seeds the added list the first
 * time, from a watchlist saved before holdings joined it.
 */
export function useWatchlist(name: WatchKind, holdings: WatchItem[], legacy?: () => WatchItem[]) {
  const { user } = useAuth()
  const uid = user?.uid ?? null
  const ready = useAppStore(s => s.initialized)
  const saved = useAppStore(s => s.settings?.marketWatch?.[name])
  const account = useMemo(() => toLists(saved), [saved])

  // This browser's copy, and whether its list has been added to the account's
  const [local, setLocal] = useState<{ uid: string; lists: WatchLists; synced: boolean } | null>(null)
  const mine = local && local.uid === uid ? local : null

  useEffect(() => {
    if (!uid) { setLocal(null); return }
    let extra = read<WatchItem[] | null>(`sw_${name}_extra:${uid}`, null)?.map(toItem) ?? null
    if (!extra) {
      extra = legacy?.() ?? []
      write(`sw_${name}_extra:${uid}`, extra)
    }
    const hidden = read<(string | number)[]>(`sw_${name}_hidden:${uid}`, []).map(String)
    setLocal({ uid, lists: { extra, hidden }, synced: read(`sw_${name}_synced:${uid}`, false) })
  }, [uid, name, legacy])

  const keepLocal = useCallback((id: string, lists: WatchLists) => {
    write(`sw_${name}_extra:${id}`, lists.extra)
    write(`sw_${name}_hidden:${id}`, lists.hidden)
    setLocal(l => l && l.uid === id ? { ...l, lists } : l)
  }, [name])

  // Once per device: add this browser's list to the account's. Marked done only after the server
  // has it, so a failed or offline try runs again next time (adding twice changes nothing).
  const merging = useRef<string | null>(null)
  useEffect(() => {
    if (!ready || !mine || mine.synced || merging.current === mine.uid) return
    const id = mine.uid
    merging.current = id
    saveMarketWatch(id, name, missingFrom(account, mine.lists))
      .then(() => {
        write(`sw_${name}_synced:${id}`, true)
        setLocal(l => l && l.uid === id ? { ...l, synced: true } : l)
      })
      .catch(() => { /* this browser's list still shows; tried again on the next visit */ })
  }, [ready, mine, account, name])

  // From then on the account leads, and this browser keeps a copy
  const following = ready && !!mine?.synced
  useEffect(() => {
    if (following && uid && saved) keepLocal(uid, toLists(saved))
  }, [following, uid, saved, keepLocal])

  const lists = useMemo<WatchLists>(() => {
    if (!mine) return NOTHING
    if (following) return mergeLists(account, NOTHING)
    return ready ? mergeLists(account, mine.lists) : mine.lists
  }, [mine, following, ready, account])
  const { extra, hidden } = lists

  const holdingKeys = useMemo(() => new Set(holdings.map(h => h.key)), [holdings])

  const items = useMemo<ListedItem[]>(() => [
    ...holdings.map(h => ({ ...h, holding: true })),
    ...extra.filter(e => !holdingKeys.has(e.key)).map(e => ({ ...e, holding: false })),
  ].filter(i => !hidden.includes(i.key)), [holdings, holdingKeys, extra, hidden])

  const hiddenHoldings = useMemo(() => holdings.filter(h => hidden.includes(h.key)), [holdings, hidden])

  function change(c: WatchChange) {
    if (!uid || isEmptyChange(c)) return
    keepLocal(uid, applyChange(lists, c))
    // The saved settings update on screen at once, before the server answers (offline too)
    saveMarketWatch(uid, name, c).catch(() => toast.error('Couldn’t save your watchlist'))
  }

  function add(item: WatchItem) {
    const listed = holdingKeys.has(item.key) || extra.some(e => e.key === item.key)
    change({
      addExtra: listed ? [] : [{ key: item.key, name: item.name }],
      removeHidden: hidden.includes(item.key) ? [item.key] : [],
    })
  }

  function remove(key: string) {
    // A holding can't leave the list, only be hidden from this card
    if (holdingKeys.has(key)) change({ addHidden: [key] })
    // Every saved copy goes: two devices may have saved the item under different names
    else change({ removeExtra: [...account.extra, ...extra].filter(e => e.key === key).map(e => ({ key: e.key, name: e.name })) })
  }

  return {
    items,
    hiddenHoldings,
    add,
    remove,
    restoreHidden: () => change({ removeHidden: hidden }),
    isListed: (key: string) => items.some(i => i.key === key),
  }
}
