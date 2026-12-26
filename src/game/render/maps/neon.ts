import * as THREE from "three/webgpu";
import { attribute, float, fract, mix, smoothstep, step, texture, uv, vec2, vec3 } from "three/tsl";
import { place, sampleAt, WALL } from "../../sim/track";
import { chunks, inZone, rng } from "../geo";
import type { Shape, Soil } from "../land";
import { ADS, cellUV } from "../signs";
import { Skyline } from "../skyline";
import { trackLit, U } from "../shading";
import type { Ctx, Recipe } from "../world";
type N1 = THREE.Node<"float">; type N3 = THREE.Node<"vec3">;

const GROUND = 0.9, shape: Shape = { wild: () => GROUND, level: GROUND, dip: 0, fine: 10 };
const soil: Soil = { rock: ["#1c1d22", "#3a3b42"], cover: ["#17181c", "#33343a"], alt: ["#17181c", "#33343a"], flat: [0.5, 0.8], patchy: 0 };
/** Street lamps take turns: warm, pink, blue, violet, by neighbourhood. */
const HUES = [[1, 0.56, 0.25], [1, 0.22, 0.55], [0.18, 0.72, 1], [0.62, 0.30, 1]] as const, tint = (i: number) => HUES[Math.floor(i / 4) % 4];
const FACADES = ["#6a5a6a", "#4a5a6e", "#7a5f52", "#5a4a5e", "#66707a", "#8a6a5a", "#4f5f5c"];

