import * as THREE from "three/webgpu";
import { Mixer, type Heard } from "../audio/mixer";
import { RIDERS } from "../config";
import { touchControls } from "../controls";
import { Controls } from "../input";
import { DT } from "../sim/bike";
import { Race } from "../sim/race";
import { buildTrack, gap, place, sampleAt, ZONES } from "../sim/track";
import { actions, hud, useGame, type HudFrame } from "../store";
import { Rig } from "./camera";
import { Effects } from "./fx";
import { headlamp, LampPool } from "./lights";
import { decalSheet } from "./materials";
import { buildPipeline, FX, type Level } from "./pipeline";
import { buildBridge, buildLamps, buildSigns, buildStart, buildTunnel, lights, signSheet } from "./props";
import { newPose, Riders, type Pose } from "./riders";
import { buildRoad } from "./road";
import { haze, loadMaps, setLamps, U } from "./shading";
import { buildSky, skyLight } from "./sky";
import { buildBay, buildPlants, buildTerrain, Land } from "./world";

const breathe = () => new Promise<void>((r) => { const c = new MessageChannel(); c.port1.onmessage = () => requestAnimationFrame(() => r()); c.port2.postMessage(0); setTimeout(r, 60); });
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** Load everything, report honest progress, then hand the bike to the keys. Returns a function that tears it all down. */
export async function start(canvas: HTMLCanvasElement): Promise<() => void> {
  const store = useGame.getState(), q = new URLSearchParams(location.search), off: (() => void)[] = [], step = async (p: number, label: string) => { store.load(p, label); await breathe(); };
  await step(0.02, "Starting the engine"); const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: "high-performance", forceWebGL: q.has("webgl") }); await renderer.init(); off.push(() => renderer.dispose());
  const gpu = !!(renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend, small = matchMedia("(pointer: coarse)").matches, level = (q.has("q") ? Number(q.get("q")) : small ? 1 : gpu ? 3 : 2) as Level; let dpr = q.has("dpr") ? Number(q.get("dpr")) : Math.min(devicePixelRatio || 1, small ? 1.25 : 1.5); const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false);

  // ---- files: textures, models, sound and type all count towards the bar
  let asked = 0, got = 0; const files = new THREE.LoadingManager(), tally = () => store.load(0.05 + 0.5 * (got / Math.max(asked, 38)), got < 14 ? "Laying the tarmac" : got < 26 ? "Rolling out the bikes" : "Tuning the engines"); files.itemStart = ((f) => (u: string) => { asked++; f.call(files, u); })(files.itemStart); files.itemEnd = ((f) => (u: string) => { got++; tally(); f.call(files, u); })(files.itemEnd);
  const font = getComputedStyle(document.body).fontFamily, mixer = new Mixer(); off.push(() => mixer.dispose()); await Promise.allSettled([document.fonts.load(`900 40px ${font}`), document.fonts.load(`italic 900 40px ${font}`)]);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.12, 4200), track = buildTrack(), riders = new Riders(U.sky), decal = decalSheet(font, RIDERS.map((r) => r.no)); asked += 25;
  const [maps] = await Promise.all([loadMaps(files), riders.load(files, decal), mixer.load(() => { got++; tally(); })]);

  // ---- world
  await step(0.56, "Raising the mountain"); setLamps(track); haze(scene); const sky = buildSky(maps); scene.add(sky); scene.environment = skyLight(renderer, sky); scene.environmentIntensity = 1.75; const land = new Land(track); scene.add(buildTerrain(land, maps));
  await step(0.61, "Planting the hillside"); scene.add(buildPlants(land, maps)); await step(0.64, "Lighting the harbour"); scene.add(buildBay(land, maps)); await step(0.67, "Wetting the road"); const road = buildRoad(track, maps); scene.add(road.group, buildLamps(track));
  await step(0.70, "Opening the tunnel"); const sheet = signSheet(font); scene.add(buildTunnel(track, maps), buildBridge(track, maps, road.concrete), buildStart(track, maps, sheet, road.concrete), buildSigns(track, sheet)); scene.add(riders.group);
  const pool = new LampPool(track, scene, level >= 2 ? 1024 : 512), beam = headlamp(level >= 2 ? 1024 : 512), fx = new Effects(); scene.add(beam.group, fx.group); const fill = new THREE.PointLight("#8fb0e6", 3.2, 9, 1.6); scene.add(fill);
  const { pipe, dispose } = buildPipeline(renderer, scene, camera, level); off.push(dispose);

  // ---- race
  const race = new Race(track), rig = new Rig(camera, track), poses: Pose[] = RIDERS.map(() => newPose()), roads = RIDERS.map(() => new THREE.Matrix4()), controls = new Controls(), E = new THREE.Euler(), Qn = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3(), dir = new THREE.Vector3(); rig.calm = calm; if (calm) FX.blur.value = 0;
  let msg: HudFrame["message"] = null, msgT = 0, msgId = 0, grid = 0, shown = 0, knee = 0; const say = (text: string, sub?: string, t = 1.6) => { msg = { text, sub, id: ++msgId }; msgT = t; };
  const pose = (i: number, dt: number) => {
    const b = race.riders[i].bike, o = poses[i], f = sampleAt(track, b.s), r = place(track, b.s, b.d), e = (k: number) => 1 - Math.exp(-k * dt), hot = race.riders[i].input, straight = 1 - clamp(Math.abs(b.lean) * 3.2, 0, 1); o.lean = b.lean * 0.93; o.tuck += ((b.throttle > 0.5 && b.v > 24 ? 1 : 0) * straight - o.tuck) * e(5); o.brake += ((b.brake > 0.1 && b.v > 6 ? b.brake : 0) - o.brake) * e(8); o.steer += (clamp(-b.steer * 0.10 * (1 - b.v / 110) + (b.v < 8 ? b.steer * 0.35 : 0), -0.4, 0.4) - o.steer) * e(9);
    const wheelie = b.gear <= 2 && b.acc > 8.5 && b.v > 4 ? clamp((b.acc - 8.5) * 0.05 + b.boosting * 0.06, 0, 0.14) : b.boosting * 0.03 * straight, stoppie = b.acc < -10.4 && b.v > 9 ? -0.035 : 0; o.lift += (wheelie + stoppie - o.lift) * e(4.5); o.susF = b.susF; o.susR = b.susR; o.spin = b.spin; o.look += (clamp(sampleAt(track, b.s + 12 + b.v * 0.55).k * 34, -1, 1) - o.look) * e(6); o.bob = b.verge * Math.sin(b.dist * 3) * 0.05; void hot;
    roads[i].compose(P.set(r.x, r.y, r.z), Qn.setFromEuler(E.set(-Math.asin(f.ty), Math.atan2(f.tx, f.tz) + b.h * 0.85, -f.bank, "YXZ")), one); riders.set(i, roads[i], o);
  };
  const [s0, s1] = ZONES.stand, near = (s: number, a: number, b: number) => { const g0 = gap(track, a, s), g1 = gap(track, s, b); return g0 > 0 && g1 > 0 ? 0 : Math.min(Math.abs(g0), Math.abs(g1)); };
  const draw = (dt: number) => {
    const me = race.me.bike, st = useGame.getState(); U.time.value += dt; for (let i = 0; i < 8; i++) pose(i, dt);
    if (race.phase === "grid") { grid += dt; rig.orbit(me, grid); } else if (race.phase === "finished" && race.time - (race.me.done ?? 0) > 1.4) rig.orbit(me, (grid += dt), 1.15); else rig.ride(me, riders.world[0], dt);
    const helmet = rig.mode === 2 && race.phase !== "grid" && race.phase !== "finished"; riders.helmet(!helmet); sky.position.copy(camera.position); riders.flush(camera.position, level >= 3 ? 34 : 22); pool.update(me.s); beam.group.matrixAutoUpdate = false; beam.group.matrix.copy(riders.world[0]); beam.group.matrixWorldNeedsUpdate = true;
    const [t0, t1] = ZONES.tunnel, inT = clamp(Math.min(gap(track, t0, me.s), gap(track, me.s, t1)) / 16 + 0.5, 0, 1); U.tunnel.value = inT; U.sky.value = 1 - 0.965 * inT; U.speed.value = me.v; fill.position.copy(camera.position); fill.intensity = race.phase === "grid" ? 15 : 4.2; lights.value = race.lamps; fx.drift.value.set(Math.sin(rigYaw(me)) * me.v, 0, Math.cos(rigYaw(me)) * me.v); fx.flame.value = me.boosting; FX.blur.value = calm ? 0 : 0.42 * clamp(dt * 60, 0.5, 1.6);
    // Water, sparks and knee sliders
    if (dt > 0) for (let i = 0; i < 8; i++) { const b = race.riders[i].bike, d = Math.abs(b.dist - me.dist); if (d > 70) continue; const f = sampleAt(track, b.s); dir.set(f.tx, f.ty, f.tz); const g = clamp(Math.min(gap(track, t0, b.s), gap(track, b.s, t1)) / 25, 0, 1); fx.wheel(i, riders.world[i], dir, b.v, 1 - 0.92 * g, dt, i ? (d < 30 ? 55 : 24) : 95); if (b.scrape > 0.12 && b.v > 4) { const w = place(track, b.s, b.d + Math.sign(b.d) * 0.35, 0.5); fx.burst(P.set(w.x, w.y, w.z), dir, b.v, -Math.sign(b.d), Math.round(b.scrape * 7 * clamp(dt * 60, 0.5, 2))); } else if (i === 0 && Math.abs(b.lean) > 0.80 && b.v > 22 && (knee += dt) > 0.03) { knee = -Math.random() * 0.06; const w = place(track, b.s, b.d + Math.sign(b.lean) * 0.86, 0.05); fx.burst(P.set(w.x, w.y, w.z), dir, b.v * 0.6, -Math.sign(b.lean), 1); } }
    fx.flush(); if ((msgT -= dt) < 0) msg = null;
    const heard: Heard[] = race.riders.slice(1).map((r) => { const g = r.bike.dist - me.dist, x = r.bike.d - me.d; return { d: Math.hypot(g, x), side: x + (Math.abs(g) > 3 ? 0 : 0), v: r.bike.v, closing: clamp((me.v - r.bike.v) * Math.sign(g), -60, 60), rpm: r.bike.rpm }; }).sort((a, b) => a.d - b.d).slice(0, 3); mixer.update(me, { tunnel: inT, crowd: Math.max(0, 1 - near(me.s, s0, s1) / 220) * (1 - inT), helmet, rivals: heard, over: race.phase === "finished" });
    shown += (me.v * 3.6 - shown) * Math.min(1, dt * 16); if (hud.draw) hud.draw({ speed: shown, gear: race.phase === "grid" ? 0 : me.gear, rev: clamp((me.rpm - 2000) / 12200, 0, 1), boost: race.me.boost, charging: race.me.charge > 0.02, place: race.me.place, lap: clamp(me.lap + 1, 1, race.laps), laps: race.laps, time: race.me.done ?? race.time, lapTime: race.time - race.me.lapStart, dots: race.riders.map((r) => { const s = sampleAt(track, r.bike.s); return { x: s.x, z: s.z, me: r.i === 0, color: RIDERS[r.i].primary }; }), message: msg, lights: race.phase === "lights" ? race.lamps : 0, draft: me.draft }); void st;
  };
  const rigYaw = (b: { s: number }) => { const f = sampleAt(track, b.s); return Math.atan2(f.tx, f.tz); };
  const hear = () => { const ord = ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"]; for (const e of race.events) { if (e.type === "light") mixer.beep(392, 0.16, 0.2); else if (e.type === "go") { mixer.beep(784, 0.5, 0.24); say("GO", undefined, 1.2); useGame.setState({ phase: "racing" }); } else if (e.type === "shift") { mixer.play("shift", 0.34, 0.92 + Math.random() * 0.16); } else if (e.type === "bump") { if (!(e as { power: number }).power || Math.random() < 0.12) mixer.play("bump", 0.3 + 0.5 * (e.power ?? 0), 0.9 + Math.random() * 0.2, -(e.side ?? 0) * 0.5); rig.kick(0.18 + 0.3 * (e.power ?? 0)); } else if (e.type === "scrape") { mixer.play("bump", clamp(e.power ?? 0, 0.2, 0.9), 0.8 + Math.random() * 0.2, -(e.side ?? 0) * 0.6); rig.kick(clamp(e.power ?? 0, 0.2, 1)); } else if (e.type === "boost") mixer.play("boost", 0.7, 0.97 + Math.random() * 0.06); else if (e.type === "near") mixer.play("near", 0.6, 1, -(e.side ?? 0) * 0.7); else if (e.type === "pass") { mixer.beep(587.3, 0.07, 0.07); say(ord[e.n ?? 1], "Position gained", 1.3); } else if (e.type === "lap") { mixer.beep(880, 0.12, 0.12); say(e.n === race.laps ? "FINAL LAP" : `LAP ${e.n}`, race.me.laps.length ? clock(race.me.laps[race.me.laps.length - 1]) : undefined, 2.4); } else if (e.type === "finish") { mixer.beep(1174.7, 0.5, 0.16); say(race.me.place === 1 ? "YOU WIN" : ord[race.me.place], undefined, 2.2); rig.release(); setTimeout(results, 1900); } } race.events.length = 0; };
  const results = () => { if (race.phase !== "finished") return; const all = race.standings(); useGame.setState({ phase: "finished", best: race.best, results: all.map((r, i) => ({ place: i + 1, name: r.info.name, no: r.info.no, you: r.i === 0, time: r.time, gap: r.gap, color: r.info.primary })) }); if (all.some((r) => r.time === null)) setTimeout(results, 900); };

  // ---- shaders and first frames, before the curtain goes up
  await step(0.74, "Polishing the paint"); rig.orbit(race.me.bike, 0); draw(0); await renderer.compileAsync(scene, camera, null, ((e: { loaded?: number; total?: number }) => { if (e?.total) store.load(0.74 + 0.16 * ((e.loaded ?? 0) / e.total), "Polishing the paint"); }) as never);
  const look = [race.me.bike.s, 60, 460, 860, 960, 1120, 1420, 1700, 2010, 2290, 2560, 2900], keep = race.me.bike.s; rig.cut = true; for (let i = 0; i < look.length; i++) { race.me.bike.s = look[i]; rig.cut = true; race.phase = "racing"; pool.update(look[i]); draw(0); race.phase = "grid"; pipe.render(); await step(0.90 + 0.09 * ((i + 1) / look.length), "Final checks"); } race.me.bike.s = keep; race.events.length = 0; draw(0); U.time.value = 0;
  const queue = (renderer.backend as unknown as { device?: { queue?: { onSubmittedWorkDone?: () => Promise<void> } } }).device?.queue, flush = () => queue?.onSubmittedWorkDone?.() ?? Promise.resolve(); await flush(); const a0 = performance.now(); for (let i = 0; i < 3; i++) pipe.render(); await flush(); const cost = (performance.now() - a0) / 3; if (!q.has("dpr") && cost > 15) { dpr = Math.max(0.6, dpr * Math.sqrt(13 / cost)); renderer.setPixelRatio(dpr); }

  // ---- loop: equal slices of the real frame time, so nothing judders against the screen
  let last = -1, slow = 0, fast = 0, frames = 0, settle = 90, manual = q.has("step"); const base = dpr;
  const advance = (dt: number) => { const st = useGame.getState(); if (!st.paused) { const n = Math.max(1, Math.round(dt / DT)), h = dt / n, inp = controls.read(); if (race.me.done !== null) race.events.length = Math.min(race.events.length, 40); const slowmo = race.phase === "finished" ? clamp(0.35 + (race.time - (race.me.done ?? 0)) * 0.35, 0.35, 1) : 1; for (let i = 0; i < n; i++) race.step(inp, h * slowmo); hear(); draw(dt * slowmo); } };
  const tick = (t: number) => {
    if (manual) return; const raw = last < 0 ? 1 / 60 : (t - last) / 1000; last = t; if (raw <= 0) return; advance(Math.min(raw, 1 / 18)); pipe.render(); frames++;
    // Quality follows the frame rate: resolution comes down a notch when it slips, and creeps back when there is room
    if (settle-- > 0 || document.hidden || q.has("dpr")) return; if (raw > 1 / 52) slow++; else if (raw < 1 / 57) fast++; if (slow + fast >= 90) { if (slow > 30 && dpr > 0.62) { dpr = Math.max(0.6, dpr * 0.88); renderer.setPixelRatio(dpr); settle = 45; } else if (slow === 0 && dpr < base * 0.98) { dpr = Math.min(base, dpr * 1.05); renderer.setPixelRatio(dpr); settle = 240; } slow = fast = 0; }
  };
  const size = () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight, false); if (useGame.getState().paused) pipe.render(); }; addEventListener("resize", size); off.push(() => removeEventListener("resize", size));

  // ---- what the keys do
  actions.go = () => { void mixer.wake(); if (race.phase === "grid" && useGame.getState().phase === "ready") { race.start(); rig.release(); useGame.setState({ phase: "lights" }); } };
  actions.restart = () => { void mixer.wake(); race.reset(); rig.cut = true; rig.shake = 0; grid = 0; msg = null; race.start(); useGame.setState({ phase: "lights", paused: false, results: [] }); mixer.pause(false); last = -1; };
  actions.pause = (on) => { const s = useGame.getState(); if (s.phase !== "racing" && s.phase !== "lights") return; const p = on ?? !s.paused; if (p === s.paused) return; useGame.setState({ paused: p }); mixer.pause(p); controls.release(); last = -1; };
  actions.mute = (on) => { const m = on ?? !useGame.getState().muted; useGame.setState({ muted: m }); mixer.mute(m); }; actions.view = () => { rig.mode = (rig.mode + 1) % 3; rig.cut = true; useGame.setState({ camera: rig.mode }); };
  actions.reset = () => { const b = race.me.bike; b.d *= 0.2; b.h = 0; b.lean = b.leanV = b.steer = 0; b.v = Math.min(b.v, 14); b.scrape = 0; rig.cut = true; };
  controls.tap = (c) => { const s = useGame.getState(); if (c === "Hidden") { actions.pause(true); return; } if (c === "KeyM") { actions.mute(); return; } if (c === "KeyC") { actions.view(); return; } if (c === "Escape" || c === "KeyP") { actions.pause(); return; } if (s.paused) { if (c === "KeyR") actions.restart(); else if (c === "Enter" || c === "PadA") actions.pause(false); return; } if (s.phase === "ready") { actions.go(); return; } if (s.phase === "finished" && (c === "KeyR" || c === "Enter" || c === "PadA")) { actions.restart(); return; } if (c === "KeyR" && s.phase === "racing") actions.reset(); };
  off.push(controls.attach()); touchControls.current = controls;
  (window as unknown as { __game: unknown }).__game = { race, mixer, renderer, camera, U, rig, controls, frames: () => frames, dpr: () => dpr, info: () => ({ phase: useGame.getState().phase, backend: gpu ? "webgpu" : "webgl2", level, dpr, cost, draws: renderer.info.render.drawCalls, tris: renderer.info.render.triangles, frames }), hold: (on: boolean) => { manual = on; last = -1; }, step: (sec: number, fps = 60) => { for (let i = 0; i < Math.round(sec * fps); i++) advance(1 / fps); }, render: () => pipe.render() };
  store.load(1, "Ready"); await breathe(); controls.enabled = true; useGame.setState({ phase: "ready", touch: small }); renderer.setAnimationLoop(tick); off.push(() => renderer.setAnimationLoop(null));
  return () => off.reverse().forEach((f) => f());
}

export const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`;
