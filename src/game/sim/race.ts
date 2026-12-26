import { BIKES, SPEC, type BikeId } from "../bikes";
import { RIDERS, type RiderInfo } from "../config";
import { FIRST_OUT, modeOf, NEXT_OUT, POINTS, type ModeId } from "../modes";
import { Weather, type Air, type WeatherId } from "../weather";
import { Bike, clamp, DT, G, idle, type Ground, type Input } from "./bike";
import { under } from "./patches";
import { gap, sampleAt, within, wrap, type Track } from "./track";

export const gridSlot = (i: number): [number, number] => [-6 - i * 7.5, i % 2 ? 2.4 : -2.4];
const LAT = G * Math.tan(SPEC.maxLean), ROLL_IN = 420;

/** The fast way round: spread every bend over the widest arc the road allows, then work out how fast each metre can be taken. */
export class Line {
  d: Float32Array; v: Float32Array; k: Float32Array; n: number; step: number;
  constructor(public t: Track, edge = 4.5) {
    const n = (this.n = Math.round(t.length / 4)), st = (this.step = t.length / n), f = Array.from({ length: n }, (_, i) => { const p = sampleAt(t, i * st), l = Math.hypot(p.tx, p.tz); return { x: p.x, z: p.z, sx: p.tz / l, sz: -p.tx / l }; }), d = new Float32Array(n), at = (i: number) => { const j = (i + n) % n, q = f[j]; return [q.x + q.sx * d[j], q.z + q.sz * d[j]]; };
    for (let it = 0; it < 900; it++) for (let i = 0; i < n; i++) { const [ax, az] = at(i - 2), [bx, bz] = at(i - 1), [cx, cz] = at(i + 1), [ex, ez] = at(i + 2), x = (-ax + 4 * bx + 4 * cx - ex) / 6, z = (-az + 4 * bz + 4 * cz - ez) / 6, q = f[i]; d[i] = clamp(d[i] + ((x - q.x) * q.sx + (z - q.z) * q.sz - d[i]) * 0.9, -edge, edge); }
    const k = new Float32Array(n); for (let i = 0; i < n; i++) { const [ax, az] = at(i - 2), [bx, bz] = at(i), [cx, cz] = at(i + 2), a1 = Math.atan2(bx - ax, bz - az), a2 = Math.atan2(cx - bx, cz - bz); k[i] = Math.atan2(Math.sin(a2 - a1), Math.cos(a2 - a1)) / (2 * st); }
    const ks = k.map((_, i) => { let s = 0; for (let j = -3; j <= 3; j++) s += k[(i + j + n) % n]; return s / 7; }), v = new Float32Array(n); for (let i = 0; i < n; i++) v[i] = Math.min(97, Math.sqrt((LAT * 0.60) / Math.max(1e-4, Math.abs(ks[i]))));
    for (let r = 0; r < 2; r++) for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[(i + 1) % n] ** 2 + 2 * 8.2 * st)); this.d = d; this.v = v; this.k = ks as Float32Array;
  }
  read(a: Float32Array, s: number) { const u = wrap(this.t, s) / this.step, i = Math.floor(u) % this.n, f = u - Math.floor(u); return a[i] + (a[(i + 1) % this.n] - a[i]) * f; }
}

/** Someone on the grid. "net" riders are steered by another computer: a friend, or a rival that the host's computer rides for everyone. */
export type Entrant = { id: string; info: RiderInfo; bike: BikeId; kind: "me" | "ai" | "net"; team: 0 | 1; slot: number; photo?: string };
export type Racer = { i: number; who: Entrant; bike: Bike; input: Input; boost: number; charge: number; done: number | null; out: number | null; laps: number[]; lapStart: number; place: number; skill: number; lane: number; mood: number; passT: number; follow: ((r: Racer, dt: number, race: Race) => void) | null };
export type Phase = "grid" | "lights" | "racing" | "finished";
export type RaceEvent = { type: "light" | "go" | "shift" | "bump" | "scrape" | "pass" | "passed" | "lap" | "finish" | "boost" | "near" | "splash" | "slide" | "rain" | "out" | "warn" | "over"; n?: number; power?: number; side?: number };
export type RaceSetup = { slot?: number; ease?: number; mode?: ModeId; laps?: number; field?: Entrant[]; weather?: WeatherId; seed?: number; /** False when another computer decides who is knocked out. */ judge?: boolean; /** The fast way round, if it has been worked out before. */ line?: Line };

