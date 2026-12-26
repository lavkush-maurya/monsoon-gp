import * as THREE from "three/webgpu";
import type { BikeId } from "../bikes";
import type { RiderInfo } from "../config";
import { FACE_GRID } from "./faces";
import { U } from "./shading";
import { ditherTile } from "./dither";
import { attribute, color, float, floor, fwidth, int, mix, mod, mx_noise_float, normalGeometry, normalView, positionGeometry, positionViewDirection, screenCoordinate, sign, smoothstep, step, texture, uniform, uniformArray, uv, vec2, vec3 } from "three/tsl";

export type Livery = { primary: string; dark: string; pale: string; accent: string };
/** Eight riders and one ghost. Everything that differs from rider to rider sits in these tables, so a new field of riders needs no new shaders. */
export const SEATS = 9;
export class Wardrobe {
  private rgb: Record<"primary" | "dark" | "pale" | "suit" | "lid", THREE.Vector3[]>; private more: THREE.Vector4[]; private t: Record<string, ReturnType<typeof uniformArray<"vec3">>>; private m: ReturnType<typeof uniformArray<"vec4">>;
  constructor() { const v = () => Array.from({ length: SEATS }, () => new THREE.Vector3(0.5, 0.5, 0.5)); this.rgb = { primary: v(), dark: v(), pale: v(), suit: v(), lid: v() }; this.more = Array.from({ length: SEATS }, () => new THREE.Vector4(0, 1, 0, 0)); this.t = Object.fromEntries(Object.entries(this.rgb).map(([k, a]) => [k, uniformArray<"vec3">(a, "vec3")])); this.m = uniformArray<"vec4">(this.more, "vec4"); }
  dress(i: number, r: RiderInfo) { const c = new THREE.Color(); for (const k of ["primary", "dark", "pale", "suit", "lid"] as const) { c.set(r[k]); this.rgb[k][i].set(c.r, c.g, c.b); } this.more[i].x = r.face; }
  /** 1 is solid, lower lets the road show through: ghosts, and riders who have been knocked out. */
  fade(i: number, k: number, ghost = 0) { this.more[i].y = k; this.more[i].z = ghost; }
  color(k: "primary" | "dark" | "pale" | "suit" | "lid", who: Num) { return this.t[k].element(int(who.add(0.5))) as unknown as THREE.Node<"vec3">; }
  extra(who: Num) { return this.m.element(int(who.add(0.5))) as unknown as THREE.Node<"vec4">; }
}
const TILE = { t: null as THREE.Texture | null };
/** Lets a share of the pixels through, a different share every frame, so what remains looks like glass. */
const sieve = (k: Num) => { TILE.t ??= ditherTile(); return texture(TILE.t, screenCoordinate.xy.add(vec2(U.time.mul(1777).fract().mul(64).floor(), U.time.mul(2963).fract().mul(64).floor())).div(64)).x.lessThan(k) as unknown as THREE.Node<"bool">; };
type Num = ReturnType<typeof float>;

/** Paint edges are stored as distances on the mesh, then cut here at pixel precision, so they stay sharp at any size. */
const cut = (d: Num) => { const w = fwidth(d).mul(0.75).max(0.00002); return smoothstep(w.negate(), w, d) as unknown as Num; };
const paintAttr = () => attribute<"vec4">("_paint", "vec4").mul(0.06);
const bakedAO = () => attribute<"vec4">("_ao", "vec4").x as unknown as Num;

/** Twill weave for carbon parts, in object space. */
const weave = () => {
  const p = positionGeometry.mul(210);
  const a = p.z.add(p.y).fract().sub(0.5).abs(), b = p.z.sub(p.y).fract().sub(0.5).abs();
  return smoothstep(-0.12, 0.12, a.sub(b));
};

