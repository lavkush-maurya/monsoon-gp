import type { BikeId } from "../bikes";
import { asRider, RIDERS } from "../config";
import { clamp } from "../sim/bike";
import { RIVAL_BIKES, type Entrant, type Race, type Racer } from "../sim/race";
import { wrap } from "../sim/track";
import { cleanProfile, cleanSetup } from "../saved";
import type { Profile, RoomView, Setup } from "../store";
import { BIKE_IDS } from "../bikes";

/** The room server. In development it is `npm run rooms` on this computer; online it is the address you set up once. Empty means this copy has no rooms. */
const FIXED = process.env.NEXT_PUBLIC_ROOMS_URL ?? "";
export const roomsAt = () => { if (FIXED) return FIXED === "off" ? "" : FIXED.replace(/^http/, "ws").replace(/\/$/, ""); if (typeof location === "undefined") return ""; const h = location.hostname, home = h === "localhost" || h.endsWith(".local") || /^(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h); return home && location.protocol === "http:" ? `ws://${h}:3001` : ""; };
type Who = Profile & { bike: BikeId };
type Seen = { k: number; at: number; dist: number; d: number; v: number; h: number; lean: number; acc: number; boost: number; brake: number };
export type Start = { at: number; hold: number; seed: number; order: string[]; setup: Setup };
export type Hooks = { view(v: RoomView | null): void; setup(s: Setup): void; start(s: Start): void; out(id: string, time: number): void; fin(id: string, time: number): void; lap(id: string, time: number): void; left(id: string): void; say(text: string): void };
const LETTERS = "BCDFGHJKLMNPQRSTVWXZ", newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (x) => LETTERS[x % 20]).join(""), WHY: Record<string, string> = { full: "That room already has eight riders.", none: "There is no room with that code. Check it with your friend.", taken: "" }, EVERY = 1 / 14;
const fin = (x: unknown) => typeof x === "number" && Number.isFinite(x);

