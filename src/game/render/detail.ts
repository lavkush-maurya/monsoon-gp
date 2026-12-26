import type * as THREE from "three/webgpu";
type Item = { near: THREE.Object3D; mid: THREE.Object3D | null; far: THREE.Object3D; at: THREE.Vector3; r: number; swap: number; swap2: number; gone: number };

/** Batches that exist two or three times over: full for close by, simpler for when the whole batch is further off. Small things can also vanish past a distance. */
export class Detail {
  private list: Item[] = [];
  add(near: THREE.Object3D, far: THREE.Object3D, ball: THREE.Sphere, swap: number, gone = 0) { this.list.push({ near, mid: null, far, at: ball.center.clone(), r: ball.radius, swap, swap2: swap, gone }); far.visible = false; }
  three(near: THREE.Object3D, mid: THREE.Object3D, far: THREE.Object3D, ball: THREE.Sphere, swap: number, swap2: number) { this.list.push({ near, mid, far, at: ball.center.clone(), r: ball.radius, swap, swap2, gone: 0 }); mid.visible = far.visible = false; }
  update(eye: THREE.Vector3) { for (const q of this.list) { const d = eye.distanceTo(q.at) - q.r, a = d < q.swap * (q.near.visible ? 1.06 : 1), b = !a && !!q.mid && d < q.swap2 * (q.mid.visible ? 1.04 : 1); q.near.visible = a; if (q.mid) q.mid.visible = b; q.far.visible = !a && !b && (!q.gone || d < q.gone); } }
}
