import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RIDERS } from "../config";
import { FILES } from "../store";
import { bikeMaterials, riderMaterials } from "./materials";
import { U } from "./shading";

type Rig = { bones: string[]; parent: (number | null)[]; head: Record<string, number[]>; SH: number[]; EL: number[]; WR: number[]; HA: number[]; HI: number[]; KN: number[]; AN: number[]; pelvis: number[]; neck: number[] };
export type Pose = { lean: number; lift: number; steer: number; tuck: number; brake: number; susF: number; susR: number; spin: number; look: number; bob: number };
export const newPose = (): Pose => ({ lean: 0, lift: 0, steer: 0, tuck: 0, brake: 0, susF: 0, susR: 0, spin: 0, look: 0, bob: 0 });
const V = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]), MX = (v: THREE.Vector3) => new THREE.Vector3(-v.x, v.y, v.z), ease = (x: number) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

type Limb = { a: THREE.Bone; b: THREE.Bone; c: THREE.Bone; A: THREE.Vector3; B: THREE.Vector3; C: THREE.Vector3; l1: number; l2: number };
/** One rider: skeleton solved every frame so hands stay on the grips and boots on the pegs while the body moves. */
class Body {
  bones: THREE.Bone[] = []; skeleton: THREE.Skeleton; root = new THREE.Group(); by: Record<string, THREE.Bone> = {}; limbs: { arm: Limb[]; leg: Limb[] }; rest: Record<string, THREE.Vector3> = {};
  constructor(public rig: Rig) {
    rig.bones.forEach((n, i) => { const b = new THREE.Bone(); b.name = n; this.bones.push(b); this.by[n] = b; this.rest[n] = V(rig.head[n]); const p = rig.parent[i]; if (p === null) { b.position.copy(this.rest[n]); this.root.add(b); } else { b.position.copy(this.rest[n]).sub(this.rest[rig.bones[p]]); this.bones[p].add(b); } });
    this.root.updateMatrixWorld(true); this.skeleton = new THREE.Skeleton(this.bones);
    const limb = (n: string[], P: number[][], side: number): Limb => { const m = (v: number[]) => (side < 0 ? MX(V(v)) : V(v)), [A, B, C] = P.map(m), s = side < 0 ? "R" : "L"; return { a: this.by[n[0] + s], b: this.by[n[1] + s], c: this.by[n[2] + s], A, B, C, l1: A.distanceTo(B), l2: B.distanceTo(C) }; };
    this.limbs = { arm: [1, -1].map((s) => limb(["arm", "fore", "hand"], [rig.SH, rig.EL, rig.WR], s)), leg: [1, -1].map((s) => limb(["thigh", "shin", "foot"], [rig.HI, rig.KN, rig.AN], s)) };
  }
  private q = new THREE.Quaternion(); private e = new THREE.Euler();
  /** Aim a two-bone limb: from its (moved) root to the target, bending towards pole. All in bike space. */
  solve(L: Limb, target: THREE.Vector3, pole: THREE.Vector3, keep: THREE.Quaternion) {
    const P = L.a.parent!, pm = P.matrixWorld, inv = new THREE.Matrix4().copy(this.root.matrixWorld).invert(), a = L.a.position.clone().applyMatrix4(pm).applyMatrix4(inv), d = target.clone().sub(a), D = Math.min(d.length(), (L.l1 + L.l2) * 0.9985); d.normalize();
    const x = (L.l1 * L.l1 - L.l2 * L.l2 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, L.l1 * L.l1 - x * x)), p = pole.clone(); p.addScaledVector(d, -p.dot(d)).normalize(); const k = a.clone().addScaledVector(d, x).addScaledVector(p, h), end = a.clone().addScaledVector(d, D);
    const basis = (u: THREE.Vector3, w: THREE.Vector3) => { const y = u.clone().normalize(), z = w.clone().addScaledVector(y, -w.dot(y)).normalize(), xx = new THREE.Vector3().crossVectors(y, z); return new THREE.Matrix4().makeBasis(xx, y, z); };
    const rp = L.B.clone().sub(L.A.clone().add(L.C).multiplyScalar(0.5)), np = k.clone().sub(a.clone().add(end).multiplyScalar(0.5)), rot = (u0: THREE.Vector3, u1: THREE.Vector3) => new THREE.Quaternion().setFromRotationMatrix(basis(u1, np).multiply(basis(u0, rp).invert()));
    const qa = rot(L.B.clone().sub(L.A), k.clone().sub(a)), qb = rot(L.C.clone().sub(L.B), end.clone().sub(k)), pq = P.getWorldQuaternion(new THREE.Quaternion()), rq = this.root.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(pq);
    L.a.quaternion.copy(rq.clone().invert().multiply(qa)); L.b.quaternion.copy(qa.clone().invert().multiply(qb)); L.c.quaternion.copy(qb.clone().invert().multiply(keep));
  }
  pose(p: Pose, bars: THREE.Matrix4) {
    const L = Math.max(-1, Math.min(1, p.lean / 0.92)), k = ease(Math.abs(L)) * Math.sign(L), a = Math.abs(k), t = p.tuck * (1 - a), b = p.brake * (1 - a * 0.6), B = this.by, r = this.rest;
    // Hips slide off the inside of the seat, the chest follows lower and further, the head leads and stays level
    B.pelvis.position.set(r.pelvis.x + k * 0.135, r.pelvis.y - a * 0.040 + b * 0.030 - t * 0.012, r.pelvis.z + a * 0.03 - t * 0.055 - b * 0.02); B.pelvis.quaternion.setFromEuler(this.e.set(t * 0.13 - b * 0.12 + a * 0.05, k * 0.20, -k * 0.24, "YXZ"));
    B.spine.quaternion.setFromEuler(this.e.set(t * 0.16 - b * 0.10 + a * 0.10, k * 0.06, -k * 0.16, "YXZ")); B.chest.quaternion.setFromEuler(this.e.set(t * 0.17 - b * 0.12 + a * 0.12 + p.bob * 0.4, k * 0.12, -k * 0.13, "YXZ"));
    B.head.quaternion.setFromEuler(this.e.set(-t * 0.40 + b * 0.22 - a * 0.16, k * 0.10 + p.look * 0.55, k * 0.10 - p.lean * 0.42, "YXZ")); this.root.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) { const s = i ? -1 : 1, inner = Math.max(0, k * s), arm = this.limbs.arm[i], leg = this.limbs.leg[i], id = new THREE.Quaternion();
      const g = arm.C.clone().applyMatrix4(bars); this.solve(arm, g, new THREE.Vector3(s * (0.85 + inner * 0.35 - t * 0.35), -0.22 - t * 0.35 - inner * 0.1 + b * 0.35, -0.30 - t * 0.2), new THREE.Quaternion().setFromRotationMatrix(bars));
      this.solve(leg, leg.C.clone().add(new THREE.Vector3(s * inner * 0.018, 0, 0)), new THREE.Vector3(s * (0.30 + inner * 1.55), -0.10 - inner * 0.42, 1.0 - inner * 0.35), id.setFromEuler(this.e.set(0, s * inner * 0.22, 0))); }
  }
}

