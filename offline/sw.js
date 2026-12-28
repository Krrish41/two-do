/**
 * Service worker: serves the app itself from this device, so it opens at once and without a connection.
 * The data does not pass through here. offline/plugin.ts fills in the values in capital letters.
 */
const PREFIX = 'two-do-'
const CACHE = PREFIX + VERSION

/** Files with a hash in their name never change, so an update only loads the new ones. */
async function store(cache, file) {
  const known = file.includes('assets/') && (await caches.match(file, { ignoreVary: true }))
  const response = known || (await fetch(file, { cache: 'no-cache' }))
  if (!response.ok) throw new Error(`${file}: ${response.status}`)
  await cache.put(file, response)
}

/** Other apps on the same address keep their caches. */
async function deleteOldCaches() {
  const names = await caches.keys()
  await Promise.all(names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name)))
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      await Promise.all(FILES.map((file) => store(cache, file)))
      await self.skipWaiting()
    })()
  )
})

self.addEventListener('activate', (event) => event.waitUntil(deleteOldCaches()))

self.addEventListener('fetch', (event) => {
  const { request } = event
  const { scope } = self.registration
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return

  const file = request.url.slice(scope.length).split(/[?#]/)[0]
  if (request.mode === 'navigate') {
    if (file === '' || file === 'index.html') {
      event.respondWith(new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }))
    }
    return
  }
  if (FILES.includes(file)) {
    event.respondWith(
      caches
        .open(CACHE)
        .then((cache) => cache.match(request, { ignoreVary: true, ignoreSearch: true }))
        .then((response) => response ?? fetch(request))
    )
  }
})
