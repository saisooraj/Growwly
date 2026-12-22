// The in-app page sequence for this session (resets on a full reload or a fresh open).
// AppShell notes each page; Chat's ← back button uses it to decide between going back
// and going to Overview when Chat was opened directly.

let current: string | null = null
let previous: string | null = null

export function noteVisit(path: string) {
  if (path === current) return
  previous = current
  current = path
}

/** True when another page of the app was open before this one in this session. */
export function hasInAppPrevious(): boolean {
  return previous !== null
}
