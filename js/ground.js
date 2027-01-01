// The ground itself. Wrapped in a function so that the page can run it both here (walking, aiming) and, as text, in its background workers.
function GROUND() {
// Background worker: turns a world number into pieces of ground. Everything that decides the shape happens here, in plain JavaScript,
// with whole-number hashes and + - * / sqrt only, so the same number gives the same ground in every browser.
// The page also runs this file on its main thread, for walking and aiming (see GROUND below).
const I = Math.imul
const hash = (s, x, y, z) => { let h = I(s ^ I(x, 0x27d4eb2d), 0x85ebca6b); h = I(h ^ (h >>> 15) ^ I(y, 0x165667b1), 0xc2b2ae35); h = I(h ^ (h >>> 13) ^ I(z, 0x9e3779b1), 0x27d4eb2f); h ^= h >>> 16; h = I(h, 0x85ebca6b); return (h ^ (h >>> 13)) >>> 0 }
const unit = h => h / 4294967296, fade = t => t * t * t * (t * (t * 6 - 15) + 10), lerp = (a, b, t) => a + (b - a) * t
const clamp = (x, a, b) => x < a ? a : x > b ? b : x
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const grad = (h, x, y, z) => { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return (h & 1 ? -u : u) + (h & 2 ? -v : v) }
function noise(s, x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, u = fade(a), v = fade(b), w = fade(c)
  return lerp(lerp(lerp(grad(hash(s, i, j, k), a, b, c), grad(hash(s, i + 1, j, k), a - 1, b, c), u), lerp(grad(hash(s, i, j + 1, k), a, b - 1, c), grad(hash(s, i + 1, j + 1, k), a - 1, b - 1, c), u), v),
    lerp(lerp(grad(hash(s, i, j, k + 1), a, b, c - 1), grad(hash(s, i + 1, j, k + 1), a - 1, b, c - 1), u), lerp(grad(hash(s, i, j + 1, k + 1), a, b - 1, c - 1), grad(hash(s, i + 1, j + 1, k + 1), a - 1, b - 1, c - 1), u), v), w)
}
const fbm = (s, x, y, z, n) => { let r = 0, a = 1; for (let i = 0; i < n; i++) { r += a * noise(s + i, x, y, z); x = x * 2.03 + 7.1; y = y * 2.03 - 3.7; z = z * 2.03 + 5.3; a *= .5 } return r }
const line = (s, x) => { const i = Math.floor(x); return lerp(unit(hash(s, i, 0, 0)), unit(hash(s, i + 1, 0, 0)), smooth(.3, .7, x - i)) }

class Ground {
  constructor(number) {
    const s = this.s = hash(number | 0, 1, 2, 3) | 0, r = k => unit(hash(s, 900 + k, 0, 0))
    const t = this.tops = [99]; for (const thick of [99, 5.2 + 1.6 * r(1), 2.6 + r(2), .9 + .5 * r(3), 2.4 + r(4), 4 + 2 * r(5)]) t.push(t.length === 1 ? 19 : t[t.length - 1] - thick)
    this.tiltX = .1 * (r(6) - .5); this.tiltZ = .1 * (r(7) - .5); this.caveX = -13; this.near = new Map()
  }
  /** Everything about a spot on the map that doesn't depend on height. */
  at(x, z) {
    const s = this.s, big = noise(s + 10, x / 46, 0, z / 46), mid = fbm(s + 20, x / 17, 0, z / 17, 3)
    const edge = 7.5 * noise(s + 30, x / 27, 0, .5) + 2.6 * noise(s + 31, x / 9, 0, z / 30) + .9 * noise(s + 32, x / 3.1, 0, z / 12)
    const r = Math.sqrt(x * x + z * z), sea = smooth(170, 340, r), inland = smooth(40, 200, r), hills = inland * (9 + 22 * noise(s + 15, x / 140, 0, z / 140) + 4 * mid)
    const c = edge - z, top = lerp(16.2 + 2.1 * big + .55 * mid + .09 * noise(s + 40, x / 1.9, 0, z / 1.9) + hills, -7, sea)
    const q = c + 1.5 * mid, foot = -9 * smooth(38, 105, -c) - 8 * sea + 2.2 + 1.2 * big + .5 * mid + .1 * noise(s + 41, x / 1.7, 0, z / 1.7)
    return { x, z, c, top, talus: foot + (1 - sea) * 5.6 * (.35 + .65 * clamp(.5 + 1.1 * noise(s + 42, x / 13, 0, 0), 0, 1)) * smooth(-15, 1.5, q) * (1 + .35 * mid), warp: 1.5 * noise(s + 50, x / 38, 0, z / 38) + .35 * noise(s + 51, x / 9, 0, z / 9) + x * this.tiltX + z * this.tiltZ }
  }
  hard(b) { const s = this.s; return .62 * line(s + 60, b / .95) + .38 * line(s + 61, b / .37) }
  /** How far inside untouched ground: above 0 is ground, below 0 is air, roughly in metres. */
  natural(k, y) {
    const s = this.s, flat = k.top - y, low = k.talus - y
    if (flat < -3 && low < -3) return Math.max(flat, low)
    if (low > 4) return 4
    let cliff = k.c - .2 * (y - 6)
    if (cliff > 7 && flat > 7) return 4
    if (cliff > -4 && cliff < 9) {
      const up = smooth(0, 1.6, flat)
      cliff += (1.5 * (this.hard(y - k.warp) - .5) + .5 * noise(s + 70, k.x / 2.3, y / 3.4, k.z / 2.3) + .22 * noise(s + 71, k.x / .9, y / 1.1, k.z / .9)) * (.35 + .65 * up)
      cliff -= 2.2 * smooth(.12, .5, noise(s + 72, k.x / 6.1, y / 19, 0))
      const cx = (k.x - this.caveX) / 5.2, cy = (y - 7.6) / 1.9, cz = (k.c - 1.2) / 3.6, e = cx * cx + cy * cy + cz * cz; if (e < 2.5) cliff = Math.min(cliff, (Math.sqrt(e) - 1) * 1.9 + .25 * noise(s + 73, k.x, y, k.z))
    }
    const t = 1.1, h = clamp(.5 + .5 * (flat - cliff) / t, 0, 1), plateau = lerp(flat, cliff, h) - t * h * (1 - h)
    const u = .9, j = clamp(.5 + .5 * (plateau - low) / u, 0, 1)
    return clamp(lerp(low, plateau, j) + u * j * (1 - j), -4, 4)
  }
  // Digging is a list of scoops, kept in boxes of 2 m so a lookup only meets the few nearby.
  scoop(g) { const R = g.r + 1.7, f = v => Math.floor(v / 2); for (let i = f(g.x - R); i <= f(g.x + R); i++) for (let j = f(g.y - R); j <= f(g.y + R); j++) for (let k = f(g.z - R); k <= f(g.z + R); k++) { const key = (i + 512) * 1048576 + (j + 512) * 1024 + k + 512, a = this.near.get(key); a ? a.push(g) : this.near.set(key, [g]) } }
  dug(x, y, z) { const a = this.near.get((Math.floor(x / 2) + 512) * 1048576 + (Math.floor(y / 2) + 512) * 1024 + Math.floor(z / 2) + 512); let d = 9; if (a) for (const g of a) { const p = x - g.x, q = y - g.y, r = z - g.z, e = Math.sqrt(p * p + q * q + r * r) - g.r; if (e < d) d = e } return d }
  /** Ground as it is now, digging included. */
  solid(x, y, z) { return Math.min(this.natural(this.at(x, z), y), this.dug(x, y, z)) }
}
/** The pit that is already there when you arrive. */
function pit(G) {
  const s = G.s + 500, out = [], px = 4, U = (...a) => unit(hash(s, ...a)), deep = 6.2
  let z0 = 20; while (z0 > -40 && G.at(px, z0).c < 1.5) z0 -= .25
  const top = G.at(px, z0 - 4).top
  for (let a = 0; a < 13; a++) for (let b = 0; b < 14; b++) for (let c = 0; c < 13; c++) {
    const k = a * 400 + b * 20 + c, back = b * .68 + .3 * (U(k, 1, 0) - .5), x = (a - 6) * .68 + .3 * (U(k, 2, 0) - .5), floor = top - deep + 2.3 * smooth(5.2, 6.2, back + .5 * x / 4) + .25 * U(a, b, 9)
    if (Math.abs(x) > 4.2 - .6 * smooth(3, 9, back) - .5 * U(a, b, 7)) continue; const y = floor + .8 + c * .68; if (y > top + 1.5) continue
    out.push({ x: px + x, y: y + .2 * (U(k, 3, 0) - .5), z: z0 + 2.2 - back, r: .72 + .22 * U(k, 4, 0) })
  }
  return { digs: out, x: px, z: z0, top, floor: top - deep }
}
const N = 24, STEP = .5 * Math.cbrt(2), SIZE = N * STEP   // one piece is 24 steps wide; each level doubles the step

// The cells are truncated octahedrons; their centres are a body-centred cubic grid, which splits into 12 tetrahedra per step.
const M = N + 5, SY = 2, SX = 2 * M, SZ = 2 * M * M, CELLS = 2 * M * M * M
const TETS = (() => { const out = []; for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, c = (a + 2) % 3, P = (i, j, k, h) => { const p = [0, 0, 0, h]; p[a] = i; p[b] = j; p[c] = k; return p }, ring = [[0, 0], [1, 0], [1, 1], [0, 1]]; for (let e = 0; e < 4; e++) { const p = ring[e], q = ring[(e + 1) % 4]; out.push([P(0, 0, 0, 1), P(1, 0, 0, 1), P(1, p[0], p[1], 0), P(1, q[0], q[1], 0)]) } } return out })()
const OFF = TETS.map(t => t.map(([i, j, k, h]) => i * SX + j * SY + k * SZ + h))
// For each tetrahedron and each pattern of full corners: which edges the surface crosses, already wound to face outwards.
const CASES = TETS.map(t => { const p = t.map(([i, j, k, h]) => [i + h / 2, j + h / 2, k + h / 2]), e = [1, 2, 3].map(m => p[m].map((x, c) => x - p[0][c])), pos = e[0][0] * (e[1][1] * e[2][2] - e[1][2] * e[2][1]) - e[0][1] * (e[1][0] * e[2][2] - e[1][2] * e[2][0]) + e[0][2] * (e[1][0] * e[2][1] - e[1][1] * e[2][0]) > 0
  return Array.from({ length: 16 }, (_, c) => { const IN = [], OUT = []; for (let m = 0; m < 4; m++) (c >> m & 1 ? IN : OUT).push(m); if (!IN.length || !OUT.length) return []
    const ord = [...IN, ...OUT]; let inv = 0; for (let x = 0; x < 4; x++) for (let y = x + 1; y < 4; y++) if (ord[x] > ord[y]) inv++; const flip = (inv & 1) === (pos ? 1 : 0), put = (x, y, z) => flip ? [x, z, y] : [x, y, z]
    if (IN.length === 1) return put([IN[0], OUT[0]], [IN[0], OUT[1]], [IN[0], OUT[2]]); if (IN.length === 3) return put([IN[0], OUT[0]], [IN[1], OUT[0]], [IN[2], OUT[0]])
    const A = [IN[0], OUT[0]], B = [IN[0], OUT[1]], C = [IN[1], OUT[1]], D = [IN[1], OUT[0]]; return [...put(A, B, C), ...put(A, C, D)] }) })
