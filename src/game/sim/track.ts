import { CatmullRomCurve3, Vector3 } from "three";

/** Everything in the world is placed from this one closed curve: x is left, y is up, z is forward at the start line. */
const P: [number, number, number][] = [
  [0, 2, 0], [0, 2, 260], [0, 3, 520], [8, 6, 740], [70, 11, 890], [190, 18, 950], [310, 25, 900], [360, 31, 790], [430, 37, 700], [545, 42, 700], [640, 45, 640], [655, 45, 540],
  [590, 42, 470], [470, 37, 440], [405, 32, 360], [430, 26, 250], [480, 20, 130], [450, 14, 20], [350, 9, -60], [290, 6, -160], [200, 4, -255], [80, 2.5, -265], [8, 2, -170],
];
export const ROAD = 6, WALL = 7.6;
/** Stretches with their own scenery, in metres from the start line. */
export const ZONES = { tunnel: [835, 1085], bridge: [2185, 2395], stand: [-150, 215], sea: [-260, 760] } as const;

export type Sample = { x: number; y: number; z: number; tx: number; ty: number; tz: number; k: number; bank: number };
export type Track = { length: number; step: number; n: number; samples: Sample[]; lamps: Lamp[]; lampAt: (s: number) => number };
export type Lamp = { s: number; x: number; y: number; z: number; power: number; tunnel: boolean };

export function buildTrack(step = 1): Track {
  const curve = new CatmullRomCurve3(P.map((p) => new Vector3(...p)), true, "centripetal");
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
  const track = { length, step: ds, n, samples, lamps: [] as Lamp[], lampAt: (() => 0) as (s: number) => number };

  // Lamps: wide gaps outside so light comes in pools, close together in the tunnel so it strobes
  const [t0, t1] = ZONES.tunnel, add = (s: number, d: number, h: number, power: number, tunnel: boolean) => { const p = place(track, s, d, h); track.lamps.push({ s, ...p, power, tunnel }); };
  const outA = Math.round(t0 / 28), outB = Math.round((length - t1) / 28);
  for (let i = 0; i < outA; i++) add((i + 0.5) * (t0 / outA), -5.0, 7.6, 1, false);
  const inn = Math.round((t1 - t0) / 13); for (let i = 0; i < inn; i++) add(t0 + (i + 0.5) * ((t1 - t0) / inn), 0, 6.35, 0.36, true);
  for (let i = 0; i < outB; i++) add(t1 + (i + 0.5) * ((length - t1) / outB), -5.0, 7.6, 1, false);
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
