import * as THREE from "three/webgpu";
import type { Poster } from "../posters";
import { paintBoard, paintPoster, paintShop } from "../ui/poster";

/** Every company name in the game except MISHFLOW is made up, in the style of Surat and Bengaluru shops. The words in Hindi, Gujarati and Kannada are everyday ones: tea, coffee, snacks, flowers. */
type Board = [text: string, bg: string, fg: string, other?: string];
const BANNERS: (Board | null)[] = [
  ["MONSOON GP", "#0d1016", "#f3efe6"], ["MISHFLOW", "#5a1026", "#f6d9a0"], ["NAMMARO MOTORS", "#c81f08", "#f3efe6"], ["SURTIVA SILKS", "#e9e4d8", "#7a1040"], ["KAAPIVO COFFEE", "#3a1d10", "#ffd9a0"], ["BENGAVOLT", "#101216", "#f2b705"], ["TAPIVO TYRES", "#0e3f8f", "#ffffff"], ["MISHFLOW HOME DECOR", "#f6ead2", "#5a1026"],
  null, null, ["LAST CORNER", "#0a0c10", "#ff5a36"], ["SLOW IN, FAST OUT", "#0a0c10", "#8fd3ff"], ["150", "#f3efe6", "#14161b"], ["100", "#f3efe6", "#14161b"], ["50", "#f3efe6", "#14161b"], ["HEERAZO DIAMONDS", "#0a5c5c", "#eef6f2"], ["CUBBONIX HELMETS", "#0a5c3c", "#eef0e6"], ["ZARIKO THREADS", "#4a1a7a", "#ffd34a"], ["LOCHOLA SNACKS", "#f2b705", "#7a1408"], ["HORN OK PLEASE", "#f2b705", "#b01408"],
  ["MISHFLOW", "#f3efe6", "#5a1026"], ["CHAI ADDA", "#c81f08", "#fff1c9"], ["DOSAJET", "#0d5c3a", "#fff1c9"], ["GARBA NIGHTS", "#6a0f4a", "#ffd34a"],
];
const SHOPS: Board[] = [
  ["CHAI ADDA", "#b3260f", "#fff1c9", "चाय"], ["KAAPIVO", "#3a1d10", "#ffd9a0", "ಕಾಫಿ"], ["MISHFLOW", "#5a1026", "#f6d9a0"], ["SURTIVA SILKS", "#7a1040", "#ffe3ee"], ["LOCHOLA", "#f2b705", "#7a1408", "લોચો"], ["HEERAZO JEWELS", "#0a4a4a", "#f7e7b0"], ["DOSAJET", "#0d5c3a", "#fff1c9", "ದೋಸೆ"], ["ZARIKO", "#4a1a7a", "#ffd34a"],
  ["MOBILE CORNER", "#0b3f8f", "#ffffff"], ["SHREE TAILORS", "#e9e4d8", "#20304a"], ["GOLI SODA", "#0d7a9a", "#ffffff"], ["PAPER & PEN", "#f3efe6", "#b3260f"], ["PUNCTURE SHOP", "#14161b", "#f2b705", "पंचर"], ["FRESH JUICE", "#e06a10", "#fff6dc"], ["FARSAN HOUSE", "#a5280f", "#ffe9b0", "ફરસાણ"], ["FLOWER STALL", "#f6d9e6", "#8a1050", "ಹೂವು"],
  ["CYCLE WORKS", "#2b3a4a", "#ffd34a"], ["BOOK DEPOT", "#23408a", "#f3efe6"], ["CUT & STYLE", "#101216", "#ff6aa8"], ["KITE CORNER", "#1fa7d8", "#fff6dc"], ["SPICE MARKET", "#8a3a08", "#ffd98a"], ["LASSI BAR", "#f3efe6", "#1a6a4a"], ["NIGHT DHABA", "#161a24", "#ffb03a", "ढाबा"], ["SWEET HOUSE", "#c22a5a", "#fff1dc"],
  ["RADIO & TV", "#17324a", "#e8f2ff"], ["OPTICALS", "#e8f2ff", "#17324a"], ["BENGAVOLT", "#101216", "#f2b705"], ["HARDWARE", "#c8521a", "#101216"], ["MEDICAL STORE", "#f3f6f4", "#0a7a3a"], ["ICE GOLA", "#7ad0ea", "#8a1050"], ["TEXTILE HUB", "#5a2a0a", "#ffd9a0"], ["PHOTO STUDIO", "#1a1a22", "#8fe3ff"],
];
/** Tall signs read from top to bottom, wide ones from left to right. */
const TALL: [string, string][] = [["CHAI", "#ff7a1a"], ["HOTEL", "#ff2f9a"], ["KAAPIVO", "#ffb02a"], ["DOSA", "#3affa0"], ["SILKS", "#c05aff"], ["CINEMA", "#ff3b3b"], ["GAMES", "#18e0ff"], ["MASALA", "#ffd23a"]], WIDE: [string, string][] = [["MISHFLOW", "#ffb45a"], ["NEON NAGAR", "#ff2f9a"], ["NIGHT MARKET", "#18e0ff"], ["CHAI ADDA", "#ff7a1a"], ["SURTIVA", "#c05aff"], ["24 HOURS", "#3affa0"], ["GARBA", "#ffd23a"], ["BENGAVOLT", "#7ab8ff"]];

