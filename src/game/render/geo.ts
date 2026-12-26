import * as THREE from "three/webgpu";
import type { Zones } from "../maps";
import { place, sampleAt, within, wrap, type Track } from "../sim/track";

/** How much open sky a point at s can see: 1 outside, close to 0 in the middle of the tunnel. */
export function skyAt(t: Track, s: number) {
  if (!t.zones.tunnel) return 1; const [a, b] = t.zones.tunnel; s = wrap(t, s); if (s < a || s > b) return 1; return Math.max(0.025, Math.exp(-Math.min(s - a, b - s) / 8));
}
export const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/** Collects triangles that all share one material. uv is in metres; `track` carries lamp index and sky. */
export class Geo {
  p: number[] = []; n: number[] = []; u: number[] = []; t: number[] = []; c: number[] = []; i: number[] = [];
  constructor(public track: Track) {}
  get count() { return this.p.length / 3; }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, li: number, sky: number, c: [number, number, number] = [1, 1, 1]) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, v); this.t.push(li, sky); this.c.push(...c); return this.count - 1; }

  /** Sweep a cross-section (d, h points) along the road from s0 to s1. Facets get their own normals when `hard`. */
  sweep(prof: (s: number) => [number, number][], s0: number, s1: number, step: number, o: { hard?: boolean; flip?: boolean; color?: [number, number, number] } = {}) {
    const n = Math.max(1, Math.round((s1 - s0) / step)), t = this.track; let prev: number[] = [], last = -1e9;
    for (let a = 0; a <= n; a++) {
      const s = s0 + ((s1 - s0) * a) / n, pts = prof(s), row: number[] = []; let li = t.lampAt(s); while (li < last - 1) li += t.lamps.length; last = li;
      const f = sampleAt(t, s), l = Math.hypot(f.tx, f.tz), sx = f.tz / l, sz = -f.tx / l, cb = Math.cos(f.bank), sb = Math.sin(f.bank), sky = skyAt(t, s); let run = 0;
      const put = (i: number, dn: number, hn: number) => { const [d, h] = pts[i], q = place(t, s, d, h), m = Math.hypot(dn, hn) || 1, e = o.flip ? -1 : 1, nd = (dn / m) * e, nh = (hn / m) * e; row.push(this.vert(q.x, q.y, q.z, sx * nd * cb + sx * nh * sb, nh * cb - nd * sb, sz * nd * cb + sz * nh * sb, run, s, li, sky, o.color)); };
      const nrm = (i: number) => [-(pts[i + 1][1] - pts[i][1]), pts[i + 1][0] - pts[i][0]] as const;
      for (let i = 0; i < pts.length; i++) {
        if (i) run += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        if (o.hard) { if (i) put(i, ...nrm(i - 1)); if (i < pts.length - 1) put(i, ...nrm(i)); }
        else { const A = i ? nrm(i - 1) : nrm(i), B = i < pts.length - 1 ? nrm(i) : A, la = Math.hypot(...A) || 1, lb = Math.hypot(...B) || 1; put(i, A[0] / la + B[0] / lb, A[1] / la + B[1] / lb); }
      }
      if (a) for (let i = 0; i < row.length - 1; i += o.hard ? 2 : 1) { const [A, B, C, D] = [prev[i], prev[i + 1], row[i], row[i + 1]]; if (o.flip) this.i.push(A, B, C, B, D, C); else this.i.push(A, C, B, B, C, D); }
      prev = row;
    }
    return this;
  }
  /** A box standing on the road frame at (s, d, h), sized along (left, up, forward). */
  box(s: number, d: number, h: number, w: number, hh: number, l: number, o: { yaw?: number; color?: [number, number, number]; roll?: number } = {}) {
    const f = sampleAt(this.track, s), c = place(this.track, s, d, h), y = Math.atan2(f.tx, f.tz) + (o.yaw ?? 0), m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.asin(f.ty), y, o.roll ?? 0, "YXZ")), li = this.track.lampAt(s), sky = skyAt(this.track, s), v = new THREE.Vector3(), nn = new THREE.Vector3();
    for (const [ax, sg] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]] as const) {
      const e = [w / 2, hh / 2, l / 2], b = (ax + 1) % 3, g = (ax + 2) % 3, id: number[] = [];
      for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const a = [0, 0, 0]; a[ax] = sg * e[ax]; a[b] = p * e[b]; a[g] = q * e[g]; v.fromArray(a).applyMatrix4(m); const na = [0, 0, 0]; na[ax] = sg; nn.fromArray(na).applyMatrix4(m); id.push(this.vert(c.x + v.x, c.y + v.y, c.z + v.z, nn.x, nn.y, nn.z, p * e[b], q * e[g], li, sky, o.color)); }
      if (sg > 0) this.i.push(id[0], id[1], id[2], id[0], id[2], id[3]); else this.i.push(id[0], id[2], id[1], id[0], id[3], id[2]);
    }
    return this;
  }
  /** A flat picture facing back down the track (or sideways), with 0 to 1 uv inside a cell of an atlas. */
  card(s: number, d: number, h: number, w: number, hh: number, yaw: number, cell: [number, number, number, number], color?: [number, number, number]) {
    const f = sampleAt(this.track, s), c = place(this.track, s, d, h), y = Math.atan2(f.tx, f.tz) + yaw, li = this.track.lampAt(s), sky = skyAt(this.track, s), rx = -Math.cos(y), rz = Math.sin(y), nx = -Math.sin(y), nz = -Math.cos(y), [u0, v0, u1, v1] = cell;
    const id = ([[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]] as const).map(([a, b, u, v]) => this.vert(c.x + rx * a * w * 0.5, c.y + (b * hh) / 2, c.z + rz * a * w * 0.5, nx, 0, nz, u, v, li, sky, color)); this.i.push(id[0], id[1], id[2], id[0], id[2], id[3]); return this;
  }
  build() {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute("track", new THREE.Float32BufferAttribute(this.t, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g;
  }
  mesh(m: THREE.Material, o: { cast?: boolean; receive?: boolean } = {}) { const x = new THREE.Mesh(this.build(), m); x.castShadow = !!o.cast; x.receiveShadow = o.receive ?? true; x.matrixAutoUpdate = false; return x; }
}
/** Cuts a long mesh into chunks along the track so what is behind the camera is skipped. */
export function chunks(t: Track, size: number, make: (g: Geo, a: number, b: number) => void, m: THREE.Material, s0 = 0, s1 = t.length, o?: { cast?: boolean; receive?: boolean }) {
  const out: THREE.Mesh[] = [], n = Math.max(1, Math.round((s1 - s0) / size));
  for (let i = 0; i < n; i++) { const g = new Geo(t); make(g, s0 + ((s1 - s0) * i) / n, s0 + ((s1 - s0) * (i + 1)) / n); if (g.i.length) out.push(g.mesh(m, o)); }
  return out;
}
export const inZone = (t: Track, s: number, z: keyof Zones, pad = 0) => { const q = t.zones[z]; return q ? within(t, s, q, pad) : false; };