type N2 = THREE.Node<"vec2">; type N3 = THREE.Node<"vec3">;
/** `who` picks the rider: a number read from each copy of a bike, or from the mesh of each rider. */
export type Extra = { decal?: THREE.Texture | null; faces?: THREE.Texture | null; sky?: { value: number }; robes?: Wardrobe; own?: boolean; /** Copies of one mesh, one per rider. */ many?: boolean; kind?: BikeId };
/** Stickers on each bike: where along it, how high, how wide, how tall, tilt, and which way the paint contrasts. */
type Spot = { z: number; y: number; w: number; h: number; tilt?: number; ink?: "dark" | "pale" | "primary"; front?: boolean }; type Stickers = { no: Spot[]; brand: Spot[]; maker: Spot[]; top?: { z: number; w: number; h: number } };
const STICK: Record<BikeId, Stickers> = {
  super: { no: [{ z: 0.715, y: 0.800, w: 0.17, h: 0.17, ink: "dark" }], brand: [{ z: -0.045, y: 0.232, w: 0.36, h: 0.09 }], maker: [{ z: 0.03, y: 0.905, w: 0.17, h: 0.0425, tilt: 0.06 }], top: { z: -0.645, w: 0.135, h: 0.15 } },
  naked: { no: [{ z: 0.385, y: 0.845, w: 0.135, h: 0.135, ink: "pale" }], brand: [{ z: 0.02, y: 0.290, w: 0.26, h: 0.065, tilt: 0.03 }], maker: [{ z: 0.06, y: 0.955, w: 0.24, h: 0.06, tilt: 0.05 }] },
  cafe: { no: [{ z: -0.300, y: 0.608, w: 0.085, h: 0.085, ink: "dark" }], brand: [{ z: -0.630, y: 0.880, w: 0.15, h: 0.0375, ink: "pale" }], maker: [{ z: 0.03, y: 0.920, w: 0.30, h: 0.075, ink: "pale" }] },
  adv: { no: [{ z: 0.290, y: 0.800, w: 0.12, h: 0.12, ink: "pale" }], brand: [{ z: 0.620, y: 0.885, w: 0.17, h: 0.0425, tilt: 0.25, ink: "pale" }], maker: [{ z: 0.165, y: 1.010, w: 0.24, h: 0.06, tilt: -0.10, ink: "pale" }] },
};
const MAKER: Record<BikeId, number> = { super: 1, naked: 2, cafe: 3, adv: 4 };
/** One cell of the decal sheet, laid over local coordinates that run 0 to 1. Numbers fill the top half, words the bottom. */
const stamp = (t: THREE.Texture, q: N2, cell: { x: Num; y: number; w: number; h: number }) => {
  const at = q.clamp(0, 1), on = step(0, q.x).mul(step(q.x, 1)).mul(step(0, q.y)).mul(step(q.y, 1));
  return texture(t, vec2(cell.x.add(at.x.mul(cell.w)), float(1 - cell.y - cell.h).add(at.y.mul(cell.h)))).x.mul(on) as unknown as Num;
};
/** The sheet: eight numbers in two rows, eight brand words, eight rider names. */
const digits = (t: THREE.Texture, q: N2, n: Num) => { const x = mod(n, 4).mul(0.25) as unknown as Num, h = 1 / 6; return mix(stamp(t, q, { x, y: 0, w: 0.25, h }), stamp(t, q, { x, y: h, w: 0.25, h }), step(3.5, n)).mul(step(n, 7.5)) as unknown as Num; };
const word = (t: THREE.Texture, q: N2, i: number) => stamp(t, q, { x: float((i % 2) * 0.5) as unknown as Num, y: 1 / 3 + Math.floor(i / 2) / 12, w: 0.5, h: 1 / 12 });
const named = (t: THREE.Texture, q: N2, n: Num) => { const at = q.clamp(0, 1), on = step(0, q.x).mul(step(q.x, 1)).mul(step(0, q.y)).mul(step(q.y, 1)); return texture(t, vec2(mod(n, 2).mul(0.5).add(at.x.mul(0.5)), float(1 / 3).sub(floor(n.div(2)).add(1).div(12)).add(at.y.div(12)))).x.mul(on).mul(step(n, 7.5)) as unknown as Num; };

const warm = (ms: Record<string, THREE.Material>, ao: Num, ghost: Num | null = null) => { for (const [k, m] of Object.entries(ms)) { const q = m as THREE.MeshStandardNodeMaterial; if (!q.isMeshStandardNodeMaterial) continue; if (["glass", "headlight", "taillight", "rainlight", "visor"].includes(k)) continue; q.emissiveNode = ((q.colorNode ?? vec3(q.color.r, q.color.g, q.color.b)) as unknown as N3).mul(vec3(1, 0.54, 0.24)).mul(U.tunnel.mul(ao).mul(0.24)); if (ghost) q.emissiveNode = (q.emissiveNode as unknown as N3).add(vec3(0.10, 0.42, 0.75).mul(ghost).mul(normalView.dot(positionViewDirection).abs().oneMinus().pow(1.5).mul(1.6).add(0.12)).mul(U.night.mul(0.4).add(1.1))); } return ms; };

