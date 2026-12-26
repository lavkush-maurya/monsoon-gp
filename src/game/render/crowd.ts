import * as THREE from "three/webgpu";
import { abs, attribute, color, cos, float, floor, Fn, fract, hash, instancedBufferAttribute, max, mix, mod, normalGeometry, positionGeometry, positionPrevious, sign, sin, smoothstep, step, uv, vec3 } from "three/tsl";
import { place, sampleAt, ZONES, type Track } from "../sim/track";
import type { Detail } from "./detail";
import { Geo, rng } from "./geo";
import { SKYFILL, U } from "./shading";
type N1 = THREE.Node<"float">; type N3 = THREE.Node<"vec3">;

export const ROWS = 15, seatAt = (row: number): [number, number] => [12.45 + row * 0.86, 1.94 + row * 0.44];
const PIVOT = 0.205, SHOULDER = 0.53;
/** Tells the motion vectors where the vertex stood a frame ago. They only move a centimetre, so here is close enough. */
const still = (p: N3) => (Fn as unknown as (f: (b: { needsPreviousData(): boolean }) => N3) => () => N3)((b) => { const q = p.toVar(); if (b.needsPreviousData()) positionPrevious.assign(q); return q; })();

/** Someone in a coat, seen from the track. `part` is 0 for the coat, 1 for the head, 2 to 3 from shoulder to hand. Hands rest in the lap until there is something to cheer. */
function figure(light: boolean) {
  const p: number[] = [], n: number[] = [], part: number[] = [], idx: number[] = [], seg = light ? 4 : 6;
  const ring = (c: [number, number, number], rx: number, rz: number, up: number, k: number, sides = seg) => { const at = p.length / 3; for (let i = 0; i < sides; i++) { const a = ((i + 0.5) / sides) * 6.2832, x = Math.cos(a), z = Math.sin(a), l = Math.hypot(x / rx, z / rz) || 1, m = Math.hypot(1, up); p.push(c[0] + x * rx, c[1], c[2] + z * rz); n.push(x / rx / l / m, up / m, z / rz / l / m); part.push(k); } return at; };
  const skin = (rows: number[], sides = seg) => { for (let r = 1; r < rows.length; r++) for (let i = 0; i < sides; i++) { const a = rows[r - 1] + i, b = rows[r - 1] + ((i + 1) % sides), c = rows[r] + i, d = rows[r] + ((i + 1) % sides); idx.push(a, c, b, b, c, d); } };
  skin((light ? [[0, 0.18, 0.14, 0], [0.47, 0.235, 0.135, 0.25], [0.63, 0.06, 0.06, 1.2]] : [[0, 0.175, 0.14, 0], [0.30, 0.165, 0.125, -0.1], [0.47, 0.215, 0.125, 0.25], [0.575, 0.145, 0.095, 1.3], [0.645, 0.052, 0.052, 1]]).map(([y, a, b, u]) => ring([0, y, 0], a, b, u, 0)));
  skin((light ? [[0.655, 0.07, 0.075, -0.6], [0.80, 0.105, 0.115, 0.3], [0.90, 0.02, 0.02, 3]] : [[0.65, 0.052, 0.06, -0.8], [0.725, 0.088, 0.100, -0.1], [0.83, 0.094, 0.108, 0.4], [0.905, 0.012, 0.012, 3]]).map(([y, a, b, u]) => ring([0, y, 0.012], a, b, u, 1)));
  if (!light) for (const s of [1, -1]) skin([[PIVOT, SHOULDER, 0, 0.055, 2], [0.250, 0.29, -0.01, 0.048, 2], [0.105, 0.215, 0.175, 0.034, 3]].map(([x, y, z, r, k]) => ring([s * x, y, z], r, r, 0, k, 4)), 4);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3)); g.setAttribute("part", new THREE.Float32BufferAttribute(part, 1)); g.setIndex(idx); return g;
}
/** A flag on a stick. uv.x runs along the cloth, negative on the pole. */
function banner() {
  const p: number[] = [], n: number[] = [], u: number[] = [], idx: number[] = [], W = 9, H = 3, put = (x: number, y: number, z: number, a: number, b: number) => { p.push(x, y, z); n.push(0, 0, 1); u.push(a, b); };
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) put((i / W) * 1.5, 1.65 + (j / H) * 0.95, 0, i / W, j / H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const a = j * (W + 1) + i; idx.push(a, a + 1, a + W + 1, a + 1, a + W + 2, a + W + 1); }
  const o = p.length / 3; for (const y of [0.5, 2.62]) for (let i = 0; i < 3; i++) put(Math.cos(i * 2.094) * 0.014, y, Math.sin(i * 2.094) * 0.014, -1, 0); for (let i = 0; i < 3; i++) { const a = o + i, b = o + ((i + 1) % 3); idx.push(a, a + 3, b, b, a + 3, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2)); g.setIndex(idx); return g;
}

