import * as THREE from "three/webgpu";
import {
  abs, attribute, cameraPosition, cameraViewMatrix, color, float, floor, Fn, int, Loop, max, mix, mod, normalize, normalWorld, PI, positionWorld, smoothstep, texture, uniform, uniformArray, vec3, fog, dot, pow, cross,
} from "three/tsl";
import { PALETTE } from "../config";
import type { Track } from "../sim/track";
import { FILES } from "../store";

export const CANDELA = 940, CONE = 1.16, LAMP = [1.0, 0.56, 0.25] as const, TUBE = [1.0, 0.50, 0.20] as const;
/** Live values shared by every material. */
export const U = {
  lamp: uniform(0), time: uniform(0), tunnel: uniform(0), beam: uniform(1), wet: uniform(1), sky: uniform(1), speed: uniform(0), cheer: uniform(0.3), inside: uniform(0),
};
export type Maps = Record<"tarmac" | "ground" | "concrete" | "noise" | "water", THREE.Texture>;

export async function loadMaps(manager: THREE.LoadingManager): Promise<Maps> {
  const l = new THREE.TextureLoader(manager), one = async (n: string) => {
    const t = await l.loadAsync(`${FILES}textures/${n}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; return t;
  };
  const names = ["tarmac", "ground", "concrete", "noise", "water"] as const, got = await Promise.all(names.map(one));
  return Object.fromEntries(names.map((n, i) => [n, got[i]])) as Maps;
}

/** A soft blue from the whole sky, so nothing outside ever falls to black. */
export const SKYFILL = vec3(0.115, 0.165, 0.27);
let lampData: ReturnType<typeof uniformArray<"vec4">> , lampCount = 1;
/** Every lamp on the circuit, so any surface can be lit by its neighbours without real lights. */
export function setLamps(t: Track) {
  lampCount = t.lamps.length;
  lampData = uniformArray<"vec4">(t.lamps.map((l) => new THREE.Vector4(l.x, l.y, l.z, l.power * CANDELA * (l.tunnel ? -1 : 1))), "vec4");
}
type N1 = THREE.Node<"float">; type N3 = THREE.Node<"vec3">;

/** Share of a lamp that is handled by a real, shadow-casting light near the player. Must match lights.ts. */
export const realShare = (d: N1) => smoothstep(1.9, 1.15, d);

/** Light from the lamps around lamp index li: diffuse plus a glossy highlight that stretches on wet ground. */
export const lampField = Fn(([P, N, albedo, rough, metal, li]: [N3, N3, N3, N1, N1, N1]) => {
  const V = normalize(cameraPosition.sub(P)), sum = vec3(0).toVar(), n = float(lampCount), a = max(rough.mul(rough), 0.004), a2 = a.mul(a), nv = max(dot(N, V), 0.02);
  const f0 = mix(vec3(0.04), albedo, metal), dif = albedo.mul(metal.oneMinus()).div(PI);
  Loop({ start: int(-2), end: int(5), type: "int" }, ({ i }: { i: THREE.Node<"int"> }) => {
    const k = mod(floor(li).add(float(i)).add(n), n), lp = lampData.element(int(k)), to = lp.xyz.sub(P), d2 = dot(to, to), l = to.div(d2.sqrt());
    const off = abs(k.sub(U.lamp)), ring = off.min(n.sub(off)), inside = lp.w.lessThan(0), cone = smoothstep(inside.select(float(0.02), float(Math.cos(CONE))), inside.select(float(0.75), float(Math.cos(CONE * 0.35))), l.y);
    const nl = max(dot(N, l), 0), e = abs(lp.w).mul(cone).div(d2).mul(nl).mul(realShare(ring).oneMinus()), h = normalize(l.add(V)), nh = max(dot(N, h), 0), vh = max(dot(V, h), 0);
    const D = a2.div(PI.mul(pow(nh.mul(nh).mul(a2.sub(1)).add(1), 2))), g = float(0.5).div(max(nl.mul(nv.mul(a.oneMinus()).add(a)).add(nv.mul(nl.mul(a.oneMinus()).add(a))), 0.001)), fr = f0.add(f0.oneMinus().mul(pow(vh.oneMinus(), 5)));
    const tint = mix(vec3(...LAMP), vec3(...TUBE), lp.w.lessThan(0).select(float(1), float(0)));
    sum.addAssign(tint.mul(e).mul(dif.add(fr.mul(D).mul(g).min(60))));
  });
  return sum;
});

/** Darkens sky light inside the tunnel. `sky` is a per-vertex 0 to 1 value baked with the geometry. */
export type Surface = { color: N3; rough: N1; metal?: N1; normal?: N3; ao?: N1; emissive?: N3 };
/** A static trackside material: real lights near the player, computed lamps everywhere else. Geometry needs `track` = (lamp index, sky). */
export function trackLit(s: Surface, o: THREE.MeshStandardNodeMaterialParameters = {}) {
  const m = new THREE.MeshStandardNodeMaterial(o), tr = attribute<"vec2">("track", "vec2"), metal = s.metal ?? float(0), N = s.normal ?? normalWorld, sky = tr.y, ao = (s.ao ?? float(1)) as N1;
  m.colorNode = s.color; m.roughnessNode = s.rough; m.metalnessNode = metal; m.aoNode = ao.mul(sky);
  if (s.normal) m.normalNode = s.normal.transformDirection(cameraViewMatrix);
  const lit = lampField(positionWorld, N, s.color, s.rough, metal, tr.x).mul(ao).add(s.color.mul(vec3(1, 0.52, 0.22)).mul(sky.oneMinus()).mul(ao).mul(0.20)).add(s.color.mul(SKYFILL).mul(sky).mul(ao).mul(N.y.mul(0.35).add(0.65)));
  m.emissiveNode = s.emissive ? lit.add(s.emissive) : lit;
  return m;
}

/** Unpacks a surface map laid flat on the ground, in world metres. */
export const groundMap = (t: THREE.Texture, uvw: THREE.Node<"vec2">, strength: N1 | number, up: N3 = normalWorld) => {
  const s = texture(t, uvw), nxy = s.xy.mul(2).sub(1).mul(strength), tx = normalize(cross(up, vec3(0, 0, 1))), tz = cross(tx, up);
  return { normal: normalize(up.add(tx.mul(nxy.x)).add(tz.mul(nxy.y))), tone: s.z, height: s.w.sub(0.5).mul(2) };
};

/** Haze that takes the colour of the sky behind it, so land melts into the horizon instead of ending. */
export function haze(scene: THREE.Scene) {
  const to = positionWorld.sub(cameraPosition), dist = to.length(), v = to.div(dist), warm = smoothstep(0.15, 1.0, v.dot(vec3(-0.55, 0, 0.83))).pow(1.6), c = mix(color("#1b2c44"), color("#7a4636"), warm.mul(0.85));
  const thin = mix(float(1), float(0.42), smoothstep(10, 260, positionWorld.y)), f = dist.mul(-0.00125).mul(thin).exp().oneMinus().mul(smoothstep(0, 260, dist).mul(0.75).add(0.25)).mul(mix(float(1), float(0.16), U.tunnel));
  scene.fogNode = fog(mix(c, color("#2a1609"), U.tunnel), f);
}
export const lampTint = color(PALETTE.lamp);
