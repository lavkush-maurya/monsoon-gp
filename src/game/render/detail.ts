import type * as THREE from "three/webgpu";

/** Batches that exist twice: a full version for close by, and a light one for when the whole batch is far away. */
export class Detail {
  private list: { near: THREE.Object3D; far: THREE.Object3D; at: THREE.Vector3; r: number; swap: number }[] = [];
  add(near: THREE.Object3D, far: THREE.Object3D, ball: THREE.Sphere, swap: number) { this.list.push({ near, far, at: ball.center.clone(), r: ball.radius, swap }); far.visible = false; }
  update(eye: THREE.Vector3) { for (const q of this.list) { const on = eye.distanceTo(q.at) - q.r < q.swap * (q.near.visible ? 1.06 : 1); q.near.visible = on; q.far.visible = !on; } }
}
