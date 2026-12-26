import * as THREE from "three/webgpu";
import { attribute, float, length, smoothstep, uv, vec3 } from "three/tsl";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BIKE_IDS, type BikeId } from "../bikes";
import type { RiderInfo } from "../config";
import { FILES } from "../store";
import { models } from "./glb";
import { SHADE } from "./lights";
import { now } from "./look";
import { bikeMaterials, DecalSheet, riderMaterials, SEATS, Wardrobe } from "./materials";
import { U } from "./shading";

type Bones = { bones: string[]; parent: (number | null)[]; head: Record<string, number[]>; SH: number[]; EL: number[]; WR: number[]; HA: number[]; HI: number[]; KN: number[]; AN: number[]; pelvis: number[]; neck: number[]; hinge: number[] };
export type Pose = { lean: number; lift: number; steer: number; tuck: number; brake: number; susF: number; susR: number; spin: number; look: number; bob: number };
export const newPose = (): Pose => ({ lean: 0, lift: 0, steer: 0, tuck: 0, brake: 0, susF: 0, susR: 0, spin: 0, look: 0, bob: 0 });
type V3 = [number, number, number];
/** How you sit on each machine, as moves away from the superbike's crouch, and what the helmet view needs to know. */
type Fit = { hand: V3; foot: V3; hip: V3; back: number; roll: number; tuck: number; rake: number; wheels: [number, number]; eye: V3; dash: V3; face: number };
const deg = Math.PI / 180;
export const FIT: Record<BikeId, Fit> = {
  super: { hand: [0, 0, 0], foot: [0, 0, 0], hip: [0, 0, 0], back: 0, roll: 0, tuck: 1, rake: 24 * deg, wheels: [1.085, 1], eye: [0, 1.325, -0.075], dash: [0, 1.004, 0.476], face: 0.62 },
  naked: { hand: [0.045, 0.150, -0.060], foot: [0, -0.007, 0.065], hip: [0, -0.015, 0.040], back: 20 * deg, roll: 0.14, tuck: 0.6, rake: 24 * deg, wheels: [1.085, 1], eye: [0, 1.445, -0.150], dash: [0, 1.070, 0.435], face: 0.757 },
  cafe: { hand: [0.015, 0.030, 0.010], foot: [0, -0.022, -0.015], hip: [0, -0.040, 0], back: 6 * deg, roll: 0.08, tuck: 0.85, rake: 25 * deg, wheels: [1.022, 1], eye: [0, 1.335, -0.090], dash: [0, 1.004, 0.446], face: 0.62 },
  adv: { hand: [0.118, 0.265, -0.102], foot: [0, -0.052, 0.195], hip: [0, 0.012, 0.070], back: 36 * deg, roll: 0.18, tuck: 0.35, rake: 26 * deg, wheels: [0.926, 0.982], eye: [0, 1.555, -0.215], dash: [0, 1.195, 0.440], face: 0.381 },
};
const V = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]), MX = (v: THREE.Vector3) => new THREE.Vector3(-v.x, v.y, v.z), ease = (x: number) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

