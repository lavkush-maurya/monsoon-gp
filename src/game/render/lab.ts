import * as THREE from "three/webgpu";

import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { bikeMaterials, riderMaterials, Wardrobe } from "./materials";
import { faceSheet } from "./faces";
import { Effects } from "./fx";
import { models } from "./glb";
import { FIT, newPose, Riders } from "./riders";
import { RIDERS } from "../config";
import { BIKE_IDS, type BikeId } from "../bikes";
import { MAPS, type MapId } from "../maps";
import { Line } from "../sim/race";
import { buildTrack, place, sampleAt } from "../sim/track";
import { Weather, type WeatherId } from "../weather";
import { headlamp, LampPool, Sun } from "./lights";
import { loadShared } from "./load";
import { setMood } from "./look";
import { buildPipeline, FX, type Level } from "./pipeline";
import { Detail } from "./detail";
import { Folk, readPeople } from "./people";
import { LAMP, loadMaps, U } from "./shading";
import { SkyLight } from "./sky";
import { buildWorld } from "./world";

const VIEWS: Record<string, [number[], number[], number]> = {
  chase: [[0.25, 1.5, -2.9], [0, 0.72, 0], 34], rear: [[-0.9, 1.0, -2.2], [0, 0.62, -0.25], 34], side: [[-3.4, 0.9, 0.05], [0, 0.6, 0.05], 34], front: [[1.5, 0.95, 2.6], [0, 0.6, 0.1], 34],
  left: [[3.4, 1.1, 0.05], [0, 0.74, 0.05], 28], hero: [[-1.5, 1.35, -2.6], [0, 0.78, -0.1], 30], port: [[1.6, 1.15, 2.3], [0, 0.85, 0.1], 32], low: [[-0.55, 0.45, -1.75], [0, 0.55, -0.4], 38], nose: [[0.0, 0.95, 2.7], [0, 0.65, 0], 34],
};
type W = { __lab: unknown };
export async function lab(canvas: HTMLCanvasElement) { const q = new URLSearchParams(location.search); return q.has("folk") ? folk(canvas) : q.has("map") ? world(canvas) : q.has("pose") ? poses(canvas) : model(canvas); }

/** The rider in several positions, in plain light. */
async function poses(canvas: HTMLCanvasElement) {
  const q = new URLSearchParams(location.search), list = q.get("pose")!.split(",").map((x) => x.split(":").map(Number)), renderer = new THREE.WebGPURenderer({ canvas, antialias: true }); await renderer.init(); renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight, false); renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.3;
  const scene = new THREE.Scene(); scene.background = new THREE.Color("#3a4048"); const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.75; const key = new THREE.DirectionalLight("#fff3e0", 2.6); key.position.set(-2, 4, -3); scene.add(key); const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: "#2b2f34", roughness: 0.6 })); ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const font = getComputedStyle(document.body).fontFamily; await Promise.allSettled([document.fonts.load(`italic 900 40px ${font}`)]); const riders = new Riders(U.sky, font, faceSheet), kind = (q.get("b") ?? "super") as BikeId, lod = Number(q.get("lod") ?? 0); await loadMaps(new THREE.LoadingManager()); await riders.load(new THREE.LoadingManager(), kind); scene.add(riders.group); riders.setField(RIDERS.map((info, i) => ({ info: i ? info : { ...info, name: "Lavkush" }, bike: q.has("b") ? kind : BIKE_IDS[i % 4] })), { info: RIDERS[3], bike: kind }); riders.visor.fill(Number(q.get("visor") ?? 0)); const cam = new THREE.PerspectiveCamera(Number(q.get("fov") ?? 34), innerWidth / innerHeight, 0.05, 200), a = Number(q.get("a") ?? 0), D = Number(q.get("r") ?? 3.6), H = Number(q.get("h") ?? 1.6), who = Number(q.get("who") ?? 0);
  (window as unknown as W).__lab = { n: list.length, draw: (i = 0) => { const [lean, tuck, brake, steer = 0] = list[i], p = newPose(); Object.assign(p, { lean, tuck, brake, steer, susF: brake * 0.05, susR: tuck * 0.02 }); for (let k = 0; k < 9; k++) riders.set(k, new THREE.Matrix4().makeTranslation(k === who ? 0 : q.has("row") ? (k - who) * 1.5 : 60 + k * 3, 0, 0), p); if (q.has("eye")) { riders.helmet(true); const e = FIT[kind].eye; cam.position.set(...e).applyMatrix4(riders.world[0]); cam.lookAt(0, 0.95, 9); } else { cam.position.set(Math.sin(a) * D, H, -Math.cos(a) * D); cam.lookAt(0, Number(q.get("ty") ?? 0.72), Number(q.get("tz") ?? 0)); } riders.flush(cam.position, lod === 2 ? 0.1 : 32); renderer.render(scene, cam); } };
}

