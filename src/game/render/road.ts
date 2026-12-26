import * as THREE from "three/webgpu";
import { abs, attribute, float, floor, fract, hash, If, Fn, length, mix, normalize, normalWorld, positionWorld, sin, smoothstep, step, texture, uv, vec2, vec3 } from "three/tsl";
import { depth } from "../sim/patches";
import { gridSlot, type Line } from "../sim/race";
import { ROAD, WALL, type Track } from "../sim/track";
import { chunks, Geo, inZone } from "./geo";
import { STILL } from "./lights";
import { groundMap, trackLit, U, type Maps } from "./shading";
import type { Style } from "./style";
type N1 = THREE.Node<"float">; type N2 = THREE.Node<"vec2">; type N3 = THREE.Node<"vec3">;
export const tone = (h: string) => { const c = new THREE.Color(h); return vec3(c.r, c.g, c.b) as unknown as N3; };

/** The last map's racing line, thrown away when the next one is drawn. */
let before: THREE.Texture | null = null;
/** A plan of the whole road: where water stands, where ice forms, and the dark line that tyres leave. The race uses the same hollows, so what you see is what you ride. */
function plan(t: Track, line: Line) {
  const W = 2048, H = 48, px = new Uint8Array(W * H * 4), wide = 15.6; for (let i = 0; i < W; i++) { const s = ((i + 0.5) / W) * t.length, L = line.read(line.d, s); for (let j = 0; j < H; j++) { const d = ((j + 0.5) / H - 0.5) * wide; px[(j * W + i) * 4 + 2] = 255 * Math.exp(-(((d - L) / 1.15) ** 2)); px[(j * W + i) * 4 + 3] = 255; } }
  for (const q of t.patches) { const a = Math.floor(((q.s - q.along - 2) / t.length) * W), b = Math.ceil(((q.s + q.along + 2) / t.length) * W); for (let i = a; i <= b; i++) for (let j = 0; j < H; j++) { const s = ((i + 0.5) / W) * t.length, d = ((j + 0.5) / H - 0.5) * wide, k = (j * W + (((i % W) + W) % W)) * 4 + (q.ice ? 1 : 0); px[k] = Math.max(px[k], 255 * depth({ ...q, along: q.along + 0.9, across: q.across + 0.35 }, s - q.s, d)); } }
  before?.dispose(); const x = (before = new THREE.DataTexture(px, W, H, THREE.RGBAFormat)); x.wrapS = THREE.RepeatWrapping; x.minFilter = x.magFilter = THREE.LinearFilter; x.needsUpdate = true; return x;
}
/** Rings that raindrops leave on standing water. */
const rings = (p: N2) => Fn(() => { const n = vec2(0).toVar(); If(U.rain.greaterThan(0.02), () => { for (const [k, o] of [[2.6, 0], [3.7, 31]] as const) { const q = p.mul(k).add(o), c = floor(q), h = hash(c.x.mul(37).add(c.y.mul(113)).add(7000 + o)), t = fract(U.time.mul(1.35).add(h)), at = q.sub(c).sub(0.5).sub(vec2(h.sub(0.5), fract(h.mul(7.7)).sub(0.5)).mul(0.5)), r = length(at), w = r.sub(t.mul(0.5)); n.addAssign(at.div(r.max(0.01)).mul(sin(w.mul(46)).mul(smoothstep(0.09, 0, w.abs())).mul(t.oneMinus())).mul(step(h, U.rain.mul(0.6).add(0.3)))); } }); return n; })() as unknown as N2;

