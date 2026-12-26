import * as THREE from "three/webgpu";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { reprojectedBeauty } from "three/addons/tsl/display/ReprojectedBeautyNode.js";
import { ssr } from "three/addons/tsl/display/SSRNode.js";
import { traa } from "three/addons/tsl/display/TRAANode.js";
import {
  builtinAOContext, builtinIndirectSpecularContext, dot, float, Fn, fract, int, Loop, luminance, metalness, mix, mrt, normalView, packNormalToOctahedral, pass, renderOutput, roughness, sample, screenCoordinate, screenUV, sin, smoothstep, uniform, unpackOctahedralToNormal, vec2, vec3, vec4, velocity, velocityViewZ,
} from "three/tsl";
import { U } from "./shading";

export type Level = 0 | 1 | 2 | 3;
export const FX = { near: uniform(new THREE.Vector2(3.9, 7)), blur: uniform(0.5), exposure: uniform(1), fade: uniform(0), flash: uniform(0) };

/** Motion blur along each pixel's own path. The samples start at a slightly different point in every pixel, so bright specks smear instead of stamping copies. */
const streak = (t: THREE.TextureNode, v: THREE.Node<"vec2">, n: number) => Fn(() => {
  const len = v.length().max(0.00001), step = v.mul(len.min(0.055).div(len)).toVar(), q = screenCoordinate.xy.add(U.time.mul(338.7).fract().mul(61)), noise = fract(float(52.9829189).mul(fract(dot(q, vec2(0.06711056, 0.00583715))))), sum = vec3(0).toVar();
  Loop({ start: int(0), end: int(n), type: "int" }, ({ i }: { i: THREE.Node<"int"> }) => { sum.addAssign(t.sample(screenUV.add(step.mul(float(i).add(noise).div(n).sub(0.5)))).rgb.min(vec3(14))); });
  return vec4(sum.div(n), 1);
})();

/** Depth, normals and motion first; then contact shadow and reflections; then the lit picture; then the lens. */
export function buildPipeline(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, level: Level) {
  const pipe = new THREE.RenderPipeline(renderer), pre = pass(scene, camera); pre.transparent = false;
  pre.setMRT(mrt({ output: packNormalToOctahedral(normalView), metalrough: vec2(metalness, roughness), velocity: vec3(velocity, velocityViewZ) }));
  const nt = pre.getTexture("output"); nt.format = THREE.RGFormat; nt.minFilter = nt.magFilter = THREE.NearestFilter; pre.getTexture("velocity").format = THREE.RGBAFormat;
  const nrm = pre.getTextureNode(), depth = pre.getTextureNode("depth"), vel = pre.getTextureNode("velocity"), mr = pre.getTextureNode("metalrough"), normal = sample((u) => unpackOctahedralToNormal(nrm.sample(u).rg));
  const beauty = pass(scene, camera); const own: { dispose(): void }[] = [];
  let ctx: THREE.ContextNode<"unknown"> | null = null;
  if (level >= 1) {
    const r = ssr(reprojectedBeauty(beauty, pre), depth, normal, { camera, stochastic: false, reflectNonMetals: true, metalnessNode: mr.r, roughnessNode: mr.g });
    r.maxDistance.value = 90; r.thickness.value = 0.35; r.quality.value = level >= 3 ? 0.6 : level === 2 ? 0.45 : 0.3; r.resolutionScale = level >= 3 ? 0.75 : 0.5; own.push(r);
    ctx = builtinIndirectSpecularContext(r.getTextureNode().sample(screenUV)) as unknown as THREE.ContextNode<"unknown">;
  }
  if (level >= 2) { const o = ao(depth, normal, camera); o.resolutionScale = 0.5; o.radius.value = 0.55; own.push(o); ctx = (ctx ? builtinAOContext(o.getTextureNode().sample(screenUV).r, ctx) : builtinAOContext(o.getTextureNode().sample(screenUV).r)) as unknown as THREE.ContextNode<"unknown">; }
  if (ctx) beauty.contextNode = ctx;
  const sharp = traa(beauty.getTextureNode("output"), depth, vel, camera); own.push(sharp);
  const keep = smoothstep(FX.near.x, FX.near.y, pre.getViewZNode().negate()).max(smoothstep(0.82, 0.96, screenUV.y)), moved = level >= 1 ? streak((sharp as unknown as { getTextureNode(): THREE.TextureNode }).getTextureNode(), vel.xy.mul(FX.blur).mul(keep), level >= 3 ? 14 : 9) : sharp, bl = bloom(moved, 0.42, 0.72, 1.0); own.push(bl);
  const uvc = screenUV.sub(0.5), edge = dot(uvc, uvc), hdr = moved.rgb.add(bl.rgb).mul(FX.exposure).mul(smoothstep(0.15, 1.05, edge.mul(1.7)).mul(0.62).oneMinus());
  let c = renderOutput(vec4(hdr, 1), THREE.AgXToneMapping, THREE.SRGBColorSpace).rgb;
  const l = luminance(c); c = mix(vec3(l), c, 1.34); c = c.sub(0.46).mul(1.17).add(0.455); c = c.mul(mix(vec3(0.93, 0.985, 1.075), vec3(1.035, 1.0, 0.965), smoothstep(0.08, 0.6, l)));
  const g = fract(sin(dot(screenCoordinate.xy.add(U.time.mul(61)), vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5).mul(0.022).mul(l.oneMinus().mul(0.7).add(0.3)); c = c.add(g).add(FX.flash);
  pipe.outputColorTransform = false; pipe.outputNode = vec4(c.mul(FX.fade.oneMinus()).clamp(0, 1), 1); void float;
  return { pipe, dispose: () => own.forEach((o) => o.dispose()) };
}
