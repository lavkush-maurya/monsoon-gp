import * as THREE from "three/webgpu";
import {
  abs, attribute, cameraPosition, cameraViewMatrix, float, floor, Fn, If, int, Loop, max, mix, mod, normalize, normalWorld, PI, positionPrevious, positionWorld, smoothstep, texture, uniform, uniformArray, vec3, fog, dot, pow, cross,
} from "three/tsl";
import type { Track } from "../sim/track";
import { FILES } from "../store";

export const CANDELA = 940, CONE = 1.16, LAMP = [1.0, 0.56, 0.25] as const, TUBE = [1.0, 0.50, 0.20] as const;
const v3 = (x = 0, y = 0, z = 0) => uniform(new THREE.Vector3(x, y, z));
/** Live values shared by every material. The weather and the time of day only ever change these numbers, never the materials. */
export const U = {
  lamp: uniform(0), time: uniform(0), tunnel: uniform(0), beam: uniform(1), wet: uniform(1), sky: uniform(1), speed: uniform(0), cheer: uniform(0.3), inside: uniform(0),
  /** Standing water, falling rain, lying snow, falling snow, ice, wind. */ pool: uniform(1), rain: uniform(0.4), snow: uniform(0), flakes: uniform(0), ice: uniform(0), wind: uniform(0),
  /** Sky from top to horizon, and round the sun. */ zenith: v3(), mid: v3(), low: v3(), warm: v3(), glow: v3(), core: v3(), under: v3(), cloudLit: v3(), cloudDark: v3(), cloud: uniform(0.5), stars: uniform(1), moon: uniform(1),
  /** Towards the sun, its light, and the soft light of the whole sky. */ sun: v3(0, 1, 0), sunlight: v3(), disc: uniform(0), fill: v3(0.115, 0.165, 0.27),
  fogCool: v3(), fogWarm: v3(), fogK: uniform(0.00125), fogNear: uniform(260), mist: uniform(0),
  /** Lightning, how dark it is (lights in windows), and whether tunnel lamps matter here. */ flash: uniform(0), night: uniform(1), lit: uniform(0),
};
export type Maps = Record<"tarmac" | "ground" | "concrete" | "noise" | "water", THREE.Texture>;
/** The noise sheet, for materials that are made far from where the files are loaded. */
export const sheets = { noise: null as unknown as THREE.Texture };

