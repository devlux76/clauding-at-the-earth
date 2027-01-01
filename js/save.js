// Keeps the game on this device. The ground comes from the world number, so only what the player changed is stored:
// a plain list of scoops in the order they were dug, in parts of 250 so that each dig writes only a few kilobytes.
const SAVE = (() => {
  const PRE = 'clauding-at-the-earth:', PART = 250, get = k => { try { return localStorage.getItem(PRE + k) } catch { return null } }, put = (k, v) => { try { localStorage.setItem(PRE + k, v); return true } catch { return false } }
  const mm = v => Math.round(v * 1000), parse = t => { try { return JSON.parse(t) } catch { return null } }
  let world = 0, part = [], n = 0, count = 0
  return {
    get count() { return count },
    /** What was dug in this world, and where the player stood. Anything unreadable is skipped, never a reason not to start. */
    load(number) {
      world = number; const digs = []; n = 0; part = []
      for (let t; (t = get(world + ':dug:' + n)) !== null; n++) { const a = parse(t); part = Array.isArray(a) ? a : []; for (let i = 0; i + 3 < part.length; i += 4) { const [x, y, z, r] = part.slice(i, i + 4).map(v => v / 1000); if ([x, y, z, r].every(Number.isFinite) && r > 0 && r < 5) digs.push({ x, y, z, r }) } }
      if (n) n--; count = digs.length
      const p = parse(get(world + ':place')), ok = p && ['x', 'y', 'z', 'yaw', 'pitch'].every(k => Number.isFinite(p.me?.[k]))
      return { digs, me: ok ? { x: p.me.x, y: p.me.y, z: p.me.z, yaw: p.me.yaw, pitch: p.me.pitch } : null, detail: p?.detail }
    },
    /** Add one scoop. False when the browser refuses to store it. */
    dig(g) { if (part.length >= PART * 4) { n++; part = [] } part.push(mm(g.x), mm(g.y), mm(g.z), mm(g.r)); count++; return put(world + ':dug:' + n, JSON.stringify(part)) },
    place(me, detail) { return put(world + ':place', JSON.stringify({ me, detail })) },
    clear() { try { for (let i = n + 1; i >= 0; i--) localStorage.removeItem(PRE + world + ':dug:' + i); localStorage.removeItem(PRE + world + ':place') } catch { } part = []; n = count = 0 },
    /** True at most once a minute, so that a page that starts itself again can't do so for ever. */
    once(what) { const t = Date.now(), last = Number(get('once:' + what)) || 0; return t - last > 60000 && put('once:' + what, String(t)) },
  }
})()