const seen = new Map(), vf = new Float32Array(8 * 60000), vu = new Uint32Array(vf.buffer), tri = new Uint32Array(3 * 120000), hem = new Uint32Array(3 * 60000)
const oct = (x, y, z) => { const l = 1 / (Math.abs(x) + Math.abs(y) + Math.abs(z)); let u = x * l, v = y * l; if (z < 0) { const a = (1 - Math.abs(v)) * (u < 0 ? -1 : 1); v = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); u = a } return (Math.round(u * 32767) & 65535) | (Math.round(v * 32767) & 65535) << 16 }

class Piece {
  constructor(G, level, ci, cj, ck) { Object.assign(this, { G, level, ci, cj, ck }); this.u = .5 * 2 ** level; this.a = STEP * 2 ** level; this.fill = new Int8Array(CELLS); this.fresh = new Uint8Array(CELLS); this.cols = new Float32Array(2 * M * M * 3); this.scan() }
  // Whole-number places shared by all pieces of a level: why borders match exactly.
  X(i, h) { return (this.ci * N + i - 2 + h * .5) * this.a } Y(j, h) { return (this.cj * N + j - 2 + h * .5) * this.a } Z(k, h) { return (this.ck * N + k - 2 + h * .5) * this.a }
  scan() {
    const { G, u, fill, fresh, cols } = this, s = 127 / (1.6 * u), dig = G.near.size
    for (let k = 0; k < M; k++) for (let i = 0; i < M; i++) for (let h = 0; h < 2; h++) { const x = this.X(i, h), z = this.Z(k, h), c = G.at(x, z), o = 3 * (2 * (k * M + i) + h); cols[o] = c.warp; cols[o + 1] = c.top; cols[o + 2] = c.talus
      for (let j = 0; j < M; j++) { const y = this.Y(j, h), q = k * SZ + i * SX + j * SY + h; let d = G.natural(c, y); if (dig && d > -2 * u) { const e = G.dug(x, y, z); if (e < d) d = e; if (e < .4 * u) fresh[q] = 1 } fill[q] = clamp(Math.round(d * s), -127, 127) || (d > 0 ? 1 : -1) } }
  }
  dig(g) {
    const { fill, fresh, u, a } = this, R = g.r + 1.7 * u, r = (c, v) => [clamp(Math.floor((v - R) / a) - c * N + 1, 0, M), clamp(Math.ceil((v + R) / a) - c * N + 3, 0, M)], [i0, i1] = r(this.ci, g.x), [j0, j1] = r(this.cj, g.y), [k0, k1] = r(this.ck, g.z); let n = 0
    for (let k = k0; k < k1; k++) for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) for (let h = 0; h < 2; h++) { const x = this.X(i, h) - g.x, y = this.Y(j, h) - g.y, z = this.Z(k, h) - g.z, d = Math.sqrt(x * x + y * y + z * z) - g.r, q = k * SZ + i * SX + j * SY + h, v = clamp(Math.round(d / (1.6 * u) * 127), -127, 127) || 1; if (v < fill[q]) { fill[q] = v; n++ } if (d < .4 * u) fresh[q] = 1 }
    return n
  }
  /** The smooth surface. Every piece reaches one step past its border, tucked under (the last triangles, from `own` on; they are drawn only where levels meet). Both sides of a change of level need this: with only the coarse side doing it, sea showed through where the fine side stood higher. */
  surface() {
    const { fill, fresh, cols, a } = this, lo = 1, hi = N + 3; seen.clear(); let nv = 0, nt = 0, nh = 0
    const x0 = this.X(2, 0), y0 = this.Y(2, 0), z0 = this.Z(2, 0), w = N * a
    const place = q => { const h = q & 1, r = q >> 1, j = r % M, s = (r - j) / M, i = s % M, k = (s - i) / M; return [i, j, k, h] }
    const vertex = (p, q) => { if (p > q) { const t = p; p = q; q = t } const key = p * CELLS + q, old = seen.get(key); if (old !== undefined) return old
      const A = fill[p], B = fill[q], f = A / (A - B), g = 1 - f, [i, j, k, h] = place(p), [l, m, n, o] = place(q), ax = this.X(i, h), ay = this.Y(j, h), az = this.Z(k, h)
      let x = ax + (this.X(l, o) - ax) * f, y = ay + (this.Y(m, o) - ay) * f, z = az + (this.Z(n, o) - az) * f
      const d = s => -((fill[p + s] - fill[p - s]) * g + (fill[q + s] - fill[q - s]) * f); let nx = d(SX), ny = d(SY), nz = d(SZ); const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= len; ny /= len; nz /= len
      // a piece's own edge zigzags by half a step, so tucking under starts only past that: otherwise it pulls same-size neighbours apart
      { const out = Math.max(x0 - x, x - x0 - w, y0 - y, y - y0 - w, z0 - z, z - z0 - w, 0) - .501 * a, sink = clamp(.9 * out, 0, .5 * a); x -= nx * sink; y -= ny * sink; z -= nz * sink }
      const c = 3 * (2 * (k * M + i) + h), e = 3 * (2 * (n * M + l) + o), v = 8 * nv; vf[v] = x; vf[v + 1] = y; vf[v + 2] = z; vu[v + 3] = oct(nx, ny, nz); for (let t = 0; t < 3; t++) vf[v + 4 + t] = cols[c + t] * g + cols[e + t] * f; vf[v + 7] = fresh[p] * g + fresh[q] * f
      seen.set(key, nv); return nv++ }
    for (let k = lo; k < hi; k++) for (let i = lo; i < hi; i++) for (let j = lo; j < hi; j++) { const o = k * SZ + i * SX + j * SY, rim = i < 2 || j < 2 || k < 2 || i > N + 1 || j > N + 1 || k > N + 1
      // skip steps that are all ground or all air
      const f0 = fill[o] > 0, f1 = fill[o + 1] > 0; if (f0 === f1 && (fill[o + SY] > 0) === f0 && (fill[o + SX] > 0) === f0 && (fill[o + SZ] > 0) === f0 && (fill[o + SY + 1] > 0) === f0 && (fill[o + SX + 1] > 0) === f0 && (fill[o + SZ + 1] > 0) === f0 && (fill[o + SX + SY] > 0) === f0 && (fill[o + SX + SZ] > 0) === f0 && (fill[o + SY + SZ] > 0) === f0 && (fill[o + SX + SY + SZ] > 0) === f0) continue
      for (let t = 0; t < 12; t++) { const T = OFF[t], c = (fill[o + T[0]] > 0 ? 1 : 0) | (fill[o + T[1]] > 0 ? 2 : 0) | (fill[o + T[2]] > 0 ? 4 : 0) | (fill[o + T[3]] > 0 ? 8 : 0); if (!c || c === 15) continue; const E = CASES[t][c]
        for (let e = 0; e < E.length; e += 3) { const x = vertex(o + T[E[e][0]], o + T[E[e][1]]), y = vertex(o + T[E[e + 1][0]], o + T[E[e + 1][1]]), z = vertex(o + T[E[e + 2][0]], o + T[E[e + 2][1]]); if (x === y || y === z || x === z) continue; if (rim) { hem[nh++] = x; hem[nh++] = y; hem[nh++] = z } else { tri[nt++] = x; tri[nt++] = y; tri[nt++] = z } } } }
    const own = nt / 3; tri.set(hem.subarray(0, nh), nt); nt += nh
    return { verts: vf.slice(0, nv * 8).buffer, tris: tri.slice(0, nt).buffer, nv, nt: nt / 3, own }
  }
  /** One byte per step: how much ground is there. The graphics chip uses it to see which spots the sky can reach. */
  shade() { const o = new Uint8Array(N * N * N), f = this.fill; for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const q = (k + 2) * SZ + (i + 2) * SX + (j + 2) * SY; o[(k * N + j) * N + i] = clamp(128 + (f[q] + f[q + 1]) * .8, 0, 255) } return o.buffer }
  /** Loose stones on the slope under the cliff, on a fixed grid so every level has the same ones. */
  stones() { if (this.level > 1) return new Float32Array(0).buffer; const { G } = this, o = [], x0 = this.X(2, 0), y0 = this.Y(2, 0), z0 = this.Z(2, 0), w = N * this.a, g = .62
    for (let k = Math.floor(z0 / g); k * g < z0 + w; k++) for (let i = Math.floor(x0 / g); i * g < x0 + w; i++) { const h = hash(G.s + 600, i, k, 0), x = (i + (h & 255) / 255) * g, z = (k + (h >>> 8 & 255) / 255) * g; if (x < x0 || x >= x0 + w || z < z0 || z >= z0 + w) continue; const near = k * g < 14 && k * g > -22; if (!near) continue
      const c = G.at(x, z); if (c.c < -14 || c.c > 2.5 || c.talus < y0 || c.talus >= y0 + w) continue; const p = unit(hash(G.s + 601, i, k, 1)); if (p > .12 + .6 * smooth(-9, 1, c.c) * clamp(.6 + noise(G.s + 9, x / 3, 0, z / 3), 0, 1)) continue
      if (G.natural(c, c.talus + .25) > 0 || G.dug(x, c.talus, z) < .2) continue; const q = unit(hash(G.s + 602, i, k, 2)), q2 = q * q, q4 = q2 * q2; o.push(x, c.talus, z, .035 + .09 * q2 + .32 * q4 * q4 * q2, unit(hash(G.s + 603, i, k, 3)), [2, 2, 3, 3, 3, 4, 2][hash(G.s, i, k, 4) % 7], 0, 0) }
    return new Float32Array(o).buffer }
}
/** A fingerprint of untouched pieces, to check that this browser makes the same ground as the one it was written on. */
function fingerprint(G) { let h = 2166136261; for (const c of [[0, 0, 0, 0], [0, 0, 1, -1], [0, -1, 0, 0], [1, -1, 0, -1], [2, 0, 0, 0], [3, 0, 0, 0]]) { const p = new Piece(G, ...c), v = new Uint8Array(p.surface().verts); for (const x of new Uint8Array(p.fill.buffer)) h = I(h ^ x, 16777619); for (const x of v) h = I(h ^ x, 16777619) } return (h >>> 0).toString(16).padStart(8, '0') }

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  let G; const mine = new Map(), now = () => performance.now()
  const send = (id, p, t0, tag) => { const t1 = now(), s = p.surface(), m = { id, ...s, stones: p.stones(), shade: p.level ? null : p.shade(), fillMs: t1 - t0, meshMs: now() - t1, ...tag }; postMessage(m, [m.verts, m.tris, m.stones, ...(m.shade ? [m.shade] : [])]) }
  onmessage = ({ data: d }) => {
    if (d.start !== undefined) { G = new Ground(d.start); for (const g of pit(G).digs) G.scoop(g); if (d.check) postMessage({ check: fingerprint(G) }); for (const g of d.digs ?? []) G.scoop(g) }
    else if (d.make) { const t = now(), p = new Piece(G, ...d.make); mine.set(d.id, p); send(d.id, p, t, {}) }
    else if (d.drop) for (const id of d.drop) mine.delete(id)
    else if (d.dig) { G.scoop(d.dig); for (const id of d.ids) { const t = now(), p = mine.get(id); let n = 0; if (p) { n = p.dig(d.dig); send(id, p, t, { batch: d.batch, cells: n }) } else postMessage({ id, batch: d.batch, gone: 1 }) } }
  }
}
return { Ground, pit, Piece, noise, hash, smooth, clamp, SIZE, N, fingerprint } }