/** The rider a mesh belongs to: read from each copy, or from the mesh itself. */
const seat = (many?: boolean) => (many ? attribute<"float">("rid", "float") : uniform(0).onObjectUpdate(({ object }) => ((object as THREE.Object3D).userData.who as number) ?? 0)) as unknown as Num;
export function bikeMaterials(l: Livery | null, x: Extra = {}) {
  const who = seat(x.many), robes = x.robes, kind = x.kind ?? "super", tone = (k: "primary" | "dark" | "pale") => (robes ? robes.color(k, who) : uniform(new THREE.Color(l![k]))) as unknown as N3;
  const primary = tone("primary"), dark = tone("dark"), pale = tone("pale"), open = x.sky ? uniform(1).onRenderUpdate(() => x.sky!.value) : float(1), extra = robes && x.many ? robes.extra(who) : null;
  const ao = bakedAO().mul(open) as unknown as Num, thin = extra ? sieve(extra.y as unknown as Num) : null;
  const std = (o: THREE.MeshStandardNodeMaterialParameters) => { const m = new THREE.MeshStandardNodeMaterial(o); m.aoNode = ao; if (thin) m.maskNode = thin; return m; };
  const phys = (o: THREE.MeshPhysicalNodeMaterialParameters) => { const m = new THREE.MeshPhysicalNodeMaterial(o); m.aoNode = ao; if (thin) m.maskNode = thin; return m; };

  const paint = phys({ clearcoat: 1, clearcoatRoughness: 0.05, metalness: 0 });
  const p = paintAttr(), w = weave();
  const kA = cut(p.x as unknown as Num), kB = cut(p.y as unknown as Num), kC = cut(p.z as unknown as Num), kD = cut(p.w as unknown as Num);
  const carbonC = mix(color("#08090a"), color("#1b1d20"), w);
  const flake = mx_noise_float(positionGeometry.mul(1900)).mul(0.5).add(0.5);
  let c = mix(dark, primary, kA) as unknown as N3; c = mix(c, pale, kB); c = mix(c, pale, kC); c = mix(c, carbonC as unknown as N3, kD);
  if (x.decal) {
    const g = positionGeometry, sd = sign(g.x), flank = step(0.35, normalGeometry.x.abs()), along = (zc: number, yc: number, wd: number, hd: number, tilt: number) => { const u = g.z.sub(zc), v = g.y.sub(yc); return vec2(sd.mul(u.mul(Math.cos(tilt)).add(v.mul(Math.sin(tilt)))).negate().div(wd).add(0.5), v.mul(Math.cos(tilt)).sub(u.mul(Math.sin(tilt))).div(hd).add(0.5)); };
    const S = STICK[kind], ink = (k: Spot["ink"]) => (k === "dark" ? dark : k === "primary" ? primary : pale), put = (q: Spot, m: Num) => { c = mix(c, ink(q.ink), m.mul(flank)) as unknown as N3; }, spot = (q: Spot) => along(q.z, q.y, q.w, q.h, q.tilt ?? 0);
    for (const q of S.no) put(q, digits(x.decal, spot(q), who)); for (const q of S.brand) put(q, word(x.decal, spot(q), 0)); for (const q of S.maker) put(q, word(x.decal, spot(q), MAKER[kind]));
    if (S.top) c = mix(c, dark, digits(x.decal, vec2(g.x.negate().div(S.top.w).add(0.5), g.z.sub(S.top.z).div(S.top.h).add(0.5)), who).mul(step(0.4, normalGeometry.y))) as unknown as N3;
  }
  paint.colorNode = c;
  paint.roughnessNode = mix(float(0.34), float(0.42), kD).add(flake.mul(0.05));
  paint.metalnessNode = kA.mul(kB.oneMinus()).mul(kC.oneMinus()).mul(0.22);

  const carbon = phys({ clearcoat: 1, clearcoatRoughness: 0.08, roughness: 0.45 }); carbon.colorNode = carbonC;
  const suede = std({ color: "#101114", roughness: 0.96 });
  const glass = phys({ color: "#0a0d10", roughness: 0.04, metalness: 0, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const fres = normalView.dot(positionViewDirection).abs().oneMinus().pow(3);
  glass.opacityNode = fres.mul(0.6).add(0.26);
  const headlight = std({ color: "#050607", roughness: 0.2, emissive: "#dfe9ff", emissiveIntensity: 14 });
  const taillight = std({ color: "#120000", roughness: 0.3, emissive: "#ff1806", emissiveIntensity: 16 });
  const rainlight = std({ color: "#120000", roughness: 0.3, emissive: "#ff1806", emissiveIntensity: 30 });
  const frame = std({ color: "#23262a", metalness: 0.9, roughness: 0.42 });
  const cast = std({ color: "#34373a", metalness: 0.75, roughness: 0.58 });
  const rubber = std({ color: "#0b0c0d", roughness: 0.85 });
  const alloy = std({ color: "#a9afb6", metalness: 1, roughness: 0.33 });
  const steel = std({ color: "#8b9097", metalness: 1, roughness: 0.28 });
  const black = std({ color: "#121315", metalness: 0.5, roughness: 0.45 });
  const gold = std({ color: "#c08a34", metalness: 1, roughness: 0.26 });
  const chain = std({ color: "#b28b46", metalness: 1, roughness: 0.42 });
  const caliper = std({ color: "#c9a24a", metalness: 0.85, roughness: 0.32 });

  // Titanium with heat colours near the weld, carbon end cap, black bore
  const titanium = std({ metalness: 1, roughness: 0.3 });
  const t = paintAttr();
  const heat = smoothstep(-0.05, 0.03, t.z), blue = smoothstep(0.0, 0.03, t.z);
  const ti = mix(mix(color("#9b948a"), color("#a8743f"), heat.mul(0.8)), color("#3f5b8c"), blue.mul(0.75));
  const cap = cut(t.x as unknown as Num), bore = cut(t.y as unknown as Num);
  titanium.colorNode = mix(mix(ti, carbonC, cap), color("#020202"), bore);
  titanium.metalnessNode = cap.max(bore).oneMinus(); titanium.roughnessNode = mix(float(0.3), float(0.42), cap);

  // Rim with a thin tape in the accent colour
  const rim = std({ color: "#0d0e10", metalness: 0.7, roughness: 0.36 });
  const r = paintAttr().x; const tape = cut(float(0.0032).sub(r.sub(0.0085).abs()) as unknown as Num);
  rim.colorNode = mix(color("#0e0f11") as unknown as N3, primary, tape); rim.metalnessNode = tape.oneMinus().mul(0.7);

  // Rain tyre: tread blocks cut from the unrolled surface
  const tyre = std({ roughness: 0.82 });
  const u = uv().x, v = uv().y.sub(0.5).mul(2);
  const lane = (off: number, slope: number, wide: number) => {
    const q = u.mul(3).add(v.abs().mul(slope)).add(off).fract().sub(0.5).abs();
    return smoothstep(wide, wide + 0.035, q);
  };
  const crown = smoothstep(0.03, 0.05, v.abs());
  const tread = lane(0, 1.15, 0.055).mul(lane(0.5, 1.15, 0.055)).mul(crown).mul(smoothstep(0.012, 0.03, v.abs().sub(0.4).abs()));
  const inTread = smoothstep(0.80, 0.74, v.abs());
  const groove = mix(float(1), tread, inTread);
  tyre.colorNode = mix(color("#020202"), color("#17181a"), groove);
  tyre.roughnessNode = mix(float(0.95), float(0.55), groove.mul(inTread));

  rainlight.emissiveIntensity = 1; rainlight.emissiveNode = vec3(1, 0.012, 0.004).mul(step(0.5, U.time.mul(3.2).fract()).mul(34).add(0.6));
  const vc = attribute<"vec4">("color", "vec4"), mech = std({}); if (thin) glass.maskNode = thin; mech.colorNode = vc.rgb; mech.roughnessNode = vc.a as unknown as Num; mech.metalnessNode = attribute<"vec4">("_paint", "vec4").x;
  const glow = new THREE.MeshBasicNodeMaterial(); if (thin) glow.maskNode = thin; glow.colorNode = vc.rgb.mul(vc.a.mul(30)).mul(step(vc.a, 0.9).max(step(0.5, U.time.mul(3.2).fract()).mul(1.1).add(0.03)));
  return { lib: warm({ mech, glow, paint, carbon, suede, glass, headlight, taillight, rainlight, frame, cast, rubber, alloy, steel, black, gold, chain, caliper, titanium, rim, tyre }, bakedAO(), extra ? (extra.z as unknown as Num) : null) };
}

/** Leathers, helmet, face and visor for everyone. Panel edges use the same distance trick, with a stitched seam along each edge. */
export function riderMaterials(o: Extra & { robes: Wardrobe }) {
  const who = seat(false), base = o.robes.color("suit", who), primary = o.robes.color("primary", who), lidC = o.robes.color("lid", who), dark = color("#121317") as unknown as N3, extra = o.robes.extra(who), open = o.sky ? uniform(1).onRenderUpdate(() => o.sky!.value) : float(1);
  const ao = bakedAO().mul(open) as unknown as Num, thin = o.own ? null : sieve(extra.y as unknown as Num);
  const p = paintAttr(), x = p.x as unknown as Num, y = p.y as unknown as Num, z = p.z as unknown as Num, w = p.w as unknown as Num;
  const seam = (d: Num) => smoothstep(0.0008, 0.0022, d.abs());
  const leather = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.5, sheen: 0.25, sheenRoughness: 0.5 }); leather.aoNode = ao;
  const grain = mx_noise_float(positionGeometry.mul(420)).mul(0.5).add(0.5);
  let c = mix(base, primary, cut(x)) as unknown as N3; c = mix(c, dark, cut(y)) as unknown as N3; c = mix(c, primary, cut(z)) as unknown as N3; c = mix(c, color("#1a1b1e"), cut(w)) as unknown as N3;
  if (o.decal) {
    const g = positionGeometry, up = g.y.sub(0.950).mul(0.5484).add(g.z.add(0.345).mul(0.8362)), back = step(0.25, normalGeometry.y.mul(0.8362).sub(normalGeometry.z.mul(0.5484))).mul(step(g.x.abs(), 0.14)), at = (width: number, from: number, tall: number) => vec2(g.x.negate().div(width).add(0.5), up.sub(from).div(tall).add(0.5));
    c = mix(c, base, digits(o.decal, at(0.125, 0.402, 0.135), who).mul(back)) as unknown as N3; c = mix(c, dark, word(o.decal, at(0.185, 0.176, 0.0463), 0).mul(back)) as unknown as N3; c = mix(c, base, named(o.decal, at(0.21, 0.318, 0.0525), who).mul(back)) as unknown as N3;
  }
  leather.colorNode = c.mul(seam(x).mul(0.45).add(0.55)).mul(seam(y).mul(0.5).add(0.5)).mul(grain.mul(0.14).add(0.86));
  leather.roughnessNode = mix(mix(float(0.42), float(0.72), cut(y)), float(0.3), cut(w)).add(grain.mul(0.08));
  // Seen from inside the helmet, your own collar and shoulders would block the view: only forearms, hands and legs stay
  if (o.own) { const g = positionGeometry, chest = step(1.065, g.y).max(step(g.z, 0.105).mul(step(0.80, g.y)).mul(step(g.x.abs(), 0.345))); leather.maskNode = chest.mul(U.inside).lessThan(0.5); }
  const flag = attribute<"vec4">("color", "vec4").x, isFace = step(0.125, flag).mul(step(flag, 0.375)) as unknown as Num, isLid = step(0.375, flag).mul(step(flag, 0.75)) as unknown as Num, isVis = step(0.75, flag) as unknown as Num;
  const lid = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04 }); lid.aoNode = ao;
  let h = mix(lidC, primary, cut(x)); h = mix(h, color("#0b0c0e"), cut(y)); h = mix(h, primary, cut(z)); lid.colorNode = h; const padded = cut(y); lid.clearcoatNode = padded.oneMinus() as unknown as Num; lid.roughnessNode = mix(float(0.3), float(0.9), padded);
  // Eyes and nose behind the visor, from the same sheet of painted faces the spectators use
  const [fc, fr] = FACE_GRID, cell = floor(extra.x.add(0.5)), fuv = vec2(mod(cell, fc).add(uv().x.clamp(0.02, 0.98)).div(fc), float(1).sub(floor(cell.div(fc)).add(1).sub(uv().y.clamp(0.02, 0.98)).div(fr))), skin = (o.faces ? texture(o.faces, fuv).rgb : vec3(0.5, 0.3, 0.2)) as unknown as N3;
  const face = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.52, sheen: 0.35, sheenRoughness: 0.45 }); face.aoNode = ao.mul(0.55).add(0.45) as unknown as Num; face.colorNode = skin; face.sheenColor = new THREE.Color("#ff9a78").multiplyScalar(0.25);
  // The visor: clear enough to see who is riding, a hard shine at the edges
  const visor = new THREE.MeshPhysicalNodeMaterial({ color: "#0a0d12", roughness: 0.05, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 0.7, iridescenceIOR: 1.7, transparent: true, depthWrite: false }); visor.iridescenceThicknessNode = float(380); const rim = normalView.dot(positionViewDirection).abs().oneMinus(); visor.opacityNode = rim.pow(2.2).mul(0.62).add(0.30).mul(thin ? extra.y : float(1)) as unknown as Num;
  const kit = new THREE.MeshStandardNodeMaterial(); kit.aoNode = mix(ao, ao.mul(0.55).add(0.45), isFace) as unknown as Num; kit.colorNode = mix(mix(mix(leather.colorNode as unknown as N3, h as unknown as N3, isLid), skin, isFace), color("#050608") as unknown as N3, isVis); kit.roughnessNode = mix(mix(mix(leather.roughnessNode as unknown as Num, mix(float(0.22), float(0.9), padded) as unknown as Num, isLid), float(0.55) as unknown as Num, isFace), float(0.07) as unknown as Num, isVis); kit.metalnessNode = isVis.mul(0.6);
  if (thin) kit.maskNode = thin; lid.userData.lid = visor.userData.lid = face.userData.lid = true;
  return { lib: warm({ kit, leather, lid, face, visor }, bakedAO(), o.own ? null : (extra.z as unknown as Num)) };
}

