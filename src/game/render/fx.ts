import * as THREE from "three/webgpu";
import { cameraPosition, cameraViewMatrix, cameraProjectionMatrix, color, float, floor, fract, hash, instanceIndex, instancedBufferAttribute, mix, modelViewMatrix, positionGeometry, smoothstep, uniform, uv, vec2, vec3, vec4 } from "three/tsl";
import { U } from "./shading";

type N1 = THREE.Node<"float">; type N3 = THREE.Node<"vec3">;
/** A ring of particles whose whole flight is worked out on the GPU from where, when and how fast they left. */
class Ring {
  a: THREE.InstancedBufferAttribute; b: THREE.InstancedBufferAttribute; i = 0; lo = 1e9; hi = -1;
  constructor(public n: number) { this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4).fill(-99), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage); }
  add(x: number, y: number, z: number, t: number, vx: number, vy: number, vz: number, s: number) { const i = this.i; this.a.setXYZW(i, x, y, z, t); this.b.setXYZW(i, vx, vy, vz, s); this.i = (i + 1) % this.n; this.hi = 1; }
  flush() { if (this.hi > 0) { this.a.needsUpdate = true; this.b.needsUpdate = true; this.hi = -1; } }
}
export class Effects {
  group = new THREE.Group(); spray = new Ring(1100); sparks = new Ring(260); private carry = new Float32Array(8); drift = uniform(new THREE.Vector3()); flame = uniform(0);
  constructor() {
    const now = U.time;
    { // Water thrown up by the tyres: soft puffs that open out, slow down and fall
      const A = instancedBufferAttribute<"vec4">(this.spray.a, "vec4"), B = instancedBufferAttribute<"vec4">(this.spray.b, "vec4"), age = now.sub(A.w), life = float(0.62), k = age.div(life).clamp(0, 1), m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false }), drag = float(1).sub(age.mul(-2.6).exp()).div(2.6);
      m.positionNode = A.xyz.add(B.xyz.mul(drag)).add(vec3(0, age.mul(age).mul(-1.5), 0)); m.scaleNode = vec2(k.pow(0.6).mul(1.15).add(0.12).mul(B.w)); const r = uv().sub(0.5).length().mul(2), dist = A.xyz.sub(cameraPosition).length();
      m.colorNode = mix(vec3(0.20, 0.25, 0.33), vec3(0.62, 0.34, 0.16), U.tunnel.mul(0.7).add(0.22)) as unknown as N3; m.opacityNode = smoothstep(1, 0.1, r).pow(1.6).mul(k.oneMinus().pow(1.4)).mul(smoothstep(0, 0.05, k)).mul(0.155).mul(smoothstep(0.6, 2.6, dist)).mul(age.greaterThan(0).select(float(1), float(0))) as unknown as N1;
      const s = new THREE.Sprite(m); s.count = this.spray.n; s.frustumCulled = false; s.renderOrder = 8; this.group.add(s);
    }
    { // Sparks: short bright strokes drawn along their own path
      const A = instancedBufferAttribute<"vec4">(this.sparks.a, "vec4"), B = instancedBufferAttribute<"vec4">(this.sparks.b, "vec4"), age = now.sub(A.w), k = age.div(mix(float(0.16), float(0.46), hash(float(instanceIndex).add(5)))).clamp(0, 1), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }), at = (t: N1) => A.xyz.add(B.xyz.mul(t)).add(vec3(0, t.mul(t).mul(-6), 0));
      const p = at(age as unknown as N1), q = at(age.sub(mix(float(0.013), float(0.004), k)) as unknown as N1), c0 = cameraViewMatrix.mul(vec4(p, 1)), c1 = cameraViewMatrix.mul(vec4(q, 1)), dir = c0.xy.sub(c1.xy), nrm = vec2(dir.y.negate(), dir.x).normalize(), v = mix(c1, c0, positionGeometry.y.add(0.5)); m.vertexNode = cameraProjectionMatrix.mul(v.add(vec4(nrm.mul(positionGeometry.x).mul(0.011).mul(B.w), 0, 0)));
      m.colorNode = mix(color("#ffd9a0"), color("#ff5a14"), k).mul(k.oneMinus().pow(1.5).mul(17)).mul(age.greaterThan(0).select(float(1), float(0))); const x = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, this.sparks.n); x.frustumCulled = false; x.renderOrder = 9; this.group.add(x);
    }
    { // The last of the rain: fine drops in a box that travels with you and stretch as you speed up
      const N = 1300, box = vec3(26, 11, 34), id = float(instanceIndex), h = vec3(hash(id.add(11)), hash(id.add(1311)), hash(id.add(2711))), fall = vec3(0.6, -9.5, 0.3), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
      const w = h.mul(box).add(fall.mul(now)), rel = w.sub(cameraPosition).div(box), P = rel.sub(floor(rel)).sub(vec3(0.5, 0.42, 0.5)).mul(box).add(cameraPosition), vel = fall.sub(this.drift).mul(0.0155), c0 = cameraViewMatrix.mul(vec4(P, 1)), c1 = cameraViewMatrix.mul(vec4(P.sub(vel), 1)), dir = c0.xy.sub(c1.xy), nrm = vec2(dir.y.negate(), dir.x).normalize(), v = mix(c1, c0, positionGeometry.y.add(0.5)); m.vertexNode = cameraProjectionMatrix.mul(v.add(vec4(nrm.mul(positionGeometry.x).mul(0.0065), 0, 0)));
      const near = c0.z.negate(); m.colorNode = mix(vec3(0.34, 0.42, 0.55), vec3(1.0, 0.62, 0.34), fract(id.mul(0.37))).mul(smoothstep(0.7, 3, near)).mul(smoothstep(18, 7, near)).mul(uv().y.mul(uv().y.oneMinus()).mul(4)).mul(0.16).mul(U.tunnel.oneMinus()).mul(U.sky) as unknown as N3; const x = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, N); x.frustumCulled = false; x.renderOrder = 10; this.group.add(x);
    }
    void modelViewMatrix;
  }
  /** Spray from one bike's rear wheel. `wet` falls to nothing in the tunnel. */
  wheel(i: number, m: THREE.Matrix4, dir: THREE.Vector3, v: number, wet: number, dt: number, rate: number) {
    if (v < 9) return; this.carry[i] += dt * rate * wet * Math.min(1, v / 45); const p = new THREE.Vector3();
    while (this.carry[i] > 1) { this.carry[i]--; const r = Math.random, sx = (r() - 0.5) * 0.24; p.set(sx, 0.06 + r() * 0.12, -0.86 - r() * 0.3).applyMatrix4(m); const f = v * (0.30 + r() * 0.22), up = 1.1 + r() * 2.1 + v * 0.018, side = (r() - 0.5) * 2.6; this.spray.add(p.x, Math.max(p.y, 0), p.z, U.time.value - r() * dt, dir.x * f + dir.z * side, up, dir.z * f - dir.x * side, 0.75 + r() * 0.7 + v * 0.006); }
  }
  burst(p: THREE.Vector3, dir: THREE.Vector3, v: number, side: number, n: number) { for (let k = 0; k < n; k++) { const r = Math.random; const f = v * (0.18 + 0.72 * r() ** 1.5), o = (r() - 0.35) * 5.5 * side; this.sparks.add(p.x + dir.x * (r() - 0.5) * 0.9, p.y + r() * 0.05, p.z + dir.z * (r() - 0.5) * 0.9, U.time.value - r() * 0.05, dir.x * f - dir.z * o, 0.4 + r() * r() * 5.2, dir.z * f + dir.x * o, 0.4 + r() * 1.1); } }
  flush() { this.spray.flush(); this.sparks.flush(); }
}
