import * as THREE from "three/webgpu";
import { color, dot, float, mix, normalize, positionLocal, smoothstep, texture, vec2, vec3, hash, floor, length, step } from "three/tsl";
import { PALETTE } from "../config";
import type { Maps } from "./shading";

/** Where the last light sits: out over the bay, ahead and to the right on the main straight. */
export const EMBER = new THREE.Vector3(-0.55, 0, 0.83).normalize();
export const MOON = new THREE.Vector3(0.62, 0.42, -0.4).normalize();

export function buildSky(maps: Maps) {
  const d = normalize(positionLocal), up = d.y, side = dot(normalize(vec3(d.x, 0, d.z)), vec3(EMBER)), warm = smoothstep(-0.45, 1.0, side);
  let c = mix(color("#2b4362"), color(PALETTE.sky), smoothstep(0.0, 0.16, up)); c = mix(c, color(PALETTE.zenith), smoothstep(0.08, 0.72, up));
  c = mix(c, color("#8f4a3c"), smoothstep(0.17, 0.0, up).mul(warm).mul(0.7)); c = mix(c, color(PALETTE.ember), smoothstep(0.07, 0.0, up).mul(warm.pow(2)).mul(0.95)); c = mix(c, color("#ffb27a"), smoothstep(0.022, 0.0, up).mul(warm.pow(5)).mul(0.8));
  // Broken cloud on a flat layer, lit from below near the ember
  const p = vec2(d.x, d.z).div(up.add(0.09)), n = (s: number, x: number, y: number) => texture(maps.noise, p.mul(s).add(vec2(x, y)));
  const a = n(0.045, 0.1, 0.3).x.mul(0.62).add(n(0.16, 0.5, 0.2).y.mul(0.28)).add(n(0.42, 0, 0).y.mul(0.1)), cover = smoothstep(0.50, 0.80, a).mul(smoothstep(0.0, 0.09, up));
  const lit = mix(color("#101a2b"), color("#c46a4b"), warm.pow(2).mul(smoothstep(0.5, 0.0, up))); c = mix(c, lit, cover.mul(0.86));
  // Stars only where it is dark and clear
  const g = d.mul(190), cell = floor(g), h = hash(cell.x.mul(157).add(cell.y.mul(113)).add(cell.z.mul(71)).add(9000)), r = length(g.sub(cell).sub(0.5));
  c = c.add(vec3(0.8, 0.88, 1).mul(step(0.9925, h)).mul(smoothstep(0.24, 0.0, r)).mul(smoothstep(0.12, 0.6, up)).mul(cover.oneMinus()).mul(0.9));
  const m = dot(d, vec3(MOON)); c = c.add(vec3(0.85, 0.9, 1).mul(smoothstep(0.99986, 0.99992, m).mul(3).add(m.max(0).pow(900).mul(0.12)).add(m.max(0).pow(60).mul(0.035))).mul(cover.mul(0.8).oneMinus()));
  // Below the horizon: dark water and land, so reflections do not glow from underneath
  c = mix(c, color("#0a1018"), smoothstep(0.0, -0.06, up));
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false }); mat.colorNode = c.mul(float(1.0));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3800, 64, 40), mat); dome.frustumCulled = false; dome.renderOrder = -10; return dome;
}
export function skyLight(renderer: THREE.WebGPURenderer, dome: THREE.Mesh) {
  const s = new THREE.Scene(), small = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), dome.material); s.add(small);
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(s, 0, 0.1, 100); small.geometry.dispose(); pm.dispose(); return rt.texture;
}
