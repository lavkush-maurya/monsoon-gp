import { BIKE_IDS } from "./bikes";
import { COATS } from "./config";
import { MAP_IDS, type MapId } from "./maps";
import { MODES } from "./modes";
import { cleanSteering, type Steering } from "./pads";
import { cleanList, type Poster } from "./posters";
import { cleanName, packGhost, unpackGhost, type Ghost } from "./sim/ghost";
import type { Profile, Setup } from "./store";
import { WEATHER_IDS, type WeatherId } from "./weather";

/** What the browser remembers between visits. Storage can be switched off or full, so nothing here may throw. */
const KEY = "monsoon-gp", read = (k: string) => { try { return localStorage.getItem(`${KEY}.${k}`); } catch { return null; } }, write = (k: string, v: string) => { try { localStorage.setItem(`${KEY}.${k}`, v); } catch { /* private window, or no room left */ } };
const json = (t: string | null): Record<string, unknown> => { try { const v = JSON.parse(t ?? "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; } }, one = <T extends string>(v: unknown, of: readonly T[], or: T): T => (of.includes(v as T) ? (v as T) : or), whole = (v: unknown, lo: number, hi: number, or: number) => (typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : or);
export const FACES_N = 24;
/** A photo is a small JPEG written as text. Anything else is refused, wherever it came from. */
export const cleanPhoto = (v: unknown): string | null => (typeof v === "string" && v.length < 16000 && /^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(v) ? v : null);
export function cleanProfile(v: Record<string, unknown>): Profile { return { name: typeof v.name === "string" ? cleanName(v.name).trimEnd() : "", no: whole(v.no, 1, 99, 7), coat: whole(v.coat, 0, COATS.length - 1, 0), face: whole(v.face, 0, FACES_N - 1, 10), photo: cleanPhoto(v.photo) }; }
export function cleanSetup(v: Record<string, unknown>): Setup { return { map: one(v.map, MAP_IDS, "harbour"), weather: one(v.weather, WEATHER_IDS, "rain"), bike: one(v.bike, BIKE_IDS, "super"), mode: one(v.mode, MODES.map((m) => m.id), "race") }; }
export const saved = {
  profile: () => cleanProfile(json(read("rider"))), setup: () => cleanSetup(json(read("race"))), flags: () => { const f = json(read("flags")); return { muted: f.muted === true, camera: whole(f.camera, 0, 2, 0) }; },
  keepProfile: (p: Profile) => write("rider", JSON.stringify(p)), keepSetup: (s: Setup) => write("race", JSON.stringify(s)), keepFlags: (muted: boolean, camera: number) => write("flags", JSON.stringify({ muted, camera })),
  steering: () => cleanSteering(json(read("steering"))), keepSteering: (s: Steering) => write("steering", JSON.stringify(s)),
  /** The posters as they last were, so the boards are right from the first moment, and the keys to the ones you put up. */
  wall: () => { const v = json(read("wall")), k = v.keys && typeof v.keys === "object" ? Object.entries(v.keys) : []; return { list: cleanList(v.list), keys: Object.fromEntries(k.filter((e): e is [string, string] => typeof e[1] === "string").slice(0, 50)), owner: typeof v.owner === "string" ? v.owner : "" }; }, keepWall: (w: { list: Poster[]; keys: Record<string, string>; owner: string }) => write("wall", JSON.stringify({ list: w.list.slice(0, 60), keys: w.keys, owner: w.owner })),
  ghost: (m: MapId, w: WeatherId): Ghost | null => { const t = read(`ghost.${m}.${w}`); return t ? unpackGhost(t) : null; }, keepGhost: (g: Ghost) => write(`ghost.${g.map}.${g.weather}`, packGhost(g)),
};