function build(c: Ctx) {
  const { t, land, scene, street, kits, maps, tubes, boards } = c, r = rng(97), z = t.zones;
  // Pavements, with a kerb and drains, on every street that is on the ground
  { const n = texture(maps.concrete, vec2(uv().x, uv().y).mul(0.34)), slab = step(0.03, fract(uv().x.div(0.6))).mul(step(0.03, fract(uv().y.div(0.9)))), m = trackLit({ color: mix(vec3(0.07, 0.07, 0.08), vec3(0.20, 0.195, 0.20), n.z).mul(slab.mul(0.35).add(0.65)) as unknown as N3, rough: mix(float(0.52), float(0.2), smoothstep(0.45, 0.6, texture(maps.noise, uv().mul(0.07)).x)) as unknown as N1 }), high = (s: number) => sampleAt(t, s).y - GROUND > 2.9; let a = -1; for (let s = 0; s <= t.length + 1; s += 3) { const on = s <= t.length && !high(s) && !inZone(t, s, "tunnel", 3); if (on && a < 0) a = s; if (!on && a >= 0) { for (const sg of [1, -1]) scene.add(...chunks(t, 240, (g, p, q) => g.sweep(() => (sg > 0 ? [[8.2, -0.1], [8.25, 0.16], [13.6, 0.18]] : [[-13.6, 0.18], [-8.25, 0.16], [-8.2, -0.1]]), p, q, 3), m, a, Math.min(s, t.length))); a = -1; } } }
  // Both sides of every street: shops below, homes or offices above, and signs on all of them
  let k = 0; const front = (side: 1 | -1) => c.row({
    from: 6, to: t.length - 6, d: 13.4, side, styles: ["flats", "flats", "plaster", "glass"], colors: FACADES, floors: [2, 7.5], w: [10, 19], deep: [11, 15], gap: [0, 1.6], shops: 0.86, balconies: 0.6, jitter: 0.8,
    each: (s, d, q, w) => {
      const cs = Math.cos(q.yaw), sn = Math.sin(q.yaw), at = (x: number, z: number) => [q.x + x * cs + z * sn, q.z - x * sn + z * cs], half = Math.abs(d) - 13.4, li = t.lampAt(s), kit = c.town.kitAt(q.x, q.z); k++; void half; const dep = 6.8;
      if (r() < 0.78) { const e = r() < 0.5 ? -1 : 1, h = 7 + r() * 5, size = 5.5 + r() * 3.5, [x, zz] = at(e * (w / 2 - 0.5), dep + 1.0); street.neon(x, q.y + h, zz, q.yaw + (Math.PI / 2) * e, k * 3 + Math.floor(r() * 8), false, size, li, kit); }
      if (r() < 0.42) { const [x, zz] = at((r() - 0.5) * w * 0.3, dep + 0.55); street.neon(x, q.y + 5.3 + r() * 1.2, zz, q.yaw, Math.floor(r() * 8), true, Math.min(w * 0.7, 8), li); }
      if (r() < 0.24) { const [x, zz] = at(0, dep + 0.35), bw = Math.min(w * 0.82, 13), h = 9 + r() * 6; boards.add(x, q.y + h, zz, bw, bw * 0.145 * 1.15, q.yaw, cellUV(ADS[Math.floor(r() * ADS.length)]), 2.3, li); kit.at(x, q.y + h - bw * 0.1, zz, q.yaw, 1, li).box(0, 0, -0.12, bw + 0.3, bw * 0.2, 0.16, "#0c0d12", { rough: 0.5 }); }
    },
  }); front(1); front(-1);
  // A second line of taller blocks, then the whole city out to the horizon
  c.row({ from: 0, to: t.length, d: 33, side: 1, styles: ["glass", "flats", "glass"], colors: FACADES, floors: [7, 18], w: [17, 27], deep: [15, 22], gap: [5, 16], jitter: 9 }); c.row({ from: 0, to: t.length, d: 33, side: -1, styles: ["glass", "flats", "glass"], colors: FACADES, floors: [7, 18], w: [17, 27], deep: [15, 22], gap: [5, 16], jitter: 9 });
  const sky = new Skyline(909, [[1, 0.18, 0.55], [0.1, 0.75, 1], [0.6, 0.25, 1], [1, 0.6, 0.2]]), [x0, x1, z0, z1] = land.box; for (let i = 0, n = 0; i < 4000 && n < 620; i++) { const x = x0 - 1300 + r() * (x1 - x0 + 2600), zz = z0 - 1300 + r() * (z1 - z0 + 2600), q = land.near(x, zz); if ((q && q.dist < 66) || c.built(x, zz, 13)) continue; const mid = Math.max(0, 1 - Math.hypot(x + 300, zz - 170) / 1500), h = 24 + 60 * r() + mid ** 1.2 * 210 * r() ** 2.2; sky.tower(x, zz, 17 + 17 * r(), 17 + 17 * r(), h, Math.round(r() * 4) * 1.571 + (r() - 0.5) * 0.1, 0); c.claim(x, zz, 11); n++; } scene.add(sky.build(maps, { lit: 0.44, glow: 1.15, tint: ["#ffc98a", "#ffe4c0", "#9fd0ff"] }));
  // The flyover: pillars below, light on its edge
  { const [a, b] = z.bridge!; for (let s = a + 14; s < b - 8; s += 26) { const p = sampleAt(t, s), y = p.y - GROUND; if (y < 3) continue; const kit = kits.near(s).side(s, 0.001, 0, 0, 1, GROUND); kit.box(0, 0, 0, 2.4, y - 2.4, 2.0, "#6a6a70").box(0, y - 2.5, 0, 3.4, 1.5, 15.5, "#6a6a70", {}, 1.05, true); } }
  metro(c, 236); metro(c, 1492, 13.2);
  // The night market: stalls, carts, lights overhead, and a crowd that would not miss it
  { const [a, b] = z.market!; let i = 0; for (let s = a + 6; s < b; s += 7.5, i++) { for (const side of [1, -1] as const) { const q = r(); if (inZone(t, s, "tunnel", 4) || Math.abs(sampleAt(t, s).k) > 1 / 45) continue; if (q < 0.42) street.chai(s, side * 11.2, Math.floor(r() * 16)); else if (q < 0.74) street.cart(s, side * 10.9); else street.fans(s, side, 6, 7); } if (i % 2 === 0) street.across(s, { h: 6.2 + r(), bulbs: true, flags: i % 4 === 0, flowers: i % 4 === 2, reach: 10.2 }); } for (let s = a; s < b; s += 21) street.fans(s, (Math.round(s) % 2 ? 1 : -1) as 1 | -1, 9, 12); }
  for (let s = 40; s < t.length - 40; s += 27 + r() * 24) { if (inZone(t, s, "market", 12) || inZone(t, s, "tunnel", 8) || sampleAt(t, s).y > 3.6) continue; const side = (r() < 0.5 ? 1 : -1) as 1 | -1, q = r(); if (inZone(t, s, "stand", 16) && side > 0) continue; if (q < 0.34) { street.park("rickshaw", s, side * 10.5, r() < 0.5 ? 0 : Math.PI, r() < 0.6 ? "#1d8a3a" : "#e8b21a"); if (r() < 0.6) street.park("rickshaw", s + 3.6, side * 10.5, 0, "#1d8a3a"); } else if (q < 0.55) { street.park("scooter", s, side * 10.1, 1.4, "#c8321a"); street.park("scooter", s + 1.3, side * 10.1, 1.5, "#1f6f93"); street.park("scooter", s + 2.6, side * 10.1, 1.35, "#d9d5ca"); } else if (q < 0.74) street.chai(s, side * 11.4, Math.floor(r() * 24)); else if (q < 0.94) street.fans(s, side, 8, 10); else street.park("cow", s, side * 11, 0.4); }
  for (let s = 30; s < 420; s += 44) street.across(s, { h: 8.2, flags: false }); street.fair(z.stand[1] + 6); void WALL; void tubes;
  // Street trees in the gaps, and people walking home
  for (let s = 12; s < t.length; s += 19) for (const side of [1, -1]) { if (r() < 0.55 || sampleAt(t, s).y > 3.2 || inZone(t, s, "tunnel", 8) || (inZone(t, s, "stand", 14) && side > 0)) continue; const p = place(t, s, side * 12.3); if (c.built(p.x, p.z, 0.4)) continue; c.grove.add(r() < 0.6 ? "tree" : "palm", p.x, GROUND, p.z, 5 + r() * 3, r() * 6.3, 0.8); kits.near(s).at(p.x, GROUND + 0.1, p.z).box(0, 0, 0, 1.3, 0.42, 1.3, "#5a5a60"); }
  for (let i = 0; i < 240; i++) { const s = r() * t.length, side = r() < 0.5 ? 1 : -1, d = side * (9.4 + r() * 3.4); if (inZone(t, s, "tunnel", 6) || sampleAt(t, s).y > 3.2 || (inZone(t, s, "stand", 8) && side > 0)) continue; const p = place(t, s, d); if (c.built(p.x, p.z, 0.4)) continue; street.person(s, d, r() < 0.3 ? "film" : "wait", { turn: (r() - 0.5) * 2.4, lift: 0.3 }); }
}
/** An elevated railway across the street, with a train that comes by every half minute. */
function metro(c: Ctx, s: number, up = 10.5) {
  const { t, scene, kits, land } = c, p = sampleAt(t, s), yaw = Math.atan2(p.tx, p.tz) + Math.PI / 2, dx = Math.sin(yaw), dz = Math.cos(yaw), top = Math.max(p.y, GROUND) + up, k = kits.near(s), L = 520; for (let q = -L; q < L; q += 26) { const x = p.x + dx * (q + 13), z = p.z + dz * (q + 13); k.at(x, top, z, yaw).box(0, -1.9, 0, 9.4, 1.5, 26.1, "#7a7a82", { rough: 0.7 }, 1, true).box(-4.6, -0.4, 0, 0.3, 1.5, 26.1, "#8a8a92").box(4.6, -0.4, 0, 0.3, 1.5, 26.1, "#8a8a92"); for (const e of [-1, 1]) k.box(e * 4.78, 0.2, 0, 0.05, 0.16, 26.1, "#a05aff", { glow: 4 }); const a = place(t, s, 0), w = Math.hypot(p.x + dx * q - a.x, p.z + dz * q - a.z), n = land.near(p.x + dx * q, p.z + dz * q); if (w > 11.5 && (!n || n.dist > 11)) k.at(p.x + dx * q, GROUND, p.z + dz * q, yaw).box(0, 0, 0, 2.1, top - GROUND - 3, 2.1, "#6f6f77").box(0, top - GROUND - 3.4, 0, 6.4, 1.6, 2.3, "#6f6f77", {}, 1.2, true); }
  const g = new THREE.Group(), n = new THREE.MeshBasicNodeMaterial(), u = uv(), win = smoothstep(0.42, 0.46, u.y).mul(smoothstep(0.80, 0.76, u.y)).mul(step(0.12, fract(u.x.mul(9)))), body = attribute<"vec3">("normal", "vec3").y.abs().oneMinus(); n.colorNode = mix(mix(vec3(0.09, 0.09, 0.11), vec3(0.20, 0.06, 0.42), step(u.y, 0.30)), vec3(1.0, 0.86, 0.62).mul(3.6), win.mul(body)) as unknown as N3; for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(2.9, 3.5, 20.6), n); m.position.set(2.1, 1.5, i * 21.4); g.add(m); } g.rotation.y = yaw; scene.add(g); const run = c.street.moving; run.push((time) => { const q = ((time * 21 + s * 3) % 1500) - 750; g.position.set(p.x + dx * q, top, p.z + dz * q); g.visible = q > -700 && q < 560; }); void U;
}
export const neon: Recipe = { shape, soil, tint, build, town: { lights: 0.62 }, leaves: { tree: ["#1c2a24", "#4a6a4a"] } };
