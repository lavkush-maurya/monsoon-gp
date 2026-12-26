import * as THREE from "three/webgpu";
import { attribute, float, texture, uv } from "three/tsl";
import type { MapId } from "../maps";
import type { Line } from "../sim/race";
import { place, sampleAt, within, type Track } from "../sim/track";
import type { Air } from "../weather";
import { Town, type House, type WallStyle } from "./buildings";
import { Detail } from "./detail";
import { inZone, rng } from "./geo";
import { Kits, kitPaint, type Paint } from "./kit";
import { buildTerrain, Land, type Shape, type Soil } from "./land";
import { STILL } from "./lights";
import { setMood } from "./look";
import { harbour } from "./maps/harbour";
import { coast } from "./maps/coast";
import { snow } from "./maps/snow";
import { neon } from "./maps/neon";
import { canyon } from "./maps/canyon";
import { buildHoardings } from "./hoardings";
import { Folk, type FolkModels } from "./people";
import { Grove, type Kind } from "./plants";
import { buildBridge, buildLamps, buildSigns, buildStart, buildTunnel } from "./props";
import { buildRoad } from "./road";
import { haze, LAMP, setLamps, trackLit, U, type Maps } from "./shading";
import { buildSky } from "./sky";
import type { Boards } from "./signs";
import { Street, type Things } from "./street";
import { STYLES, type Style } from "./style";
type N1 = THREE.Node<"float">; type N3 = THREE.Node<"vec3">;

/** Files and sheets that every map shares. Loaded once. */
export type Shared = { maps: Maps; people: FolkModels; things: Things; boards: Boards; signs: THREE.Texture; shops: THREE.Texture; neon: THREE.Texture; big: THREE.Texture };
export type Tint = (i: number) => readonly [number, number, number];
/** One map: how the ground lies, what it is made of, and what stands on it. */
export type Recipe = { shape: Shape; soil: Soil; tint?: Tint; leaves?: Partial<Record<Kind, [string, string]>>; town?: { lights?: number }; far?: number; build(c: Ctx): void };
const RECIPES: Record<MapId, Recipe> = { harbour, coast, snow, neon, canyon };

/** Flat pictures standing in the world: boards, posters, neon. All that share a sheet are drawn together. */
export class Cards {
  p: number[] = []; n: number[] = []; u: number[] = []; k: number[] = []; t: number[] = []; i: number[] = [];
  /** Centre of the picture, its size, the way it faces, and its cell on the sheet. `glow` lights it from inside; two numbers light the lower and the upper edge. */
  add(x: number, y: number, z: number, w: number, h: number, yaw: number, cell: [number, number, number, number], glow: number | [number, number] = 0, li = 0, tilt = 0) { const o = this.p.length / 3, cs = Math.cos(yaw), sn = Math.sin(yaw), [u0, v0, u1, v1] = cell, ty = Math.cos(tilt), tz = Math.sin(tilt); for (const [a, b, u, v] of [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]]) { const lx = (a * w) / 2, ly = (b * h * ty) / 2, lz = (-b * h * tz) / 2; this.p.push(x + lx * cs + lz * sn, y + ly, z - lx * sn + lz * cs); this.n.push(sn * ty, tz, cs * ty); this.u.push(u, v); this.k.push(typeof glow === "number" ? glow : glow[b < 0 ? 0 : 1]); this.t.push(li, 1); } this.i.push(o, o + 1, o + 2, o, o + 2, o + 3); return this; }
  private geo() { const g = new THREE.BufferGeometry(), f = (a: number[], s: number) => new THREE.Float32BufferAttribute(a, s); g.setAttribute("position", f(this.p, 3)); g.setAttribute("normal", f(this.n, 3)); g.setAttribute("uv", f(this.u, 2)); g.setAttribute("glow", f(this.k, 1)); g.setAttribute("track", f(this.t, 2)); g.setIndex(this.i); return g; }
  /** Painted boards. `lift` keeps a board readable by day when the sun is behind it. */
  printed(sheet: THREE.Texture, shade: boolean, lift = 0) { const c = texture(sheet, uv()).rgb, k = attribute<"float">("glow", "float"), m = trackLit({ color: c.mul(0.78) as unknown as N3, rough: float(0.45) as unknown as N1, emissive: c.mul(k.mul(U.night).add(U.night.oneMinus().mul(lift))) as unknown as N3 }, { side: THREE.DoubleSide }, { soak: 0.2, snow: 0.6 }), x = new THREE.Mesh(this.geo(), m); x.castShadow = shade; x.receiveShadow = true; x.layers.enable(STILL); x.matrixAutoUpdate = false; return x; }
  /** Neon tubes: only the gas and its halo, nothing behind it. */
  glowing(sheet: THREE.Texture) { const c = texture(sheet, uv()).rgb, k = attribute<"float">("glow", "float"), m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }); m.colorNode = c.mul(c.mul(0.75).add(0.35)).mul(k) as unknown as N3; const x = new THREE.Mesh(this.geo(), m); x.renderOrder = 4; x.matrixAutoUpdate = false; return x; }
}