export const RIVAL_BIKES: BikeId[] = ["super", "super", "naked", "super", "adv", "cafe", "naked", "cafe"];
/** The usual grid: you in sixth, seven rivals on a mix of machines, teams dealt out alternately. */
export function soloField(slot = 5, bike: BikeId = "super", me: Partial<RiderInfo> = {}, photo?: string): Entrant[] {
  const slots = [0, 1, 2, 3, 4, 5, 6, 7].filter((s) => s !== slot); return RIDERS.map((r, i) => ({ id: i ? `ai${i}` : "me", info: i ? { ...r, no: r.no === (me.no ?? RIDERS[0].no) ? (r.no % 98) + 1 : r.no } : { ...r, ...me }, bike: i ? RIVAL_BIKES[i] : bike, kind: i ? "ai" : "me", team: (i % 2) as 0 | 1, slot: i ? slots[i - 1] : slot, photo: i ? undefined : photo }));
}

export class Race {
  phase: Phase = "grid"; time = 0; clock = 0; riders: Racer[] = []; events: RaceEvent[] = []; lamps = 0; order: number[] = []; best: number | null = null; line: Line; mode: ModeId; laps: number; field: Entrant[]; weather: Weather; air: Air; ease: number; judge: boolean;
  /** When the next rider is knocked out, in race seconds. */ nextOut = FIRST_OUT; private hold = 0; private seen: number[] = []; private ground: Ground = { grip: 1, pool: 0, ice: 0, gust: 0 }; private spot = { pool: 0, ice: 0 }; private warned = false; private wetSaid = false;
  constructor(public t: Track, o: RaceSetup = {}) {
    this.mode = o.mode ?? "race"; this.laps = o.laps ?? modeOf(this.mode).laps; this.ease = o.ease ?? 1; this.judge = o.judge ?? true; this.field = o.field ?? soloField(o.slot); this.line = o.line ?? new Line(t);
    this.weather = new Weather(o.weather ?? "rain", o.seed ?? 1, this.mode === "knockout" ? FIRST_OUT + 6 * NEXT_OUT : (this.laps * t.length) / 44); this.air = this.weather.at(0); this.reset();
  }
  get me() { return this.riders[0]; }
  reset() {
    const roll = this.mode === "bestlap";
    this.riders = this.field.map((who, i) => { const [s, d] = roll ? [-ROLL_IN - who.slot * 26, 0] : gridSlot(who.slot), b = new Bike(wrap(this.t, s), d, BIKES[who.bike].spec); b.lap = -1; b.dist = s; if (roll) { b.v = 40; b.gear = 2; b.rpm = 9000; } return { i, who, bike: b, input: idle(), boost: 0.35, charge: 0, done: null, out: null, laps: [], lapStart: 0, place: 0, skill: who.info.skill, lane: 0, mood: i * 1.7, passT: 0, follow: null }; });
    this.phase = "grid"; this.time = 0; this.clock = 0; this.lamps = 0; this.events = []; this.nextOut = FIRST_OUT; this.warned = this.wetSaid = false; this.best = null; this.air = this.weather.at(0); this.seen = this.field.map(() => -9); this.rank();
  }
  /** Lights out after `hold` seconds. In a room the host picks it, so every screen goes green together. */
  start(hold = 4.6 + Math.random() * 1.1) { if (this.phase === "grid") { this.phase = "lights"; this.clock = 0; this.hold = this.mode === "bestlap" ? 0 : hold; } }
  private fastest(r: Racer) { return r.laps.length ? Math.min(...r.laps) : Infinity; }
  /** Bigger is better placed. */
  progress(r: Racer) {
    if (this.mode === "bestlap") { const f = this.fastest(r); return f < Infinity ? 1e6 - f : r.bike.dist - 1e6; }
    if (r.out !== null) return r.out - 1e6; return r.done !== null ? 1e6 - r.done : r.bike.dist;
  }
  private rank() { this.order = this.riders.map((r) => r.i).sort((a, b) => this.progress(this.riders[b]) - this.progress(this.riders[a])); this.order.forEach((r, p) => (this.riders[r].place = p + 1)); }
  /** Riders still in it. */
  get left() { return this.riders.filter((r) => r.out === null); }

