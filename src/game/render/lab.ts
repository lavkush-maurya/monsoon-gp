import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { bikeMaterials, decalSheet, riderMaterials } from "./materials";
import { newPose, Riders } from "./riders";
import { RIDERS } from "../config";
import { buildTrack, place, sampleAt } from "../sim/track";
import { buildSky, skyLight } from "./sky";
import { haze, loadMaps, setLamps, U } from "./shading";
import { buildRoad } from "./road";
import { buildBay, buildPlants, buildTerrain, Land } from "./world";
import { buildBridge, buildLamps, buildSigns, buildStart, buildTunnel, signSheet } from "./props";
import { buildPipeline, type Level } from "./pipeline";
import { Detail } from "./detail";
import { headlamp, LampPool } from "./lights";

const VIEWS: Record<string, [number[], number[], number]> = {
  chase: [[0.25, 1.5, -2.9], [0, 0.72, 0], 34], rear: [[-0.9, 1.0, -2.2], [0, 0.62, -0.25], 34], side: [[-3.4, 0.9, 0.05], [0, 0.6, 0.05], 34], front: [[1.5, 0.95, 2.6], [0, 0.6, 0.1], 34],
  left: [[3.4, 1.1, 0.05], [0, 0.74, 0.05], 28], hero: [[-1.5, 1.35, -2.6], [0, 0.78, -0.1], 30], port: [[1.6, 1.15, 2.3], [0, 0.85, 0.1], 32], low: [[-0.55, 0.45, -1.75], [0, 0.55, -0.4], 38], nose: [[0.0, 0.95, 2.7], [0, 0.65, 0], 34],
};
type W = { __lab: unknown };
export async function lab(canvas: HTMLCanvasElement) { const q = new URLSearchParams(location.search); return q.has("s") ? world(canvas) : q.has("pose") ? poses(canvas) : model(canvas); }

/** The rider in several positions, in plain light. */
async function poses(canvas: HTMLCanvasElement) {
  const q = new URLSearchParams(location.search), list = q.get("pose")!.split(",").map((x) => x.split(":").map(Number)), renderer = new THREE.WebGPURenderer({ canvas, antialias: true }); await renderer.init(); renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight, false); renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.3;
  const scene = new THREE.Scene(); scene.background = new THREE.Color("#3a4048"); const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.75; const key = new THREE.DirectionalLight("#fff3e0", 2.6); key.position.set(-2, 4, -3); scene.add(key); const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: "#2b2f34", roughness: 0.6 })); ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const font = getComputedStyle(document.body).fontFamily; await Promise.allSettled([document.fonts.load(`italic 900 40px ${font}`)]); const riders = new Riders(U.sky); await riders.load(new THREE.LoadingManager(), decalSheet(font, RIDERS.map((r) => r.no))); scene.add(riders.group); const cam = new THREE.PerspectiveCamera(Number(q.get("fov") ?? 34), innerWidth / innerHeight, 0.05, 200), a = Number(q.get("a") ?? 0), D = Number(q.get("r") ?? 3.6), H = Number(q.get("h") ?? 1.6), who = Number(q.get("who") ?? 0);
  (window as unknown as W).__lab = { n: list.length, draw: (i = 0) => { const [lean, tuck, brake, steer = 0] = list[i], p = newPose(); Object.assign(p, { lean, tuck, brake, steer, susF: brake * 0.05, susR: tuck * 0.02 }); for (let k = 0; k < 8; k++) riders.set(k, new THREE.Matrix4().makeTranslation(k === who ? 0 : 60 + k * 3, 0, 0), p); cam.position.set(Math.sin(a) * D, H, -Math.cos(a) * D); cam.lookAt(0, 0.72, 0); riders.flush(cam.position); renderer.render(scene, cam); } };
}

