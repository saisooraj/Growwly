// What this browser's on-device copy of the data (the Firestore cache, see lib/firebase) holds:
// whose it is, and which collections have been loaded in full at least once.
//
// It answers two questions Firestore can't:
// - whose data is stored here, so it is deleted when they sign out (in any tab, or on the next visit)
// - whether "nothing" from the cache means the collection is empty, or that it was never loaded

const KEY = 'gw-device-cache'

type Known = 'some' | 'empty'
interface DeviceCache { uid: string; loaded: Record<string, Known> }

export function readDeviceCache(): DeviceCache | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null') as DeviceCache | null
    return c && typeof c.uid === 'string' && c.loaded ? c : null
  } catch {
    return null
  }
}

function write(c: DeviceCache) {
  try { localStorage.setItem(KEY, JSON.stringify(c)) } catch { /* storage blocked: Firestore keeps no cache then either */ }
}

/** From here on, anything cached belongs to this user. */
export function claimDeviceCache(uid: string) {
  if (readDeviceCache()?.uid !== uid) write({ uid, loaded: {} })
}

export function forgetDeviceCache() {
  try { localStorage.removeItem(KEY) } catch { /* nothing stored */ }
}

/** Records that the collection is fully on this device, and whether it has anything in it. */
export function noteLoaded(uid: string, name: string, empty: boolean) {
  const c = readDeviceCache()
  if (!c || c.uid !== uid) return
  const now: Known = empty ? 'empty' : 'some'
  if (c.loaded[name] !== now) write({ uid, loaded: { ...c.loaded, [name]: now } })
}

/**
 * Whether a result that came from the device alone can be shown as the user's data. Not if the
 * collection was never loaded in full here, or if it is suddenly empty when it had data before.
 */
export function canTrustCached(uid: string, name: string, empty: boolean): boolean {
  const c = readDeviceCache()
  if (!c || c.uid !== uid) return false
  const known = c.loaded[name]
  return known === 'some' ? !empty : known === 'empty'
}
