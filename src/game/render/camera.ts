import * as THREE from "three/webgpu";
import { ASIDE, FAR } from "./hoardings";
import type { Bike } from "../sim/bike";
import { place, sampleAt, type Track } from "../sim/track";

const wob = (t: number, s: number) => Math.sin(t * 1.7 + s) * 0.5 + Math.sin(t * 3.9 + s * 2.1) * 0.3 + Math.sin(t * 8.3 + s * 3.7) * 0.2;
/** Chase, close and helmet views, plus the slow moves on the grid and after the flag. */
export class Rig {
  mode = 0; shake = 0; calm = false; private roll = 0; private fov = 60; private look = new THREE.Vector3(); private eye = new THREE.Vector3(); private side = 0; private back = 3.4; private t = 0; private blend = 1; private from = new THREE.Vector3(); private fromLook = new THREE.Vector3(); private yaw = 0; private dip = 0; private nod = 0; cut = true; /** Where the helmet view looks from, in bike space. It moves with the seat of each machine. */ seat: [number, number, number] = [0, 1.325, -0.075];
  constructor(public cam: THREE.PerspectiveCamera, public track: Track) {}
  kick(p: number) { this.shake = Math.min(1, Math.max(this.shake, p)); }
  /** Start a smooth move from wherever the camera is now to the riding view. */
  release() { this.from.copy(this.eye); this.fromLook.copy(this.look); this.blend = 0; }
  ride(b: Bike, world: THREE.Matrix4, dt: number) {
    this.t += dt; const T = this.track, sp = Math.min(1, b.v / 90), ex = (r: number) => (this.cut ? 1 : 1 - Math.exp(-r * dt)); this.shake *= Math.exp(-dt * 4.2);
    const f = sampleAt(T, b.s), hd = Math.atan2(f.tx, f.tz) + b.h * 0.55; this.yaw += Math.atan2(Math.sin(hd - this.yaw), Math.cos(hd - this.yaw)) * ex(11); const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), p = place(T, b.s, b.d), eye = new THREE.Vector3(), look = new THREE.Vector3(); let roll = 0, fov = 60;
    if (this.mode < 2) {
      const near = this.mode === 1, back = (near ? 2.55 : 3.35) + sp * (near ? 0.35 : 0.75) - Math.max(0, -b.acc) * 0.035 + Math.max(0, b.acc) * 0.03 + b.boosting * 0.35; this.back += (back - this.back) * ex(5.5); this.side += (b.lean * (near ? 0.36 : 0.44) - this.side) * ex(5);
      eye.set(p.x - fx * this.back + fz * this.side, p.y + (near ? 1.18 : 1.52) - sp * 0.16 - Math.abs(b.lean) * 0.16, p.z - fz * this.back - fx * this.side); const ahead = 9 + sp * 9, q = place(T, b.s + ahead, b.d * 0.72), k = 0.5; look.set(p.x + fx * ahead * (1 - k) + (q.x - p.x) * k, p.y + (0.98 - sp * 0.10) * (1 - k) + (q.y + 0.9) * k - p.y * k + p.y * 0, p.z + fz * ahead * (1 - k) + (q.z - p.z) * k); look.y = p.y + 0.92 + (q.y - p.y) * k; roll = b.lean * (near ? 0.42 : 0.36); fov = (near ? 60 : 57) + sp * sp * 21 + b.boosting * 9;
    } else { // Out of the helmet: the head tucks in on the straights, moves to the inside of the bend and stays more level than the bike
      const tuck = b.throttle > 0.5 && b.v > 24 ? 1 - Math.min(1, Math.abs(b.lean) * 3.2) : 0; this.dip += (tuck - this.dip) * ex(5); this.side += (b.lean * 0.15 - this.side) * ex(7);
      eye.set(this.side, this.seat[1] - this.dip * 0.050 - Math.abs(b.lean) * 0.03, this.seat[2] + this.dip * 0.03).applyMatrix4(world); const q = place(T, b.s + 16 + b.v * 0.22, b.d * 0.6, 1.0); look.set(q.x, q.y, q.z); roll = b.lean * 0.62; fov = 66 + sp * sp * 14 + b.boosting * 8; }
    if (this.calm) { fov = 62; roll *= 0.5; } const a = this.calm ? 0 : sp ** 2.2 * (this.mode === 2 ? 0.005 : 0.016) + this.shake * 0.11 + b.verge * 0.02 * sp; this.fov += (fov - this.fov) * ex(4.5); this.roll += (roll - this.roll) * ex(this.mode === 2 ? 16 : 8.5);
    if (this.blend < 1) { this.blend = Math.min(1, this.blend + dt / 1.5); const e = this.blend * this.blend * (3 - 2 * this.blend); eye.lerpVectors(this.from, eye, e); look.lerpVectors(this.fromLook, look, e); }
    this.eye.copy(eye); this.look.copy(look); eye.x += wob(this.t * 9, 1) * a; eye.y += wob(this.t * 10, 5) * a; eye.z += wob(this.t * 9, 9) * a; this.nod = this.mode === 2 ? -0.115 : 0; this.apply(eye, look, this.roll + wob(this.t * 7, 3) * a * 0.35, this.fov); this.nod = 0; this.cut = false;
  }
  /** In front of the rider's face, for choosing who you are. `tall` is how much higher this bike sits you. */
  portrait(world: THREE.Matrix4, t: number, tall: number, dt: number) {
    const a = 0.50 + Math.sin(t * 0.35) * 0.20, e = new THREE.Vector3(Math.sin(a) * 2.15, 1.50 + tall, 0.12 + Math.cos(a) * 2.15).applyMatrix4(world), l = new THREE.Vector3(0, 1.17 + tall, 0.08).applyMatrix4(world), side = l.clone().sub(e).cross(new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(-Math.min(1, Math.max(0, this.cam.aspect - 1)) * 0.62), k = this.cut ? 1 : 1 - Math.exp(-dt * 4.5);
    this.eye.lerp(e.add(side), k); this.look.lerp(l.add(side), k); this.fov = 38; this.roll = 0; this.cut = false; this.apply(this.eye, this.look, 0, 38);
  }
  /** In front of the big board nearest the start line, to the right of the page that is open. */
  board(b: { x: number; y: number; z: number; yaw: number }, t: number, dt: number) {
    const wide = Math.min(1, Math.max(0, this.cam.aspect - 1) / 0.7), far = FAR + (1 - wide) * 9, a = b.yaw + Math.sin(t * 0.22) * 0.10, s = -wide * ASIDE * far, rx = Math.cos(b.yaw), rz = -Math.sin(b.yaw), e = new THREE.Vector3(b.x + Math.sin(a) * far + rx * s, b.y + 0.35 + Math.sin(t * 0.17) * 0.25, b.z + Math.cos(a) * far + rz * s), l = new THREE.Vector3(b.x + rx * s, b.y - 0.1, b.z + rz * s), k = this.cut || this.eye.distanceTo(e) > 70 ? 1 : 1 - Math.exp(-dt * 3.2);
    this.eye.lerp(e, k); this.look.lerp(l, k); this.fov = 38; this.roll = 0; this.cut = false; this.apply(this.eye, this.look, 0, 38);
  }
  /** A slow drift round the bike: low from the front, along the tank, then over the tail. */
  orbit(b: Bike, t: number, wide = 1, dt = 9) {
    const p = place(this.track, b.s, b.d), f = sampleAt(this.track, b.s), a0 = Math.atan2(f.tx, f.tz), a = a0 + 2.72 - ((t * 0.10) % 6.283), r = (3.1 + 0.55 * Math.sin(t * 0.17)) * wide, y = 0.62 + 0.42 * (1 + Math.sin(t * 0.13 - 1.1)), e0 = this.eye.clone(), l0 = this.look.clone(); this.eye.set(p.x + Math.sin(a) * r, p.y + y, p.z + Math.cos(a) * r); this.look.set(p.x, p.y + 0.62, p.z); const lx = -Math.cos(a), lz = Math.sin(a), k = Math.min(1, Math.max(0, this.cam.aspect - 1)) * 0.92; this.eye.x += lx * k; this.eye.z += lz * k; this.look.x += lx * k; this.look.z += lz * k; if (!this.cut && dt < 1 && b.v < 2 && e0.distanceTo(this.eye) < 9) { const m = 1 - Math.exp(-dt * 4.5); this.eye.lerpVectors(e0, this.eye.clone(), m); this.look.lerpVectors(l0, this.look.clone(), m); } this.cut = false; this.fov = 40; this.roll = 0; this.apply(this.eye, this.look, 0, 40);
  }
  private apply(e: THREE.Vector3, l: THREE.Vector3, roll: number, fov: number) { const c = this.cam; c.position.copy(e); c.up.set(0, 1, 0); c.lookAt(l); c.rotateZ(roll); if (this.nod) c.rotateX(this.nod); if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); } c.updateMatrixWorld(); }
}
