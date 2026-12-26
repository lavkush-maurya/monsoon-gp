import * as THREE from "three/webgpu";
import { attribute, cameraPosition, color, float, floor, fract, hash, instanceIndex, instancedBufferAttribute, mix, normalWorld, positionGeometry, positionWorld, smoothstep, step, texture, uniform, uv, vec2, vec3 } from "three/tsl";
import { PALETTE } from "../config";
import { buildCrowd, ROWS } from "./crowd";
import { place, sampleAt, WALL, type Track } from "../sim/track";
import { Geo, inZone, rng } from "./geo";
import { STILL } from "./lights";
import { tone } from "./road";
import { groundMap, LAMP, trackLit, U, type Maps } from "./shading";
import { ADS, cellUV } from "./signs";
import type { Style } from "./style";
import type { Ctx } from "./world";
type N1 = THREE.Node<"float">; type N3 = THREE.Node<"vec3">;
const f1 = (x: unknown) => x as unknown as N1, f3 = (x: unknown) => x as unknown as N3;

export const lights = uniform(0); // start lights: 0 to 5 lit, 6 = all out

type Item = { m: THREE.Matrix4; li: number; sky: number };
/** One shape many times over, in one draw. */
export function scatter(geo: THREE.BufferGeometry, mat: THREE.Material, items: Item[], cast = false) {
  const g = geo.clone(), a = new Float32Array(items.length * 2), x = new THREE.InstancedMesh(g, mat, items.length); items.forEach((q, i) => { x.setMatrixAt(i, q.m); a.set([q.li, q.sky], i * 2); }); g.setAttribute("track", new THREE.InstancedBufferAttribute(a, 2)); x.computeBoundingSphere(); x.castShadow = cast; x.receiveShadow = cast; if (cast) x.layers.enable(STILL); x.matrixAutoUpdate = false; return x;
}
type Tint = (i: number) => readonly [number, number, number];
export function buildLamps(t: Track, tint: Tint = () => LAMP) {
  const g = new THREE.Group(), lit = t.map.lamps.lit, out = lit ? t.lamps.filter((l) => !l.tunnel) : [], inn = t.lamps.filter((l) => l.tunnel), hue = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, out.length) * 3), 3), hues = instancedBufferAttribute<"vec3">(hue, "vec3"); out.forEach((l, i) => { const c = tint(t.lamps.indexOf(l)); hue.setXYZ(i, c[0], c[1], c[2]); }); const at = (s: number, d: number, h: number) => { const q = place(t, s, d, h), f = sampleAt(t, s); return new THREE.Matrix4().compose(new THREE.Vector3(q.x, q.y, q.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(f.tx, f.tz)), new THREE.Vector3(1, 1, 1)); };
  const metal = trackLit({ color: f3(vec3(0.10, 0.11, 0.12)), rough: f1(float(0.45)), metal: f1(float(0.7)) });
  const pts: THREE.Vector3[] = [new THREE.Vector3(-3.7, -0.4, 0), new THREE.Vector3(-3.68, 5, 0), new THREE.Vector3(-3.4, 7.3, 0), new THREE.Vector3(-2.4, 7.86, 0), new THREE.Vector3(-0.3, 7.78, 0)], arm = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 22, 0.085, 7);
  const tubeM = new THREE.MeshBasicNodeMaterial(); tubeM.colorNode = color(PALETTE.tunnel).mul(20); if (inn.length) { const tube = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.07, 2.4), tubeM, inn.length); inn.forEach((l, i) => tube.setMatrixAt(i, at(l.s, 0, 6.42))); tube.computeBoundingSphere(); g.add(tube); } if (!out.length) return g;
  g.add(scatter(arm, metal, out.map((l) => ({ m: at(l.s, -5, 0), li: t.lampAt(l.s), sky: 1 }))));
  const headM = new THREE.MeshBasicNodeMaterial(); headM.colorNode = hues.mul(vec3(1, 0.8, 0.62)).add(0.12).mul(mix(float(0.05), float(22), smoothstep(-0.2, -0.9, normalWorld.y))); const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.95, 0.10, 0.34), headM, out.length); out.forEach((l, i) => head.setMatrixAt(i, at(l.s, -5.0, 7.72))); head.computeBoundingSphere(); g.add(head);
  // Damp air glows round each head: a soft disc that always faces you, and a faint cone beneath it
  const glow = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), pos = new Float32Array(out.length * 3); out.forEach((l, i) => pos.set([l.x, l.y - 0.05, l.z], i * 3)); const ia = new THREE.InstancedBufferAttribute(pos, 3); glow.positionNode = instancedBufferAttribute(ia); const r = uv().sub(0.5).length().mul(2), far = positionWorld.sub(cameraPosition).length(); glow.scaleNode = vec2(5.4); glow.colorNode = hues.mul(vec3(1, 0.9, 0.62)).mul(smoothstep(1, 0, r).pow(3).mul(0.55).add(smoothstep(0.22, 0, r).pow(2).mul(0.9))); glow.opacityNode = smoothstep(2, 16, far).mul(smoothstep(900, 260, far).mul(0.75).add(0.25)); const s = new THREE.Sprite(glow); s.count = out.length; s.frustumCulled = false; g.add(s);
  const cone = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }), h = positionGeometry.y.add(0.5), nv = normalWorld.dot(positionWorld.sub(cameraPosition).normalize()).abs(); cone.colorNode = hues.mul(vec3(1, 0.9, 0.62)).mul(h.pow(2.2).mul(U.rain.add(U.mist).min(1).mul(0.06).add(0.055))).mul(nv.pow(1.5)); const cg = new THREE.CylinderGeometry(0.07, 1, 1, 28, 1, true), cm = new THREE.InstancedMesh(cg, cone, out.length); out.forEach((l, i) => cm.setMatrixAt(i, new THREE.Matrix4().makeTranslation(l.x, l.y - 3.75, l.z).scale(new THREE.Vector3(6.4, 7.5, 6.4)))); cm.computeBoundingSphere(); g.add(cm);
  return g;
}

