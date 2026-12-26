import { gap, place, sampleAt, WALL } from "../sim/track";
import { inZone } from "./geo";
import { bigUV } from "./signs";
import type { Ctx } from "./world";

/** Size of a big board, and how high its lower edge stands above the road. FAR is where the camera stands when you write your own. */
const W = 12, H = 6, UP = 2.7; export const FAR = 20.6, ASIDE = 0.265;
type Spot = { s: number; d: number; x: number; z: number; yaw: number; road: number; ground: number };
/**
 * Big boards on steel legs. They stand where riders look anyway: straight ahead at the end of a straight, and along the long ones.
 * Every spot is taken before houses and trees are placed, so nothing grows in front of them. Returns the board that shows the poster you are writing: the nearest to the start line with a clear view.
 */
export function buildHoardings(c: Ctx) {
  const { t, land } = c, spots: Spot[] = [], sea = land.shape.sea !== undefined ? 0.4 : -1e9;
  /** Everything thin that could cut a poster in two on the page where you write it: lamp posts and the legs of the start gantry. */
  const posts = [...(c.day ? [] : t.lamps.filter((l) => !l.tunnel).flatMap((l) => [place(t, l.s, -8.7), place(t, l.s, -7.2)])), place(t, 0, 8.7), place(t, 0, -8.7)];
  /** Nothing stands between that page's camera and the board: no post, and no rising ground. */
  const open = (q: Spot) => { const sn = Math.sin(q.yaw), cs = Math.cos(q.yaw), top = Math.max(q.road, q.ground) + UP; for (let f = 2; f <= FAR + 1; f += 2.5) { const u = -ASIDE * f, y = land.y(q.x + sn * f + cs * u, q.z + cs * f - sn * u); if (y > top - 0.4) return false; } return !posts.some((l) => { const x = l.x - q.x, z = l.z - q.z, f = x * sn + z * cs, u = x * cs - z * sn; return f > 0.5 && f < FAR + 1.5 && Math.abs(u + ASIDE * f) < (W / 2 + 1) * Math.max(0, 1 - f / FAR) + 0.7; }); };
  /** A board `d` metres from the middle of the road, turned towards riders who are still `back` metres away. `clear` also asks for an open view from the writing page. */
  const stand = (s: number, d: number, back: number, room = 150, clear = false) => {
    const n = ((s % t.length) + t.length) % t.length; if (inZone(t, n, "tunnel", 34) || inZone(t, n, "bridge", 16) || inZone(t, n - back * 0.6, "tunnel", 4) || (d > 0 && inZone(t, n, "stand", 16)) || spots.some((q) => Math.abs(gap(t, q.s, n)) < room)) return false;
    const p = place(t, n, d), eye = place(t, n - back, 0), yaw = Math.atan2(eye.x - p.x, eye.z - p.z), cs = Math.cos(yaw), sn = Math.sin(yaw), road = sampleAt(t, n).y; let lo = 1e9, hi = -1e9;
    for (const u of [-0.5, -0.25, 0, 0.25, 0.5]) { const x = p.x + u * W * cs, z = p.z - u * W * sn, q = land.near(x, z), y = land.y(x, z); if (!q || q.dist < WALL + 1.1) return false; lo = Math.min(lo, y); hi = Math.max(hi, y); }
    if (lo < Math.max(sea, road - 6) || hi > road + 2 || c.built(p.x, p.z, 5)) return false;
    const spot = { s: n, d, x: p.x, z: p.z, yaw, road, ground: lo }; if (clear && !open(spot)) return false;
    // Keep the board's own ground free, and the view from the road
    c.claim(p.x, p.z, 6.4); for (const m of [7, 14, 22]) { const x = p.x + sn * m, z = p.z + cs * m, q = land.near(x, z); if (q && q.dist > WALL + 0.5) c.claim(x, z, 5); } spots.push(spot); return true;
  };
  // One just after the start line, on the side without the grandstand
  for (const s of [32, 38, 44, 50, 56, 62, 28, 68, 76, 84]) if ([15, 16, 18].some((d) => stand(s, -d, 46, 150, true))) break;
  const bends: { s: number; side: number }[] = []; for (let i = 1; i < t.n; i++) { const k = t.samples[i].k; if (Math.abs(k) > 1 / 120 && Math.abs(t.samples[i - 1].k) <= 1 / 120) bends.push({ s: i * t.step, side: -Math.sign(k) }); }
  for (const b of bends) for (const [m, o] of [[22, 8.6], [30, 9], [14, 10], [38, 9.4]]) if (stand(b.s + m, b.side * (WALL + o), 85, 170)) break;
  for (let s = 180, k = 0; s < t.length - 90; s += 22) if (Math.abs(sampleAt(t, s).k) < 1 / 260 && stand(s, (k % 2 ? 1 : -1) * (WALL + 8.2), 66, 270)) k++;

  const near = (q: Spot) => Math.abs(gap(t, 0, q.s)), first = [...spots].sort((a, b) => near(a) - near(b)).find(open) ?? null, steel = "#5d6268", dark = "#23262b"; [...(first ? [first] : []), ...spots.filter((q) => q !== first).sort((a, b) => a.s - b.s)].forEach((q, i) => {
    const y = Math.max(q.road, q.ground) + UP, leg = y - q.ground + 1.4, li = t.lampAt(q.s), k = c.kits.near(q.s).at(q.x, y, q.z, q.yaw, 1, li), metal = { rough: 0.45, metal: 0.6 };
    k.box(0, -0.14, -0.2, W + 0.28, H + 0.28, 0.22, dark, { rough: 0.6 }, 1, true); for (const [x, w] of [[0, W + 0.28]]) { k.box(x, H, -0.02, w, 0.14, 0.2, steel, metal, 1, true).box(x, -0.14, -0.02, w, 0.14, 0.2, steel, metal, 1, true); } for (const x of [-1, 1]) k.box(x * (W / 2 + 0.07), 0, -0.02, 0.14, H, 0.2, steel, metal);
    for (const x of [-4.3, 0, 4.3]) { k.box(x, -leg, -0.52, 0.28, leg + H * 0.86, 0.28, steel, metal).bar([x, H * 0.62, -0.6], [x, -leg * 0.8, -2.7], 0.07, steel, 5, metal).bar([x, -0.1, -0.6], [x, -leg * 0.42, -1.7], 0.05, steel, 4, metal); }
    // The walkway for the painters, and the lamps that light the board from below
    k.box(0, -0.62, 0.62, W, 0.07, 0.72, dark, { rough: 0.8 }, 1, true); for (const z of [0.98]) { k.bar([-W / 2, -0.12, z], [W / 2, -0.12, z], 0.025, steel, 4, metal).bar([-W / 2, -0.36, z], [W / 2, -0.36, z], 0.02, steel, 4, metal); for (let x = -W / 2; x <= W / 2 + 0.01; x += W / 8) k.bar([x, -0.6, z], [x, -0.12, z], 0.025, steel, 4, metal); }
    for (const x of [-4.8, -1.6, 1.6, 4.8]) k.bar([x, -0.55, 0.98], [x, -0.3, 1.5], 0.03, steel, 4, metal).box(x, -0.34, 1.52, 0.62, 0.13, 0.24, "#fff0cc", { glow: c.day ? 0 : 3.4, rough: 0.4 }, 1, true);
    c.big.add(q.x + Math.sin(q.yaw) * 0.03, y + H / 2, q.z + Math.cos(q.yaw) * 0.03, W, H, q.yaw, bigUV(i), c.day ? 0 : [1.75, 0.75], li);
  });
  return first && { x: first.x, y: Math.max(first.road, first.ground) + UP + H / 2, z: first.z, yaw: first.yaw };
}
