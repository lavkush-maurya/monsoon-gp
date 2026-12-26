import * as THREE from "three/webgpu";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { reprojectedBeauty } from "three/addons/tsl/display/ReprojectedBeautyNode.js";
import { ssr } from "three/addons/tsl/display/SSRNode.js";
import { traa } from "three/addons/tsl/display/TRAANode.js";
import {
  builtinAOContext, builtinIndirectSpecularContext, dot, float, Fn, fract, int, Loop, luminance, metalness, mix, mrt, normalView, packNormalToOctahedral, pass, positionView, renderOutput, roughness, sample, screenCoordinate, screenUV, smoothstep, step, texture, uniform, unpackOctahedralToNormal, vec2, vec3, vec4, velocity, velocityViewZ,
} from "three/tsl";
import { ditherTile } from "./dither";

export type Level = 0 | 1 | 2 | 3;
const MATTE = 0.5;
export const FX = { shutter: uniform(0.8), exposure: uniform(1), fade: uniform(0), flash: uniform(0), frame: uniform(0) };

/** Evenly spread noise that changes every frame, so what is left of it reads as film grain. */
const tile = ditherTile(), dither = (k: number) => fract(texture(tile, screenCoordinate.xy.add(vec2(k * 23, k * 41)).div(64)).x.add(FX.frame.mul(0.618034)));

/**
 * Motion blur along each pixel's own path. A sample from something nearer only counts as far as that thing's own
 * movement reaches, so the road streaks right up to the rider without dragging the rider into the streaks.
 */
const streak = (t: THREE.TextureNode, move: THREE.TextureNode, n: number) => Fn(() => {
  const hold = (c: THREE.Node<"vec4">) => c.rgb.mul(float(9).div(c.r.max(c.g).max(c.b).max(9)));
  const path = (m: THREE.Node<"vec4">) => m.xy.mul(vec2(0.5, -0.5)).mul(FX.shutter), here = move.sample(screenUV).toVar(), v = path(here).toVar(), len = v.length().max(0.00001), stride = v.mul(len.min(0.06).div(len)).toVar(), away = here.w.negate().max(0.1).toVar(), start = dither(0).toVar();
  const sum = vec4(hold(t.sample(screenUV)), 1).mul(0.5).toVar();
  Loop({ start: int(0), end: int(n), type: "int" }, ({ i }: { i: THREE.Node<"int"> }) => {
    const off = stride.mul(float(i).add(start).div(n).sub(0.5)).toVar(), at = screenUV.add(off).toVar(), m = move.sample(at).toVar(), front = smoothstep(0.03, 0.12, away.sub(m.w.negate()).div(away)), reach = path(m).length().mul(0.6).div(off.length().max(0.0004)).min(1);
    sum.addAssign(vec4(hold(t.sample(at)), 1).mul(mix(float(1), reach, front)));
  });
  return vec4(sum.rgb.div(sum.w), 1);
})();

/** Depth, normals and motion first; then contact shadow and reflections; then the lit picture; then the lens. */
export function buildPipeline(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, level: Level) {
  const pipe = new THREE.RenderPipeline(renderer), pre = pass(scene, camera); pre.transparent = false;
  pre.setMRT(mrt({ output: packNormalToOctahedral(normalView), metalrough: vec2(metalness, roughness), velocity: vec4(velocity, velocityViewZ, positionView.z) }));
  const nt = pre.getTexture("output"); nt.format = THREE.RGFormat; nt.minFilter = nt.magFilter = THREE.NearestFilter; pre.getTexture("velocity").format = THREE.RGBAFormat;
  const nrm = pre.getTextureNode(), depth = pre.getTextureNode("depth"), vel = pre.getTextureNode("velocity"), mr = pre.getTextureNode("metalrough").sample(screenUV), normal = sample((u) => unpackOctahedralToNormal(nrm.sample(u).rg));
  const beauty = pass(scene, camera); const own: { dispose(): void }[] = [], early: { setSize(w: number, h: number): void }[] = [];
  let ctx: THREE.ContextNode<"unknown"> | null = null;
  if (level >= 1) {
    // Only wet and polished surfaces are worth a ray. Unlit things such as the sky report a roughness of exactly 0
    const r = ssr(reprojectedBeauty(beauty, pre), depth, normal, { camera, stochastic: false, reflectNonMetals: false, metalnessNode: step(0.02, mr.g).mul(step(mr.g, MATTE)), roughnessNode: mr.g });
    r.maxDistance.value = 90; r.thickness.value = 0.35; r.quality.value = level >= 3 ? 0.6 : level === 2 ? 0.45 : 0.3; r.resolutionScale = 0.5; own.push(r); early.push(r);
    ctx = builtinIndirectSpecularContext(r.getBlurredTextureNode(roughness.mul(1.1).add(0.34)).sample(screenUV).mul(smoothstep(MATTE, MATTE - 0.14, roughness))) as unknown as THREE.ContextNode<"unknown">;
  }
  if (level >= 2) { const o = ao(depth, normal, camera); o.resolutionScale = 0.5; o.radius.value = 0.55; own.push(o); early.push(o); ctx = (ctx ? builtinAOContext(o.getTextureNode().sample(screenUV).r, ctx) : builtinAOContext(o.getTextureNode().sample(screenUV).r)) as unknown as THREE.ContextNode<"unknown">; }
  if (ctx) beauty.contextNode = ctx;
  const sharp = traa(beauty.getTextureNode("output"), depth, vel, camera); own.push(sharp);
  const moved = level >= 1 ? streak((sharp as unknown as { getTextureNode(): THREE.TextureNode }).getTextureNode(), vel, level >= 3 ? 11 : level === 2 ? 9 : 7) : sharp, bl = bloom(moved, 0.42, 0.72, 1.0); own.push(bl);
  const uvc = screenUV.sub(0.5), edge = dot(uvc, uvc), hdr = moved.rgb.add(bl.rgb).mul(FX.exposure).mul(smoothstep(0.15, 1.05, edge.mul(1.7)).mul(0.62).oneMinus());
  let c = renderOutput(vec4(hdr, 1), THREE.AgXToneMapping, THREE.SRGBColorSpace).rgb;
  const l = luminance(c); c = mix(vec3(l), c, 1.34); c = c.sub(0.46).mul(1.17).add(0.455); c = c.mul(mix(vec3(0.93, 0.985, 1.075), vec3(1.035, 1.0, 0.965), smoothstep(0.08, 0.6, l)));
  const g = dither(1).sub(0.5).mul(0.022).mul(l.oneMinus().mul(0.7).add(0.3)); c = c.add(g).add(FX.flash);
  pipe.outputColorTransform = false; pipe.outputNode = vec4(c.mul(FX.fade.oneMinus()).clamp(0, 1), 1); void float;
  /** Sizes the helper pictures before the first frame, so shaders that read them can be prepared early. */
  const size = () => { const b = renderer.getDrawingBufferSize(new THREE.Vector2()); for (const o of early) o.setSize(b.x, b.y); };
  return { pipe, passes: [pre, beauty], size, dispose: () => { for (const o of [...own, pre, beauty]) o.dispose(); } };
}
