import * as THREE from "three/webgpu";
import { abs, attribute, cameraPosition, cameraViewMatrix, float, fract, mix, normalize, normalWorld, positionWorld, sin, smoothstep, texture, vec2, vec3 } from "three/tsl";
import type { Span } from "../maps";
import { place, type Sample, type Track } from "../sim/track";
import { chunks, inZone, rng } from "./geo";
import { STILL } from "./lights";
import { SKYFILL, snowOn, trackLit, U, type Maps } from "./shading";
type N1 = THREE.Node<"float">; type N3 = THREE.Node<"vec3">;
export const sm = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const perm = (() => { const r = rng(91), a = Float64Array.from({ length: 256 }, () => r()); return (x: number, y: number) => a[((x * 73) ^ (y * 151)) & 255]; })();
const val = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(perm(i, j), perm(i + 1, j), u), lerp(perm(i, j + 1), perm(i + 1, j + 1), u), v); };
export const fbm = (x: number, y: number, o = 5) => { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { s += a * val(x + i * 17.3, y - i * 9.1); n += a; a *= 0.5; x *= 2.03; y *= 2.03; } return s / n; };
/** Sharp crests, like a real mountain range. 0 in the valleys, 1 on the ridges. */
export const ridge = (x: number, y: number, o = 5) => { let s = 0, a = 0.5, n = 0, w = 1; for (let i = 0; i < o; i++) { const r = (1 - Math.abs(val(x + i * 31.7, y + i * 11.9) * 2 - 1)) ** 2 * w; s += a * r; n += a; w = Math.min(1, r * 1.8); a *= 0.52; x *= 2.07; y *= 2.07; } return s / n; };

/** The nearest piece of road: how far along, how far away, and on which side (left is positive). */
export type Near = { i: number; s: number; dist: number; d: number; p: Sample };
export type Shape = {
  /** Ground height away from the road, before the road cuts into it. */ wild(x: number, z: number, q: Near | null, land: Land): number;
  /** Metres from the road at which the hillside has fully taken over. */ reach?(q: Near): number;
  /** How far the land has dropped away into water, 0 to 1. */ shore?(x: number, z: number, q: Near, a: number): number; sea?: number;
  /** Level ground beside the road, for buildings: stretch, from and to in metres left of the centre, height over the road. */ pads?: { s: Span; d: [number, number]; h?: number }[];
  /** Depth of the gorge under the bridge, and rock over the tunnel. */ dip?: number; cover?: number; /** In a city the ground is level, and roads that climb stand on pillars. */ level?: number;
  /** Size of the ground's triangles close to the road. */ fine?: number;
  /** Share of the second kind of ground (sand, paddy, gravel) at a point. */ soil?(x: number, z: number, y: number, q: Near | null): number;
};