/** What a map's own code builds with: the ground, the town, plants, people, signs, and the helpers that place them along the road. */
export class Ctx {
  t: Track; maps: Maps; style: Style; day: boolean; paint: THREE.Material; kits: Kits; town: Town; grove: Grove; folk: Folk; shops = new Cards(); boards = new Cards(); big = new Cards(); tubes = new Cards(); r = rng(2027); street: Street; private taken = new Map<string, [number, number, number][]>();
  constructor(public scene: THREE.Scene, public land: Land, public shared: Shared, public detail: Detail, public air: Air, public recipe: Recipe, public level: number) {
    const t = (this.t = land.t); this.maps = shared.maps; this.style = STYLES[t.map.id]; this.day = !t.map.lamps.lit; this.paint = kitPaint(this.maps, { both: false }); this.kits = new Kits(t); this.town = new Town(this.maps, shared.shops, this.paint, { shade: this.day, lights: recipe.town?.lights ?? 0.55 }); this.grove = new Grove(land, detail, this.day, recipe.leaves); this.folk = new Folk(shared.people, detail, rng(88)); this.street = new Street(this);
  }
  /** Remembers that something stands here, so trees and houses keep out of each other. */
  claim(x: number, z: number, r: number) { const k = `${Math.floor(x / 20)},${Math.floor(z / 20)}`; (this.taken.get(k) ?? this.taken.set(k, []).get(k)!).push([x, z, r]); }
  built(x: number, z: number, r: number) { const i = Math.floor(x / 20), j = Math.floor(z / 20); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [X, Z, R] of this.taken.get(`${i + a},${j + b}`) ?? []) if (Math.hypot(X - x, Z - z) < R + r) return true; return false; }
  /** True in front of a tunnel mouth, where nothing should grow. */
  portal(s: number, dist: number) { const z = this.t.zones.tunnel; return !!z && within(this.t, s, z, 14) && dist < 22 && Math.min(Math.abs(s - z[0]), Math.abs(s - z[1])) < 24; }
  /** Lamp light at a spot, for people and props. */
  glow(x: number, y: number, z: number, k = 1) { const v = new THREE.Vector3(); if (this.day) return v; let e = 0; for (const q of this.t.lamps) { if (q.tunnel) continue; const dx = q.x - x, dy = q.y - y, dz = q.z - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 < 1600 && (q.power * 300) / d2 > e) { e = (q.power * 300) / d2; v.set(dx, dy, dz).normalize(); } } return v.multiplyScalar(Math.min(4.5, e) * k); }
  /** Plants along both verges, from d0 to d1 metres off the middle of the road. */
  verge(kind: Kind, count: number, d0: number, d1: number, h0: number, h1: number, seed: number, ok: (s: number, d: number, x: number, z: number) => boolean = () => true, wide = 1) {
    const r = rng(seed * 131 + 7), { t, land } = this; for (let i = 0; i < count; i++) { const s = r() * t.length, e = r() < 0.5 ? 1 : -1, d = e * (d0 + (d1 - d0) * r() ** 1.5), a = Math.abs(d); if (inZone(t, s, "tunnel", 10) || inZone(t, s, "bridge", 6) || (inZone(t, s, "stand", 12) && d > 0 && a < 30) || !ok(s, d, 0, 0)) continue; const p = place(t, s, d), q = land.near(p.x, p.z); if (!q || q.dist < d0 - 0.5 || this.built(p.x, p.z, 0.6)) continue; const y = land.y(p.x, p.z); if (Math.abs(land.y(p.x + 1, p.z) - y) > 1.1 || y < (land.shape.sea !== undefined ? 0.35 : -999)) continue; this.grove.add(kind, p.x, y - 0.06, p.z, h0 + (h1 - h0) * r(), r() * 6.3, wide * (0.8 + 0.4 * r())); }
  }
  /** A house facing the road. Returns false if the spot is taken. */
  house(s: number, d: number, h: Omit<House, "x" | "y" | "z" | "yaw"> & { turn?: number; lift?: number; force?: boolean }) {
    const { t, land } = this, p = place(t, s, d), f = sampleAt(t, s), R = Math.hypot(h.w, h.d) * 0.42; if (!h.force && this.built(p.x, p.z, R)) return null; const q = land.near(p.x, p.z); if (!q || q.dist < 9.4 + h.d / 2) return null; const yaw = Math.atan2(f.tx, f.tz) + (d > 0 ? -Math.PI / 2 : Math.PI / 2) + (h.turn ?? 0), cs = Math.cos(yaw), sn = Math.sin(yaw); let lo = 1e9, hi = -1e9; for (const [a, b] of [[-1, 1], [1, 1], [1, -1], [-1, -1], [0, 1]]) { const y = land.y(p.x + (a * h.w * cs + b * h.d * sn) / 2, p.z + (-a * h.w * sn + b * h.d * cs) / 2); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    const y = lo + Math.min(1.2, (hi - lo) * 0.7) + (h.lift ?? 0.1); this.claim(p.x, p.z, R); this.town.house({ ...h, x: p.x, y, z: p.z, yaw, li: t.lampAt(s), sink: y - lo + 1.2 }); return { x: p.x, y, z: p.z, yaw };
  }
  /** Houses side by side along one side of the road. */
  row(o: { from: number; to: number; d: number; side: 1 | -1; styles: WallStyle[]; colors: Paint[]; roofs?: Paint[]; floors: [number, number]; w: [number, number]; deep?: [number, number]; gap?: [number, number]; shops?: number; pitched?: number; balconies?: number; jitter?: number; each?: (s: number, d: number, at: { x: number; y: number; z: number; yaw: number }, w: number) => void }) {
    const r = this.r, pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)], span = (q: [number, number]) => q[0] + (q[1] - q[0]) * r(); for (let s = o.from; s < o.to; ) { const w = span(o.w), deep = span(o.deep ?? [8, 11]), at = s + w / 2; s += w + span(o.gap ?? [1, 5]); if (inZone(this.t, at, "tunnel", 20) || inZone(this.t, at, "stand", 30)) continue; const d = o.side * (o.d + deep / 2 + r() * (o.jitter ?? 2)), roof = r() < (o.pitched ?? 0) ? (r() < 0.5 ? "gable" : "hip") : "flat", q = this.house(at, d, { w, d: deep, floors: Math.round(span(o.floors)), style: pick(o.styles), color: pick(o.colors), roof, roofColor: pick(o.roofs ?? ["#8a3a1e"]), shops: r() < (o.shops ?? 0), balconies: r() < (o.balconies ?? 0) }); if (q) o.each?.(at, d, q, w); }
  }
  /** Small lit houses far up the hills. */
  hamlet(count: number, off: number) {
    const { land } = this, r = rng(77), spots: THREE.Matrix4[] = [], [x0, x1, z0, z1] = land.box, k = new Kits(this.t).near(0); k.at(0, 0, 0).box(0, -1.5, 0, 7, 4.7, 5.4, "#7a746a").roof(0, 3.2, 0, 7, 2.1, 5.4, "#4a2a20", 0, 0.5, { rough: 0.8 }, "#7a746a"); for (const z of [2.73, -2.73]) for (const x of [-2.1, 0, 2.1]) k.box(x, 0.9, z, 1.0, 1.1, 0.06, "#ffb45e", { glow: x === 0 ? 2.6 : 1.7 });
    const g = k.geometry(), mats = [this.paint]; for (let i = 0; i < count * 14 && spots.length < count; i++) { const x = x0 - 260 + r() * (x1 - x0 + 1000), z = z0 - 520 + r() * (z1 - z0 + 1200), y = land.y(x, z), q = land.near(x, z); if (y < 3 || y > 230 || (q && q.dist < off) || this.built(x, z, 4)) continue; const e = Math.sin(x / 90) * Math.cos(z / 110) + Math.sin(x / 37 + z / 51) * 0.5; if (e < 0.1) continue; spots.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.6, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.3), new THREE.Vector3(1, 1, 1).multiplyScalar(0.9 + r() * 0.6))); }
    const m = new THREE.InstancedMesh(g, mats[0], spots.length); spots.forEach((q, i) => m.setMatrixAt(i, q)); m.computeBoundingSphere(); m.matrixAutoUpdate = false; this.scene.add(m);
  }
}

