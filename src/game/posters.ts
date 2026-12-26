/** A business's name on the boards beside the track. Anyone can put one up; the rules are in rooms/wall.mjs. */
export type Poster = { id: string; name: string; line: string; look: number; at: number };
export type Art = "sun" | "truck" | "print" | "haveli" | "garland" | "kites" | "night" | "plain";
/** `trim` is the second colour, `deep` a shade of the ground that patterns are drawn in. */
export type Look = { name: string; art: Art; bg: string; deep: string; ink: string; trim: string };
export const LOOKS: readonly Look[] = [
  { name: "Sunburst", art: "sun", bg: "#6e1232", deep: "#520a22", ink: "#ffe3ab", trim: "#e8b24a" }, { name: "Truck art", art: "truck", bg: "#f5b80e", deep: "#0b6e43", ink: "#b8160a", trim: "#fff7df" },
  { name: "Block print", art: "print", bg: "#233072", deep: "#3f509e", ink: "#ffffff", trim: "#f4c866" }, { name: "Haveli", art: "haveli", bg: "#0d5d47", deep: "#0a4a38", ink: "#0a4636", trim: "#fff1d2" },
  { name: "Marigold", art: "garland", bg: "#b8134f", deep: "#8c0a39", ink: "#ffffff", trim: "#ffd136" }, { name: "Kites", art: "kites", bg: "#1b98d4", deep: "#a5e0f4", ink: "#0a2340", trim: "#ffffff" },
  { name: "Night", art: "night", bg: "#0b0d18", deep: "#3a1466", ink: "#ffffff", trim: "#19e1ff" }, { name: "Plain", art: "plain", bg: "#f6f2e9", deep: "#14161b", ink: "#14161b", trim: "#e0341c" },
];
export const NAME = 24, LINE = 32;
/** While typing: nothing longer than a poster, and only signs that shop names use. The server checks again, and more strictly. */
export const cleanText = (v: string, max: number) => [...v.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}\u200c\u200d &'’.,+\-–/()!₹%:·]/gu, "").replace(/\s+/g, " ").trimStart()].slice(0, max).join("");
/** Why the server said no, in words a player can act on. */
export const WHY: Record<string, string> = {
  short: "Type your business name, two letters or more.", long: "That is too long for a board.", signs: "Use letters, numbers and simple signs like & only.", link: "Names only, please: no links or phone numbers.", rude: "That can't go on a board. Please change the words.",
  famous: "That name belongs to a well-known company. Please use your own.", own: "That name belongs to the owner of this site.", same: "A poster with this name is already up.", gone: "The owner of this site took that name down.", day: "No more posters today. Please come back tomorrow.", busy: "Too many tries. Please come back tomorrow.",
  full: "Every place is taken right now.", notyours: "Only the person who put this poster up can change it.", missing: "That poster is no longer up.", locked: "Only the owner of this page can change the posters here.", net: "The poster server did not answer. Try again in a moment.",
};
const whole = (v: unknown, n: number) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < n ? v : 0);
/** The list as it came over the network, with anything odd left out. */
export function cleanList(v: unknown): Poster[] { return Array.isArray(v) ? v.filter((p) => p && typeof p.id === "string" && typeof p.name === "string").slice(0, 500).map((p) => ({ id: p.id.slice(0, 40), name: cleanText(p.name, NAME), line: cleanText(typeof p.line === "string" ? p.line : "", LINE), look: whole(p.look, LOOKS.length), at: typeof p.at === "number" ? p.at : 0 })).filter((p) => p.name) : []; }

/** Which posters hang this time, if there are more than places. Yours always do, then the three newest, and the others take turns from race to race. The list has the newest first. */
export function share(list: readonly Poster[], mine: ReadonlySet<string>, turn: number, places: number): Poster[] {
  const own = list.filter((p) => mine.has(p.id)), rest = list.filter((p) => !mine.has(p.id)), fresh = rest.slice(0, 3), old = rest.slice(3), free = Math.max(1, places - own.length - fresh.length), k = old.length > free ? (turn * free) % old.length : 0;
  return [...own, ...fresh, ...old.slice(k), ...old.slice(0, k)].slice(0, places);
}