/** People in plain light, close up. lab?folk=8&d=3&h=1.2&fov=30&winter=1 */
async function folk(canvas: HTMLCanvasElement) {
  const q = new URLSearchParams(location.search), n = Number(q.get("folk")), renderer = new THREE.WebGPURenderer({ canvas, antialias: true }); await renderer.init(); renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight, false); renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene(); scene.background = new THREE.Color("#5a6068"); await loadMaps(new THREE.LoadingManager()); setMood("canyon", new Weather("summer").at(0)); U.sunlight.value.set(5, 4.7, 4.2); U.sun.value.set(0.45, 0.6, 0.66); U.fill.value.set(0.4, 0.42, 0.48); U.cheer.value = Number(q.get("cheer") ?? 0); U.snow.value = q.has("winter") ? 1 : 0; const m = readPeople((await models().loadAsync("/models/people.glb")).scene), lod = q.get("lod") as "near" | "mid" | "far" | null; if (lod) m.near = m[lod];
  let seed = Number(q.get("seed") ?? 5); const r = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646, f = new Folk(m, new Detail(), r), acts = ["rest", "clap", "wave", "punch", "film", "wait"] as const; for (let i = 0; i < n; i++) f.add("a", { x: (i - (n - 1) / 2) * 0.72, y: 0, z: 0, yaw: Number(q.get("turn") ?? 0), act: acts[i % 6], sit: q.has("sit") && i % 2 === 1, face: (i * 5 + Number(q.get("face") ?? 0)) % 24 }); scene.add(f.build()); const g = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#4a4e54" })); scene.add(g);
  const cam = new THREE.PerspectiveCamera(Number(q.get("fov") ?? 30), innerWidth / innerHeight, 0.05, 50), h = Number(q.get("h") ?? 1.0); cam.position.set(0, h, Number(q.get("d") ?? 6)); cam.lookAt(0, h, 0); (window as unknown as W).__lab = { n: 1, draw: () => { U.time.value = 2.3; renderer.render(scene, cam); } };
}

/** Photographs of a map. lab?map=coast&w=summer&v=20,-2,1.6,0.5,0,60|400,0,1.5 : metres along, metres left, metres up, turn, tilt, lens. */
async function world(canvas: HTMLCanvasElement) {
  const q = new URLSearchParams(location.search), renderer = new THREE.WebGPURenderer({ canvas, antialias: false }); await renderer.init(); renderer.setPixelRatio(Number(q.get("dpr") ?? 1)); renderer.setSize(innerWidth, innerHeight, false); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.frameAutoUpdate = false;
  const map = MAPS[(q.get("map") ?? "harbour") as MapId], t = buildTrack(1, map), line = new Line(t), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.12, 4600), font = getComputedStyle(document.body).fontFamily, skies = (q.get("w") ?? map.weather).split(",") as WeatherId[], w = skies[0]; await Promise.allSettled([document.fonts.load(`900 40px ${font}`), document.fonts.load(`italic 900 40px ${font}`)]);
  let last = performance.now(); const shared = await loadShared(new THREE.LoadingManager(), font), air = new Weather(w === "change" ? "summer" : w).at(0), W = await buildWorld({ scene, track: t, line, shared, air, level: 3, say: async (_, n) => { const a = performance.now(); console.log(n, Math.round(a - last), "ms"); last = performance.now(); } }); console.log("built", Math.round(performance.now() - last), "ms");
  const light = new SkyLight(renderer, W.sky), fx = new Effects(shared.maps.noise), weather = (id: WeatherId) => { const mood = setMood(map.id, new Weather(id === "change" ? "summer" : id).at(0)); scene.environment = light.shoot(); scene.environmentIntensity = mood.env; FX.exposure.value = mood.exposure; }; weather(w); scene.add(fx.group); const day = !map.lamps.lit, sun = day ? new Sun(scene, 2048) : null, pool = day ? null : new LampPool(t, scene, 1024, (i) => W.ctx.recipe.tint?.(i) ?? LAMP), head = day ? null : headlamp(1024); if (head) scene.add(head.group);
  const riders = q.has("r") ? new Riders(U.sky, font, () => shared.people.sheet) : null; if (riders) { await riders.load(new THREE.LoadingManager(), "super"); riders.setField(RIDERS.map((info, i) => ({ info, bike: BIKE_IDS[i % 4] }))); scene.add(riders.group); }
  const pipe = buildPipeline(renderer, scene, camera, Number(q.get("q") ?? 3) as Level).pipe, views = (q.get("v") ?? "20,-2,1.6,0.5,0,60").split("|").map((v) => v.split(",").map(Number)), ahead = new THREE.Vector3(); U.cheer.value = 1; U.flash.value = Number(q.get("flash") ?? 0);
  const seat = (i: number, s: number, d: number, v: number) => { const f = sampleAt(t, s), p = place(t, s, d), o = newPose(); o.lean = Math.atan((v * v * f.k) / 9.81); o.tuck = Math.abs(f.k) < 0.002 ? 1 : 0; o.spin = s / 0.326; riders!.set(i, new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.asin(f.ty), Math.atan2(f.tx, f.tz), -f.bank, "YXZ")), new THREE.Vector3(1, 1, 1)), o); };
  const put = ([s, d = 0, h = 1.5, yaw = 0, tilt = 0, fov = 60]: number[]) => { const e = place(t, s, d, h), f = sampleAt(t, s), T = t.zones.tunnel; camera.position.set(e.x, e.y, e.z); camera.fov = fov; camera.updateProjectionMatrix(); const a = Math.atan2(f.tx, f.tz) + yaw; ahead.set(Math.sin(a), 0, Math.cos(a)); camera.rotation.set(0, 0, 0); camera.up.set(0, 1, 0); camera.lookAt(e.x + Math.sin(a), e.y + Math.tan(tilt) + (Math.abs(yaw) < 0.4 ? f.ty : 0), e.z + Math.cos(a)); camera.updateMatrixWorld(); if (riders) { const v = Math.min(70, Math.sqrt(11 / Math.max(0.0012, Math.abs(sampleAt(t, s).k)))); [[5, 0.8], [9, -2.2], [15, 2.6], [22, 0.4], [32, -1.8], [48, 1.9], [70, -0.4], [95, 1.2]].forEach(([g, o], i) => seat(i, s + g, o, v)); riders.flush(camera.position); } W.tick(U.time.value, camera.position); sun?.update(camera.position, ahead); pool?.update(s); U.tunnel.value = T && s > T[0] && s < T[1] ? 1 : 0; U.lit.value = T && s > T[0] - 160 && s < T[1] + 160 ? 1 : 0; if (head) { const b = place(t, s + 5, 0.8); head.group.position.set(b.x, b.y, b.z); head.group.rotation.set(-Math.asin(f.ty), Math.atan2(f.tx, f.tz), 0, "YXZ"); } };
  (window as unknown as W).__lab = { draw: async (i = 0) => { const a = performance.now(); if (skies.length > 1) weather(skies[Math.floor(i / views.length)]); for (let k = 0; k < Number(q.get("n") ?? 4); k++) { put(views[i % views.length]); U.time.value = 3 + k * 0.016; renderer.updateFrame(); pipe.render(); await new Promise((r) => setTimeout(r, 0)); } const f = renderer.info.render; console.log("view", i, Math.round(performance.now() - a), "ms"); return { draws: f.drawCalls, tris: f.triangles, plants: W.ctx.grove.count, houses: W.ctx.town.count }; }, n: views.length * skies.length };
}