type Limb = { a: THREE.Bone; b: THREE.Bone; c: THREE.Bone; A: THREE.Vector3; B: THREE.Vector3; C: THREE.Vector3; l1: number; l2: number };
/** One rider: skeleton solved every frame so hands stay on the grips and boots on the pegs while the body moves. */
class Body {
  bones: THREE.Bone[] = []; skeleton: THREE.Skeleton; root = new THREE.Group(); by: Record<string, THREE.Bone> = {}; limbs: { arm: Limb[]; leg: Limb[] }; rest: Record<string, THREE.Vector3> = {};
  constructor(public rig: Bones) {
    rig.bones.forEach((n, i) => { const b = new THREE.Bone(); b.name = n; this.bones.push(b); this.by[n] = b; this.rest[n] = V(rig.head[n]); const p = rig.parent[i]; if (p === null) { b.position.copy(this.rest[n]); this.root.add(b); } else { b.position.copy(this.rest[n]).sub(this.rest[rig.bones[p]]); this.bones[p].add(b); } });
    this.root.updateMatrixWorld(true); this.skeleton = new THREE.Skeleton(this.bones);
    const limb = (n: string[], P: number[][], side: number): Limb => { const m = (v: number[]) => (side < 0 ? MX(V(v)) : V(v)), [A, B, C] = P.map(m), s = side < 0 ? "R" : "L"; return { a: this.by[n[0] + s], b: this.by[n[1] + s], c: this.by[n[2] + s], A, B, C, l1: A.distanceTo(B), l2: B.distanceTo(C) }; };
    this.limbs = { arm: [1, -1].map((s) => limb(["arm", "fore", "hand"], [rig.SH, rig.EL, rig.WR], s)), leg: [1, -1].map((s) => limb(["thigh", "shin", "foot"], [rig.HI, rig.KN, rig.AN], s)) };
  }
  private e = new THREE.Euler();
  /** Aim a two-bone limb: from its (moved) root to the target, bending towards pole. All in bike space. */
  solve(L: Limb, target: THREE.Vector3, pole: THREE.Vector3, keep: THREE.Quaternion) {
    const P = L.a.parent!, pm = P.matrixWorld, inv = new THREE.Matrix4().copy(this.root.matrixWorld).invert(), a = L.a.position.clone().applyMatrix4(pm).applyMatrix4(inv), d = target.clone().sub(a), D = Math.min(d.length(), (L.l1 + L.l2) * 0.9985); d.normalize();
    const x = (L.l1 * L.l1 - L.l2 * L.l2 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, L.l1 * L.l1 - x * x)), p = pole.clone(); p.addScaledVector(d, -p.dot(d)).normalize(); const k = a.clone().addScaledVector(d, x).addScaledVector(p, h), end = a.clone().addScaledVector(d, D);
    const basis = (u: THREE.Vector3, w: THREE.Vector3) => { const y = u.clone().normalize(), z = w.clone().addScaledVector(y, -w.dot(y)).normalize(), xx = new THREE.Vector3().crossVectors(y, z); return new THREE.Matrix4().makeBasis(xx, y, z); };
    const rp = L.B.clone().sub(L.A.clone().add(L.C).multiplyScalar(0.5)), np = k.clone().sub(a.clone().add(end).multiplyScalar(0.5)), rot = (u0: THREE.Vector3, u1: THREE.Vector3) => new THREE.Quaternion().setFromRotationMatrix(basis(u1, np).multiply(basis(u0, rp).invert()));
    const qa = rot(L.B.clone().sub(L.A), k.clone().sub(a)), qb = rot(L.C.clone().sub(L.B), end.clone().sub(k)), pq = P.getWorldQuaternion(new THREE.Quaternion()), rq = this.root.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(pq);
    L.a.quaternion.copy(rq.clone().invert().multiply(qa)); L.b.quaternion.copy(qa.clone().invert().multiply(qb)); L.c.quaternion.copy(qb.clone().invert().multiply(keep));
  }
  pose(p: Pose, bars: THREE.Matrix4, fit: Fit) {
    const L = Math.max(-1, Math.min(1, p.lean / 0.92)), k = ease(Math.abs(L)) * Math.sign(L), a = Math.abs(k), t = p.tuck * (1 - a) * fit.tuck, b = p.brake * (1 - a * 0.6), up = fit.back * (1 - t * 0.35), B = this.by, r = this.rest, H = fit.hip;
    // Hips slide off the inside of the seat, the chest follows lower and further, the head leads and stays level
    B.pelvis.position.set(r.pelvis.x + k * 0.135, r.pelvis.y + H[1] - a * 0.040 + b * 0.030 - t * 0.012, r.pelvis.z + H[2] + a * 0.03 - t * 0.055 - b * 0.02); B.pelvis.quaternion.setFromEuler(this.e.set(t * 0.13 - b * 0.12 + a * 0.05 - up * 0.36, k * 0.20, -k * 0.24, "YXZ"));
    B.spine.quaternion.setFromEuler(this.e.set(t * 0.16 - b * 0.10 + a * 0.10 - up * 0.34, k * 0.06, -k * 0.16, "YXZ")); B.chest.quaternion.setFromEuler(this.e.set(t * 0.17 - b * 0.12 + a * 0.12 + p.bob * 0.4 - up * 0.30, k * 0.12, -k * 0.13, "YXZ"));
    B.head.quaternion.setFromEuler(this.e.set(-t * 0.40 + b * 0.22 - a * 0.16 + up * 0.94, k * 0.10 + p.look * 0.55, k * 0.10 - p.lean * 0.42, "YXZ")); this.root.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) { const s = i ? -1 : 1, inner = Math.max(0, k * s), arm = this.limbs.arm[i], leg = this.limbs.leg[i], id = new THREE.Quaternion(), h = fit.hand, f = fit.foot, wide = h[0] * 2.4;
      const g = arm.C.clone().add(new THREE.Vector3(s * h[0], h[1], h[2])).applyMatrix4(bars), q = new THREE.Quaternion().setFromRotationMatrix(bars).multiply(id.clone().setFromEuler(this.e.set(0, 0, s * fit.roll))); this.solve(arm, g, new THREE.Vector3(s * (0.85 + inner * 0.35 - t * 0.35 + wide), -0.22 - t * 0.35 - inner * 0.1 + b * 0.35 - h[1] * 1.2, -0.30 - t * 0.2), q);
      this.solve(leg, leg.C.clone().add(new THREE.Vector3(s * (inner * 0.018 + f[0]), f[1], f[2])), new THREE.Vector3(s * (0.30 + inner * 1.55), -0.10 - inner * 0.42 + fit.back * 0.5, 1.0 - inner * 0.35), id.setFromEuler(this.e.set(0, s * inner * 0.22, 0))); }
  }
}