type Seat = { p: THREE.Vector3; s: number; yaw: number; light: [number, number, number]; coat: THREE.Color; id: number };
const COATS = [["#10141f", 5], ["#17181a", 5], ["#1d1914", 3], ["#1b2016", 2], ["#23324a", 3], ["#4a4d50", 2], ["#3b1512", 2], ["#d8d4c8", 1.4], ["#c0220c", 2], ["#c79a18", 0.9], ["#2d6d9a", 1]] as const;

/** Rain jackets, caps, raised arms and flags. Lit by the strips under the roof, which is far cheaper than the full light model. */
export function buildCrowd(t: Track, detail: Detail) {
  const g = new THREE.Group(), [a, b] = ZONES.stand, r = rng(4), total = COATS.reduce((s, c) => s + c[1], 0), pick = () => { let x = r() * total; for (const [c, w] of COATS) if ((x -= w) < 0) return new THREE.Color(c); return new THREE.Color(COATS[0][0]); };
  // Direction and nearness of the light strip under the roof, seen from each row: up, towards the road, 1 / metres
  const lit = (row: number): [number, number, number] => { const [d, h] = seatAt(row), dy = 12.5 - h, dz = d - 14.6, l = Math.hypot(dy, dz); return [dy / l, dz / l, 1 / l]; };
  const seat = (s: number, row: number): Seat => { const [d, h] = seatAt(row), p = place(t, s, d, h - 0.02), f = sampleAt(t, s); return { p: new THREE.Vector3(p.x, p.y, p.z), s, yaw: Math.atan2(f.tx, f.tz) - Math.PI / 2, light: lit(row), coat: pick(), id: r() }; };
  const people: Seat[] = [], flags: Seat[] = []; for (let i = 0; i < 3700; i++) { const row = Math.floor(r() * ROWS), s = a + 3 + r() * (b - a - 6); if (Math.abs(((s - a) % 24) - 12) > 11.3) continue; people.push(seat(s, row)); }
  for (let i = 0; i < 34; i++) { const q = seat(a + 6 + r() * (b - a - 12), 1 + Math.floor(r() * (ROWS - 3))); q.coat = new THREE.Color(["#c81f08", "#e6e0d2", "#d9a514", "#1c5fa8", "#c81f08"][i % 5]); flags.push(q); }

  const batch = (geo: THREE.BufferGeometry, make: (seat: THREE.Node<"vec4">, coat: THREE.Node<"vec4">, light: N3) => THREE.Material, list: Seat[]) => {
    const A = new Float32Array(list.length * 4), B = new Float32Array(list.length * 4), C = new Float32Array(list.length * 3), box = new THREE.Box3(); list.forEach((q, i) => { A.set([q.p.x, q.p.y, q.p.z, q.yaw], i * 4); B.set([q.coat.r, q.coat.g, q.coat.b, q.id], i * 4); C.set(q.light, i * 3); box.expandByPoint(q.p); }); box.expandByScalar(3);
    const m = new THREE.Mesh(geo.clone(), make(instancedBufferAttribute<"vec4">(new THREE.InstancedBufferAttribute(A, 4), "vec4"), instancedBufferAttribute<"vec4">(new THREE.InstancedBufferAttribute(B, 4), "vec4"), instancedBufferAttribute<"vec3">(new THREE.InstancedBufferAttribute(C, 3), "vec3"))); m.count = list.length; m.geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); m.matrixAutoUpdate = false; g.add(m); return m;
  };
  const turn = (v: N3, yaw: N1) => vec3(v.x.mul(cos(yaw)).add(v.z.mul(sin(yaw))), v.y, v.z.mul(cos(yaw)).sub(v.x.mul(sin(yaw)))) as unknown as N3, roof = (N: N3, light: N3, wrap: number) => color("#ffdcb4").mul(max(N.y.mul(light.x).add(N.z.mul(light.y)).add(wrap), 0).div(1 + wrap).mul(light.z).mul(9)).add(vec3(1, 0.72, 0.52).mul(max(N.z, 0)).mul(0.26)).add(SKYFILL.mul(N.y.mul(0.35).add(0.65)).mul(2.2)) as unknown as N3;
  const person = (at: THREE.Node<"vec4">, coat: THREE.Node<"vec4">, light: N3) => {
    const m = new THREE.MeshBasicNodeMaterial(), P = positionGeometry, part = attribute<"float">("part", "float"), id = coat.w, r1 = fract(id.mul(7.31)), r2 = fract(id.mul(13.7)), r3 = fract(id.mul(29.3)), arms = step(1.5, part), T = U.time;
    const up = smoothstep(0, 0.16, U.cheer.mul(0.62).add(0.10).sub(r1)), beat = T.mul(r2.mul(3).add(5)).add(id.mul(60)), angle = float(-2.45).add(sin(beat).mul(0.32)).mul(up), pivot = vec3(sign(P.x).mul(PIVOT), SHOULDER, 0), q = P.sub(pivot), lifted = vec3(q.x.add(sign(P.x).mul(up).mul(q.y.negate()).mul(0.34)), q.y.mul(cos(angle)).sub(q.z.mul(sin(angle))), q.y.mul(sin(angle)).add(q.z.mul(cos(angle)))).add(pivot);
    const shape = mix(P, lifted, arms).mul(vec3(r3.mul(0.18).add(0.94), r2.mul(0.16).add(0.93), 1)), sway = sin(T.mul(r3.mul(0.9).add(0.5)).add(id.mul(40))).mul(0.035);
    m.positionNode = still(turn(shape as unknown as N3, at.w).add(at.xyz).add(turn(vec3(sway.mul(P.y), 0, 0) as unknown as N3, at.w)).add(vec3(0, up.mul(sin(beat).max(0).mul(0.09).add(0.24)), 0)) as unknown as N3);
    const face = smoothstep(-0.02, 0.05, P.z.sub(P.y.sub(0.765).mul(0.9))), skin = mix(vec3(0.085, 0.040, 0.022), vec3(0.42, 0.225, 0.135), r2), hair = mix(mix(vec3(0.010, 0.008, 0.007), vec3(0.055, 0.032, 0.018), r3), coat.rgb.mul(0.9).add(0.02), step(0.52, r1)), head = mix(hair, skin, face), hand = smoothstep(2.55, 2.8, part);
    const base = mix(mix(coat.rgb, head, step(0.5, part).mul(arms.oneMinus())), skin, hand), shade = mix(smoothstep(-0.05, 0.42, P.y).mul(0.72).add(0.28), float(1), step(0.5, part)), N = mix(normalGeometry, normalGeometry.mul(vec3(1, -1, -1)), arms.mul(up)) as unknown as N3;
    const tick = floor(T.mul(5).add(r1.mul(40))), flash = step(0.99915, hash(tick.mul(17).add(floor(id.mul(9999)).mul(7)))).mul(step(0.5, part)).mul(arms.oneMinus()).mul(70); m.colorNode = base.mul(roof(N, light, 0.4)).mul(shade).add(vec3(0.9, 0.95, 1).mul(flash)); return m;
  };
  const cloth = (at: THREE.Node<"vec4">, coat: THREE.Node<"vec4">, light: N3) => {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), P = positionGeometry, id = coat.w, k = max(uv().x, 0), T = U.time, wave = sin(k.mul(7.5).sub(T.mul(9)).add(id.mul(50))).mul(k.mul(0.17)), lean = sin(T.mul(2.4).add(id.mul(30))).mul(0.30), droop = k.mul(k).mul(-0.22), x = P.x.mul(0.94), y = P.y.add(droop).add(wave.mul(0.3));
    m.positionNode = still(turn(vec3(x.mul(cos(lean)).sub(y.mul(sin(lean))), y.mul(cos(lean)).add(x.mul(sin(lean))), wave.add(0.1)) as unknown as N3, at.w).add(at.xyz) as unknown as N3); const fold = cos(k.mul(7.5).sub(T.mul(9)).add(id.mul(50))).mul(k).mul(0.45), band = step(0.36, uv().y).mul(step(uv().y, 0.64)), tint = mix(coat.rgb, mix(vec3(0.75, 0.72, 0.66), vec3(0.03, 0.03, 0.035), step(0.5, fract(id.mul(5)))), band);
    m.colorNode = mix(vec3(0.05), tint, step(0, uv().x)).mul(roof(vec3(0, 0.55, 0.8) as unknown as N3, light, 0.3)).mul(fold.add(0.85)); return m;
  };
  // Folding seats in club colours, broken by the stairs
  const S = new Geo(t), sm = new THREE.MeshBasicNodeMaterial(), run = uv().y.sub(a), spot = fract(run.div(0.52)), gap = smoothstep(0.03, 0.08, spot).mul(smoothstep(0.97, 0.92, spot)).mul(step(abs(mod(run, 24).sub(12)), 11.2)), block = floor(run.div(24)); for (let row = 0; row < ROWS; row++) { const [d, h] = seatAt(row); S.sweep(() => [[d + 0.18, h + 0.10], [d + 0.25, h + 0.50]], a + 1, b - 1, 12, { color: lit(row) }); }
  sm.colorNode = mix(vec3(0.085, 0.082, 0.078), mix(vec3(0.013, 0.028, 0.070), vec3(0.105, 0.013, 0.008), step(mod(block, 3), 0.5)).mul(hash(floor(run.div(0.52)).add(5000)).mul(0.35).add(0.8)), gap).mul(roof(vec3(0, 0.2, 0.98) as unknown as N3, attribute<"vec3">("color", "vec3"), 0.4)); g.add(S.mesh(sm, { receive: false }));
  const near = figure(false), far = figure(true), parts = 6, size = (b - a) / parts;
  for (let i = 0; i < parts; i++) { const some = people.filter((q) => Math.floor((q.s - a) / size) === i); if (!some.length) continue; const x = batch(near, person, some); detail.add(x, batch(far, person, some), x.geometry.boundingSphere!, 70); }
  batch(banner(), cloth, flags); return g;
}