export function buildTunnel(t: Track, maps: Maps, style: Style) {
  const g = new THREE.Group(); if (!t.zones.tunnel) return g; const [a, b] = t.zones.tunnel, wall = (s: number): [number, number][] => { void s; return [[8.35, 0], [8.35, 0.9], [8.35, 2.9], [8.1, 4.2], [7.2, 5.4], [5.6, 6.2], [3.0, 6.65], [0, 6.78], [-3.0, 6.65], [-5.6, 6.2], [-7.2, 5.4], [-8.1, 4.2], [-8.35, 2.9], [-8.35, 0.9], [-8.35, 0]]; };
  const y = f1(uv().x), run = 26.31, h = y.min(f1(float(run)).sub(y)), cm = groundMap(maps.concrete, vec2(uv().y.mul(0.22), uv().x.mul(0.22)), 0.7, f3(normalWorld)), grime = texture(maps.noise, vec2(uv().y.mul(0.021), uv().x.mul(0.05)));
  const tile = step(h, 2.9).mul(step(0.12, h)), gx = fract(uv().y.div(0.6)), gy = fract(h.div(0.36)), grout = smoothstep(0.02, 0.05, gx).mul(smoothstep(0.98, 0.95, gx)).mul(smoothstep(0.03, 0.08, gy)).mul(smoothstep(0.97, 0.92, gy)), band = step(1.9, h).mul(step(h, 2.26));
  const tint = hash(floor(uv().y.div(0.6)).add(floor(h.div(0.36)).mul(71))), tileC = mix(vec3(0.42, 0.40, 0.36), tone(style.band), band).mul(mix(float(0.78), float(1.05), tint)).mul(mix(float(0.25), float(1), grout)).mul(mix(float(0.42), float(1), smoothstep(0.1, 0.65, grime.x.add(h.mul(0.09)))));
  const rock = style.tunnel === "rock", hewn = texture(maps.ground, vec2(uv().y.mul(0.11), uv().x.mul(0.11))), stone = mix(tone(style.sandTint).mul(0.30), tone(style.sandTint).mul(0.95), hewn.z).mul(mix(float(0.55), float(1), grime.y));
  const col = rock ? stone : mix(mix(vec3(0.075, 0.072, 0.07), vec3(0.19, 0.18, 0.17), cm.tone).mul(mix(float(0.5), float(1), grime.y)), tileC, tile), m = trackLit({ color: f3(col), rough: f1(rock ? float(0.8) : mix(float(0.62), mix(float(0.65), float(0.16), grout), tile)), normal: f3(rock ? normalWorld.add(vec3(hewn.x.sub(0.5), hewn.y.sub(0.5), hewn.y.sub(0.5)).mul(1.5)).normalize() : mix(cm.normal, normalWorld, tile.mul(0.92)).normalize()), emissive: f3(color("#ff8a3a").mul(smoothstep(0.045, 0.02, h.sub(3.45).abs())).mul(5.5)) }, { side: THREE.DoubleSide }, { soak: 0 });
  const G = new Geo(t), rough = (s: number): [number, number][] => wall(s).map(([d, h], i, q) => { if (!rock || i < 1 || i > q.length - 2) return [d, h]; const k = 1 + 0.10 * Math.sin(s * 0.7 + i * 2.1) * Math.sin(s * 0.23 + i); return [d * Math.max(1, k), h * Math.max(0.985, k)]; }); G.sweep(rough, a - 1, b + 1, rock ? 2 : 3); g.add(G.mesh(m));
  const kerb = new Geo(t), kc = trackLit({ color: f3(vec3(0.20, 0.195, 0.185)), rough: f1(float(0.4)) }); for (const e of [1, -1]) kerb.sweep(() => (e > 0 ? [[7.55, 0], [7.62, 0.26], [8.36, 0.26]] : [[-8.36, 0.26], [-7.62, 0.26], [-7.55, 0]]), a - 1, b + 1, 4, { hard: true }); g.add(kerb.mesh(kc));
  // Portals: thick concrete frames that hide where the hill is cut
  const conc = trackLit({ color: f3(mix(vec3(0.10, 0.098, 0.094), vec3(0.30, 0.29, 0.275), texture(maps.concrete, positionWorld.xy.add(positionWorld.zz).mul(0.16)).z)), rough: f1(float(0.6)) }), P = new Geo(t);
  for (const [s, sg] of [[a - 1.6, 1], [b + 1.6, -1]] as const) { for (const e of [1, -1]) { P.box(s, e * 12.6, 4.4, 8.2, 10.4, 3.2); P.box(s - sg * 1.2, e * 9.4, 3.6, 1.0, 8.8, 4.8); P.box(s + sg * 5, e * 21.5, 5.4, 11, 13, 9, { yaw: e * sg * 0.35 }); P.box(s + sg * 14, e * 33, 5.4, 18, 16, 14, { yaw: e * sg * 0.6 }); } P.box(s, 0, 8.45, 34, 3.3, 3.2); P.box(s - sg * 1.2, 0, 10.2, 35.4, 0.5, 5.2); P.box(s + sg * 5, 0, 10.8, 40, 4, 8); }
  g.add(P.mesh(conc)); const strip = new THREE.MeshBasicNodeMaterial(); strip.colorNode = color("#ffb06a").mul(9); const S = new Geo(t); for (const [s, sg] of [[a - 1.6, 1], [b + 1.6, -1]] as const) S.box(s - sg * 2.7, 0, 9.86, 16, 0.07, 0.07); g.add(S.mesh(strip)); return g;
}

