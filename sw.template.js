// Written by tools/release.py from sw.template.js. Keeps the whole game on the device so it works with no signal.
// Every file is listed with its fingerprint. A new version installs only when all files match, so a half-finished deploy can't mix versions,
// and files that didn't change are taken from the copy already here instead of being fetched again.
const PRE = 'clauding-at-the-earth-', CACHE = PRE + '/*VERSION*/', FILES = /*FILES*/
const scope = self.registration.scope, at = f => new URL(f, scope).href
const print = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('')
async function fetchOne(c, f) {
  const url = at(f), good = async r => { if (!r || !r.ok) return null; const body = await r.arrayBuffer(); return await print(body) === FILES[f] ? new Response(body, { headers: { 'Content-Type': r.headers.get('Content-Type') || '' } }) : null }
  for (const k of await caches.keys()) if (k.startsWith(PRE)) { const old = await good(await (await caches.open(k)).match(url)); if (old) return c.put(url, old) }
  const r = await good(await fetch(url, { cache: 'reload' })); if (!r) throw Error('Not the file this version needs: ' + f); return c.put(url, r)
}
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => Promise.all(Object.keys(FILES).map(f => fetchOne(c, f))))))
self.addEventListener('message', e => { if (e.data === 'take over') self.skipWaiting() })
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith(PRE) && k !== CACHE) await caches.delete(k); await self.clients.claim() })()))
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return; const u = new URL(e.request.url); u.search = u.hash = ''; if (!u.href.startsWith(scope)) return
  const f = u.href.slice(scope.length) || 'index.html'; if (!FILES[f]) return
  e.respondWith((async () => await (await caches.open(CACHE)).match(at(f)) || fetch(e.request))())
})
