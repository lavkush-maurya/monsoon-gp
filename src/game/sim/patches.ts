/** Hollows in the road. In the rain they fill, in the cold they freeze, and they never move, so a rider can learn them. */
export type Patch = { s: number; d: number; along: number; across: number; ice: boolean };

const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
export function layPatches(length: number, seed: number, keepOut: (s: number) => boolean): Patch[] {
  const r = rng(seed * 7919 + 13), out: Patch[] = [];
  for (const ice of [false, true]) for (let s = 150 + r() * 40; s < length - 90; s += 58 + r() * 74) { const q = { s, d: (r() * 2 - 1) * 4.4, along: (ice ? 6 : 4) + r() * (ice ? 8 : 6), across: (ice ? 1.1 : 0.9) + r() * 1.3, ice }; if (!keepOut(s)) out.push(q); }
  return out.sort((a, b) => a.s - b.s);
}
/** How deep into a hollow a point is, 0 to 1. */
export const depth = (q: Patch, ds: number, d: number) => Math.max(0, 1 - (ds / q.along) ** 2 - ((d - q.d) / q.across) ** 2);

/** The deepest puddle and ice at one spot. Patches are sorted by distance, so only near ones are looked at. */
export function under(list: Patch[], length: number, s: number, d: number, out: { pool: number; ice: number }) {
  out.pool = out.ice = 0; let a = 0, b = list.length; while (a < b) { const m = (a + b) >> 1; if (list[m].s < s - 16) a = m + 1; else b = m; }
  for (let i = a; i < list.length && list[i].s < s + 16; i++) { const k = depth(list[i], s - list[i].s, d); if (list[i].ice) out.ice = Math.max(out.ice, k); else out.pool = Math.max(out.pool, k); }
  void length; return out;
}