async function world(canvas: HTMLCanvasElement) {
  const q = new URLSearchParams(location.search), renderer = new THREE.WebGPURenderer({ canvas, antialias: false }); await renderer.init(); renderer.setPixelRatio(Number(q.get("dpr") ?? 1)); renderer.setSize(innerWidth, innerHeight, false); renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(Number(q.get("fov") ?? 64), innerWidth / innerHeight, 0.15, 4200), t = buildTrack(), maps = await loadMaps(new THREE.LoadingManager()); setLamps(t); haze(scene);
  const time = (n: string, f: () => THREE.Object3D) => { const a = performance.now(), o = f(); console.log(n, Math.round(performance.now() - a), "ms"); scene.add(o); return o; };
  const sky = time("sky", () => buildSky(maps)) as THREE.Mesh; scene.environment = skyLight(renderer, sky); scene.environmentIntensity = 1.35;
  const detail = new Detail(), land = new Land(t), font = getComputedStyle(document.body).fontFamily, sheet = (await Promise.allSettled([document.fonts.load(`900 40px ${font}`), document.fonts.load(`italic 900 40px ${font}`)]), signSheet(font)), road = buildRoad(t, maps); scene.add(road.group);
  time("terrain", () => buildTerrain(land, maps)); time("plants", () => buildPlants(land, maps, detail)); time("bay", () => buildBay(land, maps)); time("lamps", () => buildLamps(t)); time("tunnel", () => buildTunnel(t, maps)); time("bridge", () => buildBridge(t, maps, road.concrete)); time("start", () => buildStart(t, maps, sheet, road.concrete, detail)); time("signs", () => buildSigns(t, sheet));
  const riders = new Riders(U.sky); await riders.load(new THREE.LoadingManager(), decalSheet(font, RIDERS.map((r) => r.no))); scene.add(riders.group);
  const seat = (i: number, s: number, d: number, v: number) => { const f = sampleAt(t, s), p = place(t, s, d), o = newPose(); o.lean = q.has("lean") ? Number(q.get("lean")) : Math.atan((v * v * f.k) / 9.81); o.tuck = Math.abs(f.k) < 0.002 ? 1 : 0; o.spin = s / 0.326; o.look = Math.max(-1, Math.min(1, sampleAt(t, s + 25).k * 40)); riders.set(i, new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.asin(f.ty), Math.atan2(f.tx, f.tz), f.bank * -1, "YXZ")), new THREE.Vector3(1, 1, 1)), o); };
  const pool = new LampPool(t, scene, 1024), head = headlamp(1024); scene.add(head.group);
  const pipe = buildPipeline(renderer, scene, camera, Number(q.get("q") ?? 3) as Level).pipe, back = Number(q.get("back") ?? 0), dd = Number(q.get("d") ?? -1.5), up = Number(q.get("h") ?? 1.55), yaw = Number(q.get("yaw") ?? 0);
  const put = (s: number) => { const e = place(t, s - 3.4, dd, up), f = sampleAt(t, s + 9), c = place(t, s + 9, dd, 0.95); void f; camera.position.set(e.x, e.y, e.z); camera.lookAt(c.x, c.y, c.z); camera.rotateY(yaw); if (back) camera.rotateY(Math.PI); camera.updateMatrixWorld(); const v0 = Math.min(70, Math.sqrt(11 / Math.max(0.0012, Math.abs(sampleAt(t, s).k)))); seat(0, s, dd, v0); for (let i = 1; i < 8; i++) seat(i, s + [0, 7, 13, 21, 34, 52, 75, 110][i], [0, 2.1, -3.2, 0.9, -1.8, 2.4, -0.6, 1.4][i], v0); riders.flush(camera.position); detail.update(camera.position); sky.position.copy(camera.position); const b = place(t, s, dd), p = sampleAt(t, s); head.group.position.set(b.x, b.y, b.z); head.group.rotation.set(-Math.asin(p.ty), Math.atan2(p.tx, p.tz), 0, "YXZ"); pool.update(s); const T = t.lamps[((Math.round(t.lampAt(s)) % t.lamps.length) + t.lamps.length) % t.lamps.length]; U.tunnel.value = T.tunnel ? 1 : 0; };
  const S = (q.get("s") ?? "0").split(",").map(Number); (window as unknown as W).__lab = { draw: async (i = 0) => { for (let k = 0; k < 3; k++) { put(S[i] + k * 0.001); U.time.value = 3 + k * 0.01; pipe.render(); await new Promise((r) => setTimeout(r, 0)); } put(S[i]); pipe.render(); const f = renderer.info.render; return { draws: f.drawCalls, tris: f.triangles }; }, n: S.length };
}

async function model(canvas: HTMLCanvasElement) {
  const q = new URLSearchParams(location.search), views = (q.get("v") ?? "chase,rear,side,front").split(","), renderer = new THREE.WebGPURenderer({ canvas, antialias: true }); await renderer.init();
  renderer.setPixelRatio(1); renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.3; const cols = Math.ceil(Math.sqrt(views.length)), rows = Math.ceil(views.length / cols), W = innerWidth, H = innerHeight; renderer.setSize(W, H, false);
  const scene = new THREE.Scene(); scene.background = new THREE.Color("#3a4048"); const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.75; const key = new THREE.DirectionalLight("#fff3e0", 2.6); key.position.set(-2, 4, -3); scene.add(key);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: "#2b2f34", roughness: 0.6 })); ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const lib = { ...bikeMaterials({ primary: "#f02a0c", dark: "#0c0d10", pale: "#f0ebe0", accent: "#ff3b1d" }).lib, ...riderMaterials({ base: "#e9e4d8", primary: "#f02a0c", dark: "#101114", lid: "#f0ebe0" }).lib };
  for (const m of (q.get("m") ?? "bike").split(",")) { const g = (await new GLTFLoader().loadAsync(`/models/${m}.glb`)).scene; g.traverse((o) => { const e = o as THREE.Mesh; if (e.isMesh) e.material = lib[(e.material as THREE.Material).name] ?? new THREE.MeshStandardMaterial({ color: "#ff00ff" }); }); scene.add(g); }
  const cam = new THREE.PerspectiveCamera(34, W / cols / (H / rows), 0.05, 100), draw = () => { renderer.setScissorTest(true); views.forEach((n, i) => { const [p, t, f] = VIEWS[n], x = (i % cols) * (W / cols), y = Math.floor(i / cols) * (H / rows); cam.position.fromArray(p); cam.fov = f; cam.lookAt(...(t as [number, number, number])); cam.updateProjectionMatrix(); renderer.setViewport(x, y, W / cols, H / rows); renderer.setScissor(x, y, W / cols, H / rows); renderer.render(scene, cam); }); };
  draw(); (window as unknown as W).__lab = { draw, n: 1 };
}