export async function loadMaps(manager: THREE.LoadingManager): Promise<Maps> {
  const l = new THREE.TextureLoader(manager), one = async (n: string) => {
    const t = await l.loadAsync(`${FILES}textures/${n}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; return t;
  };
  const names = ["tarmac", "ground", "concrete", "noise", "water"] as const, got = await Promise.all(names.map(one)); sheets.noise = got[3];
  return Object.fromEntries(names.map((n, i) => [n, got[i]])) as Maps;
}

/** A soft light from the whole sky, so nothing outside ever falls to black. Lightning adds to it. */
export const SKYFILL = U.fill.add(vec3(0.9, 1.05, 1.35).mul(U.flash));
let lampData: ReturnType<typeof uniformArray<"vec4">>, lampTint: ReturnType<typeof uniformArray<"vec4">>, lampCount = 1;
/** "all": lamps light the whole lap. "tunnel": daylight outside, lamps only underground. */
let lampMode: "all" | "tunnel" | "none" = "all";
/** Every lamp on the circuit, so any surface can be lit by its neighbours without real lights. `tint` can give each its own colour. */
export function setLamps(t: Track, tint?: (i: number) => readonly [number, number, number]) {
  lampCount = t.lamps.length; lampMode = t.map.lamps.lit ? "all" : t.zones.tunnel ? "tunnel" : "none";
  lampData = uniformArray<"vec4">(t.lamps.map((l) => new THREE.Vector4(l.x, l.y, l.z, (l.tunnel || lampMode === "all" ? l.power * CANDELA : 0) * (l.tunnel ? -1 : 1))), "vec4");
  lampTint = uniformArray<"vec4">(t.lamps.map((l, i) => { const c = l.tunnel ? TUBE : tint?.(i) ?? LAMP; return new THREE.Vector4(c[0], c[1], c[2], 1); }), "vec4");
}
type N1 = THREE.Node<"float">; type N3 = THREE.Node<"vec3">;

/** Share of a lamp that is handled by a real, shadow-casting light near the player. Must match lights.ts. */
export const realShare = (d: N1) => smoothstep(1.9, 1.15, d);

/** Light from the lamps around lamp index li: diffuse plus a glossy highlight that stretches on wet ground. */
export const lampField = (P: N3, N: N3, albedo: N3, rough: N1, metal: N1, li: N1) => {
  if (lampMode === "none") return vec3(0) as unknown as N3; const data = lampData, tints = lampTint, count = lampCount, day = lampMode === "tunnel";
  return Fn(() => {
    const V = normalize(cameraPosition.sub(P)), sum = vec3(0).toVar(), n = float(count), a = max(rough.mul(rough), 0.004), a2 = a.mul(a), nv = max(dot(N, V), 0.02);
    const f0 = mix(vec3(0.04), albedo, metal), dif = albedo.mul(metal.oneMinus()).div(PI);
    const walk = () => { Loop({ start: int(-2), end: int(5), type: "int" }, ({ i }: { i: THREE.Node<"int"> }) => {
      const k = mod(floor(li).add(float(i)).add(n), n), lp = data.element(int(k)), to = lp.xyz.sub(P), d2 = dot(to, to), l = to.div(d2.sqrt());
      const off = abs(k.sub(U.lamp)), ring = off.min(n.sub(off)), inside = lp.w.lessThan(0), cone = smoothstep(inside.select(float(0.02), float(Math.cos(CONE))), inside.select(float(0.75), float(Math.cos(CONE * 0.35))), l.y);
      const real = day ? float(1) : realShare(ring).oneMinus(), nl = max(dot(N, l), 0), e = abs(lp.w).mul(cone).div(d2).mul(nl).mul(real), h = normalize(l.add(V)), nh = max(dot(N, h), 0), vh = max(dot(V, h), 0);
      const D = a2.div(PI.mul(pow(nh.mul(nh).mul(a2.sub(1)).add(1), 2))), g = float(0.5).div(max(nl.mul(nv.mul(a.oneMinus()).add(a)).add(nv.mul(nl.mul(a.oneMinus()).add(a))), 0.001)), fr = f0.add(f0.oneMinus().mul(pow(vh.oneMinus(), 5)));
      sum.addAssign(tints.element(int(k)).xyz.mul(e).mul(dif.add(fr.mul(D).mul(g).min(60))));
    }); };
    if (day) If(U.lit.greaterThan(0.001), walk); else walk();
    return sum;
  })() as unknown as N3;
};

export type Surface = { color: N3; rough: N1; metal?: N1; normal?: N3; ao?: N1; emissive?: N3 };
/** How a surface takes the weather: `snow` 0 keeps it clear, `soak` is how much it darkens and shines when wet. */
export type Takes = { snow?: number; soak?: number };
const SNOW = vec3(0.70, 0.75, 0.83);
/** Snow settles on whatever faces the sky, thinner where the noise says so. */
export const snowOn = (N: N3, P: N3, lie = 0.5) => smoothstep(float(lie - 0.16), float(lie + 0.16), N.y.add(texture(sheets.noise, P.xz.mul(0.093)).x.sub(0.5).mul(0.5))).mul(U.snow) as unknown as N1;

/** A static trackside material: real lights near the player, computed lamps everywhere else. Geometry needs `track` = (lamp index, sky). */
export function trackLit(s: Surface, o: THREE.MeshStandardNodeMaterialParameters = {}, w: Takes = {}) {
  const m = new THREE.MeshStandardNodeMaterial(o), tr = attribute<"vec2">("track", "vec2"), N = (s.normal ?? normalWorld) as N3, sky = tr.y, ao = (s.ao ?? float(1)) as N1, soak = w.soak ?? 1, open = smoothstep(0.35, 0.9, sky), wet = mix(float(1), U.wet, open).mul(soak);
  // Every colour was chosen on a wet road. Dry things are paler and duller
  let color = s.color.mul(mix(float(1 + 0.42 * soak), float(1), wet)) as unknown as N3, rough = mix(s.rough.add(0.24 * soak).min(0.96), s.rough, wet) as unknown as N1, metal = (s.metal ?? float(0)) as N1;
  if (w.snow !== 0) { const lie = snowOn(N, positionWorld as unknown as N3, 0.5 / (w.snow ?? 1)).mul(open) as unknown as N1; color = mix(color, SNOW, lie) as unknown as N3; rough = mix(rough, float(0.78), lie) as unknown as N1; metal = metal.mul(lie.oneMinus()) as unknown as N1; }
  m.colorNode = color; m.roughnessNode = rough; m.metalnessNode = metal; m.aoNode = ao.mul(sky);
  if (s.normal) m.normalNode = s.normal.transformDirection(cameraViewMatrix);
  const lit = lampField(positionWorld as unknown as N3, N, color, rough, metal, tr.x as unknown as N1).mul(ao).add(color.mul(vec3(1, 0.52, 0.22)).mul(sky.oneMinus()).mul(ao).mul(0.20)).add(color.mul(SKYFILL).mul(sky).mul(ao).mul(N.y.mul(0.35).add(0.65)));
  m.emissiveNode = s.emissive ? lit.add(s.emissive) : lit;
  return m;
}

/** Unpacks a surface map laid flat on the ground, in world metres. */
export const groundMap = (t: THREE.Texture, uvw: THREE.Node<"vec2">, strength: N1 | number, up: N3 = normalWorld) => {
  const s = texture(t, uvw), nxy = s.xy.mul(2).sub(1).mul(strength), tx = normalize(cross(up, vec3(0, 0, 1))), tz = cross(tx, up);
  return { normal: normalize(up.add(tx.mul(nxy.x)).add(tz.mul(nxy.y))), tone: s.z, height: s.w.sub(0.5).mul(2) };
};

/** How warm the air looks in one direction: strongest towards the sun, along the horizon. */
export const towardSun = (v: N3) => { const flat = normalize(vec3(U.sun.x, 0, U.sun.z)); return smoothstep(0.15, 1.0, v.dot(flat)).pow(1.6) as unknown as N1; };
/** Haze that takes the colour of the sky behind it, so land melts into the horizon instead of ending. */
export function haze(scene: THREE.Scene) {
  const to = positionWorld.sub(cameraPosition), dist = to.length(), v = to.div(dist), c = mix(U.fogCool, U.fogWarm, towardSun(v as unknown as N3).mul(0.85)).add(vec3(0.5, 0.58, 0.75).mul(U.flash.mul(0.5)));
  const thin = mix(float(1), float(0.42), smoothstep(10, 260, positionWorld.y)), f = dist.mul(U.fogK.negate()).mul(thin).exp().oneMinus().mul(smoothstep(0, U.fogNear, dist).mul(0.75).add(0.25)).mul(mix(float(1), float(0.16), U.tunnel));
  scene.fogNode = fog(mix(c, vec3(0.0232, 0.0080, 0.0027), U.tunnel), f);
}

/** For shapes that a shader moves: tells the motion vectors where the vertex stood a frame ago. These only move a centimetre, so here is close enough. */
export const still = (p: N3) => (Fn as unknown as (f: (b: { needsPreviousData(): boolean }) => N3) => () => N3)((b) => { const q = (p as unknown as { toVar(): N3 }).toVar(); if (b.needsPreviousData()) (positionPrevious as unknown as { assign(q: N3): void }).assign(q); return q; })();
