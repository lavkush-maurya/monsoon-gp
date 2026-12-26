import * as THREE from "three/webgpu";
import { abs, attribute, cameraPosition, cameraViewMatrix, color, float, floor, fract, fwidth, hash, instanceIndex, mix, normalize, normalWorld, positionLocal, positionWorld, sin, smoothstep, step, texture, uv, vec2, vec3, max, positionGeometry, normalLocal, vertexStage } from "three/tsl";
import { place, sampleAt, WALL, ZONES, type Track } from "../sim/track";
import { Geo, chunks, inZone, rng, skyAt } from "./geo";
import type { Detail } from "./detail";
import { CANDELA, CONE, LAMP, SKYFILL, trackLit, U, type Maps } from "./shading";
type N1 = THREE.Node<"float">; type N3 = THREE.Node<"vec3">;
const sm = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const perm = (() => { const r = rng(91), a = Array.from({ length: 256 }, () => r()); return (x: number, y: number) => a[(((x * 73) ^ (y * 151)) & 255) as number]; })();
const val = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(perm(i, j), perm(i + 1, j), u), lerp(perm(i, j + 1), perm(i + 1, j + 1), u), v); };
const fbm = (x: number, y: number, o = 5) => { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { s += a * val(x + i * 17.3, y - i * 9.1); n += a; a *= 0.5; x *= 2.03; y *= 2.03; } return s / n; };