const sheet = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d")!; x.textBaseline = "middle"; x.textAlign = "center"; return [c, x] as const; };
const finish = (c: HTMLCanvasElement, srgb = true) => { const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 16; t.generateMipmaps = true; return t; };
/** True if this computer has letters for a script. Without them it would draw empty boxes, so the sign stays in English. */
const can = (() => { const seen = new Map<string, boolean>(); return (s: string) => { const k = String(Math.floor(s.codePointAt(0)! / 128)); if (!seen.has(k)) { const [, x] = sheet(48, 48), ink = (t: string) => { x.clearRect(0, 0, 48, 48); x.font = "32px sans-serif"; x.fillStyle = "#000"; x.fillText(t, 24, 24); return x.getImageData(0, 0, 48, 48).data.join(); }; seen.set(k, ink(s[0]) !== ink("\u{10FFFE}") && ink(s[0]) !== ink("\u0378")); } return seen.get(k)!; }; })();
const fit = (x: CanvasRenderingContext2D, text: string, cx: number, cy: number, w: number, px: number, font: string, weight = 900, stretch = "expanded") => { x.font = `${weight} ${px}px ${font}`; (x as unknown as { fontStretch: string }).fontStretch = stretch; const k = Math.min(1, w / x.measureText(text).width); x.save(); x.translate(cx, cy); x.scale(k, 1); x.fillText(text, 0, 0); x.restore(); };

const H = 2048 / 12;
/** The long boards by the road, 24 to a sheet. */
function banner(x: CanvasRenderingContext2D, i: number, font: string) {
  const b = BANNERS[i], a = (i % 2) * 1024, y = Math.floor(i / 2) * H; if (b) { x.fillStyle = b[1]; x.fillRect(a, y, 1024, H); x.fillStyle = b[2]; x.textAlign = "center"; x.textBaseline = "middle"; fit(x, b[0], a + 512, y + H * 0.53, 940, 118, font); return; }
  const dir = i === 8 ? 1 : -1; x.fillStyle = "#c81f08"; x.fillRect(a, y, 1024, H); x.fillStyle = "#f6f2e8"; for (let k = 0; k < 7; k++) { const m = a + 85 + k * 146, w = dir * 56; x.beginPath(); x.moveTo(m - w / 2 - 22, y + 12); x.lineTo(m - w / 2 + 22, y + 12); x.lineTo(m + w / 2 + 22, y + 85); x.lineTo(m - w / 2 + 22, y + 158); x.lineTo(m - w / 2 - 22, y + 158); x.lineTo(m + w / 2 - 22, y + 85); x.fill(); }
}
/** Boards that make sense as advertising, in the order they go round the track. MISHFLOW comes up most often. */
export const ADS = [1, 2, 3, 7, 4, 5, 20, 6, 15, 1, 16, 17, 18, 21, 7, 22, 23];
export const cellUV = (i: number): [number, number, number, number] => { const a = (i % 2) / 2, b = 1 - Math.floor(i / 2) / 12; return [a + 0.002, b - 1 / 12 + 0.001, a + 0.498, b - 0.001]; };

