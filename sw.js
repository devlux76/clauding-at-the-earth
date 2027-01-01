// Written by tools/release.py from sw.template.js. Keeps the whole game on the device so it works with no signal.
// Every file is listed with its fingerprint. A new version installs only when all files match, so a half-finished deploy can't mix versions,
// and files that didn't change are taken from the copy already here instead of being fetched again.
const PRE = 'clauding-at-the-earth-', CACHE = PRE + '2', FILES = {
 "icon-180.png": "127bbbdcdee326dd",
 "icon-192.png": "3ee75f2593605eee",
 "icon-512.png": "c00b6005cd894754",
 "icon-maskable.png": "c00b6005cd894754",
 "icon.svg": "7d5a58bef0bbbba5",
 "index.html": "e97517a84173ebee",
 "js/ground.js": "f146667df1443898",
 "js/main.js": "55ad8ae1f8d90844",
 "js/save.js": "af1ddf6ebd3b71d1",
 "js/shaders.js": "285cc80a60a245fb",
 "js/update.js": "63822aef9dc0f938",
 "js/version.js": "eb9fea4a95723ecb",
 "manifest.webmanifest": "e470ad0558cfb686",
 "textures/basalt-c.jpg": "232f27a4ccbe0663",
 "textures/basalt-n.jpg": "95ee98c7d09cdaf1",
 "textures/dirt-c.jpg": "b1b292f48300b77b",
 "textures/dirt-n.jpg": "791ad410429ca023",
 "textures/granite-c.jpg": "2af7049cdd155ea1",
 "textures/granite-n.jpg": "5fb4563202bf2b21",
 "textures/grass-c.jpg": "b196b31b1bd7ec0c",
 "textures/grass-n.jpg": "94a1c507f09db536",
 "textures/limestone-c.jpg": "5a5241220c316968",
 "textures/limestone-n.jpg": "b93390995147a153",
 "textures/marble-c.jpg": "00ef26fe983c0b11",
 "textures/marble-n.jpg": "2622d64b035e1c9f",
 "textures/sandstone-c.jpg": "e994484186eaa803",
 "textures/sandstone-n.jpg": "0c4b7b187df0a134",
 "textures/slate-c.jpg": "8116d412f0cf614f",
 "textures/slate-n.jpg": "fdd732efef13cf50"
}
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