/** Is this address only good on this computer? */
export const alone = (origin: string) => /^https?:\/\/(localhost|127\.)/.test(origin);
/** The address to give a friend. "localhost" in a link would send them to their own device, so the room server on this computer is asked where it is on the Wi-Fi. */
export const doorstep = async () => { const o = location.origin; if (!alone(o)) return o; try { const r = await fetch(`http://${location.hostname}:3001`, { signal: AbortSignal.timeout(8000) }), { lan } = (await r.json()) as { lan?: unknown }; return typeof lan === "string" && /^\d+(\.\d+){3}$/.test(lan) ? `http://${lan}:${location.port || 80}` : o; } catch { return o; } };
/** What a room is about to race, asked before joining, so an invited friend loads the right map first. Null if there is no answer within three seconds. */
export function peek(code: string): Promise<Setup | null> {
  const base = roomsAt(); if (!base || !/^[A-Z]{4}$/.test(code)) return Promise.resolve(null); return new Promise((done) => { let ws: WebSocket; const end = (s: Setup | null) => { clearTimeout(late); done(s); try { ws.close(); } catch { /* never opened */ } }, late = setTimeout(() => end(null), 3000); try { ws = new WebSocket(`${base}/room/${code}`); } catch { done(null); return; } ws.onopen = () => ws.send(JSON.stringify({ t: "peek" })); ws.onerror = () => end(null); ws.onmessage = (e) => { try { const m = JSON.parse(String(e.data)); if (m.t === "setup" && m.setup) end(cleanSetup(m.setup)); else if (m.t === "no" || m.t === "setup") end(null); } catch { end(null); } }; });
}
/** Your place in a room. Everyone rides their own bike on their own computer and tells the others where it is; the host's computer also rides the rivals. */
export class Link {
  id = ""; code = ""; hostId = ""; racing = false; peers = new Map<string, { me: Who; here: string | null }>(); setup: Setup | null = null; private ws: WebSocket | null = null; private offset = 0; private quick = 1e9; private beat: ReturnType<typeof setInterval> | undefined; private me!: Who; private first: Setup | null = null; private wanted = false; private state: RoomView["state"] = "off"; private seen = new Map<string, Seen>(); private wait = 0; private tries = 0; private noted = "";
  constructor(private on: Hooks) {}
  get open() { return this.state === "open"; } get host() { return this.open && this.id === this.hostId; }
  /** Everyone in the room, in the order they came in: the same list on every screen. */
  ids() { return [...this.peers.keys()].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))); }
  /** The room's clock in seconds, the same on every screen to within a few hundredths. */
  now() { return (performance.now() + this.offset) / 1000; }
  private send(m: unknown) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  private show(note?: string) { if (note !== undefined) this.noted = note; this.on.view(this.state === "off" ? null : { state: this.state, code: this.code, host: this.host, racing: this.racing, note: this.noted || undefined, mates: this.ids().map((id) => [id, this.peers.get(id)!] as const).map(([id, p]) => ({ id, name: p.me.name || "Rider", no: p.me.no, coat: p.me.coat, face: p.me.face, photo: p.me.photo, bike: p.me.bike, host: id === this.hostId, you: id === this.id, here: !!this.setup && p.here === this.setup.map })) }); }

  create(me: Who, setup: Setup) { this.me = me; this.first = setup; this.connect(newCode(), true); }
  join(code: string, me: Who) { this.me = me; this.first = null; this.connect(code.toUpperCase(), false); }
  private connect(code: string, fresh: boolean) {
    this.shut(); const base = roomsAt(); this.code = code; this.wanted = true; this.state = "joining"; this.show(""); if (!base) { this.state = "lost"; this.show("Online rooms are not switched on for this copy of the game."); return; }
    let ws: WebSocket; try { ws = new WebSocket(`${base}/room/${code}${fresh ? "?new=1" : ""}`); } catch { this.state = "lost"; this.show("That room address does not work."); return; } this.ws = ws;
    ws.onopen = () => { this.quick = 1e9; for (let i = 0; i < 5; i++) setTimeout(() => this.ping(), i * 140); this.beat = setInterval(() => this.ping(), 4000); this.send({ t: "hello", me: this.me, setup: this.first }); };
    ws.onmessage = (e) => { if (ws === this.ws && typeof e.data === "string") this.hear(e.data); };
    ws.onclose = () => { if (ws !== this.ws) return; const was = this.state; this.shut(); if (!this.wanted) return; this.state = "lost"; this.show(this.noted || (was === "open" ? "The connection to the room was lost." : /localhost|127\.|192\.|10\./.test(base) ? "The room server is not running. Start it with: npm run rooms" : "The room server did not answer. Try again in a moment.")); };
  }
  private shut() { clearInterval(this.beat); const ws = this.ws; this.ws = null; if (ws) { ws.onclose = null; ws.close(); } this.peers.clear(); this.seen.clear(); this.id = this.hostId = ""; this.racing = false; this.setup = null; }
  leave() { this.wanted = false; this.shut(); this.state = "off"; this.show(""); }
  private ping() { this.send({ t: "ping", c: performance.now() }); }

  private hear(text: string) {
    if (text.length > 200000) return; let m: Record<string, unknown>; try { m = JSON.parse(text); } catch { return; } const id = typeof m.id === "string" ? m.id : "", time = fin(m.time) ? (m.time as number) : 0;
    switch (m.t) {
      case "no": { const why = String(m.why); if (why === "taken" && this.tries++ < 5) { this.connect(newCode(), true); return; } this.noted = WHY[why] || "The room could not be opened."; break; }
      case "pong": { const now = performance.now(), trip = now - (m.c as number); if (fin(m.s) && trip >= 0 && trip < this.quick * 1.25 + 4) { this.quick = Math.min(this.quick, trip); const o = (m.s as number) + trip / 2 - now; this.offset = this.quick === trip || Math.abs(o - this.offset) > 500 ? o : this.offset + (o - this.offset) * 0.25; } break; }
      case "hi": this.id = id; this.peers.set(id, { me: this.me, here: null }); this.state = "open"; this.tries = 0; this.show(""); break;
      case "who": { const w = (m.me ?? {}) as Record<string, unknown>, me: Who = { ...cleanProfile(w), bike: BIKE_IDS.includes(w.bike as BikeId) ? (w.bike as BikeId) : "super" }, had = this.peers.get(id); this.peers.set(id, { me, here: had?.here ?? null }); if (!had && id !== this.id && this.id) this.on.say(`${me.name || "A rider"} joined`); this.show(); break; }
      case "left": { const p = this.peers.get(id); this.peers.delete(id); this.seen.delete(id); if (p) this.on.say(`${p.me.name || "A rider"} left`); this.on.left(id); this.show(); break; }
      case "room": { const was = this.hostId; this.hostId = String(m.host); this.racing = m.racing === true; for (const q of (Array.isArray(m.list) ? m.list : []) as { id: string; here: string | null }[]) { const p = this.peers.get(q.id); if (p) p.here = q.here; } if (m.setup) { const s = cleanSetup(m.setup as Record<string, unknown>), old = this.setup; this.setup = s; if (!old || old.map !== s.map || old.weather !== s.weather || old.mode !== s.mode) this.on.setup(s); } if (was && was !== this.hostId && this.host) this.on.say("You are the host now"); this.show(); break; }
      case "start": if (Array.isArray(m.order) && fin(m.at)) { this.racing = true; this.seen.clear(); this.on.start({ at: (m.at as number) / 1000, hold: fin(m.hold) ? (m.hold as number) : 5, seed: fin(m.seed) ? (m.seed as number) : 1, order: (m.order as unknown[]).filter((x): x is string => typeof x === "string" && this.peers.has(x)), setup: cleanSetup((m.setup ?? {}) as Record<string, unknown>) }); } break;
      case "p": for (const x of (Array.isArray(m.a) ? m.a : []) as unknown[][]) if (Array.isArray(x) && typeof x[0] === "string" && x.slice(1, 9).every(fin) && x.length >= 9) { const n = x as [string, ...number[]], old = this.seen.get(n[0]); if (!old || (m.k as number) >= old.k) this.seen.set(n[0], { k: m.k as number, at: performance.now(), dist: n[1], d: clamp(n[2], -7.4, 7.4), v: clamp(n[3], 0, 120), h: clamp(n[4], -1.2, 1.2), lean: clamp(n[5], -1.2, 1.2), acc: clamp(n[6], -16, 16), boost: n[7], brake: n[8] }); } break;
      case "lap": this.on.lap(id, time); break; case "fin": this.on.fin(id, time); break; case "out": this.on.out(id, time); break;
    }
  }
  /** You changed your name, photo, colours or bike. */
  dress(me: Who) { this.me = me; if (this.open) this.send({ t: "hello", me }); }
  pick(setup: Setup) { if (this.host) { this.send({ t: "setup", setup: { map: setup.map, weather: setup.weather, mode: setup.mode } }); } }
  here(map: string) { this.send({ t: "here", map }); }
  begin() { if (this.host) this.send({ t: "start", hold: 4.6 + Math.random() * 1.1, seed: Math.floor(Math.random() * 1e6) }); }
  end() { if (this.host) this.send({ t: "end" }); }
  tellLap(id: string, time: number) { this.send({ t: "lap", id, time }); } tellFin(id: string, time: number) { this.send({ t: "fin", id, time }); } tellOut(id: string, time: number) { this.send({ t: "out", id, time }); }

  /** The grid for a room: friends together at the back, rivals in front to catch. The same on every screen, except that you are always first in your own list. */
  field(order: string[], seed = 0): Entrant[] {
    order = order.filter((id) => this.peers.has(id)); if (!order.includes(this.id)) order = [this.id, ...order]; const n = Math.min(8, order.length), list: Entrant[] = order.slice(0, n).map((id, i) => { const p = this.peers.get(id)!.me; return { id, info: asRider({ ...p, name: p.name || `Rider ${i + 1}` }), bike: p.bike, kind: id === this.id ? "me" : "net", team: (i % 2) as 0 | 1, slot: 8 - n + ((i + seed) % n), photo: p.photo ?? undefined }; });
    const taken = new Set(list.map((e) => e.info.no)); for (let i = 0; i < 8 - n; i++) { const r = RIDERS[i + 1], no = taken.has(r.no) ? (r.no % 98) + 1 : r.no; list.push({ id: `ai${i + 1}`, info: { ...r, no }, bike: RIVAL_BIKES[i + 1], kind: this.host ? "ai" : "net", team: ((n + i) % 2) as 0 | 1, slot: i }); } return list.sort((a, b) => Number(b.id === this.id) - Number(a.id === this.id));
  }
  /** Tell the others where we are, about fourteen times a second. */
  tick(race: Race, dt: number) {
    if (!this.open || (this.wait -= dt) > 0) return; this.wait = EVERY; const r2 = (x: number) => Math.round(x * 100) / 100, r3 = (x: number) => Math.round(x * 1000) / 1000, a = race.riders.filter((r) => r.who.kind !== "net" && r.out === null).map((r) => { const b = r.bike; return [r.who.id, r2(b.dist), r2(b.d), r2(b.v), r3(b.h), r3(b.lean), r2(b.acc), r2(b.boosting), r2(b.brake)]; }); if (a.length) this.send({ t: "p", k: r3(race.time), a });
  }
  /** Moves a friend's bike: carry on from the last thing they said, then ease towards it, so nobody jumps. */
  follow = (r: Racer, dt: number, race: Race) => {
    const b = r.bike, n = this.seen.get(r.who.id), t = race.t; if (!n) return; const age = clamp(race.time - n.k, 0, 1.4), v = Math.max(0, n.v + n.acc * Math.min(age, 0.35)), run = (n.v + v) / 2, want = n.dist + run * Math.cos(n.h) * age, side = clamp(n.d + run * Math.sin(n.h) * Math.min(age, 0.4), -7.1, 7.1), off = want - b.dist, stale = performance.now() - n.at > 2500;
    if (Math.abs(off) > 25) { b.dist = want; b.d = side; } else { b.dist += v * Math.cos(n.h) * (stale ? 0 : dt) + off * (1 - Math.exp(-5 * dt)); b.d += (side - b.d) * (1 - Math.exp(-9 * dt)); } const e = 1 - Math.exp(-10 * dt); b.acc = n.acc; b.v += ((stale ? 0 : v) - b.v) * e; b.h += (n.h - b.h) * e; b.lean += (n.lean - b.lean) * e; b.boosting += (n.boost - b.boosting) * e; b.brake += (n.brake - b.brake) * e; b.throttle = n.acc > 0.3 || n.v > 40 ? 1 : 0;
    b.s = wrap(t, b.dist); b.lap = Math.floor(b.dist / t.length); b.spin += (b.v / 0.326) * dt; if (b.spin > 6283.185) b.spin -= 6283.185; const G = b.spec.gears; while (b.gear < 6 && b.v > G[b.gear - 1] * 0.985) b.gear++; while (b.gear > 1 && b.v < G[b.gear - 2] * 0.8) b.gear--; b.rpm += (Math.max(1500, (b.v / G[b.gear - 1]) * b.spec.redline) - b.rpm) * Math.min(1, dt * 18);
  };
}