/** What is written on bikes and leathers: race numbers, brand words, rider names. White on black, sampled as masks. */
export class DecalSheet {
  texture: THREE.CanvasTexture; private x: CanvasRenderingContext2D; private was = "";
  constructor(private font: string) { const c = document.createElement("canvas"); c.width = 1024; c.height = 1536; this.x = c.getContext("2d")!; this.x.fillStyle = "#000"; this.x.fillRect(0, 0, 1024, 1536); this.words(["MISHFLOW", "NAMMARO", "BENGAVOLT", "SURTIVA", "TAPIVO", "KAAPIVO", "HEERAZO", "ZARIKO"], 512); const t = (this.texture = new THREE.CanvasTexture(c)); t.anisotropy = 8; t.generateMipmaps = true; t.colorSpace = THREE.NoColorSpace; }
  private fit(s: string, cx: number, base: number, w: number, px: number, st: string) { const x = this.x; x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "alphabetic"; x.font = `italic 900 ${px}px ${this.font}`; (x as unknown as { fontStretch: string }).fontStretch = st; const k = Math.min(1.25, w / Math.max(1, x.measureText(s).width)); x.save(); x.translate(cx, base); x.scale(k, 1); x.fillText(s, 0, 0); x.restore(); }
  private words(list: string[], top: number) { list.forEach((s, i) => this.fit(s, (i % 2) * 512 + 256, top + Math.floor(i / 2) * 128 + 102, 480, 112, "expanded")); }
  /** Numbers and names for whoever is riding. */
  set(list: { no: number; name: string }[]) { const key = JSON.stringify(list); if (key === this.was) return; this.was = key; const x = this.x; x.fillStyle = "#000"; x.fillRect(0, 0, 1024, 512); x.fillRect(0, 1024, 1024, 512); list.slice(0, 8).forEach((r, i) => this.fit(String(r.no), (i % 4) * 256 + 128, Math.floor(i / 4) * 256 + 208, 226, 232, "semi-expanded")); this.words(list.slice(0, 8).map((r) => r.name.toUpperCase()), 1024); this.texture.needsUpdate = true; }
}