/** Ground height everywhere: a mountain that leans over the outside of the lap, cut and filled to meet the road. */
export class Land {
  cells = new Map<number, number[]>(); poly: [number, number][] = [];
  constructor(public t: Track) { t.samples.forEach((p, i) => { const k = this.key(p.x, p.z); let c = this.cells.get(k); if (!c) this.cells.set(k, (c = [])); c.push(i); }); for (let i = 0; i < t.n; i += 12) this.poly.push([t.samples[i].x, t.samples[i].z]); }
  key(x: number, z: number) { return Math.floor(x / 24) * 4096 + Math.floor(z / 24); }
  /** Closest point of the centre line, within about 120 m. */
  near(x: number, z: number) {
    const cx = Math.floor(x / 24), cz = Math.floor(z / 24); let b = -1, bd = 1e9;
    for (let r = 0; r <= 5; r++) { for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const c = this.cells.get((cx + i) * 4096 + cz + j); if (c) for (const q of c) { const p = this.t.samples[q], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; b = q; } } } if (b >= 0 && Math.sqrt(bd) < r * 24) break; }
    if (b < 0) return null; const p = this.t.samples[b], l = Math.hypot(p.tx, p.tz); return { i: b, s: b * this.t.step, dist: Math.sqrt(bd), d: ((x - p.x) * p.tz - (z - p.z) * p.tx) / l, p };
  }
  inside(x: number, z: number) { let c = false; const q = this.poly; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (q[i][1] > z !== q[j][1] > z && x < ((q[j][0] - q[i][0]) * (z - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) c = !c; return c; }
  wild(x: number, z: number) {
    const e = Math.max(sm(900, 1300, z), sm(-320, -760, z)), inland = sm(lerp(-26, -430, e), lerp(60, 330, e), x), far = this.inside(x, z) ? 0 : Math.max(0, x > 40 ? Math.max(x - 560, z - 900, -z - 290, 0) + Math.max(0, (this.near(x, z)?.dist ?? 130) - 14) * 0.6 : Math.max(z - 860, -z - 260, 0));
    const rid = 1 - Math.abs(fbm(x / 210 + 3, z / 210, 5) * 2 - 1), slope = 1.6 + 0.06 * Math.max(0, x - 16) + 9 * (fbm(x / 90, z / 90) - 0.5) * sm(20, 90, x);
    return lerp(-9, slope + sm(0, 640, far) * (150 + 190 * rid) + sm(0, 90, far) * (14 + 26 * fbm(x / 60, z / 60)), inland);
  }
  y(x: number, z: number) {
    const w = this.wild(x, z), q = this.near(x, z); if (!q) return w; const road = q.p.y - Math.max(-9, Math.min(9, q.d)) * Math.tan(q.p.bank), a = Math.abs(q.d) > q.dist * 0.5 ? q.dist : q.dist;
    const [t0, t1] = ZONES.tunnel, [b0, b1] = ZONES.bridge;
    if (q.s > t0 + 1 && q.s < t1 - 1) { const e = sm(0, 14, Math.min(q.s - t0, t1 - q.s)); return Math.max(w, q.p.y + lerp(9, 19 + 8 * fbm(x / 26, z / 26), e) - Math.max(0, a - 26) * 0.22); }
    if (q.s > b0 && q.s < b1) { const u = (q.s - b0) / (b1 - b0), dip = 24 * Math.sin(Math.PI * u) ** 0.6 * (0.85 + 0.3 * fbm(x / 30, z / 30)); return lerp(road - 0.5 - dip, Math.min(w, road + 6), sm(34, 130, a)); }
    const seaside = x < 6 && q.d < 0 ? sm(11, 15, a) : 0, k = sm(10.5, 64, a), rough = (fbm(x / 14, z / 14) - 0.4) * 3.2 * sm(12, 24, a);
    return lerp(lerp(road - 0.4, w, k) + rough * (1 - k * 0.5), -6, seaside);
  }
}

export function groundMaterial(maps: Maps, near: boolean) {
  const P = positionWorld, n = normalWorld, flat = smoothstep(0.55, 0.86, n.y), A = texture(maps.ground, P.xz.mul(0.11)), turned = smoothstep(0.38, 0.62, abs(n.x).div(abs(n.x).add(abs(n.z)).max(0.001))), B = mix(texture(maps.ground, P.xy.mul(0.09)), texture(maps.ground, P.zy.mul(0.09)), turned), A2 = texture(maps.ground, vec2(P.x.mul(0.8).add(P.z.mul(0.6)), P.z.mul(0.8).sub(P.x.mul(0.6))).mul(0.0193)), S2 = mix(texture(maps.ground, P.xy.mul(0.0193).add(0.31)), texture(maps.ground, P.zy.mul(0.0193).add(0.31)), turned), away = smoothstep(14, 95, P.sub(cameraPosition).length()), T = mix(mix(B, A, flat), mix(S2, A2, flat), away.mul(0.62).add(0.26)), big = texture(maps.noise, P.xz.mul(0.0061));
  const nx = T.xy.mul(2).sub(1).mul(mix(float(1.1), float(0.62), away)), N = normalize(n.add(vec3(nx.x, 0, nx.y).mul(flat)).add(mix(vec3(nx.x, nx.y, 0), vec3(0, nx.y, nx.x), turned).mul(flat.oneMinus())));
  const rock = mix(vec3(0.060, 0.060, 0.062), vec3(0.19, 0.18, 0.17), T.z.pow(1.3)), scrub = mix(vec3(0.012, 0.019, 0.010), vec3(0.055, 0.072, 0.030), T.z.mul(0.5).add(big.y.mul(0.5)).pow(1.4));
  const col = mix(rock, scrub, flat.mul(smoothstep(0.15, 0.5, big.x.add(T.w.sub(0.75)))).clamp(0, 1)) as unknown as N3, rough = mix(float(0.62), float(0.9), flat) as unknown as N1, cav = smoothstep(0.52, 0.80, T.w).mul(0.6).add(0.4) as unknown as N1;
  if (near) return trackLit({ color: col, rough, normal: N as unknown as N3, ao: cav }); const m = new THREE.MeshStandardNodeMaterial(); m.colorNode = col; m.roughnessNode = rough; m.aoNode = cav; m.emissiveNode = col.mul(SKYFILL).mul(cav).mul(0.9); return m;
}

export function buildTerrain(land: Land, maps: Maps) {
  const g = new THREE.Group(), t = land.t, near = groundMaterial(maps, true), far = groundMaterial(maps, false);
  const grid = (x0: number, x1: number, z0: number, z1: number, c: number, mat: THREE.Material, sink: (x: number, z: number) => number, holes: boolean) => {
    const nx = Math.round((x1 - x0) / c), nz = Math.round((z1 - z0) / c), W = nx + 3, p = new Float32Array((nx + 1) * (nz + 1) * 3), nr = new Float32Array(p.length), tr = new Float32Array((nx + 1) * (nz + 1) * 2), cut = new Uint8Array((nx + 1) * (nz + 1)), idx: number[] = [], H = new Float32Array(W * (nz + 3));
    for (let j = -1, k = 0; j <= nz + 1; j++) for (let i = -1; i <= nx + 1; i++, k++) { const x = x0 + i * c, z = z0 + j * c; H[k] = land.y(x, z) - sink(x, z); }
    for (let j = 0, k = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, k++) {
      const x = x0 + i * c, z = z0 + j * c, q = land.near(x, z), h = (a: number, b: number) => H[(j + 1 + b) * W + i + 1 + a]; p.set([x, h(0, 0), z], k * 3); tr.set([q ? t.lampAt(q.s) : 0, 1], k * 2); cut[k] = holes && q && q.dist < 9.2 && q.s > ZONES.tunnel[0] - 5 && q.s < ZONES.tunnel[1] + 5 ? 1 : 0;
      // Slopes read from all eight neighbours: steep cliffs shade as rock instead of showing the grid as pleats
      const dx = (h(-1, -1) + 2 * h(-1, 0) + h(-1, 1) - h(1, -1) - 2 * h(1, 0) - h(1, 1)) / 8, dz = (h(-1, -1) + 2 * h(0, -1) + h(1, -1) - h(-1, 1) - 2 * h(0, 1) - h(1, 1)) / 8, l = Math.hypot(dx, c, dz); nr.set([dx / l, c / l, dz / l], k * 3);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, d = a + nx + 1, e = d + 1; if (cut[a] || cut[b] || cut[d] || cut[e]) continue; if ((i + j) % 2) idx.push(a, d, b, b, d, e); else idx.push(a, d, e, a, e, b); }
    const G = new THREE.BufferGeometry(); G.setAttribute("position", new THREE.BufferAttribute(p, 3)); G.setAttribute("normal", new THREE.BufferAttribute(nr, 3)); G.setAttribute("track", new THREE.BufferAttribute(tr, 2)); G.setIndex(idx); const m = new THREE.Mesh(G, mat); m.receiveShadow = false; m.matrixAutoUpdate = false; g.add(m);
  };
  const X = [-40, 760], Z = [-440, 1120]; for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) grid(X[0] + i * 400, X[0] + (i + 1) * 400, Z[0] + j * 390, Z[0] + (j + 1) * 390, 5, near, () => 0, true);
  grid(-1400, 2400, -2000, 2800, 40, far, (x, z) => (x > X[0] - 20 && x < X[1] + 20 && z > Z[0] - 20 && z < Z[1] + 20 ? 14 : 0), false);
  // Verge: ties the edge of the tarmac to the hillside
  const ok = (s: number) => !inZone(t, s, "tunnel", 1) && !inZone(t, s, "bridge", 2), edge = (sg: number) => (s: number): [number, number][] => { const base = sampleAt(t, s); const pts = [7.75, 8.6, 10.5, 12.5, 15, 18.5, 23].map((d, i): [number, number] => { const q = place(t, s, sg * d, 0); return [sg * d, i < 2 ? -0.02 * i : lerp(-0.05, land.y(q.x, q.z) + 0.16 - q.y, Math.min(1, (d - 8.6) / 4))]; }); void base; return sg > 0 ? pts : pts.reverse(); };
  let a = -1; for (let s = 0; s <= t.length + 1; s += 3) { const on = s <= t.length && ok(s); if (on && a < 0) a = s; if (!on && a >= 0) { for (const sg of [1, -1]) g.add(...chunks(t, 300, (q, x, y) => q.sweep(edge(sg), x, y, 3), near, a, Math.min(s, t.length))); a = -1; } }
  return g;
}

