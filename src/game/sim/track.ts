import { CatmullRomCurve3, Vector3 } from "three";
import { MAPS, type MapInfo, type Zones } from "../maps";
import { layPatches, type Patch } from "./patches";

export const ROAD = 6, WALL = 7.6;

export type Sample = { x: number; y: number; z: number; tx: number; ty: number; tz: number; k: number; bank: number };
export type Track = { map: MapInfo; zones: Zones; length: number; step: number; n: number; samples: Sample[]; lamps: Lamp[]; lampAt: (s: number) => number; patches: Patch[] };
export type Lamp = { s: number; x: number; y: number; z: number; power: number; tunnel: boolean };

/** Everything in the world is placed from one closed curve per map: x is left, y is up, z is forward at the start line. */
export function buildTrack(step = 1, map: MapInfo = MAPS.harbour): Track {
  const curve = new CatmullRomCurve3(map.points.map((p) => new Vector3(...p)), true, "centripetal");
  curve.arcLengthDivisions = 8000; curve.updateArcLengths();
  const length = curve.getLength(), n = Math.round(length / step), ds = length / n, pts: Vector3[] = [];
  for (let i = 0; i < n; i++) pts.push(curve.getPointAt(i / n));
  const at = (i: number) => pts[((i % n) + n) % n];
  const raw = pts.map((b, i) => {
    const a = at(i - 4), c = at(i + 4); let d = Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z);
    d = Math.atan2(Math.sin(d), Math.cos(d)); return d / (4 * ds);
  });
  const smooth = (src: number[], r: number) => src.map((_, i) => { let t = 0; for (let j = -r; j <= r; j++) t += src[(i + j + n) % n]; return t / (2 * r + 1); });
  const ks = smooth(raw, 8), bs = smooth(ks, 22).map((k) => Math.max(-0.085, Math.min(0.085, k * 7)));
  const samples = pts.map((p, i) => { const t = at(i + 1).clone().sub(at(i - 1)).normalize(); return { x: p.x, y: p.y, z: p.z, tx: t.x, ty: t.y, tz: t.z, k: ks[i], bank: bs[i] }; });
  const zones = map.zones, dry = (s: number) => !!zones.tunnel && s > zones.tunnel[0] - 12 && s < zones.tunnel[1] + 12, id = map.points.length * 31 + Math.round(length);
  const track: Track = { map, zones, length, step: ds, n, samples, lamps: [], lampAt: () => 0, patches: layPatches(length, id, dry) };

  // Lamps: wide gaps outside so light comes in pools, close together in a tunnel so it strobes
  const { every, power } = map.lamps, side = -5.0, add = (s: number, d: number, h: number, power: number, tunnel: boolean) => { const p = place(track, s, d, h); track.lamps.push({ s, ...p, power, tunnel }); }, row = (from: number, to: number) => { const m = Math.max(1, Math.round((to - from) / every)); for (let i = 0; i < m; i++) add(from + (i + 0.5) * ((to - from) / m), side, 7.6, power, false); };
  if (zones.tunnel) { const [t0, t1] = zones.tunnel, m = Math.round((t1 - t0) / 13); row(0, t0); for (let i = 0; i < m; i++) add(t0 + (i + 0.5) * ((t1 - t0) / m), 0, 6.35, 0.36, true); row(t1, length); } else row(0, length);
  const S = track.lamps.map((l) => l.s), m = S.length;
  track.lampAt = (s) => {
    s = wrap(track, s); if (s < S[0]) return (s - (S[m - 1] - length)) / (S[0] - S[m - 1] + length) - 1;
    let a = 0, b = m; while (b - a > 1) { const c = (a + b) >> 1; if (S[c] <= s) a = c; else b = c; }
    return a + (s - S[a]) / ((a + 1 < m ? S[a + 1] : S[0] + length) - S[a]);
  };
  return track;
}
export const wrap = (t: { length: number }, s: number) => ((s % t.length) + t.length) % t.length;
/** Signed distance from a to b the short way round. */
export const gap = (t: { length: number }, a: number, b: number) => { const g = wrap(t, b - a); return g > t.length / 2 ? g - t.length : g; };
export const within = (t: { length: number }, s: number, [a, b]: readonly [number, number] | readonly number[], pad = 0) => wrap(t, s - a + pad) <= b - a + 2 * pad;

export function sampleAt(t: { length: number; step: number; n: number; samples: Sample[] }, s: number): Sample {
  const u = wrap(t, s) / t.step, i = Math.floor(u) % t.n, f = u - Math.floor(u), a = t.samples[i], b = t.samples[(i + 1) % t.n], m = (p: number, q: number) => p + (q - p) * f;
  return { x: m(a.x, b.x), y: m(a.y, b.y), z: m(a.z, b.z), tx: m(a.tx, b.tx), ty: m(a.ty, b.ty), tz: m(a.tz, b.tz), k: m(a.k, b.k), bank: m(a.bank, b.bank) };
}
/** World position of a point d metres left of the centre line and h above the road. */
export function place(t: Track | { length: number; step: number; n: number; samples: Sample[] }, s: number, d: number, h = 0) {
  const p = sampleAt(t, s), l = Math.hypot(p.tx, p.tz) || 1; return { x: p.x + (p.tz / l) * d, y: p.y - d * Math.tan(p.bank) + h, z: p.z - (p.tx / l) * d };
}
