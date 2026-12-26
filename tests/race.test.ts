import { describe, expect, it } from "vitest";
import { Bike, DT, G, idle, SPEC, type Input } from "../src/game/sim/bike";
import { Race } from "../src/game/sim/race";
import { buildTrack, sampleAt, place } from "../src/game/sim/track";

const track = buildTrack(), straight = { ...track, samples: track.samples.map((s) => ({ ...s, k: 0 })) };

/** Rides with keys only: each one fully on or off, and always a fixed time late. */
function keysRider(reaction: number, care = 0.62, boost = false) {
  const q: Input[] = [], late = Math.round(reaction / DT), latMax = G * Math.tan(SPEC.maxLean) * care;
  return (b: Bike): Input => {
    let vT = 200; const from = b.s + b.v * reaction; for (let x = 0; x < (b.v * b.v) / 15 + 40; x += 5) vT = Math.min(vT, Math.sqrt(latMax / Math.max(1e-4, Math.abs(sampleAt(track, from + x).k)) + 15 * x));
    const look = sampleAt(track, b.s + b.v * (0.3 + reaction)).k, dP = b.d + b.v * Math.sin(b.h) * (0.35 + reaction), want = (Math.atan((b.v * b.v * look) / G) * (1 - SPEC.followAssist)) / SPEC.maxLean - dP * 0.09 - b.h * 1.4;
    q.push({ throttle: b.v < vT ? 1 : 0, brake: b.v > vT + 2 ? 1 : 0, steer: want > b.steer + 0.12 ? 1 : want < b.steer - 0.12 ? -1 : Math.abs(want) < 0.12 ? 0 : Math.sign(want), tuck: false, boost: boost && Math.abs(look) < 0.002 && vT > b.v + 4 });
    return q.length > late ? q.shift()! : { ...idle(), throttle: 1 };
  };
}
function run(reaction: number, care?: number, boost = false) { const r = new Race(track, { slot: 5 }), ride = keysRider(reaction, care, boost); r.start(); let t = 0, swaps = 0, last = r.me.place; while (r.riders.some((q) => q.done === null) && t < 400) { r.step(ride(r.me.bike)); r.events.length = 0; t += DT; if (r.me.place !== last) { swaps++; last = r.me.place; } } return { r, swaps }; }

describe("machine", () => {
  it("is as quick as a superbike", () => {
    const b = new Bike(0, 0); let t = 0, t100 = 0; while (t < 60) { b.step({ ...idle(), throttle: 1, tuck: true }, straight); t += DT; if (!t100 && b.v > 27.78) t100 = t; } const top = b.v * 3.6;
    console.log(`0-100 ${t100.toFixed(2)} s, top ${top.toFixed(0)} km/h`); expect(t100).toBeLessThan(3.4); expect(top).toBeGreaterThan(295); expect(top).toBeLessThan(345);
  });
  it("turns the way you press", () => { const b = new Bike(300, 0); b.v = 30; for (let t = 0; t < 0.6; t += DT) b.step({ ...idle(), steer: -1, throttle: 0.4 }, straight); expect(b.d).toBeLessThan(-0.15); const a = place(track, 300, 0), r = place(track, 300, -1); expect(r.x).toBeLessThan(a.x); });
});
describe("race", () => {
  for (const reaction of [0.15, 0.2]) it(`can be finished cleanly on keys with ${reaction * 1000} ms reactions`, () => {
    const { r, swaps } = run(reaction); console.log(`${reaction * 1000} ms: place ${r.me.place}, laps ${r.me.laps.map((x) => x.toFixed(1)).join(" ")}, wall touches ${r.me.bike.hits}, place changes ${swaps}, winner ${r.standings()[0].time?.toFixed(1)}`); expect(r.me.done).not.toBeNull(); expect(r.me.bike.hits).toBe(0);
  });
  it("rivals finish close together and stay off the walls", () => { const { r } = run(0.2), t = r.riders.slice(1).map((q) => q.done!); console.log("rivals", t.map((x) => x.toFixed(1)).join(" "), "touches", r.riders.slice(1).map((q) => q.bike.hits).join(" ")); expect(Math.max(...t) - Math.min(...t)).toBeLessThan(22); expect(Math.max(...r.riders.slice(1).map((q) => q.bike.hits))).toBeLessThan(6); });
  it("a steady rider who uses boost lands mid-field", () => { const { r } = run(0.2, 0.66, true); console.log("steady with boost: place", r.me.place, r.me.done?.toFixed(1)); expect(r.me.place).toBeGreaterThan(1); expect(r.me.place).toBeLessThan(8); });
  it("a better rider places higher", () => { const slow = run(0.2, 0.5).r.me.place, fast = run(0.12, 0.78).r.me.place; console.log("careful", slow, "bold", fast); expect(fast).toBeLessThan(slow); expect(fast).toBeLessThanOrEqual(3); });
});
