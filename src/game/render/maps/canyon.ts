import * as THREE from "three/webgpu";
import { place, sampleAt, wrap, type Track } from "../../sim/track";
import { inZone, rng } from "../geo";
import { fbm, groundMaterial, lerp, ridge, sm, type Near, type Shape, type Soil } from "../land";
import { STILL } from "../lights";
import { water } from "../water";
import type { Ctx, Recipe } from "../world";
import { boulders } from "./snow";

/** Rock that stands in steps: a slope, a ledge, a slope. */
const steps = (x: number, n: number) => { const u = x * n, i = Math.floor(u), f = u - i; return (i + sm(0.12, 0.74, f)) / n; };
/** How tall the cliff is beside each stretch, and how far back it starts. Some stretches open onto the plain. */
const cliff = (t: Track, s: number, left: boolean) => { const u = s / t.length, n = (k: number, o: number) => { const a = u * k, b = a - k, w = sm(0.86, 1, u); return lerp(fbm(a + o, o * 3.1, 3), fbm(b + o, o * 3.1, 3), w); }, open = n(13, left ? 11 : 47), tight = s > 560 && s < 690 ? sm(560, 600, s) * sm(690, 650, s) : 0, start = s < 260 || s > t.length - 220 ? (left ? 0.16 : 0.42) : 1, H = lerp(sm(0.36, 0.60, open) * (18 + 46 * n(9, left ? 3 : 29)), 34, tight) * start; return { H, from: lerp(15 + 22 * n(21, left ? 5 : 17), 12, tight) }; };
const shape: Shape = {
  wild(x, z, q, L) {
    const mesa = (o: number) => steps(sm(0.40, 0.72, ridge(x / 520 + 1.7, z / 520 + 0.4, 4)), 3) * o; if (!q) return 24 + mesa(150) + (fbm(x / 160, z / 160) - 0.5) * 14; const { H, from } = cliff(L.t, q.s, q.d > 0), a = q.dist, w = (fbm(x / 23, z / 23, 4) - 0.5) * 11, up = steps(sm(from, from + 20 + H * 0.24, a + w), 3), far = sm(80, 150, a);
    return lerp(L.lie(x, z) - 0.4 + H * up + (fbm(x / 34, z / 34) - 0.45) * lerp(1.6, 7, sm(20, 90, a)), 30 + mesa(110) * sm(120, 420, a) + H * 0.55, far * 0.9);
  },
  reach: () => 17, fine: 3.2, cover: 26, dip: 42, soil: (x, z, _y, q) => 0.35 + 0.65 * sm(0.35, 0.6, fbm(x / 40, z / 40, 3)) * (q ? 1 : 0.6),
};
const soil: Soil = { rock: ["#6a3220", "#a8583a"], cover: ["#6a4a30", "#a47a4e"], alt: ["#7c4a2e", "#bd8155"], flat: [0.62, 0.9], patchy: 0.10, altRough: 0.95, ripple: 0.20, layers: ["#8a3d22", "#a9532e", "#c0784a", "#93432a", "#b5653a", "#7a3220", "#cf9560", "#9d4a2a"] };