export function buildRoad(t: Track, maps: Maps, style: Style, line: Line, shade = false) {
  const group = new THREE.Group(), marks = plan(t, line);
  // ---- tarmac: uv.x runs 0..15.6 across, uv.y is distance along
  const d = uv().x.sub(7.8), s = uv().y, p = vec2(d, s), open = smoothstep(0.5, 1.0, attribute<"vec2">("track", "vec2").y), hollow = texture(marks, vec2(s.div(t.length), d.div(15.6).add(0.5)));
  const fine = groundMap(maps.tarmac, p.mul(0.62), 0.5), wide = texture(maps.tarmac, p.mul(vec2(0.171, 0.163)).add(0.37)), n1 = texture(maps.noise, p.div(vec2(23, 31))), n2 = texture(maps.noise, p.div(vec2(7.3, 11)).add(0.21)), n3 = texture(maps.noise, p.div(vec2(1.9, 2.3)).add(0.6));
  const rut = smoothstep(0.75, 0.1, abs(abs(d.add(0.5)).sub(2.1))).mul(0.10), gutter = smoothstep(5.2, 7.2, abs(d)).mul(0.34), crown = smoothstep(1.6, 0.0, abs(d.add(n1.y.sub(0.5).mul(5)))).mul(0.12), groove = hollow.b;
  const w0 = n1.x.mul(0.62).add(n2.y.mul(0.30)).add(rut).add(gutter).sub(fine.height.mul(0.16)).sub(crown), w1 = w0.sub(float(1).sub(open).mul(0.42)), edge5 = smoothstep(4.4, 6.2, abs(d));
  // Hollows fill first and hold a mirror; the rest of the road only shines
  const pond = smoothstep(0.16, 0.34, hollow.r.add(n3.x.sub(0.5).mul(0.22)).mul(open)).mul(U.pool), puddle = smoothstep(mix(float(0.60), float(0.52), edge5), mix(float(0.76), float(0.66), edge5), w1).mul(U.wet).mul(mix(float(0.55), float(1), edge5)), pool = pond.max(puddle) as unknown as N1, film = smoothstep(0.26, 0.56, w1).mul(U.wet).max(pond) as unknown as N1;
  let alb = mix(vec3(0.021, 0.022, 0.024), vec3(0.094, 0.094, 0.095), fine.tone.mul(0.72).add(wide.z.mul(0.28)).pow(1.35)) as unknown as N3; alb = alb.mul(mix(float(0.72), float(1.12), n2.x)).mul(style.tar).mul(mix(float(1.55), float(1), mix(float(1), U.wet, open))) as unknown as N3; alb = alb.mul(mix(float(1), float(0.60), groove.mul(0.75))) as unknown as N3;
  const joint = smoothstep(0.035, 0.012, abs(d.add(0.02).add(n1.y.sub(0.5).mul(0.06)))), seam = smoothstep(0.05, 0.02, abs(fract(s.div(37)).sub(0.5)).mul(37)), patch = step(0.80, hash(floor(s.div(9.3)).mul(13).add(floor(d.add(7.8).div(3.9)).mul(57)).add(300))).mul(0.24); alb = alb.mul(joint.max(seam).mul(0.55).oneMinus()).mul(patch.oneMinus()) as unknown as N3;
  const worn = smoothstep(0.30, 0.62, fine.height.mul(0.5).add(n2.y.mul(0.65))), edge = smoothstep(0.085, 0.070, abs(abs(d).sub(ROAD - 0.32))), dash = smoothstep(0.065, 0.052, abs(d)).mul(step(fract(s.div(12)), 0.34)), fresh = worn.mul(0.45).add(0.5);
  alb = mix(alb, tone(style.edge), edge.mul(fresh)) as unknown as N3; alb = mix(alb, tone(style.dash), dash.mul(fresh)) as unknown as N3; const paint = edge.max(dash).mul(fresh); alb = alb.mul(mix(float(1), float(0.46), film.mul(paint.mul(0.6).oneMinus()))).mul(pond.mul(0.35).oneMinus()) as unknown as N3;
  let rough = mix(mix(mix(float(0.80), float(0.66), groove).sub(paint.mul(0.12)), float(0.27), film), float(0.035), pool).add(n2.w.sub(0.75).mul(0.05)) as unknown as N1;
  if (style.sand) { const k = smoothstep(3.6, 7.6, abs(d).add(n1.x.sub(0.5).mul(5)).add(n3.y.sub(0.5).mul(2.2))).mul(style.sand).mul(open).mul(U.wet.mul(0.65).oneMinus()).mul(fine.height.mul(0.35).add(0.75)).clamp(0, 0.94); alb = mix(alb, tone(style.sandTint).mul(fine.tone.mul(0.5).add(0.75)), k) as unknown as N3; rough = mix(rough, float(0.94), k) as unknown as N1; }
  // Snow lies everywhere except where wheels have been; hollows turn to ice
  const track = groove.mul(1.15).add(smoothstep(0.7, 0.2, abs(abs(d.sub(0.2)).sub(1.7))).mul(0.30)), white = smoothstep(0.30, 0.72, n2.y.mul(0.55).add(0.55).add(edge5.mul(0.5)).sub(track).add(fine.height.mul(0.10))).mul(U.snow).mul(open), slush = U.snow.mul(open).mul(white.oneMinus());
  alb = mix(alb.mul(slush.mul(0.35).oneMinus()), vec3(0.60, 0.655, 0.745).mul(n3.x.mul(0.22).add(0.84)), white) as unknown as N3; rough = mix(mix(rough, rough.min(float(0.34).add(n3.y.mul(0.3))), slush), float(0.80), white) as unknown as N1;
  const cold = smoothstep(0.12, 0.40, hollow.g.add(n3.y.sub(0.5).mul(0.24)).mul(open)).mul(U.ice), crack = smoothstep(0.035, 0.0, abs(n3.x.sub(0.5))).mul(0.5).add(smoothstep(0.02, 0.0, abs(n2.y.sub(0.52))).mul(0.5)); alb = mix(alb, mix(vec3(0.040, 0.068, 0.092), vec3(0.36, 0.45, 0.53), n2.x.mul(0.45).add(crack.mul(0.5))), cold) as unknown as N3; rough = mix(rough, float(0.07).add(crack.mul(0.3)), cold).clamp(0.03, 1) as unknown as N1;
  const rip = groundMap(maps.water, p.mul(0.35).add(vec2(U.time.mul(0.05), U.time.mul(0.03))), 0.05), drops = rings(p), calm = pool.mul(0.5).add(film.mul(0.62)).min(0.965).max(cold.mul(0.96)), snowN = fine.normal.add(vec3(n3.x.sub(0.5), 0, n3.y.sub(0.5)).mul(0.5)), N0 = mix(mix(fine.normal, snowN, white), rip.normal, calm).normalize(), N = normalize(N0.add(vec3(drops.x, 0, drops.y).mul(pool.mul(0.16))));
  const mat = trackLit({ color: alb, rough, normal: N as unknown as N3 }, {}, { snow: 0, soak: 0 });
  // The margin that keeps shadows from speckling a surface also pulls them away from the tyres, so bikes seemed to hover. The road throws no shadow itself and can do without it
  const day = step(0.01, U.sun.y); mat.receivedShadowPositionNode = positionWorld.sub(vec3(0, mix(float(0.08), float(0.035), day), 0)).sub(U.sun.mul(day).mul(0.12)) as unknown as N3;
  const prof = () => [-7.8, -5.7, -2.8, 0, 2.8, 5.7, 7.8].map((x) => [x, 0] as [number, number]), receive = (m: THREE.Mesh[]) => { for (const x of m) x.receiveShadow = shade || x.receiveShadow; return m; };
  group.add(...receive(chunks(t, 560, (g, a, b) => g.sweep(prof, a, b, 2), mat)));

  // ---- start line, grid boxes
  const stick = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, white1 = trackLit({ color: vec3(0.47, 0.46, 0.43).mul(worn.mul(0.3).add(0.7)) as unknown as N3, rough: mix(float(0.55), float(0.08), pool) as unknown as N1 }, stick, { snow: 0.7, soak: 0.3 }), g = new Geo(t), flat = (s0: number, s1: number, d0: number, d1: number) => g.sweep(() => [[d0, 0.006], [d1, 0.006]], s0, s1, 1);
  for (let i = 0; i < 24; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) flat(1 + j * 0.5, 1.5 + j * 0.5, -6 + i * 0.5, -5.5 + i * 0.5);
  for (let i = 0; i < 8; i++) { const [gs, gd] = gridSlot(i); flat(gs + 1.25, gs + 1.35, gd - 0.75, gd + 0.75); flat(gs - 0.4, gs + 1.35, gd - 0.75, gd - 0.65); flat(gs - 0.4, gs + 1.35, gd + 0.65, gd + 0.75); }
  if (style.rail === "led") for (let i = 0; i < t.n; i++) { const c = Math.abs(t.samples[i].k) > 1 / 60, was = Math.abs(t.samples[(i - 1 + t.n) % t.n].k) > 1 / 60, at = i - 26; if (c && !was && at > 60 && !inZone(t, at, "bridge", 6) && !inZone(t, at, "tunnel", 10)) for (let k = 0; k < 11; k++) flat(at, at + 3.4, -5.5 + k * 1.02, -4.98 + k * 1.02); }
  group.add(g.mesh(white1));

  // ---- kerbs on the inside of every real corner and the outside of its exit
  const stripe = step(0.5, fract(uv().y.div(3))), kc = mix(tone(style.kerb[0]), tone(style.kerb[1]), stripe).mul(mix(float(0.55), float(1), texture(maps.noise, vec2(uv().x, uv().y.mul(0.2))).x)) as unknown as N3, kerbMat = trackLit({ color: kc, rough: float(0.2) as unknown as N1, emissive: style.kerbGlow ? (kc.mul(style.kerbGlow) as unknown as N3) : undefined }, {}, { snow: 0.6 }), k = new Geo(t);
  for (const sg of [1, -1]) { let run = -1; for (let i = 0; i <= t.n; i++) { const c = t.samples[i % t.n].k, on = i < t.n && (c * sg > 1 / 165 || t.samples[(i - 26 + t.n) % t.n].k * -sg > 1 / 110) && !inZone(t, i * t.step, "tunnel", 12); if (on && run < 0) run = i; if (!on && run >= 0) { if (i - run > 14) k.sweep(() => (sg > 0 ? [[5.95, 0.005], [6.2, 0.05], [6.75, 0.075], [6.95, 0.0]] : [[-6.95, 0.0], [-6.75, 0.075], [-6.2, 0.05], [-5.95, 0.005]]), run * t.step, i * t.step, 1.5); run = -1; } } }
  group.add(k.mesh(kerbMat));

  // ---- barriers
  const cast = (m: THREE.Mesh[]) => { for (const x of m) { x.castShadow = shade; x.receiveShadow = true; x.layers.enable(STILL); } return m; };
  const steel = trackLit({ color: mix(vec3(0.42, 0.44, 0.46), vec3(0.20, 0.17, 0.14), smoothstep(0.55, 0.9, texture(maps.noise, vec2(uv().x.mul(0.6), uv().y.mul(0.07))).y)) as unknown as N3, rough: mix(float(0.36), float(0.6), texture(maps.noise, uv().mul(0.13)).x) as unknown as N1, metal: float(0.85) as unknown as N1 }, { side: THREE.DoubleSide }, { soak: 0.35 });
  const beam = (o: number, sg: number): [number, number][] => ([[0, 0], [0.035, 0.035], [0.035, 0.095], [-0.03, 0.15], [0.035, 0.205], [0.035, 0.265], [0, 0.30]] as const).map(([x, y]) => [sg * (WALL + 0.32 - x), o + y]);
  const led = style.rail === "led", solid = (s: number) => led || inZone(t, s, "stand", 40) || inZone(t, s, "bridge", 14), hidden = (s: number) => inZone(t, s, "tunnel", 6);
  const runs = (ok: (s: number) => boolean, stepM: number) => { const out: [number, number][] = []; let a = -1; for (let q = 0; q <= t.length + 0.1; q += stepM) { const on = q <= t.length && ok(q); if (on && a < 0) a = q; if ((!on || q + stepM > t.length) && a >= 0) { out.push([a, Math.min(q + (on ? stepM : 0), t.length)]); a = -1; } } return out; };
  const cm = groundMap(maps.concrete, uv().mul(vec2(0.5, 0.25)), 0.6, normalWorld), conc = trackLit({ color: mix(vec3(0.16, 0.155, 0.15), vec3(0.36, 0.35, 0.33), cm.tone).mul(mix(float(0.55), float(1), smoothstep(0, 0.5, uv().x))) as unknown as N3, rough: mix(float(0.55), float(0.3), texture(maps.noise, uv().mul(0.09)).x) as unknown as N1 });
  if (style.rail === "blocks") { // Painted kerbstones, the kind that lines hill roads
    const bm = trackLit({ color: mix(tone(style.block[0]), tone(style.block[1]), step(0.5, fract(uv().y.div(5.2)))).mul(cm.tone.mul(0.45).add(0.62)).mul(mix(float(0.55), float(1), smoothstep(0, 0.35, uv().x))) as unknown as N3, rough: float(0.5) as unknown as N1 });
    for (const [a, b] of runs((q) => !solid(q) && !hidden(q), 4)) for (let s0 = a; s0 < b - 100; s0 += 260) { const G = new Geo(t), e = Math.min(b, s0 + 260 < b - 100 ? s0 + 260 : b); for (let q = s0; q < e - 2.2; q += 2.6) for (const sg of [1, -1]) G.sweep(() => (sg > 0 ? [[WALL + 0.02, 0], [WALL + 0.09, 0.72], [WALL + 0.16, 0.80], [WALL + 0.40, 0.80], [WALL + 0.50, 0]] : [[-WALL - 0.50, 0], [-WALL - 0.40, 0.80], [-WALL - 0.16, 0.80], [-WALL - 0.09, 0.72], [-WALL - 0.02, 0]]), q, q + 2.25, 2.25, { hard: true }); group.add(...cast([G.mesh(bm)])); }
  } else if (!led) {
    for (const [a, b] of runs((q) => !solid(q) && !hidden(q), 4)) group.add(...cast(chunks(t, 640, (q, x, y) => { for (const sg of [1, -1]) for (const o of [0.30, 0.72]) q.sweep(() => (sg > 0 ? beam(o, sg) : beam(o, sg).reverse()), x, y, 4); }, steel, a, b)));
    const posts = new Geo(t); for (let q = 2; q < t.length; q += 4) if (!solid(q) && !hidden(q)) for (const sg of [1, -1]) posts.box(q, sg * (WALL + 0.42), 0.52, 0.1, 1.05, 0.12); group.add(...cast([posts.mesh(steel)]));
  }
  for (const [a, b] of runs((q) => solid(q) && !hidden(q), 4)) group.add(...cast(chunks(t, 640, (q, x, y) => { q.sweep(() => [[WALL - 0.02, 0], [WALL + 0.12, 0.25], [WALL + 0.24, 1.02], [WALL + 0.5, 1.02], [WALL + 0.62, 0]], x, y, 4, { hard: true }); q.sweep(() => [[-WALL - 0.62, 0], [-WALL - 0.5, 1.02], [-WALL - 0.24, 1.02], [-WALL - 0.12, 0.25], [-WALL + 0.02, 0]], x, y, 4, { hard: true }); }, conc, a, b)));
  if (led) { // A strip of light along the top of the wall, one colour each side, running with the traffic
    const lm = new THREE.MeshBasicNodeMaterial(), flow = smoothstep(0.55, 1, fract(uv().y.div(46).sub(U.time.mul(0.55)))), side = step(0, d); void side; const c0 = tone(style.block[0]), c1 = tone(style.block[1]), pick = attribute<"vec3">("color", "vec3").x; lm.colorNode = mix(c0, c1, pick).mul(flow.mul(5).add(2.6)) as unknown as N3;
    for (const [a, b] of runs((q) => !hidden(q), 4)) group.add(...chunks(t, 640, (q, x, y) => { q.sweep(() => [[WALL + 0.20, 0.90], [WALL + 0.235, 1.0]], x, y, 4, { color: [0, 0, 0] }); q.sweep(() => [[-WALL - 0.235, 1.0], [-WALL - 0.20, 0.90]], x, y, 4, { color: [1, 0, 0] }); }, lm, a, b, { receive: false }));
  }
  void positionWorld; return { group, concrete: conc, steel };
}
