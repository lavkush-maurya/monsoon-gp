import { GAME, RIDERS } from "../config";
import { Bike, clamp, DT, G, idle, SPEC, type Input } from "./bike";
import { gap, sampleAt, wrap, type Track } from "./track";

export const gridSlot = (i: number): [number, number] => [-6 - i * 7.5, i % 2 ? 2.4 : -2.4];
const LAT = G * Math.tan(SPEC.maxLean);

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

export type Racer = { i: number; bike: Bike; input: Input; boost: number; charge: number; done: number | null; laps: number[]; lapStart: number; place: number; skill: number; lane: number; mood: number; passT: number };
export type Phase = "grid" | "lights" | "racing" | "finished";
export type RaceEvent = { type: "light" | "go" | "shift" | "bump" | "scrape" | "pass" | "passed" | "lap" | "finish" | "boost" | "near"; n?: number; power?: number; side?: number };

export class Race {
  phase: Phase = "grid"; time = 0; clock = 0; riders: Racer[] = []; events: RaceEvent[] = []; lamps = 0; order: number[] = []; laps = GAME.laps; best: number | null = null; private hold = 0; private seen: number[] = Array(8).fill(-9); line: Line;
  constructor(public t: Track, public playerSlot = 5, public ease = 1) { this.line = new Line(t); this.reset(); }
  get me() { return this.riders[0]; }
  reset() {
    const slots = [0, 1, 2, 3, 4, 5, 6, 7].filter((s) => s !== this.playerSlot); this.riders = RIDERS.map((r, i) => { const [s, d] = gridSlot(i ? slots[i - 1] : this.playerSlot), b = new Bike(wrap(this.t, s), d); b.lap = -1; b.dist = s; return { i, bike: b, input: idle(), boost: 0.35, charge: 0, done: null, laps: [], lapStart: 0, place: 0, skill: r.skill, lane: 0, mood: i * 1.7, passT: 0 }; });
    this.phase = "grid"; this.time = 0; this.clock = 0; this.lamps = 0; this.events = []; this.seen = Array(8).fill(-9); this.rank();
  }
  start() { if (this.phase === "grid") { this.phase = "lights"; this.clock = 0; this.hold = 4.6 + Math.random() * 1.1; } }
  progress(r: Racer) { return r.done !== null ? 1e6 - r.done : r.bike.dist; }
  private rank() { this.order = this.riders.map((r) => r.i).sort((a, b) => this.progress(this.riders[b]) - this.progress(this.riders[a])); this.order.forEach((r, p) => (this.riders[r].place = p + 1)); }

  private think(r: Racer, dt: number) {
    const b = r.bike, L = this.line, me = this.me.bike, back = b.dist - me.dist; r.mood += dt * 0.35;
    // Rivals keep the race close: ease off when well ahead of the player, find a little more when behind
    const band = clamp(1 - back / 900, 0.93, 1.02) * this.ease, pace = r.skill * band * (1 + 0.008 * Math.sin(r.mood * 1.3 + r.i));
    let want = 0, block = Infinity; for (const o of this.riders) { if (o === r) continue; const g = o.bike.dist - b.dist; if (g > 0.5 && g < 7 + b.v * 0.32 && Math.abs(o.bike.d - b.d) < 1.5) { if (g < block) { block = g; const room = o.bike.d > 0 ? -1 : 1; want = clamp(o.bike.d + room * 1.9, -4.7, 4.7) - L.read(L.d, b.s + b.v * 0.4); } } }
    r.lane += clamp((block < Infinity ? want : 0) - r.lane, -2.6 * dt, 2.6 * dt); const ahead = b.v * 0.36, dT = clamp(L.read(L.d, b.s + ahead) + r.lane, -4.9, 4.9), kT = L.read(L.k, b.s + b.v * 0.24), vT = L.read(L.v, b.s + b.v * 0.06) * Math.sqrt(pace) * (block < 5 ? 0.985 : 1);
    const dP = b.d + b.v * Math.sin(b.h) * 0.36, roadK = sampleAt(this.t, b.s).k, follow = SPEC.followAssist * Math.atan((b.v * b.v * roadK) / G), lean = Math.atan((b.v * b.v * kT) / G) + clamp((dT - dP) * 0.16 - b.h * 0.10, -0.5, 0.5);
    r.input = { throttle: b.v < vT ? 1 : 0, brake: b.v > vT + 0.8 ? clamp((b.v - vT) / 5, 0.25, 1) : 0, steer: clamp((lean - follow) / SPEC.maxLean, -1, 1), tuck: Math.abs(kT) < 0.0022 && b.v > 45, boost: r.boost > 0.5 && Math.abs(kT) < 0.0016 && b.v > 40 && back < 30 && Math.sin(r.mood) > 0.55 };
    return pace;
  }

