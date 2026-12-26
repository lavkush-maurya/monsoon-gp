import * as THREE from "three/webgpu";
import { cameraPosition, cameraViewMatrix, cameraProjectionMatrix, color, float, floor, fract, hash, instanceIndex, instancedBufferAttribute, mix, positionGeometry, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from "three/tsl";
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
  group = new THREE.Group(); mist = new Ring(1500); drops = new Ring(900); sparks = new Ring(260); private carry = new Float32Array(8); private wetter = new Float32Array(8); drift = uniform(new THREE.Vector3()); flame = uniform(0);
  constructor(noise: THREE.Texture) {
    const now = U.time;
    { // Water thrown up by the tyres: torn wisps that open out, slow down and fall. Many faint ones, so no single puff can be picked out
      const A = instancedBufferAttribute<"vec4">(this.mist.a, "vec4"), B = instancedBufferAttribute<"vec4">(this.mist.b, "vec4"), id = hash(float(instanceIndex).add(3)), id2 = hash(float(instanceIndex).add(977)), age = now.sub(A.w), k = age.div(mix(float(0.42), float(0.78), id)).clamp(0, 1), m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false }), drag = float(1).sub(age.mul(-2.6).exp()).div(2.6);
      const at = A.xyz.add(B.xyz.mul(drag)).add(vec3(0, age.mul(age).mul(-1.5), 0)), dist = at.sub(cameraPosition).length(); m.positionNode = at; m.scaleNode = vec2(k.pow(0.55).mul(1.02).add(0.10).mul(B.w)); m.rotationNode = id.mul(6.283).add(age.mul(id2.sub(0.5)).mul(2.4)) as unknown as N1;
      const q = uv().mul(0.27).add(vec2(id, id2)), n = texture(noise, q).y.mul(0.62).add(texture(noise, q.mul(2.7).add(vec2(0, age.mul(0.12)))).y.mul(0.38)), r = uv().sub(0.5).length().mul(2), body = smoothstep(1, 0.05, r).mul(1.45).sub(n.oneMinus().mul(0.95)).clamp(0, 1);
      m.colorNode = mix(vec3(0.20, 0.25, 0.33), vec3(0.62, 0.34, 0.16), U.tunnel.mul(0.7).add(0.22)).mul(n.mul(0.5).add(0.72)) as unknown as N3; m.opacityNode = body.mul(k.oneMinus().pow(1.5)).mul(smoothstep(0, 0.07, k)).mul(0.17).mul(id2.mul(0.7).add(0.5)).mul(smoothstep(1.3, 3.6, dist)).mul(age.greaterThan(0).select(float(1), float(0))) as unknown as N1;
      const s = new THREE.Sprite(m); s.count = this.mist.n; s.frustumCulled = false; s.renderOrder = 8; this.group.add(s);
    }
    // Drops and sparks: short strokes drawn along the way they fly. Drops streak against the moving camera, sparks along their own path
    const strokes = (ring: Ring, life: [number, number], pull: number, width: number, order: number, tail: (k: N1, v: N3) => N3, tint: (k: N1, near: N1) => N3) => {
      const A = instancedBufferAttribute<"vec4">(ring.a, "vec4"), B = instancedBufferAttribute<"vec4">(ring.b, "vec4"), age = now.sub(A.w) as unknown as N1, k = age.div(mix(float(life[0]), float(life[1]), hash(float(instanceIndex).add(5)))).clamp(0, 1) as unknown as N1, m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
      const p = A.xyz.add(B.xyz.mul(age)).add(vec3(0, age.mul(age).mul(-pull), 0)), v = B.xyz.add(vec3(0, age.mul(-2 * pull), 0)) as unknown as N3, c0 = cameraViewMatrix.mul(vec4(p, 1)), c1 = cameraViewMatrix.mul(vec4(p.sub(tail(k, v)), 1)), dir = c0.xy.sub(c1.xy), nrm = vec2(dir.y.negate(), dir.x).normalize(), e = mix(c1, c0, positionGeometry.y.add(0.5)); m.vertexNode = cameraProjectionMatrix.mul(e.add(vec4(nrm.mul(positionGeometry.x).mul(width).mul(B.w), 0, 0)));
      m.colorNode = tint(k, c0.z.negate() as unknown as N1).mul(age.greaterThan(0).select(float(1), float(0))) as unknown as N3; const x = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, ring.n); x.frustumCulled = false; x.renderOrder = order; this.group.add(x);
    };
    strokes(this.sparks, [0.16, 0.46], 6, 0.008, 10, (k, v) => v.mul(mix(float(0.0055), float(0.002), k)) as unknown as N3, (k) => mix(color("#ffd9a0"), color("#ff5a14"), k).mul(k.oneMinus().pow(1.5).mul(11)) as unknown as N3);
    strokes(this.drops, [0.20, 0.46], 4.9, 0.0075, 9, (_, v) => v.sub(this.drift).mul(0.0052) as unknown as N3, (k, near) => mix(vec3(0.36, 0.44, 0.58), vec3(1.0, 0.60, 0.32), U.tunnel.mul(0.6).add(0.25)).mul(k.oneMinus().mul(smoothstep(0, 0.1, k))).mul(smoothstep(0.8, 2.4, near)).mul(uv().y.mul(uv().y.oneMinus()).mul(4)).mul(0.27) as unknown as N3);
    { // The last of the rain: fine drops in a box that travels with you and stretch as you speed up
      const N = 1300, box = vec3(26, 11, 34), id = float(instanceIndex), h = vec3(hash(id.add(11)), hash(id.add(1311)), hash(id.add(2711))), fall = vec3(0.6, -9.5, 0.3), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
      const w = h.mul(box).add(fall.mul(now)), rel = w.sub(cameraPosition).div(box), P = rel.sub(floor(rel)).sub(vec3(0.5, 0.42, 0.5)).mul(box).add(cameraPosition), vel = fall.sub(this.drift).mul(0.0155), c0 = cameraViewMatrix.mul(vec4(P, 1)), c1 = cameraViewMatrix.mul(vec4(P.sub(vel), 1)), dir = c0.xy.sub(c1.xy), nrm = vec2(dir.y.negate(), dir.x).normalize(), v = mix(c1, c0, positionGeometry.y.add(0.5)); m.vertexNode = cameraProjectionMatrix.mul(v.add(vec4(nrm.mul(positionGeometry.x).mul(0.0065), 0, 0)));
      const near = c0.z.negate(); m.colorNode = mix(vec3(0.34, 0.42, 0.55), vec3(1.0, 0.62, 0.34), fract(id.mul(0.37))).mul(smoothstep(0.7, 3, near)).mul(smoothstep(18, 7, near)).mul(uv().y.mul(uv().y.oneMinus()).mul(4)).mul(0.16).mul(U.tunnel.oneMinus()).mul(U.sky) as unknown as N3; const x = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, N); x.frustumCulled = false; x.renderOrder = 11; this.group.add(x);
    }
  }
  /** Spray from one bike's rear wheel. `wet` falls to nothing in the tunnel. */
  wheel(i: number, m: THREE.Matrix4, dir: THREE.Vector3, v: number, wet: number, dt: number, rate: number) {
    if (v < 9) return; const p = new THREE.Vector3(), r = Math.random, push = Math.min(1, v / 45), from = () => p.set((r() - 0.5) * 0.24, 0.06 + r() * 0.12, -0.86 - r() * 0.3).applyMatrix4(m);
    for (this.carry[i] += dt * rate * wet * push; this.carry[i] > 1; this.carry[i]--) { from(); const f = v * (0.30 + r() * 0.24), up = 1.0 + r() * 2.3 + v * 0.018, side = (r() - 0.5) * 2.8; this.mist.add(p.x, Math.max(p.y, 0), p.z, U.time.value - r() * dt, dir.x * f + dir.z * side, up, dir.z * f - dir.x * side, 0.55 + r() * 0.75 + v * 0.006); }
    for (this.wetter[i] += dt * rate * 1.25 * wet * push; this.wetter[i] > 1; this.wetter[i]--) { from(); const f = v * (0.22 + r() * 0.5), up = 1.2 + r() * r() * 5.5, side = (r() - 0.5) * 5; this.drops.add(p.x, Math.max(p.y, 0), p.z, U.time.value - r() * dt, dir.x * f + dir.z * side, up, dir.z * f - dir.x * side, 0.5 + r() * 0.9); }
  }
  burst(p: THREE.Vector3, dir: THREE.Vector3, v: number, side: number, n: number) { for (let k = 0; k < n; k++) { const r = Math.random; const f = v * (0.18 + 0.72 * r() ** 1.5), o = (r() - 0.35) * 5.5 * side; this.sparks.add(p.x + dir.x * (r() - 0.5) * 0.9, p.y + r() * 0.05, p.z + dir.z * (r() - 0.5) * 0.9, U.time.value - r() * 0.05, dir.x * f - dir.z * o, 0.4 + r() * r() * 5.2, dir.z * f + dir.x * o, 0.4 + r() * 1.1); } }
  flush() { this.mist.flush(); this.drops.flush(); this.sparks.flush(); }
}
