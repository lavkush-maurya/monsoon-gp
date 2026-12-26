import { describe, expect, it } from "vitest";
import { BIKE_IDS } from "../src/game/bikes";
import { MAP_IDS, MAPS } from "../src/game/maps";
import { FIRST_OUT, NEXT_OUT } from "../src/game/modes";
import { Bike, DT, idle } from "../src/game/sim/bike";
import { cleanName, ghostAt, packGhost, Tape, unpackGhost, type Ghost } from "../src/game/sim/ghost";
import { under } from "../src/game/sim/patches";
import { Race, soloField, type RaceSetup } from "../src/game/sim/race";
import { buildTrack } from "../src/game/sim/track";
import { Weather, WEATHER_IDS } from "../src/game/weather";

const tracks = Object.fromEntries(MAP_IDS.map((m) => [m, buildTrack(1, MAPS[m])]));
/** Rides a whole race with a stand-in on the player's bike. */
function ride(map: string, o: RaceSetup, until = 500) { const r = new Race(tracks[map], o); r.start(4); const log: string[] = []; for (let t = 0; t < until && r.riders.some((q) => q.done === null && q.out === null); t += DT) { r.think(r.me, DT); const i = { ...r.me.input }; r.step(i); for (const e of r.events) log.push(e.type); r.events.length = 0; } return { r, log }; }

describe("every circuit", () => {
  for (const m of MAP_IDS) it(`${m} is a sound road`, () => {
    const t = tracks[m], P = t.samples; expect(t.length).toBeGreaterThan(2500); expect(t.length).toBeLessThan(4000);
    let sharp = 0, steep = 0, close = 1e9; for (const p of P) { sharp = Math.max(sharp, Math.abs(p.k)); steep = Math.max(steep, Math.abs(p.ty)); }
    for (let i = 0; i < t.n; i += 4) for (let j = i + 120; j < t.n; j += 4) { if (i + t.n - j < 120) continue; const d = Math.hypot(P[i].x - P[j].x, P[i].z - P[j].z); if (d < close) close = d; }
    expect(1 / sharp).toBeGreaterThan(24); expect(steep).toBeLessThan(0.14); expect(close).toBeGreaterThan(60); expect(Math.hypot(P[0].x, P[0].z)).toBeLessThan(2); expect(P[0].tz).toBeGreaterThan(0.98);
    for (const q of t.patches) expect(q.s > 100 && q.s < t.length).toBe(true);
  });
});
describe("every kind of weather", () => {
  for (const m of MAP_IDS) it(`rivals finish on ${m} whatever falls from the sky`, () => {
    for (const weather of WEATHER_IDS) { const { r } = ride(m, { weather, seed: 3 }), t = r.riders.map((q) => q.done!); expect(t.every((x) => x !== null), `${m} ${weather}`).toBe(true); expect(Math.max(...r.riders.map((q) => q.bike.hits)), `${m} ${weather} walls`).toBeLessThan(9); expect(Math.max(...t) - Math.min(...t), `${m} ${weather} spread`).toBeLessThan(32); }
  }, 60000);
  it("a changing sky starts dry, then takes grip away, at the same moment for everyone", () => { const a = new Weather("change", 9, 150), b = new Weather("change", 9, 150); expect(a.breaks).toBe(b.breaks); expect(a.at(0).wet).toBe(0); expect(a.at(0).grip).toBeCloseTo(1.08); const wet = { ...a.at(a.breaks! + 60) }; expect(wet.wet).toBe(1); expect(wet.grip).toBeLessThan(1); expect(a.breaks!).toBeGreaterThan(30); expect(a.breaks!).toBeLessThan(75); });
  it("a puddle makes a leaning bike run wide, and never moves", () => {
    const t = tracks.harbour, q = t.patches.find((x) => !x.ice)!, o = { pool: 0, ice: 0 }; expect(under(t.patches, t.length, q.s, q.d, o).pool).toBe(1); expect(buildTrack(1, MAPS.harbour).patches).toEqual(t.patches);
    const go = (pool: number) => { const b = new Bike(300, 0); b.v = 45; for (let x = 0; x < 1.2; x += DT) b.step({ ...idle(), steer: 1, throttle: 0.3 }, { ...t, samples: t.samples.map((s) => ({ ...s, k: 0 })) }, DT, 1, { grip: 1, pool, ice: 0, gust: 0 }); return b; }; expect(go(1).d).toBeLessThan(go(0).d * 0.8); expect(go(1).slide).toBeGreaterThan(0.1); expect(go(0).slide).toBe(0);
  });
});
describe("modes", () => {
  it("every bike can win and none is hopeless", () => { const times = BIKE_IDS.map((bike) => { const r = new Race(tracks.harbour, { field: soloField(5, bike).slice(0, 1), mode: "bestlap", weather: "rain" }); r.start(); while (r.me.done === null && r.time < 400) { r.think(r.me, DT); r.step({ ...r.me.input }); r.events.length = 0; } return r.best!; }); expect(Math.max(...times) - Math.min(...times)).toBeLessThan(2); });
  it("knockout removes the last rider on time until one is left", () => { const { r, log } = ride("neon", { mode: "knockout" }); expect(log.filter((e) => e === "out").length).toBe(7); expect(r.left.length).toBe(1); expect(r.time).toBeLessThan(FIRST_OUT + 6 * NEXT_OUT + 1); const s = r.standings(); expect(s[0].out).toBeNull(); expect(s[1].out!).toBeGreaterThan(s[7].out!); });
  it("teams add up every place", () => { const { r } = ride("coast", { mode: "teams" }), [a, b] = r.score(); expect(a + b).toBe(39); });
  it("best lap has no contact and counts three flying laps", () => { const { r, log } = ride("canyon", { mode: "bestlap", weather: "summer" }); expect(r.me.laps.length).toBe(3); expect(log.includes("bump")).toBe(false); expect(r.best).toBe(Math.min(...r.me.laps)); });
});
describe("ghosts", () => {
  it("a lap survives the trip through a link", () => {
    const r = new Race(tracks.coast, { field: soloField(5, "naked").slice(0, 1), mode: "bestlap", weather: "summer" }), tape = new Tape(); r.start(); let g: Ghost | null = null, from = 0; const truth: [number, number, number][] = [];
    while (r.time < 300 && !g) { r.think(r.me, DT); r.step({ ...r.me.input }); r.events.length = 0; const b = r.me.bike; if (b.lap === 0 && !tape.on) { tape.start(b.dist, b.s, b); from = r.me.lapStart; } else if (tape.on && b.lap === 0) { tape.run(DT, b.dist, b); if (truth.length < 4000) truth.push([r.time - from, b.dist, b.d]); } if (b.lap === 1) g = { map: "coast", weather: "summer", bike: "naked", name: "Tejas ⚡ <b>", no: 7, color: "#f0230a", time: r.me.laps[0], ...tape.stop() }; }
    const text = packGhost(g!), back = unpackGhost(text)!; expect(text.length).toBeLessThan(1600); expect(back.name).toBe("Tejas b"); expect(back.time).toBeCloseTo(g!.time, 2); for (const [t, s, d] of truth.filter((_, i) => i % 97 === 5)) { const p = ghostAt(back, t); expect(Math.abs(p.s - s)).toBeLessThan(0.6); expect(Math.abs(p.d - d)).toBeLessThan(0.35); }
  });
  it("ignores broken links", () => { for (const x of ["", "abc", "AQAAAA", "%%%", "A".repeat(9000)]) expect(unpackGhost(x)).toBeNull(); expect(cleanName("  <script>Ravi कुमार 😀  the very long name")).toBe("scriptRavi कुम"); });
});