/** Conifers: ragged skirts of branches that read as trees in silhouette. The light version keeps the outline with a quarter of the triangles. */
function pine(light = false) {
  const r = rng(5), g = new THREE.BufferGeometry(), p: number[] = [], n: number[] = [], c: number[] = [], tri = (a: number[], b: number[], d: number[], k: number) => { for (const q of [a, b, d]) { p.push(...q); const l = Math.hypot(q[0], q[2]) || 1; n.push((q[0] / l) * 0.8, 0.6, (q[2] / l) * 0.8); c.push(k); } }, T = light ? 3 : 6;
  for (let i = 0; i < T; i++) { const a = (i / T) * 6.283, b = ((i + 1) / T) * 6.283, w = 0.035; tri([Math.cos(a) * w, 0, Math.sin(a) * w], [0, 0.95, 0], [Math.cos(b) * w, 0, Math.sin(b) * w], 0.2); }
  for (let l = 0; l < 9; l++) { const y = 0.13 + l * 0.094, R = 0.235 * (1 - l / 9.6) ** 0.85, N = light ? 5 - Math.floor(l * 0.25) : 11 - Math.floor(l * 0.6), o = r() * 6; for (let i = 0; i < N; i++) { const a = o + (i / N) * 6.283, w = (0.52 / N) * 6.283 * (light ? 0.8 : 0.62), R2 = R * (0.72 + 0.5 * r()), dr = 0.05 + 0.05 * r(); if (light) { const s = a + (r() - 0.5) * w; tri([0, y + 0.105, 0], [Math.cos(s - w) * R2 * 0.86, y - dr * 0.6, Math.sin(s - w) * R2 * 0.86], [Math.cos(s + w * 0.7) * R2, y - dr, Math.sin(s + w * 0.7) * R2], 0.45 + 0.5 * r()); continue; } tri([0, y + 0.105, 0], [Math.cos(a - w) * R2 * 0.62, y - dr * 0.4, Math.sin(a - w) * R2 * 0.62], [Math.cos(a) * R2, y - dr, Math.sin(a) * R2], 0.45 + 0.5 * r()); tri([0, y + 0.105, 0], [Math.cos(a) * R2, y - dr, Math.sin(a) * R2], [Math.cos(a + w) * R2 * 0.62, y - dr * 0.4, Math.sin(a + w) * R2 * 0.62], 0.45 + 0.5 * r()); } }
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3)); g.setAttribute("shade", new THREE.Float32BufferAttribute(c, 1)); return g;
}
function palm() {
  const r = rng(8), p: number[] = [], n: number[] = [], c: number[] = [], quad = (a: number[], b: number[], d: number[], e: number[], nn: number[], k: number) => { for (const q of [a, b, d, a, d, e]) { p.push(...q); n.push(...nn); c.push(k); } }, bend = (y: number) => 0.09 * y * y;
  for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) { const y0 = i / 9, y1 = (i + 1) / 9, w0 = 0.026 - 0.009 * y0 + (i ? 0 : 0.012), w1 = 0.026 - 0.009 * y1, a = (j / 7) * 6.283, b = ((j + 1) / 7) * 6.283, f = (y: number, w: number, q: number) => [bend(y) + Math.cos(q) * w, y, Math.sin(q) * w]; quad(f(y0, w0, a), f(y1, w1, a), f(y1, w1, b), f(y0, w0, b), [Math.cos(a), 0, Math.sin(a)], 1.6 + (i % 2) * 0.35); }
  for (let f = 0; f < 19; f++) { const a = f * 2.4 + r() * 0.3, el = 0.75 - (f / 19) * 1.35, L = 0.44 + 0.1 * r(), dx = Math.cos(a), dz = Math.sin(a), at = (t: number) => [bend(1) + dx * L * t * Math.cos(el * 0.6), 1 + L * (Math.sin(el) * t - 0.72 * t * t), dz * L * t * Math.cos(el * 0.6)]; for (let k = 0; k < 15; k++) for (const sg of [1, -1]) { const t0 = 0.07 + k * 0.061, q = at(t0), q2 = at(t0 + 0.034), l = 0.135 * Math.sin(Math.PI * Math.min(1, t0 * 0.92 + 0.12)), tip = [q2[0] - dz * sg * l + dx * l * 0.4, q2[1] - l * 0.62, q2[2] + dx * sg * l + dz * l * 0.4]; p.push(...q, ...q2, ...tip); for (let m = 0; m < 3; m++) { n.push(dx * 0.3, 0.9, dz * 0.3); c.push(m === 2 ? 0.9 : 0.55); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3)); g.setAttribute("shade", new THREE.Float32BufferAttribute(c, 1)); return g;
}
export function scatter(geo: THREE.BufferGeometry, mat: THREE.Material, items: { m: THREE.Matrix4; li: number; sky: number }[], cast = false) {
  const g = geo.clone(), a = new Float32Array(items.length * 2), x = new THREE.InstancedMesh(g, mat, items.length); items.forEach((q, i) => { x.setMatrixAt(i, q.m); a.set([q.li, q.sky], i * 2); }); g.setAttribute("track", new THREE.InstancedBufferAttribute(a, 2)); x.computeBoundingSphere(); x.castShadow = cast; x.matrixAutoUpdate = false; return x;
}

