import { BIKE_IDS, type BikeId } from "../bikes";
import { MAP_IDS, type MapId } from "../maps";
import { WEATHER_IDS, type WeatherId } from "../weather";

/** One lap, four times a second: how far, how wide, how much lean. Small enough to travel inside a link. */
export type Ghost = { map: MapId; weather: WeatherId; bike: BikeId; name: string; no: number; color: string; time: number; s: number[]; d: number[]; lean: number[] };
const EVERY = 0.25, DS = 0.125, DD = 0.0625, DL = 0.0085, VERSION = 1;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** Records the lap that is being ridden. Moments between two steps are worked out, so a fast lap stays exact. */
export class Tape {
  s: number[] = []; d: number[] = []; lean: number[] = []; private line = 0; private t = 0; private last = 0; on = false;
  /** Call on the step that crosses the line. `past` is how many metres beyond it the bike already is. */
  start(dist: number, past: number, bike: { v: number; d: number; lean: number }) { this.line = dist - past; this.last = past; this.t = past / Math.max(1, bike.v); this.s = [0]; this.d = [bike.d]; this.lean = [bike.lean]; this.on = true; }
  run(dt: number, dist: number, bike: { d: number; lean: number }) { if (!this.on) return; const was = this.t, now = dist - this.line; this.t += dt; while (this.t >= EVERY * this.s.length) { const f = (EVERY * this.s.length - was) / dt; this.s.push(this.last + (now - this.last) * f); this.d.push(bike.d); this.lean.push(bike.lean); } this.last = now; if (this.s.length > 990) this.on = false; }
  /** Closes the lap, with one last point so the ghost reaches the line. */
  stop() { this.on = false; return { s: this.s, d: this.d, lean: this.lean }; }
}
/** Where the ghost is t seconds into its lap. Past the end it rides on at its last speed. */
export function ghostAt(g: Ghost, t: number) {
  const n = g.s.length, u = clamp(t / EVERY, 0, n - 1.001), i = Math.floor(u), f = u - i, at = (a: number[], k: number) => (k < 0 ? 2 * a[0] - a[1] : k > n - 1 ? 2 * a[n - 1] - a[n - 2] : a[k]), curve = (a: number[]) => { const p0 = at(a, i - 1), p1 = at(a, i), p2 = at(a, i + 1), p3 = at(a, i + 2); return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0))); };
  const v = (at(g.s, i + 1) - at(g.s, i)) / EVERY, late = Math.max(0, t - (n - 1) * EVERY); return { s: curve(g.s) + late * v, d: curve(g.d), lean: curve(g.lean), v };
}

/** The moment in its lap when the ghost was s metres past the line. */
export function timeAt(g: Ghost, s: number) { const n = g.s.length; if (s >= g.s[n - 1]) return Math.min(g.time, (n - 1) * EVERY); let a = 0, b = n - 1; while (b - a > 1) { const c = (a + b) >> 1; if (g.s[c] <= s) a = c; else b = c; } return (a + Math.max(0, s - g.s[a]) / Math.max(0.01, g.s[a + 1] - g.s[a])) * EVERY; }

const toText = (b: Uint8Array) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const toBytes = (t: string) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
export function packGhost(g: Ghost): string {
  const name = new TextEncoder().encode(g.name).slice(0, 40), n = Math.min(1000, g.s.length), out = new Uint8Array(14 + name.length + (n - 1) * 3 + 2), rgb = parseInt(g.color.slice(1), 16), ms = Math.round(g.time * 1000);
  out.set([VERSION, MAP_IDS.indexOf(g.map), WEATHER_IDS.indexOf(g.weather), BIKE_IDS.indexOf(g.bike), g.no, rgb >> 16, (rgb >> 8) & 255, rgb & 255, ms >> 16, (ms >> 8) & 255, ms & 255, name.length], 0); out.set(name, 12); let p = 12 + name.length; out[p++] = n >> 8; out[p++] = n & 255; out[p++] = clamp(Math.round(g.d[0] / DD), -127, 127) & 255; out[p++] = clamp(Math.round(g.lean[0] / DL), -127, 127) & 255;
  let sum = 0; for (let i = 1; i < n; i++) { const step = clamp(Math.round((g.s[i] - sum) / DS), 0, 255); sum += step * DS; out[p++] = step; out[p++] = clamp(Math.round(g.d[i] / DD), -127, 127) & 255; out[p++] = clamp(Math.round(g.lean[i] / DL), -127, 127) & 255; }
  return toText(out);
}
/** Reads a ghost from a link. Links come from other people, so anything odd gives null instead of a strange lap. */
export function unpackGhost(text: string): Ghost | null {
  try {
    if (text.length > 6000) return null; const b = toBytes(text), sign = (x: number) => (x > 127 ? x - 256 : x); if (b[0] !== VERSION) return null; const map = MAP_IDS[b[1]], weather = WEATHER_IDS[b[2]], bike = BIKE_IDS[b[3]], len = b[11]; if (!map || !weather || !bike || len > 40) return null;
    const name = cleanName(new TextDecoder().decode(b.slice(12, 12 + len))) || "A friend"; let p = 12 + len; const n = (b[p] << 8) | b[p + 1]; p += 2; if (n < 40 || n > 1000 || b.length !== p + 2 + (n - 1) * 3) return null;
    const s = [0], d = [sign(b[p++]) * DD], lean = [sign(b[p++]) * DL]; for (let i = 1; i < n; i++) { s.push(s[i - 1] + b[p++] * DS); d.push(sign(b[p++]) * DD); lean.push(sign(b[p++]) * DL); }
    const time = ((b[8] << 16) | (b[9] << 8) | b[10]) / 1000; if (time < 30 || Math.abs(time - (n - 1) * EVERY) > 1) return null; return { map, weather, bike, name, no: Math.min(99, b[4]), color: "#" + ((b[5] << 16) | (b[6] << 8) | b[7]).toString(16).padStart(6, "0"), time, s, d, lean };
  } catch { return null; }
}
/** Names travel between players, so keep them short and plain: letters of any language, digits, spaces and a few marks. */
export const cleanName = (s: string) => s.normalize("NFC").replace(/[^\p{L}\p{M}\p{N} ._'-]/gu, "").replace(/\s+/g, " ").trimStart().slice(0, 14);
