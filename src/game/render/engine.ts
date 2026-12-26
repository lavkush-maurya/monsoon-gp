import * as THREE from "three/webgpu";
import { Mixer, type Heard } from "../audio/mixer";
import { RIDERS } from "../config";
import { touchControls } from "../controls";
import { Controls } from "../input";
import { Pace, plan, split } from "../pace";
import { DT } from "../sim/bike";
import { Race } from "../sim/race";
import { buildTrack, gap, place, sampleAt, ZONES } from "../sim/track";
import { actions, hud, useGame, type HudFrame } from "../store";
import { Rig } from "./camera";
import { Effects } from "./fx";
import { Dash } from "./dash";
import { Detail } from "./detail";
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
  await step(0.02, "Starting the engine"); const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: "high-performance", forceWebGL: q.has("webgl") }); await renderer.init(); renderer.frameAutoUpdate = false; off.push(() => renderer.dispose());
  const gpu = !!(renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend, small = matchMedia("(pointer: coarse)").matches, full = q.has("dpr") ? Number(q.get("dpr")) : Math.min(devicePixelRatio || 1, small ? 1.25 : 2), easy = Math.min(1, 1.5 / full); let level = (q.has("q") ? Number(q.get("q")) : small ? 1 : gpu ? 3 : 2) as Level, dpr = full; const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.setPixelRatio(dpr); renderer.setSize(innerWidth, innerHeight, false);

  // ---- files: textures, models, sound and type all count towards the bar
  let asked = 0, got = 0; const files = new THREE.LoadingManager(), tally = () => store.load(0.05 + 0.5 * (got / Math.max(asked, 38)), got < 14 ? "Laying the tarmac" : got < 26 ? "Rolling out the bikes" : "Tuning the engines"); files.itemStart = ((f) => (u: string) => { asked++; f.call(files, u); })(files.itemStart); files.itemEnd = ((f) => (u: string) => { got++; tally(); f.call(files, u); })(files.itemEnd);
  const font = getComputedStyle(document.body).fontFamily, mixer = new Mixer(); off.push(() => mixer.dispose()); await Promise.allSettled([document.fonts.load(`900 40px ${font}`), document.fonts.load(`italic 900 40px ${font}`)]);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.12, 4200), track = buildTrack(), riders = new Riders(U.sky), decal = decalSheet(font, RIDERS.map((r) => r.no)); asked += 25;
  const [maps] = await Promise.all([loadMaps(files), riders.load(files, decal), mixer.load(() => { got++; tally(); })]);

  // ---- world
  await step(0.56, "Raising the mountain"); setLamps(track); haze(scene); const sky = buildSky(maps); scene.add(sky); scene.environment = skyLight(renderer, sky); scene.environmentIntensity = 1.75; const land = new Land(track), detail = new Detail(); scene.add(buildTerrain(land, maps));
  await step(0.61, "Planting the hillside"); scene.add(buildPlants(land, maps, detail)); await step(0.64, "Lighting the harbour"); scene.add(buildBay(land, maps)); await step(0.67, "Wetting the road"); const road = buildRoad(track, maps); scene.add(road.group, buildLamps(track));
  await step(0.70, "Opening the tunnel"); const sheet = signSheet(font); scene.add(buildTunnel(track, maps), buildBridge(track, maps, road.concrete), buildStart(track, maps, sheet, road.concrete, detail), buildSigns(track, sheet)); scene.add(riders.group);
  const pool = new LampPool(track, scene, level >= 2 ? 1024 : 512), beam = headlamp(level >= 2 ? 1024 : 512), fx = new Effects(maps.noise); scene.add(beam.group, fx.group); const fill = new THREE.PointLight("#8fb0e6", 3.2, 9, 1.6), dash = new Dash(font); scene.add(fill, dash.group);
  let lens = buildPipeline(renderer, scene, camera, level), count = 0; off.push(() => lens.dispose()); const paint = () => { renderer.updateFrame(); FX.frame.value = ++count % 1024; lens.pipe.render(); };

  // ---- race
  const race = new Race(track), rig = new Rig(camera, track), poses: Pose[] = RIDERS.map(() => newPose()), roads = RIDERS.map(() => new THREE.Matrix4()), controls = new Controls(), E = new THREE.Euler(), Qn = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3(), dir = new THREE.Vector3(); rig.calm = calm;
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
    const helmet = rig.mode === 2 && race.phase !== "grid" && race.phase !== "finished"; riders.helmet(!helmet); sky.position.copy(camera.position); detail.update(camera.position); riders.flush(camera.position, level >= 3 ? 34 : 22); pool.update(me.s); beam.group.matrixAutoUpdate = false; beam.group.matrix.copy(riders.world[0]); beam.group.matrixWorldNeedsUpdate = true;
    const [t0, t1] = ZONES.tunnel, inT = clamp(Math.min(gap(track, t0, me.s), gap(track, me.s, t1)) / 16 + 0.5, 0, 1); U.tunnel.value = inT; U.sky.value = 1 - 0.965 * inT; U.speed.value = me.v; fill.position.copy(camera.position); fill.intensity = race.phase === "grid" ? 15 : helmet ? 0.16 : 4.2; dash.update(helmet, riders.world[0], () => ({ speed: me.v * 3.6, gear: me.gear, rev: clamp((me.rpm - 2000) / 12200, 0, 1), boost: race.me.boost, lap: clamp(me.lap + 1, 1, race.laps), time: clock(Math.max(0, race.time)), place: race.me.place }), dt); lights.value = race.lamps; { const want = race.phase === "grid" ? 0.25 : race.phase === "lights" ? 0.45 + race.lamps * 0.08 : race.phase === "finished" ? 1 : near(me.s, s0, s1) < 160 ? 1 : 0.3; U.cheer.value += (want - U.cheer.value) * (1 - Math.exp(-dt * 1.6)); } fx.drift.value.set(Math.sin(rigYaw(me)) * me.v, 0, Math.cos(rigYaw(me)) * me.v); fx.flame.value = me.boosting; FX.shutter.value = calm || dt <= 0 ? 0 : clamp(1 / 75 / dt, 0.3, 1.7);
    // Water, sparks and knee sliders
    if (dt > 0) for (let i = 0; i < 8; i++) { const b = race.riders[i].bike, d = Math.abs(b.dist - me.dist); if (d > 70) continue; const f = sampleAt(track, b.s); dir.set(f.tx, f.ty, f.tz); const g = clamp(Math.min(gap(track, t0, b.s), gap(track, b.s, t1)) / 25, 0, 1); fx.wheel(i, riders.world[i], dir, b.v, 1 - 0.92 * g, dt, i ? (d < 30 ? 110 : 45) : 200); if (b.scrape > 0.12 && b.v > 4) { const w = place(track, b.s, b.d + Math.sign(b.d) * 0.35, 0.5); fx.burst(P.set(w.x, w.y, w.z), dir, b.v, -Math.sign(b.d), Math.round(b.scrape * 7 * clamp(dt * 60, 0.5, 2))); } else if (i === 0 && Math.abs(b.lean) > 0.80 && b.v > 22 && (knee += dt) > 0.03) { knee = -Math.random() * 0.06; const w = place(track, b.s, b.d + Math.sign(b.lean) * 0.86, 0.05); fx.burst(P.set(w.x, w.y, w.z), dir, b.v * 0.6, -Math.sign(b.lean), 4); } }
    fx.flush(); if ((msgT -= dt) < 0) msg = null;
    const heard: Heard[] = race.riders.slice(1).map((r) => { const g = r.bike.dist - me.dist, x = r.bike.d - me.d; return { d: Math.hypot(g, x), side: x + (Math.abs(g) > 3 ? 0 : 0), v: r.bike.v, closing: clamp((me.v - r.bike.v) * Math.sign(g), -60, 60), rpm: r.bike.rpm }; }).sort((a, b) => a.d - b.d).slice(0, 3); mixer.update(me, { tunnel: inT, crowd: Math.max(0, 1 - near(me.s, s0, s1) / 220) * (1 - inT), helmet, rivals: heard, over: race.phase === "finished" });
    shown += (me.v * 3.6 - shown) * Math.min(1, dt * 16); if (hud.draw) hud.draw({ speed: shown, gear: race.phase === "grid" ? 0 : me.gear, rev: clamp((me.rpm - 2000) / 12200, 0, 1), boost: race.me.boost, charging: race.me.charge > 0.02, place: race.me.place, lap: clamp(me.lap + 1, 1, race.laps), laps: race.laps, time: race.me.done ?? race.time, lapTime: race.time - race.me.lapStart, dots: race.riders.map((r) => { const s = sampleAt(track, r.bike.s); return { x: s.x, z: s.z, me: r.i === 0, color: RIDERS[r.i].primary }; }), message: msg, lights: race.phase === "lights" ? race.lamps : 0, draft: me.draft }); void st;
  };
  const rigYaw = (b: { s: number }) => { const f = sampleAt(track, b.s); return Math.atan2(f.tx, f.tz); };
  const hear = () => { const ord = ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"]; for (const e of race.events) { if (e.type === "light") mixer.beep(392, 0.16, 0.2); else if (e.type === "go") { mixer.beep(784, 0.5, 0.24); say("GO", undefined, 1.2); useGame.setState({ phase: "racing" }); } else if (e.type === "shift") { mixer.play("shift", 0.34, 0.92 + Math.random() * 0.16); } else if (e.type === "bump") { if (!(e as { power: number }).power || Math.random() < 0.12) mixer.play("bump", 0.3 + 0.5 * (e.power ?? 0), 0.9 + Math.random() * 0.2, -(e.side ?? 0) * 0.5); rig.kick(0.18 + 0.3 * (e.power ?? 0)); } else if (e.type === "scrape") { mixer.play("bump", clamp(e.power ?? 0, 0.2, 0.9), 0.8 + Math.random() * 0.2, -(e.side ?? 0) * 0.6); rig.kick(clamp(e.power ?? 0, 0.2, 1)); } else if (e.type === "boost") mixer.play("boost", 0.7, 0.97 + Math.random() * 0.06); else if (e.type === "near") mixer.play("near", 0.6, 1, -(e.side ?? 0) * 0.7); else if (e.type === "pass") { mixer.beep(587.3, 0.07, 0.07); say(ord[e.n ?? 1], "Position gained", 1.3); } else if (e.type === "lap") { mixer.beep(880, 0.12, 0.12); say(e.n === race.laps ? "FINAL LAP" : `LAP ${e.n}`, race.me.laps.length ? clock(race.me.laps[race.me.laps.length - 1]) : undefined, 2.4); } else if (e.type === "finish") { mixer.beep(1174.7, 0.5, 0.16); say(race.me.place === 1 ? "YOU WIN" : ord[race.me.place], undefined, 2.2); rig.release(); setTimeout(results, 1900); } } race.events.length = 0; };
  const results = () => { if (race.phase !== "finished") return; const all = race.standings(); useGame.setState({ phase: "finished", best: race.best, results: all.map((r, i) => ({ place: i + 1, name: r.info.name, no: r.info.no, you: r.i === 0, time: r.time, gap: r.gap, color: r.info.primary })) }); if (all.some((r) => r.time === null)) setTimeout(results, 900); };

  // ---- shaders and first frames, before the curtain goes up. Everything is drawn once, in view or not, so nothing is left to prepare during the race
  const queue = (renderer.backend as unknown as { device?: { queue?: { onSubmittedWorkDone?: () => Promise<void> } } }).device?.queue, gl = (renderer.backend as unknown as { gl?: WebGL2RenderingContext }).gl, flush = async () => { if (queue?.onSubmittedWorkDone) return queue.onSubmittedWorkDone(); if (!gl) return; const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!; gl.flush(); while (gl.clientWaitSync(s, 0, 0) === gl.TIMEOUT_EXPIRED) await new Promise((r) => setTimeout(r, 0)); gl.deleteSync(s); };
  const prepare = async (from: number, to: number) => {
    const was: [THREE.Object3D, boolean, boolean][] = []; scene.traverse((o) => { was.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
    const build = renderer.compileAsync, host = renderer as unknown as Record<string, unknown>; lens.size();
    for (const [i, p] of lens.passes.entries()) { host.compileAsync = (a: THREE.Scene, b: THREE.Camera) => build.call(renderer, a, b, null, (e) => { if (e.total) store.load(from + (to - from) * (0.45 * (i + e.loaded / e.total)), "Polishing the paint"); }); renderer.transparent = p.transparent; await p.compileAsync(renderer); } renderer.transparent = true; delete host.compileAsync;
    await step(from + (to - from) * 0.92, "Final checks"); paint(); await flush(); for (const [o, v, f] of was) { o.visible = v; o.frustumCulled = f; }
  };
  /** Average milliseconds per frame with the graphics card kept busy, at a share of full width. */
  const gauge = async (k: number) => { renderer.setPixelRatio(full * k); const run = async (n: number) => { const a = performance.now(); for (let i = 0; i < n; i++) paint(); await flush(); return (performance.now() - a) / n; }; await run(1); const one = await run(1); if (one > 60) return one; await run(4); return run(10); };
  await step(0.74, "Polishing the paint"); rig.orbit(race.me.bike, 0); draw(0); await prepare(0.74, 0.97); draw(0);
  let cost = { fixed: 0, pixels: 0 };
  for (;;) { const whole = await gauge(1); cost = split(whole, await gauge(0.6), 0.36); const p = plan(1000 / 60, cost, easy); if (q.has("q") || level === 0 || (p.every === 1 && p.scale * full >= Math.min(1, full))) break; level = Math.max(0, level - (whole > 45 ? 2 : 1)) as Level; const old = lens; lens = buildPipeline(renderer, scene, camera, level); old.dispose(); await prepare(0.97, 0.99); }
  let stale = false; const pace = new Pace(q.has("dpr") ? { fixed: 0, pixels: 0 } : cost, (k) => { renderer.setPixelRatio((dpr = full * k)); stale = true; }, q.has("dpr") ? 1 : easy);
  if (!q.has("dpr")) dpr = full * plan(1000 / 60, cost, easy).scale; renderer.setPixelRatio(dpr); U.time.value = 0; race.events.length = 0; draw(0); paint(); pace.scale = dpr / full;

  // ---- loop
  let frames = 0, manual = q.has("step"); const tick = (t: number) => { if (manual) return; const dt = pace.tick(t); if (dt > 0 && !(useGame.getState().paused && frames > 0)) { advance(dt); paint(); frames++; } else if (stale) paint(); stale = false; };
  const advance = (dt: number) => { const st = useGame.getState(); if (!st.paused) { const n = Math.max(1, Math.round(dt / DT)), h = dt / n, inp = controls.read(); if (race.me.done !== null) race.events.length = Math.min(race.events.length, 40); const slowmo = race.phase === "finished" ? clamp(0.35 + (race.time - (race.me.done ?? 0)) * 0.35, 0.35, 1) : 1; for (let i = 0; i < n; i++) race.step(inp, h * slowmo); hear(); draw(dt * slowmo); } };
  const size = () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight, false); if (useGame.getState().paused) paint(); }; addEventListener("resize", size); off.push(() => removeEventListener("resize", size));

  // ---- what the keys do
  actions.go = () => { void mixer.wake(); if (race.phase === "grid" && useGame.getState().phase === "ready") { race.start(); rig.release(); useGame.setState({ phase: "lights" }); } };
  actions.restart = () => { void mixer.wake(); race.reset(); rig.cut = true; rig.shake = 0; grid = 0; msg = null; race.start(); useGame.setState({ phase: "lights", paused: false, results: [] }); mixer.pause(false); pace.restart(); };
  actions.pause = (on) => { const s = useGame.getState(); if (s.phase !== "racing" && s.phase !== "lights") return; const p = on ?? !s.paused; if (p === s.paused) return; useGame.setState({ paused: p }); mixer.pause(p); controls.release(); pace.restart(); };
  actions.mute = (on) => { const m = on ?? !useGame.getState().muted; useGame.setState({ muted: m }); mixer.mute(m); }; actions.view = () => { rig.mode = (rig.mode + 1) % 3; rig.cut = true; useGame.setState({ camera: rig.mode }); };
  actions.reset = () => { const b = race.me.bike; b.d *= 0.2; b.h = 0; b.lean = b.leanV = b.steer = 0; b.v = Math.min(b.v, 14); b.scrape = 0; rig.cut = true; };
  controls.tap = (c) => { const s = useGame.getState(); if (c === "Hidden") { actions.pause(true); return; } if (c === "KeyM") { actions.mute(); return; } if (c === "KeyC") { actions.view(); return; } if (c === "Escape" || c === "KeyP") { actions.pause(); return; } if (s.paused) { if (c === "KeyR") actions.restart(); else if (c === "Enter" || c === "PadA") actions.pause(false); return; } if (s.phase === "ready") { actions.go(); return; } if (s.phase === "finished" && (c === "KeyR" || c === "Enter" || c === "PadA")) { actions.restart(); return; } if (c === "KeyR" && s.phase === "racing") actions.reset(); };
  off.push(controls.attach()); touchControls.current = controls;
  (window as unknown as { __game: unknown }).__game = { race, mixer, renderer, camera, U, rig, controls, frames: () => frames, dpr: () => dpr, scene, FX, pace, flush, paint, gauge: async (k = 1) => { const ms = await gauge(k); renderer.setPixelRatio(dpr); return ms; }, info: () => ({ phase: useGame.getState().phase, backend: gpu ? "webgpu" : "webgl2", level, dpr, cost, beat: pace.beat, every: pace.every, draws: renderer.info.render.drawCalls, tris: renderer.info.render.triangles, frames }), hold: (on: boolean) => { manual = on; pace.restart(); }, step: (sec: number, fps = 60) => { for (let i = 0; i < Math.round(sec * fps); i++) advance(1 / fps); }, render: paint };
  store.load(1, "Ready"); await breathe(); controls.enabled = true; useGame.setState({ phase: "ready", touch: small }); renderer.setAnimationLoop(tick); off.push(() => renderer.setAnimationLoop(null));
  return () => off.reverse().forEach((f) => f());
}

export const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`;
