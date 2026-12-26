import * as THREE from "three/webgpu";
import { RIDERS } from "../config";
import { U } from "./shading";
import { attribute, color, float, floor, fwidth, instancedBufferAttribute, int, mix, mod, mx_noise_float, normalGeometry, normalView, positionGeometry, positionViewDirection, sign, smoothstep, step, texture, uniform, uniformArray, uv, vec2, vec3 } from "three/tsl";

export type Livery = { primary: string; dark: string; pale: string; accent: string };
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

export type Extra = { decal?: THREE.Texture | null; no?: number; sky?: { value: number }; rid?: THREE.InstancedBufferAttribute; own?: boolean };
type N2 = THREE.Node<"vec2">; type N3 = THREE.Node<"vec3">;
/** One cell of the decal sheet, laid over local coordinates that run 0 to 1. Numbers fill the top half, words the bottom. */
const stamp = (t: THREE.Texture, q: N2, cell: { x: Num; y: number; w: number; h: number }) => {
  const at = q.clamp(0, 1), on = step(0, q.x).mul(step(q.x, 1)).mul(step(0, q.y)).mul(step(q.y, 1));
  return texture(t, vec2(cell.x.add(at.x.mul(cell.w)), float(1 - cell.y - cell.h).add(at.y.mul(cell.h)))).x.mul(on) as unknown as Num;
};
const digits = (t: THREE.Texture, q: N2, who: number | Num) => { const n = (typeof who === "number" ? float(who) : who) as unknown as Num, row = floor(n.div(4)), c = stamp(t, q, { x: mod(n, 4).mul(0.25) as unknown as Num, y: 0, w: 0.25, h: 0.25 }), d = stamp(t, q, { x: mod(n, 4).mul(0.25) as unknown as Num, y: 0.25, w: 0.25, h: 0.25 }); return mix(c, d, row) as unknown as Num; };
const word = (t: THREE.Texture, q: N2, i: number) => stamp(t, q, { x: float((i % 2) * 0.5) as unknown as Num, y: 0.5 + Math.floor(i / 2) * 0.125, w: 0.5, h: 0.125 });

const warm = (ms: Record<string, THREE.Material>, ao: Num) => { for (const [k, m] of Object.entries(ms)) { const q = m as THREE.MeshStandardNodeMaterial; if (!q.isMeshStandardNodeMaterial) continue; if (["glass", "headlight", "taillight", "rainlight"].includes(k)) continue; q.emissiveNode = ((q.colorNode ?? vec3(q.color.r, q.color.g, q.color.b)) as unknown as N3).mul(vec3(1, 0.54, 0.24)).mul(U.tunnel.mul(ao).mul(0.24)); } return ms; };

