/** How the game is steered: which keys do what, and where the on-screen buttons sit. Kept on this device. */
export type Hold = "left" | "right" | "up" | "down" | "boost"; export type Tap = "view" | "pause" | "mute"; export type Act = Hold | Tap;
export type Pad = { /** Centre, as a share of the screen. */ x: number; y: number; /** Across, in pixels: a thumb is the same size on every screen. */ d: number };
export type Shape = "wide" | "tall";
export type Steering = { show: "auto" | "on" | "off"; /** 1 is solid, 0.15 is barely there. */ alpha: number; keys: Record<Act, string[]>; pads: Record<Shape, Record<Hold, Pad>> };

export const ACTS: { id: Act; name: string }[] = [{ id: "up", name: "Throttle" }, { id: "down", name: "Brake" }, { id: "left", name: "Lean left" }, { id: "right", name: "Lean right" }, { id: "boost", name: "Boost" }, { id: "view", name: "Camera" }, { id: "pause", name: "Pause" }, { id: "mute", name: "Sound" }];
export const PADS: { id: Hold; name: string; sign: string }[] = [{ id: "left", name: "Lean left", sign: "‹" }, { id: "right", name: "Lean right", sign: "›" }, { id: "down", name: "Brake", sign: "Brake" }, { id: "up", name: "Throttle", sign: "Go" }, { id: "boost", name: "Boost", sign: "Boost" }];
export const SMALLEST = 48, BIGGEST = 220;
const KEYS: Record<Act, string[]> = { up: ["ArrowUp", "KeyW"], down: ["ArrowDown", "KeyS"], left: ["ArrowLeft", "KeyA"], right: ["ArrowRight", "KeyD"], boost: ["Space", "ShiftLeft"], view: ["KeyC"], pause: ["KeyP"], mute: ["KeyM"] };
const PLACES: Record<Shape, Record<Hold, Pad>> = {
  wide: { left: { x: 0.080, y: 0.80, d: 88 }, right: { x: 0.238, y: 0.80, d: 88 }, down: { x: 0.752, y: 0.82, d: 80 }, up: { x: 0.910, y: 0.77, d: 100 }, boost: { x: 0.922, y: 0.41, d: 74 } },
  tall: { left: { x: 0.145, y: 0.915, d: 84 }, right: { x: 0.385, y: 0.915, d: 84 }, down: { x: 0.605, y: 0.925, d: 74 }, up: { x: 0.845, y: 0.91, d: 98 }, boost: { x: 0.855, y: 0.785, d: 72 } },
};
const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
export const fresh = (): Steering => ({ show: "auto", alpha: 0.55, keys: copy(KEYS), pads: copy(PLACES) });
export const freshKeys = () => copy(KEYS), freshPads = () => copy(PLACES);
export const shapeOf = (w: number, h: number): Shape => (w >= h ? "wide" : "tall");
/** Keeps a whole button on the screen, whatever the screen has become since it was placed. */
export function fit(p: Pad, w: number, h: number): Pad { const d = Math.min(p.d, w * 0.6, h * 0.6), rx = d / 2 / w, ry = d / 2 / h, c = (v: number, r: number) => Math.max(r, Math.min(1 - r, v)); return { x: c(p.x, rx), y: c(p.y, ry), d }; }

/** These always do the same thing, so they cannot be handed out. */
const FIXED = new Set(["Escape", "Enter", "NumpadEnter", "Tab", "MetaLeft", "MetaRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight", "CapsLock", "KeyR"]);
/** Give an action a new key. If another action had that key, it takes over the old one, so nothing is ever left without a key. */
export function assign(keys: Record<Act, string[]>, act: Act, code: string): Record<Act, string[]> | null {
  if (!code || FIXED.has(code) || /^F\d+$/.test(code)) return null; const out = copy(keys), old = out[act]; if (old.length === 1 && old[0] === code) return out; for (const a of ACTS) if (a.id !== act && out[a.id].includes(code)) { const rest = out[a.id].filter((k) => k !== code); out[a.id] = rest.length ? rest : [old.find((k) => k !== code) ?? old[0]]; } out[act] = [code]; return out;
}
const SIGN: Record<string, string> = { ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Space: "Space", ShiftLeft: "Shift", ShiftRight: "Right Shift", Comma: ",", Period: ".", Slash: "/", Semicolon: ";", Quote: "'", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Minus: "-", Equal: "=", Backquote: "`", Backspace: "⌫" };
export const keyName = (code: string) => SIGN[code] ?? code.replace(/^Key/, "").replace(/^Digit/, "").replace(/^Numpad/, "Num ");

const num = (v: unknown, lo: number, hi: number, or: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : or);
/** Reads what was saved, and mends anything that is missing or odd. */
export function cleanSteering(v: Record<string, unknown>): Steering {
  const s = fresh(), keys = (v.keys ?? {}) as Record<string, unknown>, pads = (v.pads ?? {}) as Record<string, Record<string, Partial<Pad>>>; if (v.show === "on" || v.show === "off") s.show = v.show; s.alpha = num(v.alpha, 0.15, 1, s.alpha);
  const used = new Set<string>(); let whole = true; for (const a of ACTS) { const k = keys[a.id]; if (!Array.isArray(k) || !k.length || !k.every((x) => typeof x === "string" && x.length < 24 && !FIXED.has(x) && !used.has(x))) { whole = false; break; } for (const x of k) used.add(x); } if (whole) for (const a of ACTS) s.keys[a.id] = (keys[a.id] as string[]).slice(0, 3);
  for (const o of ["wide", "tall"] as const) for (const p of PADS) { const q = pads[o]?.[p.id], z = s.pads[o][p.id]; if (q) s.pads[o][p.id] = { x: num(q.x, 0, 1, z.x), y: num(q.y, 0, 1, z.y), d: num(q.d, SMALLEST, BIGGEST, z.d) }; } return s;
}
