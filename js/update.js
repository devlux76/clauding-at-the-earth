// Keeps a copy on the device, and moves to a new version by itself. A new version is fetched in the background and waits. It takes over only
// when nobody is in the middle of something: before the first touch, or when the player leaves the game or comes back to it. Digging and
// place are saved all along, so the game goes on where it was.
(() => {
  const sw = navigator.serviceWorker; if (!sw || new URLSearchParams(location.search).has('test')) return
  let had = !!sw.controller, waiting = null, due = false, touched = false, checked = Date.now(), going = false
  const free = () => !touched || document.hidden, again = () => { if (!going) { going = true; location.reload() } }
  const step = () => { if (due) again(); else if (waiting) waiting.postMessage('take over') }
  for (const k of ['pointerdown', 'keydown']) addEventListener(k, () => { touched = true }, { capture: true })
  sw.addEventListener('controllerchange', () => { if (!had) { had = true; return } due = true; waiting = null; if (free()) again() })
  const ready = w => { waiting = w; if (free()) step() }
  sw.register('sw.js').then(reg => {
    if (reg.waiting && sw.controller) ready(reg.waiting)
    const watch = w => w?.addEventListener('statechange', () => { if (w.state === 'installed' && sw.controller) ready(w) })
    watch(reg.installing); reg.addEventListener('updatefound', () => watch(reg.installing))
    const check = () => { if (Date.now() - checked > 600000) { checked = Date.now(); reg.update().catch(() => {}) } }
    document.addEventListener('visibilitychange', () => { step(); if (!document.hidden) check() }); setInterval(check, 660000)
  }).catch(() => {})
  // Android and desktop Chrome offer a real install button. Elsewhere the menu says how.
  let offer = null; const $ = id => document.getElementById(id), own = matchMedia('(display-mode: standalone)').matches || navigator.standalone
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; $('install').hidden = false; $('how').hidden = true })
  addEventListener('appinstalled', () => { $('install').hidden = $('how').hidden = true })
  $('install').onclick = async () => { const o = offer; offer = null; $('install').hidden = true; await o?.prompt() }
  if (own) navigator.storage?.persist?.().catch(() => {}); else if (/iPhone|iPad|Macintosh.*Mobile/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) $('how').hidden = false
})()