  step(player: Input, dt = DT) {
    const ev = this.events; this.clock += dt;
    if (this.phase === "lights") { const n = Math.min(5, Math.floor(this.clock / 0.8)); if (n > this.lamps && n <= 5) { this.lamps = n; ev.push({ type: "light", n }); } if (this.clock > this.hold) { this.lamps = 6; this.phase = "racing"; this.time = 0; ev.push({ type: "go" }); } }
    const moving = this.phase === "racing" || this.phase === "finished"; if (moving) this.time += dt;
    for (const r of this.riders) {
      const b = r.bike, me = r.i === 0; let push = 1; if (me && this.phase === "racing") { r.input = player; push = 1.0; } else if (moving) { const p = this.think(r, dt); push = r.i ? clamp(0.82 + (p - 0.95) * 1.6, 0.78, 1.06) : 0.8; } else { r.input = { ...idle(), throttle: 0 }; b.rpm += ((me ? 3200 + 8200 * player.throttle : 4600 + 1500 * Math.sin(this.clock * 3 + r.i)) - b.rpm) * Math.min(1, dt * 9); b.throttle = me ? player.throttle : 0; continue; }
      if (r.done !== null) { r.input.boost = false; r.input.throttle = Math.min(r.input.throttle, b.v < 38 ? 0.7 : 0); }
      // Tucked in behind another bike the air is thinner, and the boost cell fills
      b.draft = 0; for (const o of this.riders) if (o !== r) { const g = o.bike.dist - b.dist; if (g > 1.5 && g < 26 && Math.abs(o.bike.d - b.d) < 1.0 && b.v > 25) b.draft = Math.max(b.draft, (1 - g / 26) ** 0.5); }
      const deep = Math.abs(b.lean) > 0.62 && b.v > 24 ? 1 : 0; r.charge = b.draft * 0.13 + deep * 0.085; r.boost = clamp(r.boost + r.charge * dt, 0, 1); if (r.input.boost && r.boost > 0.02 && b.v > 8) { r.boost = Math.max(0, r.boost - 0.30 * dt); if (me && b.boosting < 0.05) ev.push({ type: "boost" }); } else r.input.boost = false;
      const g0 = b.gear, l0 = b.lap, h0 = b.hits; b.step(r.input, this.t, dt, push); if (me) { if (b.gear !== g0) ev.push({ type: "shift", n: b.gear - g0 }); if (b.hits !== h0) ev.push({ type: "scrape", power: b.scrape, side: Math.sign(b.d) }); }
      if (b.lap > l0 && r.done === null) { if (b.lap > 0) { const lt = this.time - r.lapStart; r.laps.push(lt); if (me && (this.best === null || lt < this.best)) this.best = lt; if (b.lap >= this.laps) { r.done = this.time; if (me) { this.phase = "finished"; ev.push({ type: "finish" }); } } else if (me) ev.push({ type: "lap", n: b.lap + 1 }); } r.lapStart = this.time; }
    }
    if (moving) this.touch(dt); const was = this.me.place; this.rank(); if (this.phase === "racing" && was && this.time > 2.5) { if (this.me.place < was) { ev.push({ type: "pass", n: this.me.place }); this.me.boost = Math.min(1, this.me.boost + 0.07); } else if (this.me.place > was) ev.push({ type: "passed", n: this.me.place }); }
  }
  /** Bikes that meet lean on each other: they part sideways, and the one behind gives way. */
  private touch(dt: number) {
    const R = this.riders; for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) { const a = R[i].bike, b = R[j].bike, g = b.dist - a.dist, x = b.d - a.d; if (Math.abs(g) > 2.0 || Math.abs(x) > 0.74) { if (i === 0 && Math.abs(g) < 2.6 && Math.abs(x) < 1.5 && Math.abs(a.v - b.v) > 2.5 && this.time - this.seen[j] > 3) { this.seen[j] = this.time; this.me.boost = Math.min(1, this.me.boost + 0.05); this.events.push({ type: "near", side: Math.sign(x) }); } continue; }
      const sx = x === 0 ? 1 : Math.sign(x), over = 0.74 - Math.abs(x), w = i === 0 ? 0.35 : 0.5; a.d = clamp(a.d - sx * over * w, -7, 7); b.d = clamp(b.d + sx * over * (1 - w), -7, 7); a.h -= sx * 0.35 * dt * (i === 0 ? 0.6 : 1); b.h += sx * 0.35 * dt; const back = g > 0 ? a : b, front = g > 0 ? b : a; if (Math.abs(g) > 1.1 && back.v > front.v) { const m = back.v - front.v; back.v -= m * 0.5; front.v += m * 0.16; } if (i === 0) this.events.push({ type: "bump", power: Math.min(1, over * 2 + Math.abs(a.v - b.v) * 0.08), side: sx }); }
  }
  standings() { return this.order.map((i) => { const r = this.riders[i]; return { i, info: RIDERS[i], time: r.done, gap: r.done === null ? null : r.done - (this.riders[this.order[0]].done ?? 0), best: r.laps.length ? Math.min(...r.laps) : null }; }); }
  gapTo(i: number) { return gap(this.t, this.me.bike.s, this.riders[i].bike.s); }
}