type Mount = { mesh: THREE.InstancedMesh | THREE.Mesh; node: string };
const NODES = ["chassis", "steer", "swing", "wheelR", "wheelF"], SHADE = 2;
/** Rivals at one level of detail, drawn together. Colours follow whichever rider sits in each slot. */
class Pack {
  mounts: Mount[] = []; list: number[] = []; rid = new THREE.InstancedBufferAttribute(new Float32Array(7), 1);
  fill(list: number[]) {
    for (const m of this.mounts) { m.mesh.visible = list.length > 0; (m.mesh as THREE.InstancedMesh).count = Math.max(1, list.length); }
    if (list.length === this.list.length && list.every((v, i) => v === this.list[i])) return; this.list = list.slice(); list.forEach((r, i) => this.rid.setX(i, r)); this.rid.needsUpdate = true;
  }
}
/** All eight machines. The player gets the full model; rivals share instanced ones; shadows come from the simplest. */
export class Riders {
  group = new THREE.Group(); bodies: Body[] = []; nodes: Record<string, THREE.Vector3> = {}; near = new Pack(); far = new Pack(); hero: Mount[] = []; rig!: Rig; world: THREE.Matrix4[] = [];
  private skin: { near: THREE.SkinnedMesh[][]; far: THREE.SkinnedMesh[][] } = { near: [], far: [] }; private shade: Mount[] = []; private m: Record<string, THREE.Matrix4>[] = [];
  constructor(public sky: { value: number }) {}
  async load(manager: THREE.LoadingManager, decal: THREE.Texture | null) {
    const L = new GLTFLoader(manager); const f = (n: string) => L.loadAsync(`${FILES}models/${n}.glb`), [b0, b1, b2, r0, r1, r2] = await Promise.all(["bike", "bike-1", "bike-2", "rider", "rider-1", "rider-2"].map(f)); this.rig = (r0.parser.json as { extras: Rig }).extras;
    for (const n of NODES) this.nodes[n] = b0.scene.getObjectByName(n)!.position.clone();
    const parts = (s: THREE.Object3D) => { const out: { geo: THREE.BufferGeometry; mat: string; node: string }[] = []; s.traverse((o) => { const e = o as THREE.Mesh; if (e.isMesh) out.push({ geo: e.geometry, mat: (e.material as THREE.Material).name, node: o.parent!.name }); }); return out; };
    const you = RIDERS[0], hm = bikeMaterials({ primary: you.primary, dark: you.dark, pale: you.pale, accent: you.primary }, { decal, no: 0, sky: this.sky }).lib;
    for (const p of parts(b0.scene)) { const x = new THREE.Mesh(p.geo, hm[p.mat]); x.receiveShadow = true; x.matrixAutoUpdate = false; x.frustumCulled = false; if (p.mat === "glass") x.renderOrder = 6; this.hero.push({ mesh: x, node: p.node }); this.group.add(x); }
    for (let i = 0; i < 8; i++) { const b = new Body(this.rig); this.bodies.push(b); this.group.add(b.root); b.root.matrixAutoUpdate = false; this.m.push({}); this.world.push(new THREE.Matrix4()); }
    const wear = (s: THREE.Object3D, i: number, lib: Record<string, THREE.Material>) => parts(s).map((p) => { const b = this.bodies[i], x = new THREE.SkinnedMesh(p.geo.clone(), lib[p.mat]); x.receiveShadow = true; x.frustumCulled = false; b.root.add(x); x.bind(b.skeleton, new THREE.Matrix4()); return x; });
    const suit = (i: number) => { const q = RIDERS[i]; return riderMaterials({ base: q.suit, primary: q.primary, dark: "#121317", lid: q.lid }, { sky: this.sky, decal, no: i, own: i === 0 }).lib; };
    this.own = wear(r0.scene, 0, suit(0)); const libs = RIDERS.map((_, i) => (i ? suit(i) : {})); for (let i = 0; i < 8; i++) { this.skin.near.push(i ? wear(r1.scene, i, libs[i]) : []); this.skin.far.push(i ? wear(r2.scene, i, libs[i]) : []); }
    for (const [pack, src] of [[this.near, b1.scene], [this.far, b2.scene]] as const) { const lib = bikeMaterials(null, { decal, sky: this.sky, rid: pack.rid }).lib; for (const p of parts(src)) { const x = new THREE.InstancedMesh(p.geo, lib[p.mat], 7); x.instanceMatrix.setUsage(THREE.DynamicDrawUsage); x.receiveShadow = true; x.frustumCulled = false; if (p.mat === "glass") x.renderOrder = 5; this.group.add(x); pack.mounts.push({ mesh: x, node: p.node }); } }
    // Shadow stand-ins live on their own layer, so they cost nothing in the picture itself
    const plain = new THREE.MeshBasicNodeMaterial(); for (const p of parts(b2.scene)) if (p.mat !== "glass" && p.mat !== "glow") { const x = new THREE.InstancedMesh(p.geo, plain, 8); x.instanceMatrix.setUsage(THREE.DynamicDrawUsage); x.castShadow = true; x.frustumCulled = false; x.layers.set(SHADE); this.group.add(x); this.shade.push({ mesh: x, node: p.node }); }
    for (let i = 0; i < 8; i++) for (const x of wear(r2.scene, i, { kit: plain })) { x.castShadow = true; x.layers.set(SHADE); }
  }
  private own: THREE.SkinnedMesh[] = []; private E = new THREE.Euler();
  /** Hide the player's helmet when looking out of it. */
  helmet(on: boolean) { U.inside.value = on ? 0 : 1; for (const x of this.own) if ((x.material as THREE.Material).userData.lid) x.visible = on; }
  /** Place rider i. `road` puts the contact patch on the tarmac; the pose leans everything above it. */
  set(i: number, road: THREE.Matrix4, p: Pose) {
    const M = this.m[i], T = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z), R = (x: number, y: number, z: number) => new THREE.Matrix4().makeRotationFromEuler(this.E.set(x, y, z, "XYZ")), at = (n: string) => T(this.nodes[n].x, this.nodes[n].y, this.nodes[n].z);
    // Tyres are round, so leaning rolls the contact point sideways; a lifted wheel pivots on the other one
    const c = 0.085, pitch = (p.susR - p.susF) / 1.42 - p.lift, back = p.lift > 0 ? -0.7 : p.lift < 0 ? 0.72 : 0;
    M.chassis = road.clone().multiply(T(c * Math.sin(p.lean) * 0.9, -c * (1 - Math.cos(p.lean)) * 0.4, 0)).multiply(R(0, 0, -p.lean)).multiply(T(0, 0.02 - (p.susF + p.susR) * 0.5, back)).multiply(R(pitch, 0, 0)).multiply(T(0, 0, -back));
    const s = this.nodes.steer, turn = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(0, Math.cos(0.4189), -Math.sin(0.4189)), p.steer); M.steer = M.chassis.clone().multiply(at("steer")).multiply(turn); M.swing = M.chassis.clone().multiply(at("swing")).multiply(R(-p.susR * 1.7, 0, 0));
    M.wheelR = M.swing.clone().multiply(at("wheelR")).multiply(R(p.spin, 0, 0)); const w = this.nodes.wheelF; M.wheelF = M.steer.clone().multiply(T(w.x, w.y + p.susF * 0.9, w.z - p.susF * 0.4)).multiply(R(p.spin * 1.085, 0, 0));
    this.world[i].copy(M.chassis); const b = this.bodies[i]; b.root.matrix.copy(M.chassis); b.root.updateMatrixWorld(true); b.pose(p, T(s.x, s.y, s.z).multiply(turn).multiply(T(-s.x, -s.y, -s.z))); b.root.updateMatrixWorld(true);
  }
  /** Sort rivals into detail levels by distance from the eye and send every matrix to the GPU. */
  flush(eye: THREE.Vector3, full = 32) {
    const v = new THREE.Vector3(), near: number[] = [], far: number[] = []; for (let i = 1; i < 8; i++) { v.setFromMatrixPosition(this.world[i]); const d = v.distanceTo(eye), was = this.near.list.includes(i); if (d < 3.0) { /* too close to the lens to draw */ } else if (d < full * (was ? 1.12 : 1)) near.push(i); else if (d < 900) far.push(i); for (const x of this.skin.near[i]) x.visible = near.includes(i); for (const x of this.skin.far[i]) x.visible = far.includes(i); }
    for (const h of this.hero) { h.mesh.matrix.copy(this.m[0][h.node]); h.mesh.matrixWorldNeedsUpdate = true; }
    for (const [p, l] of [[this.near, near], [this.far, far]] as const) { p.fill(l); for (const q of p.mounts) { l.forEach((r, k) => (q.mesh as THREE.InstancedMesh).setMatrixAt(k, this.m[r][q.node])); (q.mesh as THREE.InstancedMesh).instanceMatrix.needsUpdate = true; } }
    for (const q of this.shade) { for (let i = 0; i < 8; i++) (q.mesh as THREE.InstancedMesh).setMatrixAt(i, this.m[i][q.node]); (q.mesh as THREE.InstancedMesh).instanceMatrix.needsUpdate = true; }
  }
}