/** Ground height everywhere: a landscape per map, cut and filled to meet the road. */
export class Land {
  poly: [number, number][] = []; box: [number, number, number, number]; private grid: Int32Array; private rise: Float32Array; private rw: number; private gx: number; private gz: number; private W: number; private H: number;
  constructor(public t: Track, public shape: Shape) {
    const P = t.samples, C = 8, pad = 150; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of P) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); } this.box = [x0, x1, z0, z1]; for (let i = 0; i < t.n; i += 12) this.poly.push([P[i].x, P[i].z]);
    { const w = (this.rw = Math.ceil((x1 - x0 + pad * 2) / 32) + 1), h = Math.ceil((z1 - z0 + pad * 2) / 32) + 1, r = (this.rise = new Float32Array(w * h)); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = x0 - pad + i * 32, z = z0 - pad + j * 32; let a = 0, b = 0; for (let k = 0; k < t.n; k += 14) { const p = P[k], q = 1 / ((p.x - x) ** 2 + (p.z - z) ** 2 + 500) ** 1.6; a += p.y * q; b += q; } r[j * w + i] = a / b; } }
    // For every 8 m square, the closest road sample, spread outwards from the road in two sweeps
    this.gx = x0 - pad; this.gz = z0 - pad; const W = (this.W = Math.ceil((x1 - x0 + pad * 2) / C)), H = (this.H = Math.ceil((z1 - z0 + pad * 2) / C)), g = (this.grid = new Int32Array(W * H).fill(-1)), d2 = (k: number, i: number, j: number) => (P[k].x - this.gx - (i + 0.5) * C) ** 2 + (P[k].z - this.gz - (j + 0.5) * C) ** 2;
    P.forEach((p, k) => { const i = Math.floor((p.x - this.gx) / C), j = Math.floor((p.z - this.gz) / C), c = j * W + i; if (g[c] < 0 || d2(k, i, j) < d2(g[c], i, j)) g[c] = k; });
    const pull = (i: number, j: number, a: number, b: number) => { if (a < 0 || b < 0 || a >= W || b >= H) return; const k = g[b * W + a], c = j * W + i; if (k >= 0 && (g[c] < 0 || d2(k, i, j) < d2(g[c], i, j))) g[c] = k; };
    for (let r = 0; r < 2; r++) { for (let j = 0; j < H; j++) { for (let i = 0; i < W; i++) for (const [a, b] of [[-1, 0], [0, -1], [-1, -1], [1, -1]]) pull(i, j, i + a, j + b); for (let i = W - 1; i >= 0; i--) pull(i, j, i + 1, j); } for (let j = H - 1; j >= 0; j--) { for (let i = W - 1; i >= 0; i--) for (const [a, b] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) pull(i, j, i + a, j + b); for (let i = 0; i < W; i++) pull(i, j, i - 1, j); } }
  }
  /** A smooth hillside that passes through every piece of road: a base to grow mountains and canyons on. */
  lie(x: number, z: number) { const u = Math.max(0, Math.min(this.rw - 1.001, (x - this.gx) / 32)), v = Math.max(0, Math.min(this.rise.length / this.rw - 1.001, (z - this.gz) / 32)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, r = this.rise, w = this.rw, k = j * w + i; return lerp(lerp(r[k], r[k + 1], f), lerp(r[k + w], r[k + w + 1], f), g); }
  /** Closest point of the centre line, within about 150 m of the circuit. */
  near(x: number, z: number): Near | null {
    const u = (x - this.gx) / 8 - 0.5, v = (z - this.gz) / 8 - 0.5, i0 = Math.floor(u), j0 = Math.floor(v), P = this.t.samples, n = this.t.n; let b = -1, bd = 1e12;
    for (let c = 0; c < 4; c++) { const i = i0 + (c & 1), j = j0 + (c >> 1); if (i < 0 || j < 0 || i >= this.W || j >= this.H) continue; let k = this.grid[j * this.W + i]; if (k < 0 || k === b) continue; let d = (P[k].x - x) ** 2 + (P[k].z - z) ** 2; for (const w of [5, -5, 1, -1]) for (;;) { const m = (k + w + n) % n, e = (P[m].x - x) ** 2 + (P[m].z - z) ** 2; if (e >= d) break; d = e; k = m; } if (d < bd) { bd = d; b = k; } }
    if (b < 0) return null; const p = P[b], l = Math.hypot(p.tx, p.tz); return { i: b, s: b * this.t.step, dist: Math.sqrt(bd), d: ((x - p.x) * p.tz - (z - p.z) * p.tx) / l, p };
  }
  inside(x: number, z: number) { const [a, b, c, d] = this.box; if (x < a || x > b || z < c || z > d) return false; let r = false; const q = this.poly; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (q[i][1] > z !== q[j][1] > z && x < ((q[j][0] - q[i][0]) * (z - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) r = !r; return r; }
  y(x: number, z: number) {
    const S = this.shape, q = this.near(x, z), w = S.wild(x, z, q, this); if (!q) return w; const a = q.dist, side = Math.max(-9, Math.min(9, q.d)), road = q.p.y - side * Math.tan(q.p.bank), T = this.t.zones.tunnel, B = this.t.zones.bridge; if (S.level !== undefined) return a < 30 ? Math.min(road - 0.42, S.level) : S.level;
    if (T && q.s > T[0] + 1 && q.s < T[1] - 1) { const e = sm(0, 14, Math.min(q.s - T[0], T[1] - q.s)); return Math.max(w, q.p.y + lerp(9, (S.cover ?? 19) + 8 * fbm(x / 26, z / 26), e) - Math.max(0, a - 26) * 0.22); }
    if (B && S.dip !== 0 && q.s > B[0] && q.s < B[1]) { const u = (q.s - B[0]) / (B[1] - B[0]), dip = (S.dip ?? 24) * Math.sin(Math.PI * u) ** 0.6 * (0.85 + 0.3 * fbm(x / 30, z / 30)); return lerp(road - 0.5 - dip, Math.min(w, road + 6), sm(34, 130, a)); }
    const reach = S.reach?.(q) ?? 64, k = sm(10.5, reach, a), rough = (fbm(x / 14, z / 14) - 0.4) * 3.2 * sm(12, 24, a); let y = lerp(road - 0.4, w, k) + rough * (1 - k * 0.5);
    if (S.pads) for (const p of S.pads) { const e = Math.min(q.s - p.s[0], p.s[1] - q.s); if (e > 0 && q.d > p.d[0] - 8 && q.d < p.d[1] + 8) y = lerp(y, q.p.y + (p.h ?? -0.3), sm(0, 10, e) * sm(p.d[0] - 8, p.d[0], q.d) * sm(p.d[1] + 8, p.d[1], q.d)); }
    return S.shore ? lerp(y, S.sea ?? -6, S.shore(x, z, q, a)) : y;
  }
}

/** Two kinds of rock and two kinds of cover, from dark to light, as seen on a wet day. */
export type Soil = { rock: [string, string]; cover: [string, string]; alt: [string, string]; flat: [number, number]; patchy: number; altRough?: number; layers?: string[]; ripple?: number; snowline?: number };
export const MOUNTAIN: Soil = { rock: ["#464647", "#787673"], cover: ["#1c2418", "#434d31"], alt: ["#3b3a38", "#6f6b63"], flat: [0.55, 0.86], patchy: 0.15 };

/** Ground that knows cliffs from meadows. Rock can carry coloured layers, and wind can draw ripples in sand. */
export function groundMaterial(maps: Maps, soil: Soil, near: boolean) {
  const tone = (h: string) => { const c = new THREE.Color(h); return vec3(c.r, c.g, c.b); }, P = positionWorld, n = normalWorld, flat = smoothstep(soil.flat[0], soil.flat[1], n.y), A = texture(maps.ground, P.xz.mul(0.11)), turned = smoothstep(0.38, 0.62, abs(n.x).div(abs(n.x).add(abs(n.z)).max(0.001))), B = mix(texture(maps.ground, P.xy.mul(0.09)), texture(maps.ground, P.zy.mul(0.09)), turned);
  const A2 = texture(maps.ground, vec2(P.x.mul(0.8).add(P.z.mul(0.6)), P.z.mul(0.8).sub(P.x.mul(0.6))).mul(0.0193)), S2 = mix(texture(maps.ground, P.xy.mul(0.0193).add(0.31)), texture(maps.ground, P.zy.mul(0.0193).add(0.31)), turned), away = smoothstep(14, 95, P.sub(cameraPosition).length()), T = mix(mix(B, A, flat), mix(S2, A2, flat), away.mul(0.62).add(0.26)), big = texture(maps.noise, P.xz.mul(0.0061));
  const alt = attribute<"float">("soil", "float").add(big.y.sub(0.5).mul(0.35)).smoothstep(0.35, 0.65).mul(flat), nx = T.xy.mul(2).sub(1).mul(mix(float(1.1), float(0.62), away)).mul(alt.mul(0.5).oneMinus()), wave = soil.ripple ? sin(P.x.mul(5.2).add(P.z.mul(2.1)).add(big.x.mul(40)).add(A.z.mul(1.6))).mul(soil.ripple).mul(alt).mul(away.oneMinus()) : float(0);
  const N = normalize(n.add(vec3(nx.x.add(wave), 0, nx.y.add(wave.mul(0.4))).mul(flat)).add(mix(vec3(nx.x, nx.y, 0), vec3(0, nx.y, nx.x), turned).mul(flat.oneMinus())));
  let rock = mix(tone(soil.rock[0]), tone(soil.rock[1]), T.z.pow(1.3));
  if (soil.layers) { // Beds of stone laid down one on another: thick bands, thin seams, all bent a little together
    const h = P.y.add(big.x.mul(4)).add(texture(maps.noise, P.xz.mul(0.0042)).y.mul(3.4)).add(texture(maps.noise, P.xz.mul(0.045)).y.mul(0.35)), k = soil.layers.length, u = fract(h.div(k * 5.6)).mul(k), seam = texture(maps.noise, vec2(h.mul(0.17), big.y.mul(0.3))).x; let c = tone(soil.layers[0]) as unknown as N3; for (let i = 1; i <= k; i++) c = mix(c, tone(soil.layers[i % k]), smoothstep(i - 0.22, i + 0.10, u)) as unknown as N3;
    rock = c.mul(T.z.mul(0.55).add(0.62)).mul(smoothstep(0.30, 0.62, seam).mul(0.42).add(0.68)) as unknown as typeof rock;
  }
  const scrub = mix(tone(soil.cover[0]), tone(soil.cover[1]), T.z.mul(0.5).add(big.y.mul(0.5)).pow(1.4)), other = mix(tone(soil.alt[0]), tone(soil.alt[1]), T.z.mul(0.4).add(big.x.mul(0.6)));
  let col = mix(rock, scrub, flat.mul(smoothstep(soil.patchy, soil.patchy + 0.35, big.x.add(T.w.sub(0.75)))).clamp(0, 1)) as unknown as N3; col = mix(col, other, alt) as unknown as N3;
  const rough = mix(mix(float(0.62), float(0.9), flat), float(soil.altRough ?? 0.92), alt) as unknown as N1, cav = smoothstep(0.52, 0.80, T.w).mul(0.6).add(0.4) as unknown as N1;
  if (near) return trackLit({ color: col, rough, normal: N as unknown as N3, ao: cav }, {}, { soak: 0.8 }); const m = new THREE.MeshStandardNodeMaterial(), wet = U.wet.mul(0.8);
  const high = soil.snowline ? smoothstep(soil.snowline - 40, soil.snowline + 90, P.y.add(big.x.mul(120)).add(T.z.mul(30))).mul(smoothstep(0.30, 0.62, n.y.add(T.z.sub(0.5).mul(0.3)))) : float(0), lie = snowOn(N as unknown as N3, P as unknown as N3, 0.42).max(high) as unknown as N1, c2 = mix(col.mul(mix(float(1.34), float(1), wet)), vec3(0.70, 0.75, 0.83), lie) as unknown as N3;
  m.normalNode = (N as unknown as N3).transformDirection(cameraViewMatrix); m.colorNode = c2; m.roughnessNode = mix(rough.add(0.1).min(0.96), float(0.8), lie); m.aoNode = cav; m.emissiveNode = c2.mul(SKYFILL).mul(cav).mul(0.9); return m;
}

/** The ground as tiles: small triangles near the road, bigger ones further off, each with a skirt so no gap shows between them. */
export function buildTerrain(land: Land, maps: Maps, soil: Soil, o: { shade?: boolean; far?: number } = {}) {
  const g = new THREE.Group(), t = land.t, near = groundMaterial(maps, soil, true), far = groundMaterial(maps, soil, false), C = 80, fine = land.shape.fine ?? 5, T = t.zones.tunnel, [x0, x1, z0, z1] = land.box, X = Math.floor((x0 - 150) / C) * C, Z = Math.floor((z0 - 150) / C) * C, nx = Math.ceil((x1 + 150 - X) / C), nz = Math.ceil((z1 + 150 - Z) / C);
  const tile = (ax: number, az: number, size: number, n: number, mat: THREE.Material, sink: (x: number, z: number) => number, holes: boolean) => {
    const c = size / n, W = n + 3, H = new Float32Array(W * W), at: (Near | null)[] = []; for (let j = -1, k = 0; j <= n + 1; j++) for (let i = -1; i <= n + 1; i++, k++) { const x = ax + i * c, z = az + j * c; H[k] = land.y(x, z) - sink(x, z); }
    const V = (n + 1) * (n + 1), rim = 4 * n, p = new Float32Array((V + rim) * 3), nr = new Float32Array((V + rim) * 3), tr = new Float32Array((V + rim) * 2), so = new Float32Array(V + rim), cut = new Uint8Array(V), idx: number[] = [];
    for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++, k++) {
      const x = ax + i * c, z = az + j * c, q = land.near(x, z), h = (a: number, b: number) => H[(j + 1 + b) * W + i + 1 + a], y = h(0, 0); at.push(q); p[k * 3] = x; p[k * 3 + 1] = y; p[k * 3 + 2] = z; tr[k * 2] = q ? t.lampAt(q.s) : 0; tr[k * 2 + 1] = 1; so[k] = land.shape.soil?.(x, z, y, q) ?? 0; cut[k] = holes && T && q && q.dist < 9.2 && q.s > T[0] - 5 && q.s < T[1] + 5 ? 1 : 0;
      // Slopes read from all eight neighbours: steep cliffs shade as rock instead of showing the grid as pleats
      const dx = (h(-1, -1) + 2 * h(-1, 0) + h(-1, 1) - h(1, -1) - 2 * h(1, 0) - h(1, 1)) / 8, dz = (h(-1, -1) + 2 * h(0, -1) + h(1, -1) - h(-1, 1) - 2 * h(0, 1) - h(1, 1)) / 8, l = Math.hypot(dx, c, dz); nr[k * 3] = dx / l; nr[k * 3 + 1] = c / l; nr[k * 3 + 2] = dz / l;
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, d = a + n + 1, e = d + 1; if (cut[a] || cut[b] || cut[d] || cut[e]) continue; if ((i + j) % 2) idx.push(a, d, b, b, d, e); else idx.push(a, d, e, a, e, b); }
    const k = V; const ring: number[] = []; for (let i = 0; i < n; i++) ring.push(i); for (let j = 0; j < n; j++) ring.push(j * (n + 1) + n); for (let i = n; i > 0; i--) ring.push(n * (n + 1) + i); for (let j = n; j > 0; j--) ring.push(j * (n + 1));
    ring.forEach((a, r) => { const v = k + r; p[v * 3] = p[a * 3]; p[v * 3 + 1] = p[a * 3 + 1] - c * 0.9; p[v * 3 + 2] = p[a * 3 + 2]; nr.set(nr.subarray(a * 3, a * 3 + 3), v * 3); tr.set(tr.subarray(a * 2, a * 2 + 2), v * 2); so[v] = so[a]; const b = ring[(r + 1) % rim], w = k + ((r + 1) % rim); if (!cut[a] && !cut[b]) idx.push(a, b, v, b, w, v); });
    const G = new THREE.BufferGeometry(); G.setAttribute("position", new THREE.BufferAttribute(p, 3)); G.setAttribute("normal", new THREE.BufferAttribute(nr, 3)); G.setAttribute("track", new THREE.BufferAttribute(tr, 2)); G.setAttribute("soil", new THREE.BufferAttribute(so, 1)); G.setIndex(idx); const m = new THREE.Mesh(G, mat); m.receiveShadow = !!o.shade; m.castShadow = !!o.shade; m.layers.enable(STILL); m.matrixAutoUpdate = false; g.add(m);
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const ax = X + i * C, az = Z + j * C, q = land.near(ax + C / 2, az + C / 2), d = q ? q.dist - C * 0.71 : 200; tile(ax, az, C, Math.round(C / (d < 34 ? fine : d < 95 ? Math.max(fine, 5) : 10)), near, () => 0, true); }
  const reach = o.far ?? 1480, F = 640, fx0 = X - reach, fz0 = Z - reach, x9 = X + nx * C, z9 = Z + nz * C, sink = (x: number, z: number) => (x > X + 8 && x < x9 - 8 && z > Z + 8 && z < z9 - 8 ? 26 : 0); for (let az = fz0; az < z9 + reach; az += F) for (let ax = fx0; ax < x9 + reach; ax += F) { if (ax > X && ax + F < x9 && az > Z && az + F < z9) continue; tile(ax, az, F, 16, far, sink, false); }
  // Verge: ties the edge of the tarmac to the hillside
  const ok = (s: number) => !inZone(t, s, "tunnel", 1) && !inZone(t, s, "bridge", 2), edge = (sg: number) => (s: number): [number, number][] => { const pts = [7.75, 8.6, 10.5, 12.5, 15, 18.5, 23].map((d, i): [number, number] => { const q = place(t, s, sg * d, 0); return [sg * d, i < 2 ? -0.02 * i : lerp(-0.05, land.y(q.x, q.z) + 0.16 - q.y, Math.min(1, (d - 8.6) / 4))]; }); return sg > 0 ? pts : pts.reverse(); };
  let a = -1; for (let s = 0; s <= t.length + 1; s += 3) { const on = s <= t.length && ok(s); if (on && a < 0) a = s; if (!on && a >= 0) { for (const sg of [1, -1]) for (const m of chunks(t, 300, (q, x, y) => q.sweep(edge(sg), x, y, 3), near, a, Math.min(s, t.length))) { const P = m.geometry.getAttribute("position"), so = new Float32Array(P.count); if (land.shape.soil) for (let i = 0; i < P.count; i++) so[i] = land.shape.soil(P.getX(i), P.getZ(i), P.getY(i), land.near(P.getX(i), P.getZ(i))); m.geometry.setAttribute("soil", new THREE.BufferAttribute(so, 1)); g.add(m); } a = -1; } }
  return g;
}