  /** The road under a rider right now: the weather everywhere, a hollow full of water or ice here, the wind on open stretches. Rivals have learnt where the hollows are and half miss them. */
  private surface(r: Racer): Ground {
    const g = this.ground, a = this.air, b = r.bike, z = this.t.zones.tunnel, roof = z ? within(this.t, b.s, z, -4) : false; under(this.t.patches, this.t.length, b.s, b.d, this.spot);
    g.grip = roof ? Math.max(a.grip, 1.03) : a.grip; const knows = r.i ? 0.45 : 1; g.pool = roof ? 0 : this.spot.pool * a.puddle * knows; g.ice = roof ? 0 : this.spot.ice * a.ice * knows; g.gust = roof ? 0 : this.wind(b.dist); return g;
  }
  /** Gusts come and go, and differ a little along the road. */
  wind(dist: number) { const a = this.air.gust, T = this.clock; return a ? a * 0.055 * Math.sin(T * 0.9 + dist * 0.004) * (0.5 + 0.5 * Math.sin(T * 2.3 + 1)) : 0; }
  think(r: Racer, dt: number) {
    const b = r.bike, L = this.line, P = b.spec, lead = this.lead(), back = b.dist - lead; r.mood += dt * 0.35;
    // Rivals keep the race close: ease off when well ahead of the player, find a little more when behind
    const band = clamp(1 - back / 900, 0.93, 1.02) * this.ease, pace = r.skill * band * (1 + 0.008 * Math.sin(r.mood * 1.3 + r.i)), felt = this.air.grip < 1 ? 1 - (1 - this.air.grip) * P.rough : this.air.grip;
    let want = 0, block = Infinity; for (const o of this.riders) { if (o === r || o.out !== null) continue; const g = o.bike.dist - b.dist; if (g > 0.5 && g < 7 + b.v * 0.32 && Math.abs(o.bike.d - b.d) < 1.5) { if (g < block) { block = g; const room = o.bike.d > 0 ? -1 : 1; want = clamp(o.bike.d + room * 1.9, -4.7, 4.7) - L.read(L.d, b.s + b.v * 0.4); } } }
    r.lane += clamp((block < Infinity ? want : 0) - r.lane, -2.6 * dt, 2.6 * dt); const ahead = b.v * 0.36, dT = clamp(L.read(L.d, b.s + ahead) + r.lane, -4.9, 4.9), kT = L.read(L.k, b.s + b.v * 0.24), vT = L.read(L.v, b.s + b.v * 0.06) * Math.sqrt(pace * felt) * (block < 5 ? 0.985 : 1);
    const dP = b.d + b.v * Math.sin(b.h) * 0.36, roadK = sampleAt(this.t, b.s).k, follow = P.followAssist * Math.atan((b.v * b.v * roadK) / G), drift = b.v * Math.sin(b.h) - (b.v * (L.read(L.d, b.s + ahead + 5) - L.read(L.d, b.s + ahead - 5))) / 10, lean = Math.atan((b.v * (b.v * kT - this.wind(b.dist))) / G) + clamp((dT - dP) * 0.16 - drift * 0.045 - b.h * 0.10, -0.5, 0.5);
    r.input = { throttle: b.v < vT ? 1 : 0, brake: b.v > vT + 0.8 ? clamp((b.v - vT) / 5, 0.25, 1) : 0, steer: clamp((lean - follow) / P.maxLean, -1, 1), tuck: Math.abs(kT) < 0.0022 && b.v > 45, boost: r.boost > 0.5 && Math.abs(kT) < 0.0016 && b.v > 40 && back < 30 && Math.sin(r.mood) > 0.55 };
    return pace;
  }
  /** Whoever the rivals race against: you, or the friend who is furthest on. */
  private lead() { let d = this.me.bike.dist; for (const r of this.riders) if (r.who.kind === "net" && !r.who.id.startsWith("ai") && r.out === null) d = Math.max(d, r.bike.dist); return d; }