export function buildBridge(t: Track, maps: Maps, conc: THREE.Material) {
  const g = new THREE.Group(); if (!t.zones.bridge) return g; const [a, b] = t.zones.bridge, G = new Geo(t); G.sweep(() => [[8.4, 0.9], [8.6, -0.5], [5.2, -2.6], [-5.2, -2.6], [-8.6, -0.5], [-8.4, 0.9]], a - 6, b + 6, 4, { hard: true }); for (let s = a + 24; s < b; s += 34) { G.box(s, 0, -16, 3.6, 27, 2.6); G.box(s, 0, -3.3, 8.6, 1.5, 3.4); }
  const mid = (a + b) / 2, py = [mid - 48, mid + 48]; for (const s of py) for (const e of [1, -1]) { G.box(s, e * 9.4, 13.5, 1.5, 30, 2.3, { roll: e * 0.095 }); } for (const s of py) { G.box(s, 0, 21.5, 15.6, 1.3, 1.9); G.box(s, 0, -2.2, 21, 2.0, 3); } g.add(G.mesh(conc));
  const wire = new Geo(t), led = new Geo(t), cab = (s0: number, d0: number, h0: number, s1: number, d1: number, h1: number) => { const p = place(t, s0, d0, h0), q = place(t, s1, d1, h1), v = new THREE.Vector3(q.x - p.x, q.y - p.y, q.z - p.z), L = v.length(); v.normalize(); const u = new THREE.Vector3(0, 1, 0).cross(v).normalize(), w = v.clone().cross(u), R = 0.055, li = t.lampAt(s1), id: number[] = []; for (const [x, y, z] of [[p.x, p.y, p.z], [q.x, q.y, q.z]]) for (let k = 0; k < 5; k++) { const c = Math.cos((k / 5) * 6.283), n = Math.sin((k / 5) * 6.283), nx = u.x * c + w.x * n, ny = u.y * c + w.y * n, nz = u.z * c + w.z * n; id.push(wire.vert(x + nx * R, y + ny * R, z + nz * R, nx, ny, nz, 0, L, li, 1)); } for (let k = 0; k < 5; k++) { const k2 = (k + 1) % 5; wire.i.push(id[k], id[k2], id[k + 5], id[k2], id[k2 + 5], id[k + 5]); } };
  for (const s of py) for (const e of [1, -1]) { for (let k = 1; k <= 7; k++) for (const w of [1, -1]) cab(s, e * 8.2, 27.6 - k * 0.9, s + w * k * 6.6, e * 8.5, 0.9); led.box(s, e * 10.4, 12, 0.07, 25, 0.07, { roll: e * 0.095 }); }
  g.add(wire.mesh(trackLit({ color: f3(vec3(0.55, 0.54, 0.52)), rough: f1(float(0.4)), metal: f1(float(0.3)) }))); const lm = new THREE.MeshBasicNodeMaterial(); lm.colorNode = color("#9fc4ff").mul(4.5); g.add(led.mesh(lm)); void maps; return g;
}

