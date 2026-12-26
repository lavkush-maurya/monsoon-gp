import * as THREE from "three/webgpu";
import type { Track } from "../sim/track";
import { Fn, mix, normalWorld, smoothstep, texture } from "three/tsl";
import { CANDELA, CONE, LAMP, TUBE, U } from "./shading";

/** Four real lamps follow the rider so bikes throw shadows that swing past. They fade in and out against the computed ones. */
export class LampPool {
  lights: THREE.SpotLight[] = [];
  constructor(public t: Track, scene: THREE.Scene, size: number) {
    for (let i = 0; i < 4; i++) { const l = new THREE.SpotLight(new THREE.Color(LAMP[0], LAMP[1], LAMP[2]), 0, 0, CONE, 0.65, 2); l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.camera.near = 0.6; l.shadow.camera.far = 40; l.shadow.bias = -0.0006; l.shadow.normalBias = 0.02; l.shadow.radius = 3.2; l.shadow.camera.layers.set(2); scene.add(l, l.target); this.lights.push(l); }
  }
  update(s: number) {
    const L = this.t.lamps, n = L.length, u = this.t.lampAt(s); U.lamp.value = ((u % n) + n) % n; const k0 = Math.floor(u) - 1;
    for (let q = 0; q < 4; q++) { const k = k0 + q, i = ((k % n) + n) % n, l = this.lights[((k % 4) + 4) % 4], a = L[i], d = Math.abs(k - u), x = Math.max(0, Math.min(1, (1.9 - d) / 0.75)); l.position.set(a.x, a.y, a.z); l.target.position.set(a.x, a.y - 5, a.z + 0.001); l.intensity = a.power * CANDELA * x * x * (3 - 2 * x); { const c = a.tunnel ? TUBE : LAMP; l.color.setRGB(c[0], c[1], c[2]); } }
  }
}
/** Shape of a real low beam: a flat cut-off just under level, brightest far away and easing off near the wheel so the road is lit evenly. */
function beamMap() {
  const n = 512, c = document.createElement("canvas"); c.width = c.height = n; const x = c.getContext("2d")!, im = x.createImageData(n, n), T = Math.tan(0.62);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const u = ((i / (n - 1)) * 2 - 1) * T, v = (1 - (j / (n - 1)) * 2) * T, cut = -0.006 + 0.02 * Math.min(1, Math.abs(u) * 3), a = Math.max(0, cut - v), top = 1 / (1 + Math.exp((v - cut) * 220)), k = Math.min(1, (0.9 / (1 + (a / 0.058) ** 2.1)) * Math.exp(-((u / (0.17 + a * 1.5)) ** 2)) * top + 0.05 * Math.exp(-((u / 0.45) ** 2) - (v / 0.3) ** 2)) * 255; im.data.set([k, k, k, 255], (j * n + i) * 4); }
  x.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}
export function headlamp(size: number) {
  const g = new THREE.Group(), l = new THREE.SpotLight("#dfe9ff", 9000, 260, 0.62, 0.3, 1.85); l.position.set(0, 0.86, 0.98); l.target.position.set(0, 0.86, 26); l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.camera.near = 0.5; l.shadow.camera.far = 90; l.shadow.bias = -0.0008; l.shadow.radius = 2.5; l.shadow.camera.layers.set(2); const map = beamMap(); l.map = map;
  // The road gets the full beam; anything upright gets a fraction, so a rival just ahead is lit but never bleached
  (l as unknown as { colorNode: unknown }).colorNode = Fn(([c]: [THREE.Node<"vec3">]) => texture(map, c.xy).rgb.mul(mix(0.045, 1, smoothstep(0.6, 0.97, normalWorld.y.abs())))); g.add(l, l.target); return { group: g, light: l };
}
