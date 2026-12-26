import * as THREE from "three/webgpu";
import { abs, attribute, color, float, fract, mix, normalWorld, positionWorld, smoothstep, step, texture, uv, vec2, vec3, mx_noise_float } from "three/tsl";
import { ROAD, WALL, ZONES, type Track } from "../sim/track";
import { chunks, Geo, inZone } from "./geo";
import { groundMap, trackLit, U, type Maps } from "./shading";
type N1 = THREE.Node<"float">;

export function buildRoad(t: Track, maps: Maps) {
  const group = new THREE.Group();
  // ---- tarmac: uv.x runs 0..15.6 across, uv.y is distance along
  const d = uv().x.sub(7.8), s = uv().y, p = vec2(d, s);
  const fine = groundMap(maps.tarmac, p.mul(0.62), 0.5), wide = texture(maps.tarmac, p.mul(vec2(0.171, 0.163)).add(0.37)), n1 = texture(maps.noise, p.div(vec2(23, 31))), n2 = texture(maps.noise, p.div(vec2(7.3, 11)).add(0.21));
  const rut = smoothstep(0.75, 0.1, abs(abs(d.add(0.5)).sub(2.1))).mul(0.10), gutter = smoothstep(5.6, 7.4, abs(d)).mul(0.30), line = smoothstep(1.6, 0.0, abs(d.add(n1.y.sub(0.5).mul(5)))).mul(0.12);
  const w0 = n1.x.mul(0.62).add(n2.y.mul(0.30)).add(rut).add(gutter).sub(fine.height.mul(0.16)).sub(line), dry = float(1).sub(smoothstep(0.5, 1.0, attribute<"vec2">("track", "vec2").y)).mul(0.42);
  const pool = smoothstep(0.52, 0.66, w0.sub(dry)).mul(U.wet) as unknown as N1, film = smoothstep(0.26, 0.56, w0.sub(dry)).mul(U.wet) as unknown as N1;
  let alb = mix(vec3(0.021, 0.022, 0.024), vec3(0.094, 0.094, 0.095), fine.tone.mul(0.72).add(wide.z.mul(0.28)).pow(1.35)); alb = alb.mul(mix(float(0.72), float(1.12), n2.x)).mul(mix(float(1), float(0.62), smoothstep(1.7, 0.3, abs(abs(d).sub(1.4))).mul(0.45)));
  const joint = smoothstep(0.035, 0.012, abs(d.add(0.02).add(n1.y.sub(0.5).mul(0.06)))); alb = alb.mul(joint.mul(0.6).oneMinus());
  const worn = smoothstep(0.30, 0.62, fine.height.mul(0.5).add(n2.y.mul(0.65))), edge = smoothstep(0.085, 0.070, abs(abs(d).sub(ROAD - 0.32))), dash = smoothstep(0.065, 0.052, abs(d)).mul(step(fract(s.div(12)), 0.34));
  const paint = edge.max(dash).mul(worn.mul(0.45).add(0.5)); alb = mix(alb, vec3(0.44, 0.43, 0.40), paint); alb = alb.mul(mix(float(1), float(0.46), film.mul(paint.mul(0.6).oneMinus())));
  const rough = mix(mix(float(0.66), float(0.27), film), float(0.035), pool).add(n2.w.sub(0.75).mul(0.05)).clamp(0.03, 1) as unknown as N1;
  const rip = groundMap(maps.water, p.mul(0.35).add(vec2(U.time.mul(0.05), U.time.mul(0.03))), 0.05);
  const N = mix(fine.normal, rip.normal, pool.mul(0.5).add(film.mul(0.62)).min(0.965)).normalize();
  const mat = trackLit({ color: alb, rough, normal: N as unknown as THREE.Node<"vec3"> });
  const prof = () => [-7.8, -5.7, -2.8, 0, 2.8, 5.7, 7.8].map((x) => [x, 0] as [number, number]);
  group.add(...chunks(t, 270, (g, a, b) => g.sweep(prof, a, b, 2), mat));

  // ---- start line, grid boxes
  const white = trackLit({ color: vec3(0.47, 0.46, 0.43).mul(worn.mul(0.3).add(0.7)), rough: mix(float(0.42), float(0.08), pool) as unknown as N1 }, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), g = new Geo(t), flat = (s0: number, s1: number, d0: number, d1: number) => g.sweep(() => [[d0, 0.006], [d1, 0.006]], s0, s1, 1);
  for (let i = 0; i < 24; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) flat(1 + j * 0.5, 1.5 + j * 0.5, -6 + i * 0.5, -5.5 + i * 0.5);
  for (let i = 0; i < 8; i++) { const [gs, gd] = gridSlot(i); flat(gs + 1.25, gs + 1.35, gd - 0.75, gd + 0.75); flat(gs - 0.4, gs + 1.35, gd - 0.75, gd - 0.65); flat(gs - 0.4, gs + 1.35, gd + 0.65, gd + 0.75); }
  group.add(g.mesh(white));

  // ---- kerbs on the inside of every real corner and the outside of its exit
  const kerbMat = trackLit({ color: mix(color("#8f1409"), color("#b9b4a6"), step(0.5, fract(uv().y.div(3)))).mul(mix(float(0.55), float(1), texture(maps.noise, vec2(uv().x, uv().y.mul(0.2))).x)) as unknown as THREE.Node<"vec3">, rough: float(0.2) as unknown as N1 }), k = new Geo(t);
  for (const sg of [1, -1]) { let run = -1; for (let i = 0; i <= t.n; i++) { const c = t.samples[i % t.n].k, on = i < t.n && (c * sg > 1 / 165 || t.samples[(i - 26 + t.n) % t.n].k * -sg > 1 / 110) && !inZone(t, i * t.step, "tunnel", 12); if (on && run < 0) run = i; if (!on && run >= 0) { if (i - run > 14) k.sweep(() => (sg > 0 ? [[5.95, 0.005], [6.2, 0.05], [6.75, 0.075], [6.95, 0.0]] : [[-6.95, 0.0], [-6.75, 0.075], [-6.2, 0.05], [-5.95, 0.005]]), run * t.step, i * t.step, 1.5); run = -1; } } }
  group.add(k.mesh(kerbMat));

  // ---- barriers: steel rail in the hills, concrete by the stands and on the bridge
  const steel = trackLit({ color: mix(vec3(0.42, 0.44, 0.46), vec3(0.20, 0.17, 0.14), smoothstep(0.55, 0.9, texture(maps.noise, vec2(uv().x.mul(0.6), uv().y.mul(0.07))).y)), rough: mix(float(0.36), float(0.6), texture(maps.noise, uv().mul(0.13)).x) as unknown as N1, metal: float(0.85) as unknown as N1 }, { side: THREE.DoubleSide });
  const beam = (o: number, sg: number): [number, number][] => ([[0, 0], [0.035, 0.035], [0.035, 0.095], [-0.03, 0.15], [0.035, 0.205], [0.035, 0.265], [0, 0.30]] as const).map(([x, y]) => [sg * (WALL + 0.32 - x), o + y]);
  const solid = (s: number) => inZone(t, s, "stand", 40) || inZone(t, s, "bridge", 14), hidden = (s: number) => inZone(t, s, "tunnel", 6);
  const runs = (ok: (s: number) => boolean, stepM: number) => { const out: [number, number][] = []; let a = -1; for (let q = 0; q <= t.length + 0.1; q += stepM) { const on = q <= t.length && ok(q); if (on && a < 0) a = q; if ((!on || q + stepM > t.length) && a >= 0) { out.push([a, Math.min(q + (on ? stepM : 0), t.length)]); a = -1; } } return out; };
  for (const [a, b] of runs((q) => !solid(q) && !hidden(q), 4)) group.add(...chunks(t, 320, (q, x, y) => { for (const sg of [1, -1]) for (const o of [0.30, 0.72]) q.sweep(() => (sg > 0 ? beam(o, sg) : beam(o, sg).reverse()), x, y, 4); }, steel, a, b));
  const posts = new Geo(t); for (let q = 2; q < t.length; q += 4) if (!solid(q) && !hidden(q)) for (const sg of [1, -1]) posts.box(q, sg * (WALL + 0.42), 0.52, 0.1, 1.05, 0.12); group.add(posts.mesh(steel));
  const cm = groundMap(maps.concrete, uv().mul(vec2(0.5, 0.25)), 0.6, normalWorld), conc = trackLit({ color: mix(vec3(0.16, 0.155, 0.15), vec3(0.36, 0.35, 0.33), cm.tone).mul(mix(float(0.55), float(1), smoothstep(0, 0.5, uv().x))), rough: mix(float(0.55), float(0.3), texture(maps.noise, uv().mul(0.09)).x) as unknown as N1 });
  for (const [a, b] of runs((q) => solid(q) && !hidden(q), 4)) group.add(...chunks(t, 320, (q, x, y) => { q.sweep(() => [[WALL - 0.02, 0], [WALL + 0.12, 0.25], [WALL + 0.24, 1.02], [WALL + 0.5, 1.02], [WALL + 0.62, 0]], x, y, 4, { hard: true }); q.sweep(() => [[-WALL - 0.62, 0], [-WALL - 0.5, 1.02], [-WALL - 0.24, 1.02], [-WALL - 0.12, 0.25], [-WALL + 0.02, 0]], x, y, 4, { hard: true }); }, conc, a, b));
  void mx_noise_float; void positionWorld; void ZONES; return { group, concrete: conc, steel };
}
/** Grid position for each starting slot: two staggered columns behind the line. */
export const gridSlot = (i: number): [number, number] => [-6 - i * 7.5, i % 2 ? 2.4 : -2.4];