export function buildStart(c: Ctx, conc: THREE.Material) {
  const { t, maps, style } = c, sheet = c.shared.signs, g = new THREE.Group(), day = !t.map.lamps.lit, [a, b] = t.zones.stand, S = new Geo(t), rows = ROWS, prof = (): [number, number][] => { const p: [number, number][] = [[11.2, 0], [11.2, 1.5]]; for (let i = 0; i < rows; i++) { p.push([12.0 + i * 0.86, 1.5 + i * 0.44], [12.0 + i * 0.86, 1.94 + i * 0.44]); } p.push([12.0 + rows * 0.86, 1.94 + (rows - 1) * 0.44], [12.4 + rows * 0.86, 0]); return p; };
  S.sweep(prof, a, b, 12, { hard: true }); for (let s = a; s <= b; s += 24) { S.box(s, 25.4, 6.5, 0.7, 13, 0.9); S.box(s, 19.4, 12.6, 14.4, 0.45, 0.6, { roll: 0.10 }); } g.add(S.mesh(conc));
  const roof = new Geo(t); roof.sweep(() => [[11.6, 13.7], [26.4, 12.2]], a - 2, b + 2, 12); roof.sweep(() => [[26.4, 12.32], [11.6, 13.82]], a - 2, b + 2, 12); { const m = roof.mesh(trackLit({ color: f3(tone(style.roof)), rough: f1(float(0.4)), metal: f1(float(0.3)) }, { side: THREE.DoubleSide }), { cast: day }); m.layers.enable(STILL); g.add(m); }
  const rl = new Geo(t); for (let s = a + 4; s < b; s += 12) { rl.box(s, 14.6, 13.25, 0.3, 0.08, 6); } const rm = new THREE.MeshBasicNodeMaterial(); rm.colorNode = color("#ffe2bd").mul(mix(float(1.4), float(11), U.night)); g.add(rl.mesh(rm));
  g.add(buildCrowd(c));
  // Start gantry with screens and five lights
  const Y = new Geo(t); for (const e of [1, -1]) { Y.box(2, e * 9.3, 4.2, 0.55, 8.6, 0.55); Y.box(2.9, e * 9.3, 4.2, 0.3, 8.6, 0.3); } Y.box(2, 0, 7.55, 19.2, 0.32, 0.7); Y.box(2, 0, 9.35, 19.2, 0.32, 0.7); g.add(Y.mesh(trackLit({ color: f3(vec3(0.05, 0.053, 0.06)), rough: f1(float(0.4)), metal: f1(float(0.6)) })));
  const scr = new THREE.MeshBasicNodeMaterial(), px = fract(uv().mul(vec2(2048, 2048)).div(5.2)), dots = smoothstep(0.5, 0.2, px.sub(0.5).length()).mul(0.55).add(0.45); scr.colorNode = f3(texture(sheet, uv()).rgb).mul(dots).mul(1.5); const C = new Geo(t); C.card(1.62, 0, 8.45, 15.4, 1.5, 0, cellUV(0)); C.card(2.4, 0, 8.45, 15.4, 1.5, Math.PI, cellUV(0)); g.add(C.mesh(scr));
  const L = new Geo(t), lm = new THREE.MeshBasicNodeMaterial(), slot = floor(attribute<"vec3">("color", "vec3").x.mul(10).add(0.5)); lm.colorNode = mix(f3(color("#170303")), f3(color("#ff1c08")).mul(26), step(slot.add(0.5), lights).mul(step(lights, 5.5))); for (let i = 0; i < 5; i++) for (const h of [6.95, 6.45]) L.box(1.7, 2.2 - i * 1.1, h, 0.42, 0.42, 0.16, { color: [i / 10, 0, 0] }); g.add(L.mesh(lm)); const bk = new Geo(t); bk.box(1.85, 0, 6.7, 5.9, 1.25, 0.12); g.add(bk.mesh(trackLit({ color: f3(vec3(0.012, 0.012, 0.013)), rough: f1(float(0.6)) })));
  void maps; return g;
}
/** Boards behind the rail, arrows round the tight corners, braking markers and reflector posts. */
export function buildSigns(t: Track, sheet: THREE.Texture) {
  const g = new THREE.Group(), r = rng(12), day = !t.map.lamps.lit, [sa, sb] = t.zones.stand, ad = (() => { let i = Math.floor(r() * ADS.length); return () => ADS[i++ % ADS.length]; })(), P = new Geo(t), LED = new Geo(t), tex = f3(texture(sheet, uv()).rgb); const free = (s: number) => !inZone(t, s, "tunnel", 14) && !inZone(t, s, "bridge", 16);
  // Lit boards along the start, printed ones on every straight after that
  for (let s = sa - 100; s < sb + 5; s += 12.4) LED.card(s, WALL + 0.78, 1.62, 11.6, 1.05, Math.PI / 2, cellUV(ad())); for (let s = -36; s < 76; s += 12.4) LED.card(s, -WALL - 0.78, 1.62, 11.6, 1.05, -Math.PI / 2, cellUV(ad()));
  for (let s = sb + 60; s < t.length + sa - 130; s += 12) { let calm = true; for (let q = -10; q <= 52; q += 6) if (Math.abs(sampleAt(t, s + q).k) > 1 / 210) calm = false; if (!calm || !free(s) || !free(s + 40)) continue; const e = r() < 0.5 ? 1 : -1; for (let k = 0; k < 3; k++) P.card(s + k * 8.6, e * (WALL + 1.05), 1.72, 8.0, 1.12, (e * Math.PI) / 2 - e * 0.10, cellUV(ad())); s += 74 + r() * 60; }
  for (let i = 0; i < t.n; i += 7) { const k = t.samples[i].k, s = i * t.step; if (Math.abs(k) > 1 / 125 && free(s)) P.card(s, -Math.sign(k) * (WALL + 1.0), 1.75, 6.8, 1.1, -Math.sign(k) * (Math.PI / 2 - 0.42), cellUV(k > 0 ? 9 : 8)); }
  for (let i = 1; i < t.n; i++) { const now = Math.abs(t.samples[i].k) > 1 / 105, was = Math.abs(t.samples[i - 1].k) > 1 / 105; if (now && !was) for (const [m, c] of [[150, 12], [100, 13], [50, 14]] as const) { const s = i * t.step - m; if (free(s)) { const [u0, v0, u1, v1] = cellUV(c), m = (u0 + u1) / 2; P.card(s, -(WALL + 1.75), 2.35, 2.5, 1.25, 0, [m - 0.078, v0, m + 0.078, v1]); } } }
  { const m = P.mesh(trackLit({ color: f3(tex.mul(0.8)), rough: f1(float(0.5)), emissive: f3(tex.mul(U.night).mul(0.05)) }, { side: THREE.DoubleSide }, { soak: 0.2, snow: 0.6 }), { cast: day }); m.layers.enable(STILL); g.add(m); } const lm = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), px = fract(uv().mul(2048).div(6)).sub(0.5).length(); lm.colorNode = tex.mul(smoothstep(0.62, 0.2, px).mul(0.5).add(0.5)).mul(mix(float(1.0), float(0.62), U.night)); g.add(LED.mesh(lm));
  const refl = [] as THREE.Matrix4[]; for (let s = 5; s < t.length; s += 12) if (!inZone(t, s, "tunnel", 3)) for (const e of [1, -1]) { const q = place(t, s, e * (WALL + 0.30), 1.16); refl.push(new THREE.Matrix4().makeTranslation(q.x, q.y, q.z)); }
  const rm = new THREE.MeshBasicNodeMaterial(), d = positionWorld.sub(cameraPosition).length(); rm.colorNode = mix(f3(color("#ffd9a0")), f3(color("#ff3a1c")), step(0.5, fract(float(instanceIndex).mul(0.5)))).mul(smoothstep(120, 8, d).mul(5.2).add(0.06)); const rx = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.09, 0.09), rm, refl.length); refl.forEach((m, i) => rx.setMatrixAt(i, m)); rx.computeBoundingSphere(); g.add(rx); return g;
}
