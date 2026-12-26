import { describe, expect, it } from "vitest";
import { ACTS, assign, cleanSteering, fit, fresh, PADS } from "../src/game/pads";

describe("controls you can change", () => {
  it("every action always has a key, and no key has two jobs", () => {
    let k = fresh().keys; for (const [a, c] of [["up", "KeyI"], ["down", "KeyK"], ["left", "KeyD"], ["boost", "ArrowRight"], ["view", "KeyM"], ["mute", "Space"]] as const) { k = assign(k, a, c)!; expect(k[a]).toEqual([c]); const all = ACTS.flatMap((x) => k[x.id]); expect(new Set(all).size).toBe(all.length); for (const x of ACTS) expect(k[x.id].length).toBeGreaterThan(0); }
  });
  it("leaves the browser's own keys alone", () => { for (const c of ["Escape", "Tab", "F5", "MetaLeft", "Enter", ""]) expect(assign(fresh().keys, "up", c)).toBeNull(); });
  it("buttons stay on the screen, on any screen", () => { for (const [w, h] of [[320, 568], [844, 390], [1920, 1080]]) for (const p of [...PADS.map((q) => fresh().pads[w > h ? "wide" : "tall"][q.id]), { x: 0, y: 1, d: 220 }, { x: 1, y: 0, d: 48 }]) { const f = fit(p, w, h); expect(f.x * w - f.d / 2).toBeGreaterThan(-0.01); expect(f.x * w + f.d / 2).toBeLessThan(w + 0.01); expect(f.y * h - f.d / 2).toBeGreaterThan(-0.01); expect(f.y * h + f.d / 2).toBeLessThan(h + 0.01); } });
  it("buttons do not sit on top of each other to begin with", () => { for (const [w, h, s] of [[844, 390, "wide"], [667, 375, "wide"], [390, 844, "tall"], [360, 740, "tall"]] as const) { const all = PADS.map((q) => fit(fresh().pads[s][q.id], w, h)); for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot((all[i].x - all[j].x) * w, (all[i].y - all[j].y) * h), `${PADS[i].id} and ${PADS[j].id} at ${w}`).toBeGreaterThan((all[i].d + all[j].d) / 2); } });
  it("mends whatever was saved", () => { const f = fresh(); expect(cleanSteering({})).toEqual(f); expect(cleanSteering({ show: "on", alpha: 9, keys: { up: ["Escape"] }, pads: { wide: { up: { x: 0.5, y: "a", d: 9999 } } } })).toEqual({ ...f, show: "on", alpha: 1, pads: { ...f.pads, wide: { ...f.pads.wide, up: { x: 0.5, y: f.pads.wide.up.y, d: 220 } } } }); });
});