async function model(canvas: HTMLCanvasElement) {
  const q = new URLSearchParams(location.search), views = (q.get("v") ?? "chase,rear,side,front").split(","), renderer = new THREE.WebGPURenderer({ canvas, antialias: true }); await renderer.init();
  renderer.setPixelRatio(1); renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.3; const cols = Math.ceil(Math.sqrt(views.length)), rows = Math.ceil(views.length / cols), W = innerWidth, H = innerHeight; renderer.setSize(W, H, false);
  const scene = new THREE.Scene(); scene.background = new THREE.Color("#3a4048"); const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.75; const key = new THREE.DirectionalLight("#fff3e0", 2.6); key.position.set(-2, 4, -3); scene.add(key);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: "#2b2f34", roughness: 0.6 })); ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const robes = new Wardrobe(); robes.dress(0, RIDERS[0]); const lib = { ...bikeMaterials({ primary: "#f02a0c", dark: "#0c0d10", pale: "#f0ebe0", accent: "#ff3b1d" }).lib, ...riderMaterials({ robes }).lib } as Record<string, THREE.Material>;
  for (const m of (q.get("m") ?? "bike").split(",")) { const g = (await models().loadAsync(`/models/${m}.glb`)).scene; g.traverse((o) => { const e = o as THREE.Mesh; if (e.isMesh) e.material = lib[(e.material as THREE.Material).name] ?? new THREE.MeshStandardMaterial({ color: "#ff00ff" }); }); scene.add(g); }
  const cam = new THREE.PerspectiveCamera(34, W / cols / (H / rows), 0.05, 100), draw = () => { renderer.setScissorTest(true); views.forEach((n, i) => { const [p, t, f] = VIEWS[n], x = (i % cols) * (W / cols), y = Math.floor(i / cols) * (H / rows); cam.position.fromArray(p); cam.fov = f; cam.lookAt(...(t as [number, number, number])); cam.updateProjectionMatrix(); renderer.setViewport(x, y, W / cols, H / rows); renderer.setScissor(x, y, W / cols, H / rows); renderer.render(scene, cam); }); };
  draw(); (window as unknown as W).__lab = { draw, n: 1 };
}
