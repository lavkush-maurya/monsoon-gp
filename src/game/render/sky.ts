import * as THREE from "three/webgpu";
import { dot, float, mix, normalize, positionLocal, smoothstep, texture, vec2, vec3, hash, floor, length, step } from "three/tsl";
import { U, type Maps } from "./shading";

export const MOON = new THREE.Vector3(0.62, 0.42, -0.4).normalize();

/** One dome for every hour and every weather. All of it follows the shared numbers, so a storm can roll in while you ride. */
export function buildSky(maps: Maps) {
  const d = normalize(positionLocal), up = d.y, flat = normalize(vec3(U.sun.x, 0, U.sun.z)), side = dot(normalize(vec3(d.x, 0, d.z)), flat), warm = smoothstep(-0.45, 1.0, side), near = dot(d, U.sun).max(0);
  let c = mix(U.low, U.mid, smoothstep(0.0, 0.16, up)); c = mix(c, U.zenith, smoothstep(0.08, 0.72, up));
  c = mix(c, U.warm, smoothstep(0.17, 0.0, up).mul(warm).mul(0.7)); c = mix(c, U.glow, smoothstep(0.07, 0.0, up).mul(warm.pow(2)).mul(0.95)); c = mix(c, U.core, smoothstep(0.022, 0.0, up).mul(warm.pow(5)).mul(0.8));
  // By day the sun lights the air around itself
  c = c.add(U.sunlight.mul(near.pow(6).mul(0.010).add(near.pow(48).mul(0.035)).add(near.pow(420).mul(0.12))));
  // Broken cloud on a flat layer. A second look a little nearer the sun tells the bright side of each cloud from the dark one
  const p = vec2(d.x, d.z).div(up.add(0.09)), drift = vec2(U.time.mul(0.0011), U.time.mul(0.0006)), n = (q: THREE.Node<"vec2">, s: number, x: number, y: number) => texture(maps.noise, q.mul(s).add(vec2(x, y)).add(drift.mul(s * 6)));
  const body = (q: THREE.Node<"vec2">) => n(q, 0.045, 0.1, 0.3).x.mul(0.58).add(n(q, 0.16, 0.5, 0.2).y.mul(0.27)), a = body(p).add(n(p, 0.42, 0, 0).y.mul(0.10)).add(n(p, 1.35, 0.3, 0.6).y.mul(0.05)), lo = mix(float(0.70), float(0.10), U.cloud), cover = smoothstep(lo, lo.add(0.27), a).mul(smoothstep(0.0, 0.09, up));
  const toward = body(p.add(vec2(U.sun.x, U.sun.z).mul(0.55))).add(0.075), thick = smoothstep(lo.add(0.05), lo.add(0.55), a), shine = a.sub(toward).mul(4.2).add(0.62).clamp(0, 1), dusk = warm.pow(2).mul(smoothstep(0.5, 0.0, up)), day = U.sunlight.x.mul(0.2).clamp(0, 1);
  const lit = mix(mix(U.cloudDark, U.cloudLit, dusk), mix(U.cloudDark, U.cloudLit, shine.mul(thick.mul(0.55).oneMinus()).add(near.pow(5).mul(0.35)).clamp(0, 1)), day); c = mix(c, lit.add(U.sunlight.mul(near.pow(22).mul(cover.oneMinus()).mul(0.03))), cover.mul(mix(float(0.86), float(0.95), day)));
  // Stars only where it is dark and clear
  const g = d.mul(190), cell = floor(g), h = hash(cell.x.mul(157).add(cell.y.mul(113)).add(cell.z.mul(71)).add(9000)), r = length(g.sub(cell).sub(0.5));
  c = c.add(vec3(0.8, 0.88, 1).mul(step(0.9925, h)).mul(smoothstep(0.24, 0.0, r)).mul(smoothstep(0.12, 0.6, up)).mul(cover.oneMinus()).mul(U.stars));
  const m = dot(d, vec3(MOON)); c = c.add(vec3(0.85, 0.9, 1).mul(smoothstep(0.99986, 0.99992, m).mul(3).add(m.max(0).pow(900).mul(0.12)).add(m.max(0).pow(60).mul(0.035))).mul(cover.mul(0.8).oneMinus()).mul(U.moon));
  c = c.add(U.sunlight.mul(smoothstep(0.99985, 0.99994, dot(d, U.sun)).mul(U.disc).mul(cover.mul(0.92).oneMinus()).mul(4)));
  // Mist hides the sky from the horizon up, lightning lights the clouds from inside
  c = mix(c, mix(U.fogCool, U.fogWarm, warm.mul(0.6)), U.mist.mul(smoothstep(0.9, 0.05, up).mul(0.5).add(0.5))); c = c.add(vec3(0.55, 0.62, 0.85).mul(U.flash).mul(cover.mul(0.8).add(0.2)).mul(n(p, 0.09, 0.4, 0.1).x.add(0.35)));
  // Below the horizon: the ground, so reflections and soft light from below have its colour
  c = mix(c, U.under, smoothstep(0.0, -0.06, up));
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false }); mat.colorNode = c.mul(float(1.0));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3800, 64, 40), mat); dome.frustumCulled = false; dome.renderOrder = -10; return dome;
}
/** Reflections and soft light taken from the dome. Kept as one object so a changing sky can be photographed again now and then. */
export class SkyLight {
  private scene = new THREE.Scene(); private pm: THREE.PMREMGenerator; private rt: THREE.RenderTarget | null = null; private ball: THREE.Mesh;
  constructor(renderer: THREE.WebGPURenderer, dome: THREE.Mesh) { this.ball = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), dome.material); this.scene.add(this.ball); this.pm = new THREE.PMREMGenerator(renderer); }
  shoot() { const from = this.pm.fromScene as unknown as (s: THREE.Scene, sigma: number, near: number, far: number, o?: { renderTarget: THREE.RenderTarget | null }) => THREE.RenderTarget; this.rt = from.call(this.pm, this.scene, 0, 0.1, 100, { renderTarget: this.rt }); return this.rt.texture; }
  dispose() { this.ball.geometry.dispose(); this.rt?.dispose(); this.pm.dispose(); }
}