export type World = { land: Land; detail: Detail; sky: THREE.Mesh; ctx: Ctx; /** The big board by the start line. */ board: ReturnType<typeof buildHoardings>; tick(time: number, eye: THREE.Vector3): void };
/** Builds one map from its recipe. `say` reports each stage, so the loader can show it. */
export async function buildWorld(o: { scene: THREE.Scene; track: Track; line: Line; shared: Shared; air: Air; level: number; say: (share: number, label: string) => Promise<void> }): Promise<World> {
  const { scene, track: t, shared } = o, R = RECIPES[t.map.id], maps = shared.maps, style = STYLES[t.map.id], day = !t.map.lamps.lit, detail = new Detail(); setLamps(t, R.tint); setMood(t.map.id, o.air); haze(scene);
  const sky = buildSky(maps); scene.add(sky); const land = new Land(t, R.shape); await o.say(0.12, "Raising the ground"); scene.add(buildTerrain(land, maps, R.soil, { shade: day, far: R.far }));
  await o.say(0.42, "Laying the road"); const road = buildRoad(t, maps, style, o.line, day); scene.add(road.group, buildLamps(t, R.tint ?? (() => LAMP)), buildTunnel(t, maps, style), buildBridge(t, maps, road.concrete)); const c = new Ctx(scene, land, shared, detail, o.air, R, o.level);
  await o.say(0.52, "Building the neighbourhood"); const board = buildHoardings(c); R.build(c); await o.say(0.72, "Filling the grandstand"); scene.add(buildStart(c, road.concrete), buildSigns(t, shared.signs));
  await o.say(0.82, "Planting"); c.street.finish(); scene.add(c.grove.build()); await o.say(0.92, "Opening the gates"); scene.add(c.town.build(), c.kits.build(c.paint, day), c.folk.build()); if (c.shops.i.length) scene.add(c.shops.printed(shared.shops, day)); if (c.boards.i.length) scene.add(c.boards.printed(shared.signs, day)); if (c.big.i.length) scene.add(c.big.printed(shared.big, day, 0.3)); if (c.tubes.i.length) scene.add(c.tubes.glowing(shared.neon));
  return { land, detail, sky, ctx: c, board, tick(time, eye) { sky.position.copy(eye); detail.update(eye); c.street.tick(time); } };
}
