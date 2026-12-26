/**
 * The poster wall: anyone may put the name of their business on the boards beside the track.
 * These are its rules, without storage or networking. The same code runs on Cloudflare (worker.mjs) and on your own computer (local.mjs).
 */
import { FAMOUS, PARTS, WORDS } from "./words.mjs";

/** Longest name and second line, how many looks there are, how many posters fit, and how many may go up in a day: from one address, and in all. */
export const NAME = 24, LINE = 32, LOOKS = 8, ROOM = 500, EACH = 10, DAY = 150, TRIES = 60, BODY = 2000;
/** Names that only the owner of the site may use. Written without spaces or capitals. */
export const OWN = ["mishflow", "monsoongp"];

const hex = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join(""), secret = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
export const hash = async (t) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))).slice(0, 40);

/** One line of plain text. Marks that turn or hide text go; the two joiners that Indian scripts need stay. */
export const tidy = (v) => (typeof v === "string" ? v.slice(0, 200) : "").normalize("NFC").replace(/[\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, "").replace(/[\s\p{Cc}]+/gu, " ").trim();
/** Letters and digits only, in lower case and without accents: "Café Déjà-Vu" and "CAFE DEJA VU" are the same name. */
export const bare = (t) => t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
const LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", 8: "b", "!": "i", "₹": "r" };
const rude = (t) => {
  const plain = t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), read = plain.replace(/[0134578!₹]/g, (x) => LEET[x]), split = (s) => s.split(/[^\p{L}\p{M}]+/u).filter(Boolean);
  if ([...split(plain), ...split(read)].some((w) => WORDS.has(w) || (w.length > 3 && WORDS.has(w.replace(/s$/, ""))))) return true;
  // A letter held down, "fuuuck", counts as one letter or as two
  const all = [bare(plain), bare(read)].flatMap((s) => [s, s.replace(/(.)\1{2,}/gu, "$1"), s.replace(/(.)\1{2,}/gu, "$1$1")]); if (all.some((s) => PARTS.some((p) => s.includes(p)))) return true;
  // Letters set apart, such as "f u c k": read runs of single letters as one word
  return (read.match(/(?:(?<![\p{L}\p{M}])[\p{L}](?![\p{L}\p{M}])[^\p{L}\p{M}]*){3,}/gu) ?? []).some((m) => WORDS.has(bare(m)));
};
const SIGNS = /^[\p{L}\p{M}\p{N}\u200c\u200d &'’.,+\-–/()!₹%:·]*$/u, LINK = /https?|www\b|:\/\/|\bdot\s*com\b|[\p{L}\p{N}-]{2,}\.(com|co|in|net|org|io|me|shop|store|xyz|info|biz|online|site|app|dev|link|live|club|ly)\b/iu, YEAR = /(?<!\p{N})(19|20)\p{N}{2}(?!\p{N})/gu, PHONE = /(?:\p{N}[\s().+\-–/]*){8}/u;

/** What a poster may say. Returns the clean poster, or why it cannot go up. */
export function check(p, boss = false) {
  const name = tidy(p?.name), line = tidy(p?.line), look = Number.isInteger(p?.look) && p.look >= 0 && p.look < LOOKS ? p.look : 0, all = `${name} ${line}`;
  if ([...name].length > NAME || [...line].length > LINE) return { why: "long" }; if ((name.match(/[\p{L}\p{M}\p{N}]/gu) ?? []).length < 2) return { why: "short" }; if (!SIGNS.test(all) || /\p{M}{6}/u.test(all)) return { why: "signs" };
  if (LINK.test(all) || PHONE.test(all.replace(YEAR, "x"))) return { why: "link" }; if (rude(name) || rude(line) || rude(all)) return { why: "rude" };
  const b = bare(name); if (FAMOUS.has(b)) return { why: "famous" }; if (!boss && OWN.some((o) => b.includes(o))) return { why: "own" };
  return { name, line, look };
}

const blank = () => ({ v: 1, posters: [], gone: [], log: { day: "", salt: "", all: 0, up: {}, tries: {} } }), no = (why) => ({ ok: false, why }), shown = ({ id, name, line, look, at }) => ({ id, name, line, look, at });
/** All posters, newest first. `load` returns what `save` was last given, or null. */
export class Wall {
  #s = null; #io; #now; #turn = Promise.resolve();
  constructor({ load = () => null, save = () => {}, now = () => Date.now() } = {}) { this.#io = { load, save }; this.#now = now; }
  async #state() { if (!this.#s) { const s = await this.#io.load(); this.#s ??= s && Array.isArray(s.posters) ? { ...blank(), ...s } : blank(); } return this.#s; }
  /** What everyone may see. `v` goes up with every change. */
  async list() { const s = await this.#state(); return { v: s.v, list: s.posters.map(shown) }; }
  /** Put up, change or take down a poster. One at a time, so two people cannot take the last place at once. */
  ask(m, from = "", boss = false) { const next = this.#turn.then(() => this.#ask(m ?? {}, from, boss)); this.#turn = next.catch(() => {}); return next; }

  async #ask(m, from, boss) {
    const s = await this.#state(), now = this.#now(), day = new Date(now).toISOString().slice(0, 10); if (s.log.day !== day) s.log = { day, salt: secret(8), all: 0, up: {}, tries: {} };
    // Addresses are not written down. What is counted is a scrambled form, with a key that is thrown away every day
    const who = await hash(s.log.salt + from), log = s.log; if (!boss && (log.tries[who] = (log.tries[who] ?? 0) + 1) > TRIES) return no("busy"); const done = async (extra) => { s.v++; await this.#io.save(s); return { ok: true, ...extra }; };
    const at = s.posters.findIndex((p) => p.id === m.id), old = s.posters[at], taken = (name, but) => s.posters.some((p) => p.id !== but && bare(p.name) === bare(name));
    switch (m.do) {
      case "boss": return { ok: boss };
      case "add": {
        const p = check(m, boss); if (p.why) return no(p.why); if (taken(p.name)) return no("same"); if (!boss) { if (s.gone.includes(bare(p.name))) return no("gone"); if (s.posters.length >= ROOM) return no("full"); if ((log.up[who] ?? 0) >= EACH || log.all >= DAY) return no("day"); log.up[who] = (log.up[who] ?? 0) + 1; log.all++; }
        const key = secret(16), poster = { id: secret(5), ...p, at: now, key: await hash(key) }; s.posters.unshift(poster); return done({ poster: shown(poster), key });
      }
      case "change": case "drop": {
        if (!old) return no("missing"); const mine = typeof m.key === "string" && (await hash(m.key)) === old.key; if (!mine && !boss) return no("notyours");
        if (m.do === "drop") { s.posters.splice(at, 1); if (!mine) s.gone = [bare(old.name), ...s.gone].slice(0, 1000); return done({}); }
        const p = check(m, boss); if (p.why) return no(p.why); if (taken(p.name, old.id)) return no("same"); if (!boss && s.gone.includes(bare(p.name))) return no("gone"); Object.assign(old, p); return done({ poster: shown(old) });
      }
      default: return no("missing");
    }
  }
}

/** Answers a request for /posters. `text` reads the body, `boss` tells whether it comes from the owner of the site. */
export async function answer(wall, { method, match, from, text, boss }) {
  const json = { "content-type": "application/json", "cache-control": "no-store" };
  if (method === "OPTIONS") return { status: 204, headers: { "access-control-allow-methods": "GET, POST", "access-control-allow-headers": "content-type, if-none-match", "access-control-max-age": "86400" }, body: null };
  if (method === "GET") { const l = await wall.list(), etag = `"${l.v}"`, headers = { ...json, etag, "access-control-expose-headers": "etag" }; return match === etag ? { status: 304, headers, body: null } : { status: 200, headers, body: JSON.stringify(l) }; }
  if (method !== "POST") return { status: 405, headers: json, body: JSON.stringify(no("missing")) };
  let m; try { const t = await text(); if (t.length > BODY) throw new Error("long"); m = JSON.parse(t); } catch { m = null; } if (!m || typeof m !== "object") return { status: 400, headers: json, body: JSON.stringify(no("missing")) };
  const a = await wall.ask(m, from, await boss(m)); return { status: 200, headers: json, body: JSON.stringify(a) };
}