const PINESKY = 1.6;
export function buildPlants(land: Land, maps: Maps, detail: Detail) {
  const g = new THREE.Group(), t = land.t, r = rng(23), shade = attribute<"float">("shade", "float"), sway = (k: number) => { const p = positionLocal; return p.add(vec3(sin(U.time.mul(1.3).add(positionWorld.x.mul(0.05)).add(p.y.mul(2))).mul(k).mul(positionGeometry.y.pow(2)), 0, 0)); };
  // Lit per corner by the brightest lamp near each tree, plus the sky: hundreds of overlapping branches stay cheap to draw
  const lamp = attribute<"vec4">("lamp", "vec4"), needle = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), to = lamp.xyz.sub(positionWorld), d2 = to.dot(to).max(1), l = to.div(d2.sqrt()), leaf = vec3(0.030, 0.052, 0.030).mul(shade), glow = vec3(...LAMP).mul(lamp.w).mul(smoothstep(Math.cos(CONE), Math.cos(CONE * 0.35), l.y)).div(d2).mul(normalWorld.dot(l).mul(0.75).add(0.25).max(0)).div(3.1416);
  needle.colorNode = vertexStage(leaf.mul(glow.add(SKYFILL.mul(normalWorld.y.mul(0.35).add(0.65)).mul(PINESKY)).mul(smoothstep(0, 0.75, shade)))) as unknown as N3;
  type Tree = { m: THREE.Matrix4; lamp: THREE.Vector4 }; const cells = new Map<string, Tree[]>(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), best = (x: number, y: number, z: number) => { let e = 0, k = t.lamps[0]; for (const q of t.lamps) { if (q.tunnel) continue; const dx = q.x - x, dy = q.y - y, dz = q.z - z, d = dx * dx + dy * dy + dz * dz; if (q.power / d > e && dy > 0) { e = q.power / d; k = q; } } return new THREE.Vector4(k.x, k.y, k.z, e > 0 ? k.power * CANDELA : 0); };
  const wood = (geo: THREE.BufferGeometry, list: Tree[]) => { const q = geo.clone(), a = new Float32Array(list.length * 4), x = new THREE.InstancedMesh(q, needle, list.length); list.forEach((e, i) => { x.setMatrixAt(i, e.m); a.set(e.lamp.toArray(), i * 4); }); q.setAttribute("lamp", new THREE.InstancedBufferAttribute(a, 4)); x.computeBoundingSphere(); x.matrixAutoUpdate = false; g.add(x); return x; };
  for (let i = 0, made = 0; i < 26000 && made < 3400; i++) {
    const x = -20 + r() * 800, z = -430 + r() * 1540, q = land.near(x, z); if (!q || q.dist < 13.5 || q.dist > 118 || x < 20) continue; if (r() > (q.dist < 40 ? 0.95 : 0.55) * sm(0.36, 0.60, fbm(x / 70, z / 70, 3) + (q.dist < 30 ? 0.12 : 0))) continue;
    if (inZone(t, q.s, "stand", 60) && q.d > 0 && q.dist < 48) continue; if (inZone(t, q.s, "bridge", 5) && q.dist < 24) continue; if (inZone(t, q.s, "tunnel", 14) && q.dist < 22 && Math.min(Math.abs(q.s - ZONES.tunnel[0]), Math.abs(q.s - ZONES.tunnel[1])) < 24) continue;
    const y = land.y(x, z); if (y < 0.6 || Math.abs(land.y(x + 2, z) - y) > 3.4) continue; const h = 6 + 8.5 * r() ** 1.5, k = `${Math.floor(x / 135)},${Math.floor(z / 135)}`, c = cells.get(k) ?? []; cells.set(k, c); c.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.3, z), Q.setFromAxisAngle(Y, r() * 6.3), new THREE.Vector3(h * (0.85 + 0.35 * r()), h, h * (0.85 + 0.35 * r()))), lamp: best(x, y + h * 0.3, z) }); made++;
  }
  const full = pine(), light = pine(true); for (const c of cells.values()) { const x = wood(full, c); detail.add(x, wood(light, c), x.boundingSphere!, 60); }
  const frond = trackLit({ color: mix(vec3(0.040, 0.066, 0.028).mul(shade), vec3(0.085, 0.066, 0.046).mul(shade.sub(0.8)), step(1.3, shade)) as unknown as N3, rough: float(0.5) as unknown as N1 }, { side: THREE.DoubleSide }); frond.positionNode = sway(0.012) as unknown as N3;
  const palms: { m: THREE.Matrix4; li: number; sky: number }[] = []; for (let s = -250; s < 745; s += 17) { const q = place(t, s + r() * 3, -10.4 - r() * 0.8, -0.2), h = 8.2 + r() * 3.4; palms.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(q.x, q.y, q.z), Q.setFromAxisAngle(Y, r() * 6.3), new THREE.Vector3(h * 0.92, h, h * 0.92)), li: t.lampAt(s), sky: 1 }); }
  for (let s = 240; s < 745; s += 22) { const q = place(t, s + r() * 4, 11.5 + r() * 2, -0.2), h = 7.6 + r() * 3; palms.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(q.x, q.y, q.z), Q.setFromAxisAngle(Y, r() * 6.3), new THREE.Vector3(h * 0.92, h, h * 0.92)), li: t.lampAt(s), sky: 1 }); }
  const pl = palm(); for (let i = 0; i < 3; i++) g.add(scatter(pl, frond, palms.filter((_, j) => Math.floor((j / palms.length) * 3) === i))); void maps; return g;
}

