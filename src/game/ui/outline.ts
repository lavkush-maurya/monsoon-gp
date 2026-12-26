import { MAP_IDS, MAPS, type MapId } from "../maps";
import { buildTrack } from "../sim/track";
/** A circuit as an SVG path, seen from above. */
export function outline(map: MapId = "harbour") {
  const t = buildTrack(4, MAPS[map]), px = t.samples.map((p) => [-p.x, -p.z]), xs = px.map((p) => p[0]), ys = px.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, pad = 40;
  return { d: "M" + px.filter((_, i) => i % 3 === 0).map(([x, y]) => `${(x - x0 + pad).toFixed(0)} ${(y - y0 + pad).toFixed(0)}`).join("L") + "Z", w: Math.round(w + pad * 2), h: Math.round(h + pad * 2), ox: -x0 + pad, oy: -y0 + pad, km: Math.round(t.length / 100) / 10 };
}
export type Outline = ReturnType<typeof outline>; export type Outlines = Record<MapId, Outline>;
export const outlines = () => Object.fromEntries(MAP_IDS.map((m) => [m, outline(m)])) as Outlines;