/** Shop boards, 4 across and 8 down, with a second script where this computer can write it. */
function shop(x: CanvasRenderingContext2D, i: number, font: string) {
  const [t, bg, fg, other] = SHOPS[i], a = (i % 4) * 512, y = Math.floor(i / 4) * 128; x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = bg; x.fillRect(a, y, 512, 128); x.strokeStyle = fg; x.globalAlpha = 0.55; x.lineWidth = 4; x.strokeRect(a + 9, y + 9, 494, 110); x.globalAlpha = 1; x.fillStyle = fg; if (other && can(other)) { fit(x, t, a + 190, y + 67, 330, 62, font, 800, "semi-expanded"); x.font = "700 62px sans-serif"; x.fillText(other, a + 430, y + 67, 130); } else fit(x, t, a + 256, y + 68, 456, 74, font, 800, "semi-expanded");
}
export const SHOP_CELLS = SHOPS.length;
/** Glass tubes bent into words: white where the gas burns, colour all round. */
function neonSheet(font: string) {
  const [c, x] = sheet(2048, 2048); x.fillStyle = "#000"; x.fillRect(0, 0, 2048, 2048); x.lineJoin = x.lineCap = "round";
  const tube = (draw: (stroke: boolean) => void, col: string) => { x.strokeStyle = x.shadowColor = col; x.shadowBlur = 46; x.lineWidth = 15; draw(true); draw(true); x.shadowBlur = 14; x.lineWidth = 11; draw(true); x.shadowBlur = 0; x.strokeStyle = "#fff"; x.globalAlpha = 0.88; x.lineWidth = 4.5; draw(true); x.globalAlpha = 1; };
  const word = (t: string, cx: number, cy: number, w: number, px: number) => () => { x.font = `700 ${px}px ${font}`; const k = Math.min(1, w / x.measureText(t).width); x.save(); x.translate(cx, cy); x.scale(k, 1); x.strokeText(t, 0, 0); x.restore(); };
  TALL.forEach(([t, col], i) => { const a = i * 256; tube(() => { x.beginPath(); x.roundRect(a + 34, 34, 188, 956, 40); x.stroke(); }, col); const n = t.length, step = 860 / n, px = Math.min(150, step * 0.94); [...t].forEach((ch, k) => tube(word(ch, a + 128, 82 + step * (k + 0.5), 130, px), i % 2 ? "#ffffff" : col)); });
  WIDE.forEach(([t, col], i) => { const a = (i % 2) * 1024, y = 1024 + Math.floor(i / 2) * 256; tube(word(t, a + 512, y + 128, 880, 150), col); tube(() => { x.beginPath(); x.moveTo(a + 90, y + 222); x.quadraticCurveTo(a + 512, y + (i % 3 ? 244 : 200), a + 934, y + 222); x.stroke(); }, i % 3 ? "#ffffff" : col); });
  return finish(c);
}
export const tallUV = (i: number): [number, number, number, number] => { const k = i % 8; return [k / 8 + 0.001, 0.5, (k + 1) / 8 - 0.001, 1]; };
export const wideUV = (i: number): [number, number, number, number] => { const k = i % 8, a = (k % 2) / 2, b = 0.5 - Math.floor(k / 2) / 8; return [a, b - 0.125, a + 0.5, b]; };
export const neonColor = (i: number, wide: boolean) => (wide ? WIDE[i % 8] : TALL[i % 8])[1];

