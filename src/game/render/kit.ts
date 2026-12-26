import * as THREE from "three/webgpu";
import { attribute, float, mix, normalWorld, positionWorld, smoothstep, texture, vec2, vec3 } from "three/tsl";
import { place, sampleAt, type Track } from "../sim/track";
import { STILL } from "./lights";
import { trackLit, U, type Maps, type Takes } from "./shading";
type N1 = THREE.Node<"float">; type N3 = THREE.Node<"vec3">;
export type Paint = string | THREE.Color | [number, number, number];
/** rough, metal and glow of a painted part. Glow above 0 shines by itself. */
export type Skin = { rough?: number; metal?: number; glow?: number };
const cache = new Map<string, [number, number, number]>();
export const rgb = (c: Paint): [number, number, number] => { if (Array.isArray(c)) return c; if (c instanceof THREE.Color) return [c.r, c.g, c.b]; let q = cache.get(c); if (!q) { const k = new THREE.Color(c); cache.set(c, (q = [k.r, k.g, k.b])); } return q; };

/**
 * A box of simple shapes in world space that all share one material: houses, boats, stalls, poles.
 * Set a spot with `at`, then add shapes in local metres: x to the right, y up, z towards the viewer.
 */
export class Kit {
  p: number[] = []; n: number[] = []; c: number[] = []; k: number[] = []; t: number[] = []; i: number[] = []; private m = new THREE.Matrix4(); private li = 0; private sky = 1; private v = new THREE.Vector3(); private stack: THREE.Matrix4[] = [];
  constructor(public track?: Track) {}
  at(x: number, y: number, z: number, yaw = 0, scale = 1, li = 0, sky = 1) { this.m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(scale, scale, scale)); this.li = li; this.sky = sky; return this; }
  /** Beside the road, facing it: s metres along, d metres to the left. */
  side(s: number, d: number, h = 0, turn = 0, scale = 1, y?: number) { const t = this.track!, q = place(t, s, d, h), f = sampleAt(t, s); return this.at(q.x, y ?? q.y, q.z, Math.atan2(f.tx, f.tz) + (d > 0 ? -Math.PI / 2 : Math.PI / 2) + turn, scale, t.lampAt(s)); }
  push(x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0, scale = 1) { this.stack.push(this.m.clone()); this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, "YXZ")), new THREE.Vector3(scale, scale, scale))); return this; }
  pop() { this.m = this.stack.pop()!; return this; }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: [number, number, number], s: Skin) {
    const e = this.m.elements, v = this.v.set(x, y, z).applyMatrix4(this.m); this.p.push(v.x, v.y, v.z); const a = e[0] * nx + e[4] * ny + e[8] * nz, b = e[1] * nx + e[5] * ny + e[9] * nz, d = e[2] * nx + e[6] * ny + e[10] * nz, l = Math.hypot(a, b, d) || 1; this.n.push(a / l, b / l, d / l); this.c.push(...c); this.k.push(s.rough ?? 0.7, s.metal ?? 0, s.glow ?? 0); this.t.push(this.li, this.sky); return this.p.length / 3 - 1;
  }
  /** Four corners, anticlockwise as you look at the face. */
  quad(a: number[], b: number[], c: number[], d: number[], col: Paint, s: Skin = {}, both = false) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], k = rgb(col), q = [a, b, c, d].map((v) => this.vert(v[0], v[1], v[2], n[0], n[1], n[2], k, s)); this.i.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    if (both) { const r = [a, b, c, d].map((v) => this.vert(v[0], v[1], v[2], -n[0], -n[1], -n[2], k, s)); this.i.push(r[0], r[2], r[1], r[0], r[3], r[2]); } return this;
  }
  tri(a: number[], b: number[], c: number[], col: Paint, s: Skin = {}, both = false) { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], k = rgb(col), q = [a, b, c].map((v) => this.vert(v[0], v[1], v[2], n[0], n[1], n[2], k, s)); this.i.push(...q); if (both) { const r = [a, b, c].map((v) => this.vert(v[0], v[1], v[2], -n[0], -n[1], -n[2], k, s)); this.i.push(r[0], r[2], r[1]); } return this; }
  /** Centre of the base at (x, y, z). `top` narrows the upper face. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, col: Paint, s: Skin = {}, top = 1, bottom = false) {
    const a = w / 2, b = d / 2, A = a * top, B = b * top, y1 = y + h, P = [[x - a, y, z + b], [x + a, y, z + b], [x + a, y, z - b], [x - a, y, z - b], [x - A, y1, z + B], [x + A, y1, z + B], [x + A, y1, z - B], [x - A, y1, z - B]];
    this.quad(P[0], P[1], P[5], P[4], col, s).quad(P[1], P[2], P[6], P[5], col, s).quad(P[2], P[3], P[7], P[6], col, s).quad(P[3], P[0], P[4], P[7], col, s).quad(P[4], P[5], P[6], P[7], col, s); if (bottom) this.quad(P[3], P[2], P[1], P[0], col, s); return this;
  }
  /** Upright tube or cone, r0 at the foot and r1 at the top. */
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, col: Paint, sides = 8, s: Skin = {}, cap = true) {
    const k = rgb(col), sl = (r0 - r1) / (h || 1), a: number[] = [], b: number[] = []; for (let i = 0; i <= sides; i++) { const q = (i / sides) * Math.PI * 2, c = Math.cos(q), d = Math.sin(q); a.push(this.vert(x + c * r0, y, z + d * r0, c, sl, d, k, s)); b.push(this.vert(x + c * r1, y + h, z + d * r1, c, sl, d, k, s)); }
    for (let i = 0; i < sides; i++) this.i.push(a[i], b[i], a[i + 1], a[i + 1], b[i], b[i + 1]); if (cap && r1 > 0.001) { const o = this.vert(x, y + h, z, 0, 1, 0, k, s), e: number[] = []; for (let i = 0; i <= sides; i++) { const q = (i / sides) * Math.PI * 2; e.push(this.vert(x + Math.cos(q) * r1, y + h, z + Math.sin(q) * r1, 0, 1, 0, k, s)); } for (let i = 0; i < sides; i++) this.i.push(o, e[i + 1], e[i]); } return this;
  }
  /** Straight round bar between two points. */
  bar(a: number[], b: number[], r: number, col: Paint, sides = 5, s: Skin = {}, r1 = r) {
    const k = rgb(col), d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length() || 1; d.divideScalar(L); const u = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), v = new THREE.Vector3().crossVectors(d, u).normalize(); u.crossVectors(v, d); const A: number[] = [], B: number[] = []; for (let i = 0; i <= sides; i++) { const q = (i / sides) * Math.PI * 2, c = Math.cos(q), e = Math.sin(q), nx = v.x * c + u.x * e, ny = v.y * c + u.y * e, nz = v.z * c + u.z * e; A.push(this.vert(a[0] + nx * r, a[1] + ny * r, a[2] + nz * r, nx, ny, nz, k, s)); B.push(this.vert(b[0] + nx * r1, b[1] + ny * r1, b[2] + nz * r1, nx, ny, nz, k, s)); }
    for (let i = 0; i < sides; i++) this.i.push(A[i], A[i + 1], B[i], B[i], A[i + 1], B[i + 1]); return this;
  }
  /** Rope or cable sagging between two points. */
  sag(a: number[], b: number[], drop: number, r: number, col: Paint, parts = 8, s: Skin = {}) { let p = a; for (let i = 1; i <= parts; i++) { const f = i / parts, q = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - drop * 4 * f * (1 - f), a[2] + (b[2] - a[2]) * f]; this.bar(p, q, r, col, 3, s); p = q; } return this; }
  /** Round body from [radius, height] pairs. */
  turn(x: number, y: number, z: number, prof: [number, number][], col: Paint, sides = 12, s: Skin = {}) { const k = rgb(col), rows: number[][] = []; prof.forEach(([r, h], j) => { const a = prof[Math.max(0, j - 1)], b = prof[Math.min(prof.length - 1, j + 1)], dr = b[0] - a[0], dh = b[1] - a[1], l = Math.hypot(dr, dh) || 1, row: number[] = []; for (let i = 0; i <= sides; i++) { const q = (i / sides) * Math.PI * 2, c = Math.cos(q), e = Math.sin(q); row.push(this.vert(x + c * r, y + h, z + e * r, (c * dh) / l, -dr / l, (e * dh) / l, k, s)); } rows.push(row); }); for (let j = 1; j < rows.length; j++) for (let i = 0; i < sides; i++) this.i.push(rows[j - 1][i], rows[j][i], rows[j - 1][i + 1], rows[j - 1][i + 1], rows[j][i], rows[j][i + 1]); return this; }
  /** Pitched roof over a w by d plan. Hip roofs slope on all four sides. */
  roof(x: number, y: number, z: number, w: number, h: number, d: number, col: Paint, hip = 0, over = 0.35, s: Skin = {}, gable?: Paint) {
    const a = w / 2 + over, b = d / 2 + over, e = -over * (h / (d / 2)), r = w / 2 + over - hip * (w / 2), t = 0.09, P = [[x - a, y + e, z + b], [x + a, y + e, z + b], [x + a, y + e, z - b], [x - a, y + e, z - b]], L = [x - r, y + h, z], R = [x + r, y + h, z];
    this.quad(P[0], P[1], R, L, col, s).quad(P[2], P[3], L, R, col, s); if (hip) this.tri(P[1], P[2], R, col, s).tri(P[3], P[0], L, col, s); const down = (p: number[]) => [p[0], p[1] - t, p[2]]; this.quad(down(P[0]), down(P[1]), P[1], P[0], col, s).quad(down(P[2]), down(P[3]), P[3], P[2], col, s).quad(down(L), down(R), down(P[1]), down(P[0]), col, s).quad(down(R), down(L), down(P[3]), down(P[2]), col, s);
    if (!hip && gable) { const g = w / 2, k = d / 2; this.tri([x + g, y, z + k], [x + g, y, z - k], [x + g, y + h, z], gable, s).tri([x - g, y, z - k], [x - g, y, z + k], [x - g, y + h, z], gable, s); this.quad(down(P[1]), down(R), R, P[1], col, s).quad(down(R), down(P[2]), P[2], R, col, s).quad(down(L), down(P[0]), P[0], L, col, s).quad(down(P[3]), down(L), L, P[3], col, s); } return this;
  }
  get size() { return this.i.length; }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute("skin", new THREE.Float32BufferAttribute(this.k, 3)); g.setAttribute("track", new THREE.Float32BufferAttribute(this.t, 2)); g.setIndex(this.i); return g; }
  mesh(m: THREE.Material, shade = false) { const x = new THREE.Mesh(this.geometry(), m); x.castShadow = shade; x.receiveShadow = true; x.layers.enable(STILL); x.matrixAutoUpdate = false; return x; }
}
/** Paint for kits: colours on the corners, with dirt that gathers low down and runs down walls, so nothing looks like a plain box. */
export function kitPaint(maps: Maps, o: { dirt?: number; takes?: Takes; both?: boolean } = {}) {
  const c = attribute<"vec3">("color", "vec3"), k = attribute<"vec3">("skin", "vec3"), P = positionWorld, side = normalWorld.y.abs().oneMinus(), n = texture(maps.noise, vec2(P.x.add(P.z).mul(0.37), P.y.mul(0.09))), m = texture(maps.noise, P.xz.mul(0.31).add(P.y.mul(0.17))), dirt = o.dirt ?? 0.5, plain = smoothstep(0.02, 0.0, k.z);
  const worn = mix(float(1), n.x.mul(0.55).add(0.62).mul(m.y.mul(0.35).add(0.78)), plain.mul(dirt)).mul(mix(float(1), mix(float(1), n.y.mul(0.5).add(0.62), side), dirt));
  return trackLit({ color: c.mul(worn) as unknown as N3, rough: k.x.add(m.x.sub(0.5).mul(0.12)).clamp(0.05, 1) as unknown as N1, metal: k.y as unknown as N1, emissive: c.mul(k.z).mul(mix(float(0.55), float(1), U.night)) as unknown as N3 }, { side: o.both ? THREE.DoubleSide : THREE.FrontSide }, { soak: 0.6, ...o.takes }); void vec3;
}
/** Splits what is built along the road into pieces, so only what is in view is drawn. */
export class Kits {
  list: Kit[] = []; constructor(public track: Track, public span = 180) {}
  near(s: number) { const i = Math.floor((((s % this.track.length) + this.track.length) % this.track.length) / this.span); return (this.list[i] ??= new Kit(this.track)); }
  build(m: THREE.Material, shade = false) { const g = new THREE.Group(); for (const k of this.list) if (k?.size) g.add(k.mesh(m, shade)); return g; }
}
