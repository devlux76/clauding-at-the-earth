// Everything the graphics chip runs. Four jobs: choose triangles (cull), light reaching into holes (sky), drawing, and making textures at start.
const SIZES = [1.6, 1.9, 3.1, 2.6, 2.4, 2.4, 2.2, 1.9], DEEP = [.02, .05, .13, .09, .05, .1, .12, .07]
const CAP = 400000, GCAP = 200000, BATCH = 16
const COMMON = (tops, seed) => /* wgsl */`
struct U { vp: mat4x4f, eye: vec4f, sun: vec4f, sh: array<mat4x4f, 2>, px: vec4f, look: vec4f, planes: array<vec4f, 4>, shc: array<vec4f, 2>, occ: vec4f }
struct V { p: vec3f, n: u32, warp: f32, top: f32, talus: f32, fresh: f32 }
const CAP = ${CAP}u; const TAU = 6.2831853;
const SIZES = array<f32, 8>(${SIZES}); const DEEP = array<f32, 8>(${DEEP}); const TOPS = array<f32, 8>(${tops.slice(0, 7).map(v => v.toFixed(4))}, -999.);
fn unoct(u: u32) -> vec3f { let e = unpack2x16snorm(u); var v = vec3f(e, 1. - abs(e.x) - abs(e.y)); if (v.z < 0.) { v = vec3f((1. - abs(v.yx)) * select(vec2f(-1.), vec2f(1.), v.xy >= vec2f(0.)), v.z); } return normalize(v); }
fn h1(x: u32) -> u32 { var h = x * 0x85ebca6bu; h = (h ^ (h >> 15u)) * 0xc2b2ae35u; h = (h ^ (h >> 13u)) * 0x27d4eb2fu; return h ^ (h >> 16u); }
fn r1(x: u32) -> f32 { return f32(h1(x) >> 8u) / 16777216.; }
fn line1(s: u32, x: f32) -> f32 { let i = floor(x); return mix(r1(s + bitcast<u32>(i32(i))), r1(s + bitcast<u32>(i32(i) + 1)), smoothstep(.3, .7, x - i)); }
fn beds(b: f32) -> f32 { return .62 * line1(${seed}u, b / .35) + .38 * line1(${seed + 999}u, b / .137) - .5; }
fn rockAt(b: f32) -> u32 { var i = 2u; loop { if (i >= 7u || b >= TOPS[i]) { break; } i++; } return i; }
`
const CULL = c => c + /* wgsl */`
struct Draw { count: u32, n: atomic<u32>, first: u32, base: i32, inst: u32 }
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> verts: array<V>; @group(0) @binding(2) var<storage, read> tris: array<vec4u>; @group(0) @binding(3) var<storage, read> pieces: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> lists: array<u32>; @group(0) @binding(5) var<storage, read_write> draws: array<Draw>;
fn push(b: u32, v: u32) { let i = atomicAdd(&draws[b].n, 1u); if (i < CAP) { lists[b * CAP + i] = v; } else { atomicSub(&draws[b].n, 1u); } }
fn level(a: vec3f, b: vec3f) -> u32 { let d = max(distance((a + b) * .5, u.eye.xyz), .35); let f = distance(a, b) * u.px.x / d / u.px.y; return u32(clamp(round(log2(max(f, 1.)) + .2), 0., u.px.z)); }
@compute @workgroup_size(64) fn cull(@builtin(global_invocation_id) g: vec3u) {
  let t = tris[g.x + g.y * 65535u * 64u]; let on = pieces[t.w & 0xffffu]; if (on.x < .5 || (t.w > 0xffffu && on.y < .5)) { return; }   // the high bits mark the tucked-under rim
  let A = verts[t.x]; let B = verts[t.y]; let C = verts[t.z]; let m = (A.p + B.p + C.p) / 3.; let r = max(distance(m, A.p), max(distance(m, B.p), distance(m, C.p)));
  for (var i = 0u; i < 2u; i++) { let q = u.shc[i]; let c = (u.sh[i] * vec4f(m, 1.)).xy; if (max(abs(c.x), abs(c.y)) < 1. + r * q.w) { push(6u + i, g.x + g.y * 65535u * 64u); } }
  for (var i = 0; i < 4; i++) { if (dot(u.planes[i], vec4f(m, 1.)) < -r - .35) { return; } }
  let nA = unoct(A.n); let nB = unoct(B.n); let nC = unoct(C.n); let e = u.eye.xyz; let d = distance(e, m);
  let back = min(dot(A.p - e, nA), min(dot(B.p - e, nB), dot(C.p - e, nC))); if (back > .4 * d + .3) { return; }
  let L = max(level(A.p, B.p), max(level(B.p, C.p), level(C.p, A.p))); push(L, g.x + g.y * 65535u * 64u);
  // grass: a handful of blades at a time, more of them close by
  let n = (nA + nB + nC) / 3.; let low = m.y - max(0., 0.); let turf = min(A.top - A.p.y, abs(A.talus - A.p.y));
  if (u.look.x > 0. && d < 30. && n.y > .7 && turf < .4 && A.fresh + B.fresh + C.fresh < .3) { let area = length(cross(B.p - A.p, C.p - A.p)) * .5; let many = clamp(4600. / (1. + .34 * d * d), 30., 2200.) * u.look.x * area * smoothstep(30., 24., d) / ${BATCH}.;
    let s = bitcast<vec3u>(vec3i(floor(m * 977.))); let h = h1(s.x ^ (s.y * 7919u) ^ (s.z * 104729u)); let k = min(u32(many + f32(h & 1023u) / 1024.), 40u);
    for (var i = 0u; i < k; i++) { let j = atomicAdd(&draws[8].n, 1u); if (j < ${GCAP}u) { lists[8u * CAP + 2u * j] = g.x + g.y * 65535u * 64u; lists[8u * CAP + 2u * j + 1u] = h ^ (i * 0x9e3779b1u); } else { atomicSub(&draws[8].n, 1u); } } }
}`
// How much sky each stored corner can see. A share of the corners is redone every frame, so a fresh hole darkens within a few frames.
const SKY = c => c + /* wgsl */`
@group(0) @binding(0) var<uniform> u: U; @group(0) @binding(1) var<storage, read> verts: array<V>; @group(0) @binding(2) var<storage, read_write> sky: array<f32>; @group(0) @binding(3) var ground: texture_3d<f32>;
override OX = 168.; override OY = 96.;
fn solid(p: vec3f) -> bool { let q = floor(p / ${STEP_()}); if (max(abs(p.x - u.occ.x), abs(p.z - u.occ.z)) > u.occ.w || abs(p.y - u.occ.y) > 30.) { return false; } let d = vec3f(OX, OY, OX); let w = q - floor(q / d) * d; return textureLoad(ground, vec3i(w), 0).r > .5; }
@compute @workgroup_size(64) fn light(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x * 8u + u32(u.look.w); if (i >= arrayLength(&verts)) { return; } let v = verts[i]; let n = unoct(v.n); var s = 0.; var w = 0.;
  if (max(abs(v.p.x - u.occ.x), abs(v.p.z - u.occ.z)) > u.occ.w) { sky[i] = clamp(.84 + .18 * n.y, 0., 1.); return; }
  for (var k = 0; k < 20; k++) { let y = 1. - 1.25 * (f32(k) + .5) / 20.; let a = f32(k) * 2.399963; let r = sqrt(1. - y * y); let d = vec3f(r * cos(a), y, r * sin(a)); let c = dot(d, n); if (c <= .05) { continue; } w += c; var hit = 0.; var t = .6;
    for (var j = 0; j < 8; j++) { if (solid(v.p + n * .45 + d * t)) { hit = 1. - t / 11.; break; } t *= 1.42; } s += c * (1. - hit) * (.55 + .45 * d.y); }
  sky[i] = clamp(s / max(w, .01) / .8, 0., 1.);
}`
function STEP_() { return (.5 * Math.cbrt(2)).toFixed(8) }
const DRAWN = (c, tops) => c + /* wgsl */`
@group(0) @binding(0) var<uniform> u: U; @group(0) @binding(1) var smp: sampler; @group(0) @binding(2) var alb: texture_2d_array<f32>; @group(0) @binding(3) var nrm: texture_2d_array<f32>;
@group(0) @binding(4) var chunks: texture_3d<f32>; @group(0) @binding(5) var fog3: texture_3d<f32>; @group(0) @binding(6) var shade: texture_depth_2d_array; @group(0) @binding(7) var cmp: sampler_comparison;
@group(1) @binding(0) var<storage, read> verts: array<V>; @group(1) @binding(1) var<storage, read> tris: array<vec4u>; @group(1) @binding(2) var<storage, read> sky: array<f32>; @group(1) @binding(3) var<storage, read> lists: array<u32>;
override LV = 0u; override SH = 0u;
fn nz(p: vec3f) -> f32 { return textureSampleLevel(fog3, smp, p / 16., 0.).r * 2. - 1.; }   // soft noise, one bump per metre of p
fn patchy(p: vec3f) -> f32 { return nz(vec3f(p.x, 3.3, p.z) * .35) + .35 * nz(vec3f(p.x, 8.1, p.z) * 1.6); }
fn steps(a: vec3f, b: vec3f) -> f32 { let d = max(distance((a + b) * .5, u.eye.xyz), .35); let f = distance(a, b) * u.px.x / d / u.px.y; return exp2(clamp(round(log2(max(f, 1.)) + .2), 0., u.px.z)); }
struct O { @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) info: vec4f, @location(3) sky: f32, @location(4) stored: vec3f }

/* How far the drawn surface stands out from the stored one. This is the step that used to take most of a minute. */
fn lift(p: vec3f, n: vec3f, warp: f32, top: f32, talus: f32, fresh: f32, d: f32) -> f32 {
  let near = smoothstep(26., 9., d) * u.look.y; if (near <= 0.) { return 0.; }
  let b = p.y - warp; var r = rockAt(b); let over = top - p.y; let low = talus - p.y; let soil = max(smoothstep(.95, .7, over), smoothstep(-.35, .05, low) * smoothstep(0., .3, n.y)); if (soil > .5) { r = 1u; }
  let w = n * n; let s = SIZES[r]; let lod = clamp(log2(d * 9.), 0., 7.); let wall = 1. - smoothstep(.45, .8, abs(n.y));
  let h = w.x * textureSampleLevel(nrm, smp, vec2f(p.z, -b) / s, r, lod).b + w.y * textureSampleLevel(nrm, smp, p.xz / s, r, lod).b + w.z * textureSampleLevel(nrm, smp, vec2f(p.x, -b) / s, r, lod).b - .5;
  return near * (h * DEEP[r] * 1.4 + (1. - soil) * (1. - fresh) * .15 * beds(b) * wall + fresh * mix(1., .35, soil) * (textureSampleLevel(chunks, smp, p / 5.76, 0.).r - .5) * .5);
}
@vertex fn ground(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> O {
  var t = tris[lists[LV * CAP + ii]].xyz; let L = exp2(f32(LV));
  let i = floor((sqrt(8. * f32(vi) + 1.) - 1.) * .5 + .0001); let j = f32(vi) - i * (i + 1.) * .5; var w = vec3f(L - i, i - j, j) / L;
  // On a shared edge both neighbours use the edge's own step and the same two ends in the same order, so they land on exactly the same spot and no dot of sky shows between them.
  let edge = w.x == 0. || w.y == 0. || w.z == 0.;
  if (w.z != 0.) { if (w.x == 0.) { t = t.yzx; w = w.yzx; } else if (w.y == 0.) { t = t.zxy; w = w.zxy; } }
  if (edge) { let a = verts[t.x].p; let b = verts[t.y].p; if (b.x < a.x || (b.x == a.x && (b.y < a.y || (b.y == a.y && b.z < a.z)))) { t = t.yxz; w = w.yxz; } if (LV > 0u) { let f = steps(verts[t.x].p, verts[t.y].p); w.y = round(w.y * f) / f; w.x = 1. - w.y; } }
  let A = verts[t.x]; let B = verts[t.y]; let C = verts[t.z];
  let nA = unoct(A.n); let nB = unoct(B.n); let nC = unoct(C.n); let n = normalize(nA * w.x + nB * w.y + nC * w.z); var p = A.p * w.x + B.p * w.y + C.p * w.z;
  if (LV > 0u) { let q = (p - dot(p - A.p, nA) * nA) * w.x + (p - dot(p - B.p, nB) * nB) * w.y + (p - dot(p - C.p, nC) * nC) * w.z; p += (q - p) * .6; }
  let info = vec4f(A.warp, A.top, A.talus, A.fresh) * w.x + vec4f(B.warp, B.top, B.talus, B.fresh) * w.y + vec4f(C.warp, C.top, C.talus, C.fresh) * w.z;
  let stored = p; p += n * lift(p, n, info.x, info.y, info.z, info.w, distance(p, u.eye.xyz));
  return O(u.vp * vec4f(p, 1.), p, n, info, sky[t.x] * w.x + sky[t.y] * w.y + sky[t.z] * w.z, stored);
}
@vertex fn shadow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f { let t = tris[lists[(6u + SH) * CAP + ii]]; let v = verts[select(select(t.x, t.y, vi == 1u), t.z, vi == 2u)]; return u.sh[SH] * vec4f(v.p - unoct(v.n) * .03, 1.); }

fn lit(p: vec3f, n: vec3f, soft: f32) -> f32 {
  var c = 0u; let d = distance(p, u.shc[0].xyz); if (d > 1. / u.shc[0].w * .93) { c = 1u; if (distance(p, u.shc[1].xyz) > 1. / u.shc[1].w * .93) { return 1.; } }
  let bias = select(.06, .25, c == 1u); let q = u.sh[c] * vec4f(p + n * bias, 1.); let uv = q.xy * vec2f(.5, -.5) + .5; let px = soft / f32(textureDimensions(shade).x); var s = 0.;
  for (var i = -1; i < 2; i++) { for (var j = -1; j < 2; j++) { s += textureSampleCompareLevel(shade, cmp, uv + vec2f(f32(i), f32(j)) * px, c, q.z - .0004); } } return s / 9.;
}
fn skyAt(d: vec3f) -> vec3f { let y = max(d.y, 0.); let hz = vec3f(.66, .76, .86); let base = mix(hz, vec3f(.16, .33, .66), pow(y, .55)); let s = max(dot(d, u.sun.xyz), 0.); let sun = vec3f(1., .9, .74);
  let clear = mix(base + sun * (pow(s, 8.) * .35 + pow(s, 64.) * .6), hz * 1.05, exp(-14. * y) * .6) + sun * smoothstep(.9994, .9998, s) * 24.;
  let q = vec3f(d.xz / (y + .12) * 1.6, 0.); let m = (nz(q.xzy * 1.3) * .5 + nz(q.xzy * 2.7 + 5.) * .28 + nz(q.xzy * 5.9) * .16) * .62 + .5; let cover = smoothstep(.46, .86, m) * smoothstep(0., .25, d.y); return mix(clear, mix(hz * 1.1, sun * 1.4, pow(s, 4.)) * (m * .35 + .75), cover * .8); }
fn finish(c: vec3f, p: vec3f) -> vec4f { let d = distance(p, u.eye.xyz); let f = exp(-.0032 * .0032 * d * d); var x = mix(vec3f(.62, .71, .8), c, f); return tone(x); }
fn tone(c: vec3f) -> vec4f { let x = c * .62; let a = clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), vec3f(0.), vec3f(1.)); return vec4f(select(1.055 * pow(a, vec3f(1. / 2.4)) - .055, 12.92 * a, a < vec3f(.0031308)), 1.); }
fn light(c: vec3f, n: vec3f, p: vec3f, flat_: vec3f, open: f32) -> vec3f { let s = lit(p, flat_, 1.3) * max(dot(n, u.sun.xyz), 0.); let hemi = mix(vec3f(.296, .188, .102), vec3f(.708, .76, .84), n.y * .5 + .5); return c * (vec3f(1.337, 1.056, .705) * s + hemi * .605 * open) + c * c * vec3f(1., .88, .72) * (1. - open) * .5; }

struct S { c: vec4f, g: vec3f }
fn rock(p: vec3f, dx: vec3f, dy: vec3f, l: u32, s: f32, w: vec3f) -> S {   // p.y is height along the bedding
  var o: S; let k = 1. / s;
  if (w.x > .02) { let q = vec2f(p.z, -p.y) * k; let a = vec2f(dx.z, -dx.y) * k; let b = vec2f(dy.z, -dy.y) * k; let m = textureSampleGrad(nrm, smp, q, l, a, b); o.c += w.x * vec4f(textureSampleGrad(alb, smp, q, l, a, b).rgb, m.b); let t = m.xy * 2. - 1.; o.g += w.x * vec3f(0., -t.y, t.x); }
  if (w.y > .02) { let q = p.xz * k; let a = dx.xz * k; let b = dy.xz * k; let m = textureSampleGrad(nrm, smp, q, l, a, b); o.c += w.y * vec4f(textureSampleGrad(alb, smp, q, l, a, b).rgb, m.b); let t = m.xy * 2. - 1.; o.g += w.y * vec3f(t.x, 0., t.y); }
  if (w.z > .02) { let q = vec2f(p.x, -p.y) * k; let a = vec2f(dx.x, -dx.y) * k; let b = vec2f(dy.x, -dy.y) * k; let m = textureSampleGrad(nrm, smp, q, l, a, b); o.c += w.z * vec4f(textureSampleGrad(alb, smp, q, l, a, b).rgb, m.b); let t = m.xy * 2. - 1.; o.g += w.z * vec3f(t.x, -t.y, 0.); }
  return o;
}
fn weights(n: vec3f) -> vec3f { var w = pow(abs(n), vec3f(7.)); w /= w.x + w.y + w.z; w = max(w - .02, vec3f(0.)); return w / (w.x + w.y + w.z); }
@fragment fn groundColour(i: O) -> @location(0) vec4f {
  let p = i.p; let n0 = normalize(i.n); let d = distance(p, u.eye.xyz); let b = p.y - i.info.x; let q = vec3f(p.x, b, p.z); let dx = dpdx(q); let dy = dpdy(q); let fresh = clamp(i.info.w, 0., 1.); let old = 1. - fresh;
  let face = (textureSampleLevel(chunks, smp, i.stored / 5.76, 0.).gba - .5) * 2. * fresh * smoothstep(45., 20., d); let tilt = (face - n0 * dot(face, n0)) * (1. - .65 * smoothstep(.95, .7, i.info.y - p.y)); let calm = normalize(n0 - tilt);
  // where the drawn surface really turns away from that (a step between faces, a ledge), lay the texture on the real surface, or it smears
  let c0 = cross(dpdx(p), dpdy(p)); let real = c0 * sign(dot(c0, n0)) / max(length(c0), 1e-12); let turned = smoothstep(.93, .7, dot(real, calm)) * smoothstep(30., 15., d); let nb = normalize(mix(calm, real, turned)); let w = weights(nb);
  let over = i.info.y - p.y; let low = i.info.z - p.y; let d2 = nz(p * 3.3) * .2 + nz(p * 11.) * .07;
  let base = smoothstep(-.35, .05, low + d2) * smoothstep(0., .3, n0.y + d2); let thick = nz(p * .5) * .4 + .8; let soil = max(smoothstep(thick + .1, thick - .1, over + d2), base);
  let turf = smoothstep(.6, .8, n0.y + d2 * .7) * old * max(smoothstep(.5, .25, over), base) * smoothstep(-.5, -.15, patchy(p));
  var c = vec3f(0.); var g = vec3f(0.); var ha = .5;
  if (soil < .99) { let wob = nz(p * 1.7) * .14 + nz(p * 6.) * .045; let l = rockAt(b + wob); let s = SIZES[l]; let r = rock(q, dx, dy, l, s, w); let close = smoothstep(9., 2., d); let big = rock(q, dx, dy, l, s * 3.7, step(vec3f(max(w.x, max(w.y, w.z))), w)).c.a - .5;
    c = r.c.rgb; ha = r.c.a; g = r.g * .62; var fine = 0.; if (close > 0.) { let f = rock(q, dx, dy, l, s * .27, w); fine = f.c.a - .5; g += f.g * .42 * close; }
    let bed = nz(vec3f(b * 2.3, 3.1, f32(l) * 2.)) * .7 + nz(vec3f(b * 8.5, 1.7, f32(l) * 2.)) * .45; let streak = smoothstep(-.1, .6, nz(vec3f(p.x * 1.9, p.y * .13, p.z * 1.9))) * (1. - w.y);
    c *= (1. + bed * .34) * (1. + big * .5) * (1. + fine * close * .55); c = mix(c, c * vec3f(.5, .46, .45), streak * old * .62); c *= mix(vec3f(.86, .84, .82), vec3f(1.1, 1.08, 1.05), fresh) * (1. + (ha - .5) * .2); c = mix(c, vec3f(dot(c, vec3f(.3, .6, .1))), old * .14 + .17);
    let ledge = smoothstep(.62, .85, n0.y + d2) * old * .8; c = mix(c, vec3f(.11, .06, .035), ledge * .6);
    // slopes of the two shapes the vertex step pushes out, so light falls on them even where triangles are large
    let near = smoothstep(26., 9., d); if (near > 0.) { let wall = 1. - smoothstep(.45, .8, abs(n0.y)); g.y -= old * wall * near * .15 * (beds(b + .012) - beds(b - .012)) / .024 * .5;  } }
  if (soil > .01) { let r = rock(q, dx, dy, 1u, SIZES[1], w); c = mix(c, mix(r.c.rgb * 1.05, r.c.rgb * .72, smoothstep(.2, 1., over)), soil); g = mix(g, r.g * 1.1, soil); ha = mix(ha, r.c.a, soil); }
  if (turf > .01) { let r = rock(q, dx, dy, 0u, SIZES[0], vec3f(0., 1., 0.)); let f = rock(q, dx, dy, 0u, 5.3, vec3f(0., 1., 0.)); var gr = r.c.rgb * .6 + f.c.rgb * .5; let dry = clamp(nz(p * .11) * .7 + nz(p * .6) * .4 + .35, 0., 1.); gr = mix(gr, gr * vec3f(1.75, 1.25, 1.1), dry); c = mix(c, gr, turf); g = mix(g, r.g * .6, turf); }
  let n = normalize(nb + g); return finish(light(max(c, vec3f(0.)), n, p, n0, clamp(i.sky * (.72 + ha * .5), 0., 1.)), p);
}

// ---- grass
struct B { @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) v: vec3f }
@vertex fn grass(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> B {
  let t = tris[lists[8u * CAP + 2u * ii]]; let seed = lists[8u * CAP + 2u * ii + 1u] + (vi / 9u) * 7919u; let k = vi % 9u; let A = verts[t.x]; let B_ = verts[t.y]; let C = verts[t.z]; var r = r1(seed); var s = r1(seed + 1u); if (r + s > 1.) { r = 1. - r; s = 1. - s; }
  let root = A.p * (1. - r - s) + B_.p * r + C.p * s; let n = normalize(unoct(A.n) * (1. - r - s) + unoct(B_.n) * r + unoct(C.n) * s); let d = distance(root, u.eye.xyz); let yaw = r1(seed + 2u) * TAU; let q = r1(seed + 3u); let live = step(-.42 + .3 * r1(seed + 4u), patchy(root)) * step(root.y, max(A.top, A.talus) + .6);
  let tall = (.05 + .13 * q * sqrt(q)) * (.8 + .8 * clamp(.5 + nz(root * .8), 0., 1.)) * live * smoothstep(30., 22., d); let broad = (.0045 + .0011 * d) * (.7 + .6 * r1(seed + 5u)); let lean = .25 + .9 * r1(seed + 6u); let row = f32(k / 2u) / 4.; let side = select(-1., 1., (k & 1u) == 1u) * (1. - row * row * .96) * .5; let wind = nz(vec3f(root.xz * .25 + u.eye.w * .6, 1.)) * .5;
  let dir = vec3f(-sin(yaw), 0., cos(yaw)); let p = root + vec3f(cos(yaw), 0., sin(yaw)) * side * broad * select(1., 0., k == 8u) + vec3f(0., 1., 0.) * tall * row * (1. - .35 * lean * row) + (dir * lean + vec3f(wind, 0., wind * .6)) * tall * row * row - vec3f(0., .012, 0.);
  return B(u.vp * vec4f(p, 1.), p, normalize(n + dir * .35), vec3f(row, r1(seed + 7u), sky[t.x]));
}
@fragment fn grassColour(i: B) -> @location(0) vec4f { let dry = clamp(nz(i.p * .11) * .7 + nz(i.p * .6) * .4 + .25 + i.v.y * .35, 0., 1.); let c = mix(mix(vec3f(.022, .04, .008), vec3f(.115, .17, .03), i.v.x), mix(vec3f(.05, .045, .015), vec3f(.38, .31, .12), i.v.x), dry) * (i.v.y * .5 + .75); let n = normalize(i.n); return finish(light(c, n, i.p, n, i.v.z * (i.v.x * .65 + .35)), i.p); }

// ---- loose stones: a ball cut flat by a dozen planes that the stone's own number picks
struct R { @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) q: vec3f, @location(3) @interpolate(flat) k: vec2f }
fn cut(d: vec3f, s: u32) -> f32 { var r = 1.1; for (var i = 0u; i < 12u; i++) { let y = r1(s + i * 5u) * 2. - 1.; let a = r1(s + i * 5u + 1u) * TAU; let k = sqrt(1. - y * y); let c = dot(d, vec3f(k * cos(a), y, k * sin(a))); if (c > .05) { r = min(r, (.6 + .38 * r1(s + i * 5u + 2u)) / c); } } return r; }
@vertex fn stone(@location(0) d: vec3f, @location(1) at: vec4f, @location(2) k: vec4f) -> R {
  let s = u32(k.x * 65535.) * 131u; let t = normalize(cross(d, vec3f(.31, .82, .47))); let b = cross(d, t); let sq = vec3f(1., .72, 1.); let e = .06; let c0 = d * cut(d, s) * sq; let d1 = normalize(d + t * e); let d2 = normalize(d + b * e); let n = normalize(cross(d1 * cut(d1, s) * sq - c0, d2 * cut(d2, s) * sq - c0)); let p = at.xyz + c0 * at.w + vec3f(0., at.w * .15, 0.);
  return R(u.vp * vec4f(p, 1.), p, n * sign(dot(n, d)), c0 * at.w + k.x * 9., k.xy);
}
@fragment fn stoneColour(i: R) -> @location(0) vec4f { let n0 = normalize(i.n); let l = u32(i.k.y + .5); let r = rock(i.q, dpdx(i.q), dpdy(i.q), l, SIZES[l] * .8, weights(n0)); let c = mix(r.c.rgb, vec3f(dot(r.c.rgb, vec3f(.3, .6, .1))), .2); let n = normalize(n0 + r.g * .5); return finish(light(c, n, i.p, n0, .55 + .35 * n.y), i.p); }

// ---- sky and sea
struct K { @builtin(position) pos: vec4f, @location(0) q: vec2f }
@vertex fn whole(@builtin(vertex_index) i: u32) -> K { let q = vec2f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1)); return K(vec4f(q, 0., 1.), q); }
@group(2) @binding(0) var<uniform> ray: mat4x4f;
@fragment fn skyColour(i: K) -> @location(0) vec4f { let d = ray * vec4f(i.q, 1., 0.); return tone(skyAt(normalize(d.xyz))); }
@vertex fn sea(@builtin(vertex_index) i: u32) -> R { let k = f32(i / 3u) / 32. * TAU; let c = i % 3u; let a = k + select(0., TAU / 32., c == 1u); let p = vec3f(select(0., cos(a), c < 2u) * 2600., -.4, select(0., sin(a), c < 2u) * 2600.); return R(u.vp * vec4f(p, 1.), p, vec3f(0., 1., 0.), p, vec2f(0.)); }
@fragment fn seaColour(i: R) -> @location(0) vec4f { let t = u.eye.w; let d = distance(i.p, u.eye.xyz); let k = .22 / (1. + d * .02); let q = i.p.xz; let n = normalize(vec3f(k * (nz(vec3f(q * .7 + t * .5, t * .4)) + nz(vec3f(q * 2.3 - t * .7, 4.))), 1., k * (nz(vec3f(q.yx * .7 - t * .4, 9. + t * .3)) + nz(vec3f(q.yx * 2.1 + t * .6, 7.))))); let v = normalize(u.eye.xyz - i.p); let f = .02 + .98 * pow(1. - max(dot(n, v), 0.), 5.); let r = reflect(-v, n); let s = pow(max(dot(r, u.sun.xyz), 0.), 300.) * 6.; return finish(mix(vec3f(.012, .06, .08), skyAt(vec3f(r.x, abs(r.y), r.z)) * .9, f) + s, i.p); }
`
// ---- made once at the start: smaller copies of the textures, soft noise, and the shapes of broken stone
const MIP = /* wgsl */`@group(0) @binding(0) var s: sampler; @group(0) @binding(1) var t: texture_2d<f32>; struct K { @builtin(position) p: vec4f, @location(0) q: vec2f }
@vertex fn v(@builtin(vertex_index) i: u32) -> K { let q = vec2f(f32(i32(i & 1u) * 2), f32(i32(i >> 1u) * 2)); return K(vec4f(q.x * 2. - 1., 1. - q.y * 2., 0., 1.), q); } @fragment fn f(i: K) -> @location(0) vec4f { return textureSampleLevel(t, s, i.q, 0.); }`
const BAKE = /* wgsl */`@group(0) @binding(0) var noiseOut: texture_storage_3d<rgba8unorm, write>; @group(0) @binding(1) var chunkOut: texture_storage_3d<rgba8unorm, write>;
fn h(x: i32, y: i32, z: i32, s: u32) -> u32 { var h = (s ^ (bitcast<u32>(x) * 0x27d4eb2du)) * 0x85ebca6bu; h = (h ^ (h >> 15u) ^ (bitcast<u32>(y) * 0x165667b1u)) * 0xc2b2ae35u; h = (h ^ (h >> 13u) ^ (bitcast<u32>(z) * 0x9e3779b1u)) * 0x27d4eb2fu; h ^= h >> 16u; h *= 0x85ebca6bu; return h ^ (h >> 13u); }
fn gr(q: u32, v: vec3f) -> f32 { let k = q & 15u; let a = select(v.y, v.x, k < 8u); let b = select(select(v.z, v.x, k == 12u || k == 14u), v.y, k < 4u); return select(a, -a, (k & 1u) == 1u) + select(b, -b, (k & 2u) == 2u); }
@compute @workgroup_size(4, 4, 4) fn soft(@builtin(global_invocation_id) g: vec3u) { let p = (vec3f(g) + .5) / 4.; let i = vec3i(floor(p)); let f = fract(p); let w = f * f * f * (f * (f * 6. - 15.) + 10.); var s = 0.; for (var k = 0; k < 8; k++) { let o = vec3i(k & 1, (k >> 1) & 1, k >> 2); let c = (i + o) & vec3i(15); let m = mix(1. - w, w, vec3f(o)); s += m.x * m.y * m.z * gr(h(c.x, c.y, c.z, 77u), f - vec3f(o)); } textureStore(noiseOut, g, vec4f(s * .5 + .5)); }
// Each octahedron centre, nudged and tilted, puts up a low slab; the highest shows. Repeats every 5.76 m, which is a whole number of cells.
/* Broken stone. Every spot belongs to the nearest-ish of many tilted flat faces; the faces meet in small steps, as real breaks do. (The first version added the distance term to the height too, which made every face a dome: that was the clay look.) Gives the face's slope and its height. */
fn slabs(p: vec3f, a: f32, n: i32, s: u32) -> vec4f { var top = -9.; var o = vec4f(0.); for (var q = 0; q < 2; q++) { let e = p / a - f32(q) * .5; let i0 = vec3i(round(e)); for (var x = -1; x < 2; x++) { for (var y = -1; y < 2; y++) { for (var z = -1; z < 2; z++) { let i = i0 + vec3i(x, y, z); let c = ((i % n) + n) % n; let v = h(2 * c.x + q, 2 * c.y + q, 2 * c.z + q, s); let j = vec3f(f32(v & 255u), f32((v >> 8u) & 255u), f32((v >> 16u) & 255u)) / 255. - .5; let d = e - vec3f(i) - .5 * j; let t = v * 0x9e3779b1u; let k = vec3f(f32(t & 255u), f32((t >> 8u) & 255u), f32((t >> 16u) & 255u)) / 255. - .5; let face = .9 * dot(d, k) + .22 * (f32(t >> 24u) / 255. - .5); let m = face - .75 * dot(d, d); if (m > top) { top = m; o = vec4f(1.15 * k - .6 * d, a * (1.15 * dot(d, k) + .27 * (f32(t >> 24u) / 255. - .5) - .3 * dot(d, d) + .05)); } } } } } return o; }
@compute @workgroup_size(4, 4, 4) fn broken(@builtin(global_invocation_id) g: vec3u) { let p = (vec3f(g) + .5) / 128. * 5.76; let b = slabs(p, .64, 9, 11u) + .55 * slabs(p, .2618182, 22, 12u); textureStore(chunkOut, g, clamp(vec4f(b.w / .5 + .5, b.xyz * .5 + .5), vec4f(0.), vec4f(1.))); }`