/** Harbour city over the water, its reflection, scattered houses and the bay itself. */
export function buildBay(land: Land, maps: Maps) {
  const g = new THREE.Group(), r = rng(77), N = 560, M: THREE.Matrix4[] = [], beacons: THREE.Vector3[] = [], core = new THREE.Vector2(-760, 1130);
  for (let i = 0; i < N; i++) { const down = r() < 0.46, a = down ? r() * 6.283 : -0.42 + 1.95 * r(), R = down ? 40 + 330 * Math.sqrt(r()) : 1040 + 520 * r(), x = down ? core.x + Math.cos(a) * R * 1.35 : -Math.cos(a) * R - 60, z = down ? core.y + Math.sin(a) * R * 0.6 : 330 + Math.sin(a) * R; if (x > -520) continue; const near = Math.max(0, 1 - Math.hypot(x - core.x, (z - core.y) * 1.5) / 460), h = 12 + 34 * r() + near ** 1.5 * (60 + 190 * r() ** 2), w = 16 + 24 * r(), d = 16 + 24 * r(); M.push(new THREE.Matrix4().compose(new THREE.Vector3(x, h / 2 + 1, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 0.7), new THREE.Vector3(w, h, d))); if (h > 120) beacons.push(new THREE.Vector3(x, h + 4, z)); }
  const box = new THREE.BoxGeometry(1, 1, 1), id = float(instanceIndex), P = positionWorld, side = abs(normalWorld.y).oneMinus(), u = P.x.mul(normalWorld.z).sub(P.z.mul(normalWorld.x)), cellS = vec2(3.4, 3.7), q = vec2(u, P.y).div(cellS), c = floor(q), f = fract(q), px = fwidth(q.x).max(fwidth(q.y));
  const h1: N1 = hash(c.x.mul(37).add(c.y.mul(131)).add(id.mul(911)).add(5000)), h2: N1 = hash(c.x.mul(91).add(c.y.mul(17)).add(id.mul(53)).add(8000)), lit: N1 = step(0.66, h1), win = smoothstep(0.10, 0.2, f.x).mul(smoothstep(0.92, 0.8, f.x)).mul(smoothstep(0.18, 0.28, f.y)).mul(smoothstep(0.9, 0.78, f.y)), sharp = mix(win, float(0.34), smoothstep(0.25, 0.9, px));
  const glow = (mix(mix(color("#ffb878"), color("#ffd9ac"), h2), color("#a9c8ff"), step(0.82, h2)) as unknown as N3).mul(lit.mul(sharp).mul(mix(float(0.25), float(2.4), h2.mul(h1).pow(1.6))).mul(side)), body = new THREE.MeshBasicNodeMaterial(); { const away = P.sub(cameraPosition).normalize(), warm = smoothstep(0.15, 1.0, away.dot(vec3(-0.55, 0, 0.83))).pow(1.6), air = mix(color("#16243a"), color("#5c3a37"), warm); body.fog = false; body.colorNode = (mix(color("#0a101a"), air, smoothstep(0, 1700, P.sub(cameraPosition).length()).mul(0.62).add(smoothstep(110, 0, P.y).mul(0.14))) as unknown as N3).add(glow.mul(0.85)); }
  const city = new THREE.InstancedMesh(box, body, M.length); M.forEach((m, i) => city.setMatrixAt(i, m)); city.computeBoundingSphere(); g.add(city);
  // Reflection: the same towers hanging below the waterline, smeared into streaks
  const mir = new THREE.MeshBasicNodeMaterial(), dep = P.y.negate(), wob = texture(maps.noise, vec2(u.mul(0.013), P.y.mul(0.05).add(U.time.mul(0.03)))).x, cx = floor(u.add(wob.mul(9)).div(6.5)), hh = hash(cx.mul(57).add(id.mul(311)).add(3000)); mir.colorNode = (color("#0a121e") as unknown as N3).add((mix(color("#ff9f52"), color("#ffd3a0"), hh) as unknown as N3).mul(step(0.42, hh).mul(smoothstep(0.25, 0.8, wob)).mul(smoothstep(170, 0, dep)).mul(0.95).mul(side))); mir.side = THREE.BackSide;
  const flip = new THREE.InstancedMesh(box, mir, M.length), F = new THREE.Matrix4().makeScale(1, -1, 1); M.forEach((m, i) => flip.setMatrixAt(i, m.clone().premultiply(F))); flip.computeBoundingSphere(); g.add(flip);
  const sea = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: true }), w1 = texture(maps.water, P.xz.mul(0.021).add(vec2(U.time.mul(0.006), U.time.mul(0.004)))), w2 = texture(maps.water, P.xz.mul(0.0063).sub(vec2(U.time.mul(0.002), 0))), dist = max(cameraPosition.sub(P).length(), 1), nn = w1.xy.add(w2.xy).sub(1).mul(smoothstep(900, 40, dist).mul(0.32).add(0.05)); sea.normalNode = normalize(vec3(nn.x, 1, nn.y)).transformDirection(cameraViewMatrix); sea.colorNode = color("#04080d"); sea.roughnessNode = float(0.12); sea.metalnessNode = float(0); sea.opacityNode = smoothstep(260, 900, dist).mul(-0.42).add(0.94);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), sea); plane.position.set(-4520 + 14, -1.2, 400); plane.renderOrder = 2; g.add(plane);
  // Houses on the hillsides
  const H: THREE.Matrix4[] = []; for (let i = 0; i < 9000 && H.length < 620; i++) { const x = -40 + r() * 1700, z = -900 + r() * 2700, y = land.y(x, z), q2 = land.near(x, z); if (y < 3 || y > 210 || (q2 && q2.dist < 90) || fbm(x / 160 + 9, z / 160, 3) < 0.53) continue; H.push(new THREE.Matrix4().makeTranslation(x, y + 1.2, z).scale(new THREE.Vector3(1.3 + r(), 1.1, 1.3 + r()))); }
  const hm = new THREE.MeshBasicNodeMaterial(); hm.colorNode = mix(color("#ffb066"), color("#ffe0b8"), hash(id.add(77))).mul(mix(float(0.8), float(3.4), hash(id.add(12)))); const homes = new THREE.InstancedMesh(box, hm, H.length); H.forEach((m, i) => homes.setMatrixAt(i, m)); homes.computeBoundingSphere(); g.add(homes);
  const bm = new THREE.MeshBasicNodeMaterial(); bm.colorNode = color("#ff2a16").mul(smoothstep(0.1, 0.9, sin(U.time.mul(2.1).add(id)).mul(0.5).add(0.5)).mul(7).add(0.4)); const bs = new THREE.InstancedMesh(new THREE.SphereGeometry(2.4, 8, 6), bm, beacons.length); beacons.forEach((b, i) => bs.setMatrixAt(i, new THREE.Matrix4().makeTranslation(b.x, b.y, b.z))); bs.computeBoundingSphere(); g.add(bs);
  void normalLocal; void uv; void Geo; void skyAt; void WALL; return g;
}