/** A bridge of stone that the wind left standing over the road. */
function arch(c: Ctx, s: number) {
  const { t, land, maps } = c, f = sampleAt(t, s), yaw = Math.atan2(f.tx, f.tz), l = Math.hypot(f.tx, f.tz), side = [f.tz / l, -f.tx / l], R = 17.5, rise = 15.5, U = 56, V = 22, P: number[] = [], I: number[] = [], T: number[] = [], S: number[] = [];
  for (let i = 0; i <= U; i++) { const a = -0.16 + (i / U) * (Math.PI + 0.32), cx = Math.cos(a) * R, cy = Math.sin(a) * rise, foot = 1 + 1.15 * Math.abs(Math.cos(a)) ** 5, r0 = (3.0 + 0.9 * Math.sin(a * 3 + 1)) * foot; for (let j = 0; j <= V; j++) { const b = (j / V) * Math.PI * 2, nx = Math.cos(a) * Math.cos(b), ny = Math.sin(a) * Math.cos(b), nz = Math.sin(b), n = fbm(cx * 0.21 + nx * 1.6 + 30, cy * 0.24 + nz * 1.6 + 9, 4), k = r0 * (0.72 + 0.62 * n) * (1 + 0.10 * Math.sin((cy + ny * r0) * 2.2)), lx = cx + nx * k, ly = cy + ny * k * 0.92, lz = nz * k * 1.12, p = [f.x + side[0] * lx + (f.tx / l) * lz, 0, f.z + side[1] * lx + (f.tz / l) * lz]; P.push(p[0], f.y - 1.2 + ly, p[2]); T.push(0, 1); S.push(0); } }
  for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) { const a = i * (V + 1) + j, b = a + V + 1; I.push(a, a + 1, b, a + 1, b + 1, b); } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("track", new THREE.Float32BufferAttribute(T, 2)); g.setAttribute("soil", new THREE.Float32BufferAttribute(S, 1)); g.setIndex(I); g.computeVertexNormals(); const m = groundMaterial(maps, soil, true); m.side = THREE.DoubleSide; const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; x.layers.enable(STILL); x.matrixAutoUpdate = false; c.scene.add(x); void land; void yaw;
}
/** Towers of layered rock. Wind has worn each into its own shape, and some still carry a slab of harder stone on top. */
function towers(c: Ctx) {
  const { t, land } = c, r = rng(83), P: number[] = [], I: number[] = [], T: number[] = [], S: number[] = [], V = 15;
  const ring = (x: number, z: number, id: number, rows: [y: number, k: number][], rough: number) => { const o = P.length / 3; rows.forEach(([y, k], i) => { for (let j = 0; j <= V; j++) { const a = ((j % V) / V) * Math.PI * 2, w = k * (1 - rough / 2 + rough * fbm(Math.cos(a) * 1.15 + id * 7.7, Math.sin(a) * 1.15 + y * 0.15 + id, 4) * 1.15); P.push(x + Math.cos(a) * w, y, z + Math.sin(a) * w); T.push(0, 1); S.push(0); if (i && j) { const q = o + i * (V + 1) + j; I.push(q - V - 2, q - 1, q - V - 1, q - V - 1, q - 1, q); } } }); };
  for (let i = 0; i < 170; i++) {
    const s = r() * t.length, side = r() < 0.5 ? 1 : -1, d0 = 17 + r() ** 1.5 * 44, many = r() < 0.45 ? 1 : 2 + Math.floor(r() * 2); if (inZone(t, s, "tunnel", 24) || inZone(t, s, "bridge", 16) || inZone(t, s, "stand", 34)) continue;
    for (let m = 0; m < many; m++) { const p = place(t, s + (r() - 0.5) * 12, side * (d0 + (r() - 0.5) * 9)), q = land.near(p.x, p.z), H = 3.5 + r() ** 1.7 * 14, R = 1.0 + H * 0.115 + r() * 0.7; if (!q || q.dist < 12.5 + R || c.built(p.x, p.z, R)) continue; const y = land.y(p.x, p.z); if (Math.abs(land.y(p.x + 2.4, p.z) - y) > 2.2 || Math.abs(land.y(p.x, p.z + 2.4) - y) > 2.2) continue; c.claim(p.x, p.z, R + 0.6); const id = P.length * 0.013 + i, n = Math.max(7, Math.round(H / 0.62)), rows: [number, number][] = [[y - 7, R * 2.1], [y - 2.4, R * 2.0]];
      for (let j = 0; j <= n; j++) { const f = j / n; rows.push([y - 1.2 + (H + 1.2) * f, R * (1 + 0.85 * Math.exp(-f * 6.5) - 0.34 * sm(0.05, 0.8, f)) * (0.86 + 0.28 * fbm(id * 3.1, f * H * 0.62, 3))]); } const w = rows[rows.length - 1][1], top = y + H; rows.push([top + 0.25, w * 0.82], [top + 0.34, 0.02]); ring(p.x, p.z, id, rows, 0.52);
      if (H > 6 && r() < 0.5) { const h = 0.7 + r() * 0.9, k = w * (1.25 + r() * 0.3); ring(p.x + (r() - 0.5) * 0.4, p.z + (r() - 0.5) * 0.4, id + 5, [[top + 0.05, 0.05], [top + 0.1, k * 0.86], [top + 0.3, k], [top + h, k * 0.96], [top + h + 0.22, k * 0.7], [top + h + 0.3, 0.02]], 0.42); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("track", new THREE.Float32BufferAttribute(T, 2)); g.setAttribute("soil", new THREE.Float32BufferAttribute(S, 1)); g.setIndex(I); g.computeVertexNormals(); const m = groundMaterial(c.maps, soil, true); m.side = THREE.DoubleSide; const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; x.layers.enable(STILL); x.matrixAutoUpdate = false; c.scene.add(x);
}
function build(c: Ctx) {
  const { t, land, grove, scene, street, kits } = c, r = rng(83); arch(c, 620); arch(c, 1905);
  { const [a, b] = t.zones.bridge!, p = sampleAt(t, (a + b) / 2), m = new THREE.Mesh(new THREE.PlaneGeometry(420, 420).rotateX(-Math.PI / 2), water(c.maps, { deep: "#3f5a4e", clear: 0.1, rough: 0.1, wave: 0.5 })); m.position.set(p.x, p.y - 40, p.z); m.renderOrder = 2; scene.add(m); }
  towers(c);
  // The truck stop
  const s0 = t.zones.stand[1] + 6; street.fair(s0); for (let i = 0; i < 3; i++) street.park("truck", s0 + 66 + i * 11, 14.5, 0.12 + (r() - 0.5) * 0.1, ["#e0661a", "#1f6f93", "#c8321a"][i]); street.chai(s0 + 104, 13.4, 22); c.house(s0 + 122, 19, { w: 15, d: 9, floors: 1, style: "plaster", color: "#d8a15a", roof: "flat", shops: true, clutter: 1 }); street.fans(s0 + 104, 1, 8, 20); street.park("cow", s0 + 136, 13, 0.6); street.park("rickshaw", 1330, -12.5, 0.2, "#e8b21a"); street.chai(1346, -12.6, 6); street.fans(1350, -1, 10, 20); street.park("truck", 2706, 13.4, 3.1, "#2f7a4a"); street.poles(320, 1400, 12.8, 52); street.poles(1600, 2220, -12.8, 52); street.poles(2420, 3240, 12.8, 52); street.kite(9, 90, 260, 260, 70, 150);
  // Wind turbines on the plain, always turning
  { const blade = new THREE.BufferGeometry(), B: number[] = []; for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), P = (u: number, w: number, z: number) => [ca * w - sa * u, sa * w + ca * u, z]; for (const [u0, u1, w0, w1] of [[1, 9, 0.9, 1.5], [9, 34, 1.5, 0.3]]) for (const z of [0.12, -0.12]) { const A = P(u0, -w0 * 0.3, z), D = P(u0, w0 * 0.7, z), E = P(u1, w1 * 0.7, z), F = P(u1, -w1 * 0.3, z); B.push(...A, ...D, ...E, ...A, ...E, ...F); } } blade.setAttribute("position", new THREE.Float32BufferAttribute(B, 3)); blade.computeVertexNormals(); const m = new THREE.MeshStandardNodeMaterial({ color: "#d8d8d4", roughness: 0.5, side: THREE.DoubleSide }), rotors: { x: THREE.Mesh; w: number }[] = []; for (let i = 0; i < 9; i++) { const a = 0.4 + i * 0.62, R = 760 + r() * 520, x = -330 * -1 + Math.cos(a) * R, z = 260 + Math.sin(a) * R, y = land.y(x, z), k = kits.near(0).at(x, y - 2, z); k.cyl(0, 0, 0, 2.1, 1.2, 74, "#d8d8d4", 10).box(0, 73, 0, 3, 3, 7, "#d8d8d4"); const q = new THREE.Mesh(blade, m); q.position.set(x, y + 72.6, z + 4); q.scale.setScalar(1); scene.add(q); rotors.push({ x: q, w: 0.7 + r() * 0.4 }); } street.moving.push((time) => { for (const q of rotors) q.x.rotation.z = time * q.w; }); }
  // Dry country plants
  const [x0, x1, z0, z1] = land.box; for (let i = 0, n = 0; i < 9000 && n < 620; i++) { const x = x0 - 120 + r() * (x1 - x0 + 240), z = z0 - 120 + r() * (z1 - z0 + 240), q: Near | null = land.near(x, z); if (!q || q.dist < 12.5 || q.dist > 130 || inZone(t, q.s, "stand", 30) || inZone(t, q.s, "bridge", 10) || c.portal(q.s, q.dist) || c.built(x, z, 2)) continue; const y = land.y(x, z); if (Math.abs(land.y(x + 2, z) - y) > 1.3 || Math.abs(land.y(x, z + 2) - y) > 1.3) continue; if (r() < 0.55) grove.add("acacia", x, y - 0.15, z, 3.6 + r() * 3.4, r() * 6.3, 1.25); else grove.add("spurge", x, y - 0.1, z, 1.8 + r() * 2.2, r() * 6.3, 1.1); n++; }
  c.verge("grass", 3400, 8.8, 19, 0.25, 0.62, 3); c.verge("shrub", 1000, 10, 46, 0.5, 1.4, 4); c.verge("spurge", 230, 10.5, 34, 1.1, 2.6, 8); boulders(c, 900, 9.6, 60, 0.25, 2.6, "#8a4a30"); void wrap;
}
export const canyon: Recipe = { shape, soil, build, leaves: { grass: ["#6a5226", "#cdb06a"], shrub: ["#4a4a24", "#a39a56"], acacia: ["#4a4c22", "#a3a450"] }, town: { lights: 0.2 }, far: 1900 };