  step(player: Input, dt = DT) {
    const ev = this.events; this.clock += dt;
    if (this.phase === "lights") { const n = Math.min(5, Math.floor(this.clock / 0.8)); if (this.hold > 0 && n > this.lamps && n <= 5) { this.lamps = n; ev.push({ type: "light", n }); } if (this.clock > this.hold) { this.lamps = 6; this.phase = "racing"; this.time = 0; ev.push({ type: "go" }); } }
    const moving = this.phase === "racing" || this.phase === "finished"; if (moving) this.time += dt; this.air = this.weather.at(moving ? this.time : 0);
    if (moving && !this.wetSaid && this.weather.breaks !== null && this.time > this.weather.breaks - 3) { this.wetSaid = true; ev.push({ type: "rain" }); }
    for (const r of this.riders) {
      const b = r.bike, me = r.i === 0; let push = 1;
      if (r.who.kind === "net") { r.follow?.(r, dt, this); continue; }
      if (me && this.phase === "racing") { r.input = player; push = 1.0; } else if (moving) { const p = this.think(r, dt); push = r.i ? clamp(0.82 + (p - 0.95) * 1.6, 0.78, 1.06) : 0.8; } else { r.input = { ...idle(), throttle: 0 }; if (this.mode === "bestlap") continue; b.rpm += ((me ? 3200 + 8200 * player.throttle : 4600 + 1500 * Math.sin(this.clock * 3 + r.i)) - b.rpm) * Math.min(1, dt * 9); b.throttle = me ? player.throttle : 0; continue; }
      if (r.done !== null || r.out !== null) { r.input.boost = false; const pace = r.out !== null ? 14 : 38; r.input.throttle = Math.min(r.input.throttle, b.v < pace ? 0.7 : 0); if (r.out !== null && b.v > pace) r.input.brake = 0.5; }
      // Tucked in behind another bike the air is thinner, and the boost cell fills
      b.draft = 0; if (this.mode !== "bestlap") for (const o of this.riders) if (o !== r && o.out === null) { const g = o.bike.dist - b.dist; if (g > 1.5 && g < 26 && Math.abs(o.bike.d - b.d) < 1.0 && b.v > 25) b.draft = Math.max(b.draft, (1 - g / 26) ** 0.5); }
      const deep = Math.abs(b.lean) > 0.62 && b.v > 24 ? 1 : 0; r.charge = (b.draft * 0.13 + deep * 0.085) * b.spec.charge; r.boost = clamp(r.boost + r.charge * dt, 0, 1); if (r.input.boost && r.boost > 0.02 && b.v > 8) { r.boost = Math.max(0, r.boost - 0.30 * dt); if (me && b.boosting < 0.05) ev.push({ type: "boost" }); } else r.input.boost = false;
      const g0 = b.gear, l0 = b.lap, h0 = b.hits, w0 = b.splash, i0 = b.slide; b.step(r.input, this.t, dt, push, this.surface(r));
      if (me) { if (b.gear !== g0) ev.push({ type: "shift", n: b.gear - g0 }); if (b.hits !== h0) ev.push({ type: "scrape", power: b.scrape, side: Math.sign(b.d) }); if (b.splash > 0.12 && w0 <= 0.12) ev.push({ type: "splash", power: clamp(b.v / 60, 0.2, 1) }); if (b.slide > 0.25 && i0 <= 0.25) ev.push({ type: "slide", power: b.slide }); }
      // The line is crossed between two steps, so the clock is read back to the moment itself
      if (b.lap > l0 && r.done === null) { const at = this.time - Math.min(dt, b.s / Math.max(b.v, 1)); if (b.lap > 0) this.lapDone(r, at - r.lapStart, at); r.lapStart = at; }
    }
    if (moving && this.mode !== "bestlap") this.touch(dt); if (this.phase === "racing" || this.phase === "finished") this.cull();
    const was = this.me.place; this.rank(); if (this.phase === "racing" && was && this.time > 2.5 && this.mode !== "bestlap") { if (this.me.place < was) { ev.push({ type: "pass", n: this.me.place }); this.me.boost = Math.min(1, this.me.boost + 0.07); } else if (this.me.place > was) ev.push({ type: "passed", n: this.me.place }); }
  }
  private lapDone(r: Racer, lt: number, at: number) {
    const me = r.i === 0; r.laps.push(lt); const record = me && (this.best === null || lt < this.best); if (record) this.best = lt;
    if (r.bike.lap >= this.laps) { r.done = at; if (me) { this.phase = "finished"; this.events.push({ type: "finish" }); } } else if (me) this.events.push({ type: "lap", n: r.bike.lap + 1, power: record ? 1 : 0 });
  }
  /** Knockout: when the clock runs down, whoever is last leaves. */
  private cull() {
    if (this.mode !== "knockout") return; const left = this.left, last = left.reduce((a, b) => (this.progress(b) < this.progress(a) ? b : a), left[0]); if (left.length < 2) return;
    if (!this.warned && this.nextOut - this.time < 6 && last === this.me && this.me.out === null) { this.warned = true; this.events.push({ type: "warn" }); }
    if (this.judge && this.time >= this.nextOut) this.knock(last.i);
  }
  knock(i: number) {
    const r = this.riders[i]; if (!r || r.out !== null) return; r.out = this.time; this.nextOut += NEXT_OUT; this.warned = false; const left = this.left; this.events.push({ type: "out", n: i, power: left.length }); if (left.length === 1) left[0].done = this.time;
    if (this.phase === "racing" && (r === this.me || (left.length === 1 && left[0] === this.me))) { this.phase = "finished"; this.rank(); this.events.push({ type: "finish" }); } else if (left.length === 1) this.events.push({ type: "over" });
  }
  /** Bikes that meet lean on each other: they part sideways, and the one behind gives way. A friend's bike is only moved by that friend's own computer. */
  private touch(dt: number) {
    const R = this.riders, n = R.length; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { if (R[i].out !== null || R[j].out !== null) continue; const a = R[i].bike, b = R[j].bike, g = b.dist - a.dist, x = b.d - a.d, mine = R[i].who.kind !== "net", other = R[j].who.kind !== "net"; if (!mine && !other) continue; if (Math.abs(g) > 2.0 || Math.abs(x) > 0.74) { if (i === 0 && Math.abs(g) < 2.6 && Math.abs(x) < 1.5 && Math.abs(a.v - b.v) > 2.5 && this.time - this.seen[j] > 3) { this.seen[j] = this.time; this.me.boost = Math.min(1, this.me.boost + 0.05); this.events.push({ type: "near", side: Math.sign(x) }); } continue; }
      const sx = x === 0 ? 1 : Math.sign(x), over = 0.74 - Math.abs(x), w = !mine ? 0 : !other ? 0.6 : i === 0 ? 0.35 : 0.5; if (mine) { a.d = clamp(a.d - sx * over * w, -7, 7); a.h -= sx * 0.35 * dt * (i === 0 ? 0.6 : 1); } if (other) { b.d = clamp(b.d + sx * over * (mine ? 1 - w : 0.6), -7, 7); b.h += sx * 0.35 * dt; }
      const ahead = g > 0, back = ahead ? a : b, front = ahead ? b : a, ownBack = ahead ? mine : other, ownFront = ahead ? other : mine; if (Math.abs(g) > 1.1 && back.v > front.v) { const m = back.v - front.v; if (ownBack) back.v -= m * 0.5; if (ownFront) front.v += m * 0.16; } if (i === 0) this.events.push({ type: "bump", power: Math.min(1, over * 2 + Math.abs(a.v - b.v) * 0.08), side: sx }); }
  }
  standings() { const first = this.riders[this.order[0]]; return this.order.map((i, p) => { const r = this.riders[i], best = this.fastest(r); return { i, info: r.who.info, who: r.who, time: r.done, out: r.out, gap: r.done === null || first.done === null ? null : r.done - first.done, best: best < Infinity ? best : null, points: POINTS[p] ?? 0 }; }); }
  /** Team points as things stand. */
  score(): [number, number] { const s: [number, number] = [0, 0]; this.order.forEach((i, p) => { s[this.riders[i].who.team] += POINTS[p] ?? 0; }); return s; }
  gapTo(i: number) { return gap(this.t, this.me.bike.s, this.riders[i].bike.s); }
}