type Mount = { mesh: THREE.InstancedMesh | THREE.Mesh; node: string }; type Part = { geo: THREE.BufferGeometry; mat: string; node: string };
const NODES = ["chassis", "steer", "swing", "wheelR", "wheelF"];
/** Far away nobody sees a wheel turn, so a whole bike becomes one piece per material: a quarter of the drawing for the same picture. `all` ignores materials too, for shadows. */
function fuse(list: Part[], at: Record<string, THREE.Vector3>, all: boolean): Part[] {
  const home: Record<string, THREE.Vector3> = { chassis: new THREE.Vector3(), steer: at.steer, swing: at.swing, wheelR: at.swing.clone().add(at.wheelR), wheelF: at.steer.clone().add(at.wheelF) }, lots = new Map<string, THREE.BufferGeometry[]>(), keep = all ? ["position", "normal"] : ["position", "normal", "uv", "_ao", "_paint", "color"];
  for (const p of list) { const g = new THREE.BufferGeometry(), n = p.geo.getAttribute("position").count; for (const k of keep) { const a = p.geo.getAttribute(k), size = k === "uv" ? 2 : k === "position" || k === "normal" ? 3 : 4, f = new Float32Array(n * size).fill(k === "_ao" || k === "color" ? 1 : 0); if (a) for (let i = 0; i < n; i++) for (let c = 0; c < Math.min(size, a.itemSize); c++) f[i * size + c] = a.getComponent(i, c); g.setAttribute(k, new THREE.BufferAttribute(f, size)); } g.setIndex(Array.from(p.geo.getIndex()!.array)); const o = home[p.node]; g.translate(o.x, o.y, o.z); const k = all ? "all" : p.mat; (lots.get(k) ?? lots.set(k, []).get(k)!).push(g); }
  return [...lots].map(([mat, gs]) => ({ geo: gs.length > 1 ? mergeGeometries(gs)! : gs[0], mat, node: "chassis" }));
}
/** One kind of bike at one level of detail, drawn for everyone who rides it. Colours follow whichever rider sits in each slot. */
class Pack {
  mounts: Mount[] = []; list: number[] = []; rid = new THREE.InstancedBufferAttribute(new Float32Array(SEATS), 1);
  fill(list: number[]) {
    for (const m of this.mounts) { m.mesh.visible = list.length > 0; (m.mesh as THREE.InstancedMesh).count = Math.max(1, list.length); }
    if (list.length === this.list.length && list.every((v, i) => v === this.list[i])) return; this.list = list.slice(); list.forEach((r, i) => this.rid.setX(i, r)); this.rid.needsUpdate = true;
  }
}
/** Where a bike blocks the light of the sky: a soft dark patch under each tyre and one under the body. Without them a bike seems to hover whenever there is no sun. */
class Patches {
  mesh: THREE.InstancedMesh; private dark = new THREE.InstancedBufferAttribute(new Float32Array(SEATS * 3), 1); private at = Array.from({ length: SEATS * 3 }, () => ({ m: new THREE.Matrix4(), k: 0 })); private t = new THREE.Matrix4();
  constructor() {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); g.setAttribute("dark", this.dark);
    m.colorNode = vec3(0, 0, 0); m.opacityNode = smoothstep(float(1), float(0), length(uv().sub(0.5)).mul(2)).pow(1.35).mul(attribute<"float">("dark", "float")) as unknown as THREE.Node<"float">;
    this.mesh = new THREE.InstancedMesh(g, m, SEATS * 3); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = -2;
  }
  /** Patch k of rider i: x across and z along the road, then its width, length and darkness. */
  put(i: number, k: number, road: THREE.Matrix4, x: number, z: number, w: number, l: number, dark: number) { const p = this.at[i * 3 + k]; p.k = dark; p.m.copy(road).multiply(this.t.makeTranslation(x, 0.012, z)).multiply(this.t.makeScale(w, 1, l)); }
  /** Sunlight still reaches under a bike from the side, so the patches are lighter on a clear day. */
  flush(list: number[], fade: Float32Array) { const s = 1 - 0.45 * Math.min(1, now.sun / 8); let n = 0; for (const i of list) for (let k = 0; k < 3; k++) { const p = this.at[i * 3 + k]; if (p.k < 0.02) continue; this.mesh.setMatrixAt(n, p.m); this.dark.setX(n++, p.k * fade[i] * s); } this.mesh.visible = n > 0; this.mesh.count = Math.max(1, n); this.mesh.instanceMatrix.needsUpdate = this.dark.needsUpdate = true; }
}
/** Who sits where. Seat 0 is the player, seat 8 is kept for a ghost. */
export type Seat = { info: RiderInfo; bike: BikeId };
export const GHOST = SEATS - 1;
type Look = { near: THREE.Object3D[]; far: THREE.Object3D[]; shade: THREE.Object3D[]; visor: THREE.Mesh };

