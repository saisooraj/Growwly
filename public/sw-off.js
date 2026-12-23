// `next dev` serves this in place of sw.js (see rewrites in next.config.js); production never does.
// A service worker left on localhost by an earlier production test keeps answering with the
// JavaScript it saved then, and dev files keep the same names, so old and new code get mixed and
// the page crashes. The browser picks this up as an update: it clears those copies, removes the
// worker and reloads the open tabs.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim()
    await Promise.all((await caches.keys()).map(name => caches.delete(name)))
    await self.registration.unregister()
    const tabs = await self.clients.matchAll({ type: 'window' })
    await Promise.all(tabs.map(tab => tab.navigate(tab.url).catch(() => {})))
  })())
})
