import { describe, expect, it } from "vitest";
import { Pace, plan, split } from "../src/game/pace";

/** A screen that refreshes every `beat` ms and a graphics card that takes gpu(scale, seconds) ms per frame. */
function show(p: Pace, seconds: number, beat: number | ((s: number) => number), gpu: (scale: number, s: number) => number, wobble = 0) {
  let t = 1000, r = 7; const from = t, frames: { t: number; dt: number }[] = [], b = (s: number) => (typeof beat === "number" ? beat : beat(s)), noise = () => (((r = (r * 16807) % 2147483647) / 2147483647) - 0.5) * wobble;
  while (t - from < seconds * 1000) { const s = (t - from) / 1000, now = b(s), dt = p.tick(t + noise()); if (dt) frames.push({ t, dt }); t += dt ? Math.max(1, Math.ceil(gpu(p.scale, s) / now - 1e-6)) * now : now; }
  const last = (n: number) => frames.filter((f) => f.t > from + (seconds - n) * 1000), gaps = (l: { t: number }[]) => l.slice(1).map((f, i) => f.t - l[i].t), uneven = (l: { t: number }[]) => { const g = gaps(l), m = Math.min(...g); return g.filter((x) => x > m * 1.2).length / g.length; };
  return { frames, last, uneven, fps: (n: number) => last(n).length / n, played: frames.reduce((a, f) => a + f.dt, 0), took: (frames.at(-1)!.t - frames[0].t) / 1000 };
}
const cost = (fixed: number, pixels: number) => ({ c: { fixed, pixels }, gpu: (slow = () => 1) => (k: number, s: number) => (fixed + pixels * k * k) * (slow as (s: number) => number)(s) });

describe("frame pace", () => {
  it("tells fixed cost from the part that shrinks with resolution", () => { const c = split(3 + 8, 3 + 8 * 0.36, 0.36); expect(c.fixed).toBeCloseTo(3); expect(c.pixels).toBeCloseTo(8); });
  it("draws every refresh at full size when there is room", () => { expect(plan(16.67, { fixed: 3, pixels: 5 })).toEqual({ every: 1, scale: 1 }); expect(plan(8.33, { fixed: 2, pixels: 3 })).toEqual({ every: 1, scale: 1 }); });
  it("adds sharpness beyond the easy size only when there is plenty of room", () => { expect(plan(16.67, { fixed: 2, pixels: 14 }, 0.75).scale).toBeCloseTo(0.75); expect(plan(16.67, { fixed: 1, pixels: 5 }, 0.75).scale).toBe(1); expect(plan(16.67, { fixed: 2, pixels: 40 }, 0.75).scale).toBeLessThan(0.75); });
  it("prefers a steady 60 over a blurry 120", () => { const a = plan(8.33, { fixed: 4, pixels: 7 }); expect(a.every).toBe(2); expect(a.scale).toBe(1); expect(plan(8.33, { fixed: 3, pixels: 4.6 }).every).toBe(1); });
  it("falls back to an even 30 on a very slow card", () => { const a = plan(16.67, { fixed: 18, pixels: 30 }); expect(a.every).toBe(2); expect(a.scale).toBeGreaterThanOrEqual(0.4); });
  it.each([[60, 3, 5], [60, 6, 20], [75, 4, 6], [90, 4, 9], [120, 3, 4], [120, 5, 9], [144, 4, 8], [165, 4, 9], [240, 2, 5], [60, 20, 40]])("is even at %i Hz with a %i + %i ms frame", (hz, f, x) => {
    const { c, gpu } = cost(f, x), r = show(new Pace(c), 12, 1000 / hz, gpu(), 0.3); expect(r.uneven(r.last(10))).toBeLessThan(0.02); expect(r.played).toBeCloseTo(r.took, 0); expect(new Set(r.last(8).map((q) => q.dt.toFixed(3))).size).toBeLessThanOrEqual(2);
  });
  it("gives up sharpness, not frames, when the card gets hot, and takes it back when it cools", () => {
    const { c, gpu } = cost(3, 9), p = new Pace(c), hot = ((s: number) => (s > 5 && s < 40 ? 1.6 : 1)) as () => number; let low = 1; const r = show(p, 100, 16.67, (k, s) => { if (s > 20 && s < 38) low = Math.min(low, k); return gpu(hot)(k, s); });
    expect(low).toBeLessThan(0.99); expect(p.every).toBe(1); expect(p.scale).toBeGreaterThan(0.95); const mid = r.frames.filter((f) => f.t > 16000 && f.t < 36000); expect(r.uneven(mid)).toBeLessThan(0.05);
  });
  it("notices when the screen itself slows down and keeps the picture sharp", () => {
    for (const [a, b] of [[1000 / 120, 1000 / 60], [1000 / 60, 1000 / 30]]) { const { c, gpu } = cost(2, 3), p = new Pace(c), r = show(p, 30, (s) => (s < 8 ? a : b), gpu()); expect(p.scale).toBe(1); expect(r.uneven(r.last(10))).toBeLessThan(0.02); expect(r.fps(10)).toBeCloseTo(1000 / b, -0.5); expect(r.played).toBeCloseTo(r.took, 0); }
  });
  it("corrects a first reading that was taken at a busy moment", () => { const { c, gpu } = cost(3, 5), p = new Pace(c); let t = 0; for (let i = 0; i < 14; i++) p.tick((t += 50)); expect(p.beat).toBeGreaterThan(30); const from = t; let n = 0; for (let i = 0; i < 300; i++) if (p.tick((t += 16.67))) n++; void gpu; expect(p.beat).toBeCloseTo(16.67, 1); expect(n).toBeGreaterThan(285); expect(t - from).toBeGreaterThan(0); });
  it("ignores a single hitch and a hidden tab", () => { const { c, gpu } = cost(3, 5), p = new Pace(c), r = show(p, 20, 16.67, (k, s) => (Math.abs(s - 6) < 0.01 ? 120 : Math.abs(s - 9) < 0.01 ? 4000 : gpu()(k, s))); expect(p.scale).toBe(1); expect(Math.max(...r.frames.map((f) => f.dt))).toBeLessThanOrEqual(0.055); });
});
