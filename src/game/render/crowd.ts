import * as THREE from "three/webgpu";
import { abs, attribute, cos, float, floor, fract, hash, instancedBufferAttribute, max, mix, mod, positionGeometry, sin, smoothstep, step, uv, vec3 } from "three/tsl";
import { place, sampleAt } from "../sim/track";
import { Geo, rng } from "./geo";
import { now } from "./look";
import type { Act } from "./people";
import { tone } from "./road";
import { SKYFILL, still, U } from "./shading";
import type { Ctx } from "./world";
type N1 = THREE.Node<"float">; type N3 = THREE.Node<"vec3">;

export const ROWS = 15;
/** Where feet go in each row: metres from the middle of the road, and up. */
export const seatAt = (row: number): [number, number] => [12.45 + row * 0.86, 1.94 + row * 0.44];

/** A flag on a stick. uv.x runs along the cloth, negative on the pole. */
function banner() {
  const p: number[] = [], n: number[] = [], u: number[] = [], idx: number[] = [], W = 9, H = 3, put = (x: number, y: number, z: number, a: number, b: number) => { p.push(x, y, z); n.push(0, 0, 1); u.push(a, b); };
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) put((i / W) * 1.5, 1.95 + (j / H) * 0.95, 0, i / W, j / H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const a = j * (W + 1) + i; idx.push(a, a + 1, a + W + 1, a + 1, a + W + 2, a + W + 1); }
  const o = p.length / 3; for (const y of [0.9, 2.92]) for (let i = 0; i < 3; i++) put(Math.cos(i * 2.094) * 0.014, y, Math.sin(i * 2.094) * 0.014, -1, 0); for (let i = 0; i < 3; i++) { const a = o + i, b = o + ((i + 1) % 3); idx.push(a, a + 3, b, b, a + 3, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2)); g.setIndex(idx); return g;
}
const turn = (v: N3, yaw: N1) => vec3(v.x.mul(cos(yaw)).add(v.z.mul(sin(yaw))), v.y, v.z.mul(cos(yaw)).sub(v.x.mul(sin(yaw)))) as unknown as N3;
/** Fans on their feet and fans in their seats, flags, and the seats themselves. */
export function buildCrowd(c: Ctx) {
  const { t, style } = c, g = new THREE.Group(), [a, b] = t.zones.stand, r = rng(4), bay = 12, sun = now.dir;
  // The strips of light under the roof, seen from each row: up, towards the road, 1 / metres
  const lit = (row: number): [number, number, number] => { const [d, h] = seatAt(row), dy = 11.4 - h, dz = d - 14.6, l = Math.hypot(dy, dz); return [dy / l, dz / l, 1 / l]; };
  const acts: Act[] = ["clap", "clap", "wave", "wave", "punch", "film", "rest"], total = Math.round((b - a) * 7.6);
  for (let i = 0; i < total; i++) {
    const row = Math.floor(r() ** 1.12 * ROWS), s = a + 3 + r() * (b - a - 6); if (Math.abs(((s - a) % 24) - 12) > 11.3) continue; const [d, h] = seatAt(row), sit = r() < 0.34, p = place(t, s, d + (sit ? 0.10 : -0.12) + (r() - 0.5) * 0.12, h), f = sampleAt(t, s), yaw = Math.atan2(f.tx, f.tz) - Math.PI / 2, [ly, lz, near] = lit(row), l = Math.hypot(f.tx, f.tz), sd = (sun.x * f.tz - sun.z * f.tx) / l, over = sun.y > 0.02 ? d + (sd * (13 - h - 1.4)) / sun.y : 99, open = over > 11.5 && over < 26.5 ? 0 : 1;
    c.folk.add(`stand${Math.floor((s - a) / bay)}`, { x: p.x, y: p.y, z: p.z, yaw: yaw + (r() - 0.5) * 0.35, act: acts[Math.floor(r() * acts.length)], sit, open: open * (row > 11 ? 0.2 : 1), light: new THREE.Vector3(Math.sin(yaw) * lz, ly, Math.cos(yaw) * lz).multiplyScalar(near * 9) });
  }
  // Flags
  const flags = Array.from({ length: 34 }, (_, i) => { const row = 1 + Math.floor(r() * (ROWS - 3)), s = a + 6 + r() * (b - a - 12), [d, h] = seatAt(row), p = place(t, s, d, h), f = sampleAt(t, s); return { p, yaw: Math.atan2(f.tx, f.tz) - Math.PI / 2, c: new THREE.Color(["#c81f08", "#e6e0d2", "#d9a514", "#1c5fa8", "#ff7a1a", "#1a8a5a"][i % 6]), id: r(), light: lit(row) }; }), n = flags.length, A = new Float32Array(n * 4), B = new Float32Array(n * 4), C = new Float32Array(n * 3), box = new THREE.Box3(); flags.forEach((q, i) => { A.set([q.p.x, q.p.y, q.p.z, q.yaw], i * 4); B.set([q.c.r, q.c.g, q.c.b, q.id], i * 4); C.set(q.light, i * 3); box.expandByPoint(new THREE.Vector3(q.p.x, q.p.y, q.p.z)); }); box.expandByScalar(3);
  const roof = (N: N3, light: N3, wrap: number) => vec3(1, 0.72, 0.46).mul(max(N.y.mul(light.x).add(N.z.mul(light.y)).add(wrap), 0).div(1 + wrap).mul(light.z).mul(9)).mul(mix(float(0.35), float(1), U.night)).add(SKYFILL.mul(N.y.mul(0.35).add(0.65)).mul(2.2)) as unknown as N3;
  { const at = instancedBufferAttribute<"vec4">(new THREE.InstancedBufferAttribute(A, 4), "vec4"), coat = instancedBufferAttribute<"vec4">(new THREE.InstancedBufferAttribute(B, 4), "vec4"), light = instancedBufferAttribute<"vec3">(new THREE.InstancedBufferAttribute(C, 3), "vec3"), m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), P = positionGeometry, id = coat.w, k = max(uv().x, 0), T = U.time, wave = sin(k.mul(7.5).sub(T.mul(9)).add(id.mul(50))).mul(k.mul(0.17)), lean = sin(T.mul(2.4).add(id.mul(30))).mul(0.30), droop = k.mul(k).mul(-0.22), x = P.x.mul(0.94), y = P.y.add(droop).add(wave.mul(0.3));
    m.positionNode = still(turn(vec3(x.mul(cos(lean)).sub(y.mul(sin(lean))), y.mul(cos(lean)).add(x.mul(sin(lean))), wave.add(0.2)) as unknown as N3, at.w as unknown as N1).add(at.xyz) as unknown as N3); const fold = cos(k.mul(7.5).sub(T.mul(9)).add(id.mul(50))).mul(k).mul(0.45), band = step(0.36, uv().y).mul(step(uv().y, 0.64)), tint = mix(coat.rgb, mix(vec3(0.75, 0.72, 0.66), vec3(0.03, 0.03, 0.035), step(0.5, fract(id.mul(5)))), band);
    m.colorNode = mix(vec3(0.05), tint, step(0, uv().x)).mul(roof(vec3(0, 0.55, 0.8) as unknown as N3, light, 0.3)).mul(fold.add(0.85)); const x2 = new THREE.Mesh(banner(), m); x2.count = n; x2.geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); x2.matrixAutoUpdate = false; g.add(x2); }
  // Folding seats in club colours, broken by the stairs
  const S = new Geo(t), sm = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), run = uv().y.sub(a), spot = fract(run.div(0.52)), gap = smoothstep(0.05, 0.07, spot).mul(smoothstep(0.93, 0.91, spot)).mul(step(abs(mod(run, 24).sub(12)), 11.2)), block = floor(run.div(24)); for (let row = 0; row < ROWS; row++) { const [d, h] = seatAt(row); S.sweep(() => [[d + 0.08, h + 0.40], [d + 0.33, h + 0.42], [d + 0.40, h + 0.80]], a + 1, b - 1, 12, { color: lit(row) }); }
  sm.colorNode = mix(vec3(0.085, 0.082, 0.078), mix(tone(style.seats[0]), tone(style.seats[1]), step(mod(block, 3), 0.5)).mul(hash(floor(run.div(0.52)).add(5000)).mul(0.35).add(0.8)), gap).mul(roof(vec3(0, 0.4, 0.9) as unknown as N3, attribute<"vec3">("color", "vec3"), 0.4)); sm.maskNode = gap.greaterThan(0.5); g.add(S.mesh(sm, { receive: false })); return g;
}