export function bikeMaterials(l: Livery | null, x: Extra = {}) {
  const all = x.rid ? uniformArray<"vec3">(RIDERS.flatMap((r) => [r.primary, r.dark, r.pale]).map((h) => { const c = new THREE.Color(h); return new THREE.Vector3(c.r, c.g, c.b); }), "vec3") : null, rid = x.rid ? (instancedBufferAttribute<"float">(x.rid, "float") as unknown as Num) : null;
  const tone = (k: "primary" | "dark" | "pale") => (all && rid ? all.element(int(rid.mul(3).add(0.5)).add(["primary", "dark", "pale"].indexOf(k))) : uniform(new THREE.Color(l![k]))) as unknown as N3;
  const primary = tone("primary"), dark = tone("dark"), pale = tone("pale"), open = x.sky ? uniform(1).onRenderUpdate(() => x.sky!.value) : float(1);
  const ao = bakedAO().mul(open) as unknown as Num, who = rid ?? x.no ?? 0;
  const std = (o: THREE.MeshStandardNodeMaterialParameters) => { const m = new THREE.MeshStandardNodeMaterial(o); m.aoNode = ao; return m; };
  const phys = (o: THREE.MeshPhysicalNodeMaterialParameters) => { const m = new THREE.MeshPhysicalNodeMaterial(o); m.aoNode = ao; return m; };

  const paint = phys({ clearcoat: 1, clearcoatRoughness: 0.05, metalness: 0 });
  const p = paintAttr(), w = weave();
  const kA = cut(p.x as unknown as Num), kB = cut(p.y as unknown as Num), kC = cut(p.z as unknown as Num), kD = cut(p.w as unknown as Num);
  const carbonC = mix(color("#08090a"), color("#1b1d20"), w);
  const flake = mx_noise_float(positionGeometry.mul(1900)).mul(0.5).add(0.5);
  let c = mix(dark, primary, kA) as unknown as N3; c = mix(c, pale, kB); c = mix(c, pale, kC); c = mix(c, carbonC as unknown as N3, kD);
  if (x.decal) {
    const g = positionGeometry, sd = sign(g.x), flank = step(0.35, normalGeometry.x.abs()), along = (zc: number, yc: number, wd: number, hd: number, tilt: number) => { const u = g.z.sub(zc), v = g.y.sub(yc); return vec2(sd.mul(u.mul(Math.cos(tilt)).add(v.mul(Math.sin(tilt)))).negate().div(wd).add(0.5), v.mul(Math.cos(tilt)).sub(u.mul(Math.sin(tilt))).div(hd).add(0.5)); };
    c = mix(c, dark, digits(x.decal, along(0.715, 0.800, 0.17, 0.17, 0), who).mul(flank));
    c = mix(c, pale, word(x.decal, along(-0.045, 0.232, 0.36, 0.09, 0), 0).mul(flank));
    c = mix(c, pale, word(x.decal, along(0.03, 0.905, 0.17, 0.0425, 0.06), 1).mul(flank));
    c = mix(c, dark, digits(x.decal, vec2(g.x.negate().div(0.135).add(0.5), g.z.add(0.645).div(0.15).add(0.5)), who).mul(step(0.4, normalGeometry.y)));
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
  const vc = attribute<"vec4">("color", "vec4"), mech = std({}); mech.colorNode = vc.rgb; mech.roughnessNode = vc.a as unknown as Num; mech.metalnessNode = attribute<"vec4">("_paint", "vec4").x;
  const glow = new THREE.MeshBasicNodeMaterial(); glow.colorNode = vc.rgb.mul(vc.a.mul(30)).mul(step(vc.a, 0.9).max(step(0.5, U.time.mul(3.2).fract()).mul(1.1).add(0.03)));
  return { lib: warm({ mech, glow, paint, carbon, suede, glass, headlight, taillight, rainlight, frame, cast, rubber, alloy, steel, black, gold, chain, caliper, titanium, rim, tyre }, bakedAO()) };
}

export type SuitColors = { base: string; primary: string; dark: string; lid: string };
/** Leathers, helmet and visor. Panel edges use the same distance trick, with a stitched seam along each edge. */
export function riderMaterials(l: SuitColors, o: Extra = {}) {
  const base = uniform(new THREE.Color(l.base)), primary = uniform(new THREE.Color(l.primary)), dark = uniform(new THREE.Color(l.dark)), lidC = uniform(new THREE.Color(l.lid)), open = o.sky ? uniform(1).onRenderUpdate(() => o.sky!.value) : float(1);
  const ao = bakedAO().mul(open) as unknown as Num;
  const p = paintAttr(), x = p.x as unknown as Num, y = p.y as unknown as Num, z = p.z as unknown as Num, w = p.w as unknown as Num;
  const seam = (d: Num) => smoothstep(0.0008, 0.0022, d.abs());
  const leather = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.5, sheen: 0.25, sheenRoughness: 0.5 }); leather.aoNode = ao;
  const grain = mx_noise_float(positionGeometry.mul(420)).mul(0.5).add(0.5);
  let c = mix(base, primary, cut(x)); c = mix(c, dark, cut(y)); c = mix(c, primary, cut(z)); c = mix(c, color("#1a1b1e"), cut(w));
  if (o.decal) {
    const g = positionGeometry, up = g.y.sub(0.950).mul(0.5484).add(g.z.add(0.345).mul(0.8362)), back = step(0.25, normalGeometry.y.mul(0.8362).sub(normalGeometry.z.mul(0.5484))).mul(step(g.x.abs(), 0.12));
    c = mix(c, base, digits(o.decal, vec2(g.x.negate().div(0.125).add(0.5), up.sub(0.402).div(0.135).add(0.5)), o.no ?? 0).mul(back)); c = mix(c, dark, word(o.decal, vec2(g.x.negate().div(0.185).add(0.5), up.sub(0.176).div(0.0463).add(0.5)), 0).mul(back));
  }
  leather.colorNode = c.mul(seam(x).mul(0.45).add(0.55)).mul(seam(y).mul(0.5).add(0.5)).mul(grain.mul(0.14).add(0.86));
  leather.roughnessNode = mix(mix(float(0.42), float(0.72), cut(y)), float(0.3), cut(w)).add(grain.mul(0.08));
  // Seen from inside the helmet, your own collar and shoulders would block the view: only forearms, hands and legs stay
  if (o.own) { const g = positionGeometry, chest = step(1.065, g.y).max(step(g.z, 0.105).mul(step(0.80, g.y)).mul(step(g.x.abs(), 0.345))); leather.maskNode = chest.mul(U.inside).lessThan(0.5); }
  const flag = attribute<"vec4">("color", "vec4").x, isLid = step(0.25, flag).mul(step(flag, 0.75)) as unknown as Num, isVis = step(0.75, flag) as unknown as Num;
  const lid = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04 }); lid.aoNode = ao;
  let h = mix(lidC, primary, cut(x)); h = mix(h, color("#0b0c0e"), cut(y)); h = mix(h, primary, cut(z)); lid.colorNode = h;
  const visor = new THREE.MeshPhysicalNodeMaterial({ color: "#050608", roughness: 0.06, metalness: 0.6, clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 0.9, iridescenceIOR: 1.9 }); visor.iridescenceThicknessNode = float(380);
  const kit = new THREE.MeshStandardNodeMaterial(); kit.aoNode = ao; kit.colorNode = mix(mix(leather.colorNode as unknown as N3, h as unknown as N3, isLid), color("#050608") as unknown as N3, isVis); kit.roughnessNode = mix(mix(leather.roughnessNode as unknown as Num, float(0.22) as unknown as Num, isLid), float(0.07) as unknown as Num, isVis); kit.metalnessNode = isVis.mul(0.6);
  lid.userData.lid = visor.userData.lid = true;
  return { lib: warm({ kit, leather, lid, visor }, bakedAO()) };
}

/** Race numbers and sponsor words, white on black, sampled as masks. */
export function decalSheet(font: string, numbers: number[]) {
  const c = document.createElement("canvas"); c.width = c.height = 1024; const x = c.getContext("2d")!; x.fillStyle = "#000"; x.fillRect(0, 0, 1024, 1024); x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "alphabetic"; const wide = x as unknown as { fontStretch: string };
  const fit = (s: string, cx: number, base: number, w: number, px: number, st: string) => { x.font = `italic 900 ${px}px ${font}`; wide.fontStretch = st; const k = Math.min(1.25, w / x.measureText(s).width); x.save(); x.translate(cx, base); x.scale(k, 1); x.fillText(s, 0, 0); x.restore(); };
  numbers.forEach((n, i) => fit(String(n), (i % 4) * 256 + 128, Math.floor(i / 4) * 256 + 208, 226, 232, "semi-expanded")); ["VORRIN", "TALVEK", "BRIXEL", "OSSIVO", "NUMARO", "KESTRA"].forEach((s, i) => fit(s, (i % 2) * 512 + 256, 512 + Math.floor(i / 2) * 128 + 102, 480, 112, "expanded"));
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.generateMipmaps = true; t.colorSpace = THREE.NoColorSpace; return t;
}