/** Posters on the big boards when nobody has put one up yet. The second one only shows where people can add their own. */
const HOUSE: Pick<Poster, "name" | "line" | "look">[] = [
  { name: "MISHFLOW", line: "Home decor", look: 0 }, { name: "Your business here", line: "Add it on the start screen", look: 7 }, { name: "Chai Adda", line: "Cutting chai, all day", look: 1 }, { name: "Kite Corner", line: "Patang, firki and manjha", look: 5 },
  { name: "Surtiva Silks", line: "Sarees for every season", look: 4 }, { name: "Kaapivo Coffee", line: "Filter kaapi, fresh and strong", look: 3 }, { name: "Zariko Threads", line: "Zari and embroidery", look: 2 }, { name: "Bengavolt", line: "Ride electric", look: 6 }, { name: "Horn OK Please", line: "Slow in, fast out", look: 1 },
];
/** Made-up companies give up their long boards and shop signs for posters, in this order. The first long board stands right behind you on the start screen. MISHFLOW keeps all of its own. */
const LONG = [4, 5, 3, 6, 15, 2, 16, 17, 18, 21, 22, 23], SMALL = [0, 5, 9, 17, 3, 12, 24, 7, 20, 10, 27, 1, 22, 15, 30, 6, 25, 18];
/** How many posters fit on the long boards and on the big ones at the same time. */
export const PLACES = LONG.length, BIG = 6;
export const bigUV = (i: number): [number, number, number, number] => { const k = ((i % 8) + 8) % 8, a = (k % 2) / 2, b = 1 - Math.floor(k / 2) / 4; return [a + 0.001, b - 0.249, a + 0.499, b - 0.001]; };
/** Every painted sheet in the world. When posters come in, only the boards that change are painted again. */
export class Boards {
  signs: THREE.CanvasTexture; shops: THREE.CanvasTexture; big: THREE.CanvasTexture; neon: THREE.Texture; private at: [CanvasRenderingContext2D, CanvasRenderingContext2D, CanvasRenderingContext2D]; private was = new Map<string, string>();
  constructor(private font: string) {
    const [a, x] = sheet(2048, 2048), [b, y] = sheet(2048, 1024), [c, z] = sheet(2048, 2048); this.at = [x, y, z]; BANNERS.forEach((_, i) => banner(x, i, font)); SHOPS.forEach((_, i) => shop(y, i, font)); this.signs = finish(a); this.shops = finish(b); this.big = finish(c); this.neon = neonSheet(font); this.hang([], false);
  }
  /** Paint one board if it does not show this already. */
  private put(sheet: number, cell: number, key: string, draw: (x: CanvasRenderingContext2D) => void) { const k = `${sheet}.${cell}`; if ((this.was.get(k) ?? "") === key) return false; this.was.set(k, key); draw(this.at[sheet]); return true; }
  /** The first poster gets the best places. `invite` shows the board that asks people to add theirs, and `draft` is a poster somebody is still typing: it hangs by the start line, where only they see it. */
  hang(list: readonly Poster[], invite: boolean, draft: Pick<Poster, "name" | "line" | "look"> | null = null) {
    const f = this.font, key = (p?: { name: string; line: string; look: number }) => (p ? `${p.look} ${p.name} | ${p.line}` : ""), n = list.length, twice = Math.min(SMALL.length, n * 2), long = LONG.map((c, i) => this.put(0, c, key(list[i]), (x) => { const p = list[i]; if (p) paintBoard(x, (c % 2) * 1024, Math.floor(c / 2) * H, 1024, H, p, f); else banner(x, c, f); })), small = SMALL.map((c, i) => { const p = i < twice ? list[i % n] : undefined; return this.put(1, c, key(p), (x) => { if (p) paintShop(x, (c % 4) * 512, Math.floor(c / 4) * 128, 512, 128, p, f); else shop(x, c, f); }); });
    const guests = list.slice(0, BIG), house = HOUSE.filter((_, i) => invite || i !== 1); const row = guests.length ? [...guests, ...house] : invite ? [house[1], house[0], ...house.slice(2)] : house; if (draft) row[0] = { ...draft, name: draft.name || "Your business" }; const big = Array.from({ length: 8 }, (_, c) => this.put(2, c, key(row[c]), (x) => paintPoster(x, (c % 2) * 1024, Math.floor(c / 2) * 512, 512, row[c], f)));
    if (long.some(Boolean)) this.signs.needsUpdate = true; if (small.some(Boolean)) this.shops.needsUpdate = true; if (big.some(Boolean)) this.big.needsUpdate = true;
  }
}
