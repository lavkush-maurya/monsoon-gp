/**
 * The rules of a room, without any networking: who is in it, who is the host, and which messages go to whom.
 * The same code runs on Cloudflare (worker.mjs) and on your own computer (local.mjs).
 */
export const MAX = 8, HELLO_MAX = 24000, SMALL_MAX = 1600, CODE = /^[A-Z]{4}$/;
const num = (v, lo, hi, or) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or), word = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");

export class Room {
  people = new Map(); setup = null; racing = false; count = 0;
  constructor(now = () => Date.now()) { this.now = now; }
  get size() { return this.people.size; }
  get host() { return this.people.keys().next().value ?? null; }

  /** Someone opens a connection. `send` takes text, `close` ends it. Returns their id, or null when the room is full. */
  enter(send, close) { if (this.size >= MAX) { send(JSON.stringify({ t: "no", why: "full" })); return null; } const id = `p${++this.count}`; this.people.set(id, { id, send, close, me: null, here: null, tokens: 90, seen: this.now(), dropped: 0 }); return id; }
  leave(id) { if (!this.people.delete(id)) return; if (!this.size) { this.racing = false; return; } this.all({ t: "left", id }); this.tell(); }

  text(id, raw) {
    const who = this.people.get(id); if (!who || typeof raw !== "string") return;
    // Nobody may flood the others: about 45 messages a second, with some slack
    const now = this.now(); who.tokens = Math.min(90, who.tokens + ((now - who.seen) / 1000) * 45); who.seen = now; if (who.tokens < 1) { if (++who.dropped > 600) who.close(); return; } who.tokens--;
    if (raw.length > HELLO_MAX) return; let m; try { m = JSON.parse(raw); } catch { return; } if (!m || typeof m !== "object" || (raw.length > SMALL_MAX && m.t !== "hello")) return; const host = id === this.host;
    switch (m.t) {
      case "ping": who.send(JSON.stringify({ t: "pong", c: m.c, s: now })); break;
      // Someone who has the link but has not joined yet: which map should they be loading?
      case "peek": who.send(JSON.stringify({ t: "setup", setup: this.setup })); break;
      case "hello": { const first = !who.me, p = m.me ?? {}; who.me = { name: word(p.name, 20), no: num(p.no, 1, 99, 7), coat: num(p.coat, 0, 20, 0), face: num(p.face, 0, 40, 0), bike: word(p.bike, 8), photo: typeof p.photo === "string" && p.photo.length < 16000 && p.photo.startsWith("data:image/") ? p.photo : null };
        if (first) { who.send(JSON.stringify({ t: "hi", id })); for (const o of this.people.values()) if (o.me && o !== who) who.send(JSON.stringify({ t: "who", id: o.id, me: o.me })); if (host && m.setup) this.setup = m.setup; } this.all({ t: "who", id, me: who.me }); this.tell(); break; }
      case "setup": if (host && m.setup && typeof m.setup === "object") { this.setup = m.setup; for (const o of this.people.values()) if (o.here !== this.setup.map) o.here = null; this.tell(); } break;
      case "here": who.here = word(m.map, 12); this.tell(); break;
      case "start": if (host && !this.racing) { this.racing = true; this.all({ t: "start", at: now + 2600, hold: num(m.hold, 4, 7, 5), seed: num(m.seed, 0, 1e6, 1) | 0, order: [...this.people.values()].filter((o) => o.me).map((o) => o.id), setup: this.setup }); this.tell(); } break;
      case "end": if (host && this.racing) { this.racing = false; this.tell(); } break;
      // Positions: everybody reports their own bike, the host also the rivals it rides for the room
      case "p": if (Array.isArray(m.a)) { const a = m.a.filter((x) => Array.isArray(x) && (x[0] === id || (host && /^ai\d$/.test(x[0])))).slice(0, 8); if (a.length) this.all({ t: "p", k: num(m.k, 0, 1e5, 0), a }, id); } break;
      case "lap": case "fin": { const own = m.id === id || (host && /^ai\d$/.test(m.id)); if (own) this.all({ t: m.t, id: m.id, time: num(m.time, 0, 1e5, 0) }, id); break; }
      case "out": if (host || m.id === id) this.all({ t: "out", id: word(m.id, 6), time: num(m.time, 0, 1e5, 0) }, id); break;
    }
  }
  tell() { this.all({ t: "room", host: this.host, racing: this.racing, setup: this.setup, list: [...this.people.values()].filter((o) => o.me).map((o) => ({ id: o.id, here: o.here })) }); }
  all(m, but) { const text = JSON.stringify(m); for (const o of this.people.values()) if (o.id !== but) o.send(text); }
}