/** Every machine and everyone on it. The player gets the full model; rivals share lighter ones; shadows come from the simplest. */
export class Riders {
  group = new THREE.Group(); bodies: Body[] = []; nodes = {} as Record<BikeId, Record<string, THREE.Vector3>>; rig!: Bones; world: THREE.Matrix4[] = []; seats: (Seat | null)[] = Array(SEATS).fill(null); robes = new Wardrobe(); decal: DecalSheet; fade = new Float32Array(SEATS).fill(1); /** 0 shut, 1 up. */ visor = new Float32Array(SEATS);
  private near = {} as Record<BikeId, Pack>; private far = {} as Record<BikeId, Pack>; private shade = {} as Record<BikeId, Pack>; private heroes: Partial<Record<BikeId, Mount[]>> = {}; private fetching: Partial<Record<BikeId, Promise<void>>> = {}; private looks: Look[] = []; private own: THREE.Object3D[] = []; private ownVisor!: THREE.Mesh; private m: Record<string, THREE.Matrix4>[] = []; private E = new THREE.Euler(); private loader!: GLTFLoader; private inHelmet = false; private hinge = new THREE.Vector3(); private back = new THREE.Matrix4(); private patches = new Patches(); private I = new THREE.Matrix4(); private w = new THREE.Vector3();
  constructor(public sky: { value: number }, private font: string, private faces: () => THREE.Texture | null = () => null) { this.decal = new DecalSheet(font); this.group.add(this.patches.mesh); }
  private parts(s: THREE.Object3D) { const out: Part[] = []; s.traverse((o) => { const e = o as THREE.Mesh; if (e.isMesh) out.push({ geo: e.geometry, mat: (e.material as THREE.Material).name, node: o.parent!.name }); }); return out; }
  async load(manager: THREE.LoadingManager, first: BikeId) {
    const L = (this.loader = models(manager)), f = (n: string) => L.loadAsync(`${FILES}models/${n}.glb`), file = (b: BikeId) => (b === "super" ? "bike" : b);
    const [r0, r1, r2, ...light] = await Promise.all([f("rider"), f("rider-1"), f("rider-2"), ...BIKE_IDS.flatMap((b) => [f(`${file(b)}-1`), f(`${file(b)}-2`)]), this.hero(first)]); const rig = (this.rig = (r0!.parser.json as { extras: Bones }).extras); this.hinge.copy(V(rig.hinge));
    for (let i = 0; i < SEATS; i++) { const b = new Body(rig); this.bodies.push(b); this.group.add(b.root); b.root.matrixAutoUpdate = false; this.m.push({}); this.world.push(new THREE.Matrix4()); } this.back.copy(this.bodies[0].skeleton.boneInverses[rig.bones.indexOf("head")]);
    const { decal: { texture: decal }, robes, sky } = this, faces = this.faces(), suits = riderMaterials({ decal, faces, sky, robes }).lib as Record<string, THREE.Material>, mine = riderMaterials({ decal, faces, sky, robes, own: true }).lib as Record<string, THREE.Material>, plain = new THREE.MeshBasicNodeMaterial();
    const wear = (list: Part[], i: number, lib: Record<string, THREE.Material>) => list.filter((p) => p.mat !== "visor").map((p) => { const b = this.bodies[i], x = new THREE.SkinnedMesh(p.geo, lib[p.mat]); x.userData.who = i; x.receiveShadow = true; x.frustumCulled = false; b.root.add(x); x.bind(b.skeleton, new THREE.Matrix4()); return x as THREE.Object3D; });
    const glass = (list: Part[], i: number, lib: Record<string, THREE.Material>) => { const x = new THREE.Mesh(list.find((p) => p.mat === "visor")!.geo, lib.visor); x.userData.who = i; x.frustumCulled = false; x.matrixAutoUpdate = false; x.renderOrder = 6; this.group.add(x); return x; };
    const p0 = this.parts(r0!.scene), p1 = this.parts(r1!.scene), p2 = this.parts(r2!.scene); this.own = wear(p0, 0, mine); this.ownVisor = glass(p0, 0, mine);
    for (let i = 0; i < SEATS; i++) { const shade = i === GHOST ? [] : wear(p2, i, { kit: plain }); for (const x of shade) { x.castShadow = true; x.layers.set(SHADE); } this.looks.push({ near: i ? wear(p1, i, suits) : [], far: i ? wear(p2, i, suits) : [], shade, visor: i ? glass(p1, i, suits) : this.ownVisor }); }
    BIKE_IDS.forEach((kind, k) => {
      const [a, b] = [light[k * 2]!.scene, light[k * 2 + 1]!.scene]; this.nodes[kind] = Object.fromEntries(NODES.map((n) => [n, a.getObjectByName(n)!.position.clone()])); const lib = bikeMaterials(null, { decal, sky, robes, many: true, kind }).lib as Record<string, THREE.Material>;
      const pack = (src: Part[], mat: (p: Part) => THREE.Material, only = false) => { const P = new Pack(); for (const p of src) { if (only && (p.mat === "glass" || p.mat === "glow")) continue; const g = p.geo.clone(); if (!only) g.setAttribute("rid", P.rid); const x = new THREE.InstancedMesh(g, mat(p), SEATS); x.instanceMatrix.setUsage(THREE.DynamicDrawUsage); x.frustumCulled = false; x.visible = false; if (only) { x.castShadow = true; x.layers.set(SHADE); } else { x.receiveShadow = true; if (p.mat === "glass") x.renderOrder = 5; } this.group.add(x); P.mounts.push({ mesh: x, node: p.node }); } return P; };
      const A = this.parts(a), B = this.parts(b).filter((p) => p.mat !== "glass"), N = this.nodes[kind]; this.near[kind] = pack(A, (p) => lib[p.mat]); this.far[kind] = pack(fuse(B, N, false), (p) => lib[p.mat]); this.shade[kind] = pack(fuse(B.filter((p) => p.mat !== "glow"), N, true), () => plain, true);
    });
  }
  /** The full model of one bike, fetched the first time somebody wants to look at it. */
  hero(kind: BikeId) {
    return (this.fetching[kind] ??= this.loader.loadAsync(`${FILES}models/${kind === "super" ? "bike" : kind}.glb`).then((g) => { const lib = bikeMaterials(null, { decal: this.decal.texture, robes: this.robes, sky: this.sky, kind }).lib as Record<string, THREE.Material>; this.heroes[kind] = this.parts(g.scene).map((p) => { const x = new THREE.Mesh(p.geo, lib[p.mat]); x.userData.who = 0; x.receiveShadow = true; x.matrixAutoUpdate = false; x.frustumCulled = false; x.visible = false; if (p.mat === "glass") x.renderOrder = 6; this.group.add(x); return { mesh: x, node: p.node }; }); }));
  }
  ready(kind: BikeId) { return !!this.heroes[kind]; }
  /** Dress everyone for the next race. Slots without a rider stay empty. */
  setField(list: (Seat | null)[], ghost: Seat | null = null) {
    this.seats = Array.from({ length: SEATS }, (_, i) => (i === GHOST ? ghost : (list[i] ?? null))); this.seats.forEach((s, i) => { this.fade[i] = 1; if (s) { this.robes.dress(i, s.info); this.robes.fade(i, i === GHOST ? 0.46 : 1, i === GHOST ? 1 : 0); } }); this.decal.set(list.slice(0, 8).map((s) => ({ no: s?.info.no ?? 0, name: s?.info.name ?? "" })));
  }
  /** Let a rider dissolve: 1 is solid, 0 is gone. */
  melt(i: number, k: number) { this.fade[i] = k; this.robes.fade(i, k * (i === GHOST ? 0.46 : 1), i === GHOST ? 1 : 0); }
  /** Hide the player's helmet when looking out of it. */
  helmet(on: boolean) { this.inHelmet = on; U.inside.value = on ? 1 : 0; }
  /** Place rider i. `road` puts the contact patch on the tarmac; the pose leans everything above it. */
  set(i: number, road: THREE.Matrix4, p: Pose) {
    const seat = this.seats[i]; if (!seat) return; const fit = FIT[seat.bike], N = this.nodes[seat.bike], M = this.m[i], T = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z), R = (x: number, y: number, z: number) => new THREE.Matrix4().makeRotationFromEuler(this.E.set(x, y, z, "XYZ")), at = (n: string) => T(N[n].x, N[n].y, N[n].z);
    // Both tyres stay on the road, whatever the bike does. They are round: leaning rolls the contact patch up the side, further on the fat rear one. Braking dips the nose, power sinks the tail, and a lifted wheel pivots on the other one
    const c = seat.bike === "super" || seat.bike === "naked" ? 0.115 : 0.1, roll = 1 - Math.cos(p.lean), pitch = (p.susF - p.susR) * 0.634 + (0.032 * roll) / Math.cos(p.lean) - p.lift, back = p.lift > 0 ? -0.7 : p.lift < 0 ? 0.72 : 0;
    M.chassis = road.clone().multiply(T(-c * Math.sin(p.lean), c * roll - 0.004, 0)).multiply(R(0, 0, -p.lean)).multiply(T(0, (p.susF + p.susR) * -0.45, back)).multiply(R(pitch, 0, 0)).multiply(T(0, 0, -back));
    const s = N.steer, turn = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(0, Math.cos(fit.rake), -Math.sin(fit.rake)), p.steer); M.steer = M.chassis.clone().multiply(at("steer")).multiply(turn); M.swing = M.chassis.clone().multiply(at("swing")).multiply(R(p.susR * 1.7, 0, 0));
    M.wheelR = M.swing.clone().multiply(at("wheelR")).multiply(R(p.spin * fit.wheels[1], 0, 0)); const w = N.wheelF; M.wheelF = M.steer.clone().multiply(T(w.x, w.y + p.susF * 0.9, w.z - p.susF * 0.4)).multiply(R(p.spin * fit.wheels[0], 0, 0));
    this.I.copy(road).invert(); for (const [k, n] of ["wheelF", "wheelR"].entries()) { const e = this.w.setFromMatrixPosition(M[n]).applyMatrix4(this.I), up = e.y - ((0.326 / fit.wheels[k]) * Math.cos(p.lean) + c * roll); this.patches.put(i, k, road, 0, e.z, 0.32, 0.78, 0.9 * Math.max(0, 1 - Math.max(0, up) / 0.22)); }
    { const s = Math.sin(p.lean); this.patches.put(i, 2, road, s * 0.42, 0.02, 0.95 + 0.6 * Math.abs(s), 2.3, 0.5); }
    this.world[i].copy(M.chassis); const b = this.bodies[i]; b.root.matrix.copy(M.chassis); b.root.updateMatrixWorld(true); b.pose(p, T(s.x, s.y, s.z).multiply(turn).multiply(T(-s.x, -s.y, -s.z)), fit); b.root.updateMatrixWorld(true);
    // The visor swings on its hinges at the temples
    const h = this.hinge; this.looks[i].visor.matrix.copy(b.by.head.matrixWorld).multiply(this.back).multiply(T(h.x, h.y, h.z)).multiply(R(-1.02 * ease(this.visor[i]), 0, 0)).multiply(T(-h.x, -h.y, -h.z)); this.looks[i].visor.matrixWorldNeedsUpdate = true;
  }
  /** Sort riders into detail levels by distance from the eye and send every matrix to the GPU. */
  flush(eye: THREE.Vector3, full = 32) {
    const v = new THREE.Vector3(), grounded: number[] = [], near = {} as Record<BikeId, number[]>, far = {} as Record<BikeId, number[]>, shade = {} as Record<BikeId, number[]>; for (const b of BIKE_IDS) { near[b] = []; far[b] = []; shade[b] = []; }
    for (let i = 0; i < SEATS; i++) {
      const s = this.seats[i], k = this.looks[i], here = !!s && this.fade[i] > 0.01, solid = here && this.fade[i] > 0.5 && i !== GHOST && (i === 0 || v.setFromMatrixPosition(this.world[i]).distanceTo(eye) < 75); for (const x of k.shade) x.visible = solid; if (s && solid) { shade[s.bike].push(i); grounded.push(i); }
      if (i === 0) { const hero = s && this.ready(s.bike); for (const b of BIKE_IDS) for (const h of this.heroes[b] ?? []) { h.mesh.visible = !!hero && s.bike === b; if (h.mesh.visible) { h.mesh.matrix.copy(this.m[0][h.node]); h.mesh.matrixWorldNeedsUpdate = true; } } if (s && !hero) near[s.bike].push(0); for (const x of this.own) x.visible = here && !(this.inHelmet && ((x as THREE.Mesh).material as THREE.Material).userData.lid); this.ownVisor.visible = here && !this.inHelmet; continue; }
      let lod = 0; if (here) { v.setFromMatrixPosition(this.world[i]); const d = v.distanceTo(eye), was = this.near[s.bike].list.includes(i); lod = d < (i === GHOST ? 5 : 3) ? 0 : d < full * (was ? 1.12 : 1) ? 1 : d < 900 ? 2 : 0; if (lod === 1) near[s.bike].push(i); else if (lod === 2) far[s.bike].push(i); } for (const x of k.near) x.visible = lod === 1; k.visor.visible = lod === 1; for (const x of k.far) x.visible = lod === 2;
    }
    this.patches.flush(grounded, this.fade);
    for (const b of BIKE_IDS) for (const [p, l] of [[this.near[b], near[b]], [this.far[b], far[b]], [this.shade[b], shade[b]]] as const) { p.fill(l); if (l.length) for (const q of p.mounts) { const x = q.mesh as THREE.InstancedMesh; l.forEach((r, k) => x.setMatrixAt(k, this.m[r][q.node])); x.instanceMatrix.needsUpdate = true; } }
  }
}
