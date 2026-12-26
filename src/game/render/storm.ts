import * as THREE from "three/webgpu";
import { attribute, uniform, vec3 } from "three/tsl";
import { rng } from "./geo";
import { U } from "./shading";
type N3 = THREE.Node<"vec3">;

/** Lightning: a jagged bolt far off, a flicker over the whole sky, and thunder that arrives as late as the bolt is far. */
export class Storm {
  group = new THREE.Group(); private bolts: THREE.Mesh[] = []; private power = uniform(0); private wait = 5; private t = 9; private hard = 1;
  /** `calm` keeps the sky from flashing, for people who asked their computer for less motion. */
  constructor(private calm: boolean, private thunder: (delay: number, power: number) => void) {
    for (let b = 0; b < 5; b++) { const r = rng(400 + b * 37), P: number[] = [], K: number[] = [], I: number[] = [], run = (x: number, y: number, dx: number, w: number, bright: number, to: number) => { const step = 26; let a = [x, y]; while (a[1] > to) { const q = [a[0] + dx * step + (r() - 0.5) * 34, a[1] - step * (0.6 + r() * 0.8)], l = Math.hypot(q[0] - a[0], q[1] - a[1]), nx = (-(q[1] - a[1]) / l) * w, ny = ((q[0] - a[0]) / l) * w, o = P.length / 3; P.push(a[0] - nx, a[1] - ny, 0, a[0] + nx, a[1] + ny, 0, q[0] + nx, q[1] + ny, 0, q[0] - nx, q[1] - ny, 0); K.push(bright, bright, bright, bright); I.push(o, o + 1, o + 2, o, o + 2, o + 3); if (w > 1.3 && r() < 0.22) run(q[0], q[1], (r() - 0.5) * 1.7, w * 0.45, bright * 0.5, Math.max(to, q[1] - 90 - r() * 190)); a = q; } }; run(0, 620, (r() - 0.5) * 0.5, 2.6, 1, 10);
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("k", new THREE.Float32BufferAttribute(K, 1)); g.setIndex(I); const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }); m.colorNode = vec3(0.75, 0.85, 1.3).mul(attribute<"float">("k", "float")).mul(this.power).mul(26) as unknown as N3; const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.renderOrder = -5; x.visible = false; this.bolts.push(x); this.group.add(x); }
  }
  tick(dt: number, amount: number, eye: THREE.Vector3) {
    this.t += dt; if (amount > 0.35 && (this.wait -= dt) < 0) { this.wait = 6 + Math.random() * 11; this.t = 0; this.hard = 0.5 + Math.random() * 0.5; const a = Math.random() * 6.283, far = 700 + Math.random() * 1500, b = this.bolts[Math.floor(Math.random() * this.bolts.length)]; for (const q of this.bolts) q.visible = q === b && far < 1700; b.position.set(eye.x + Math.sin(a) * far, 0, eye.z + Math.cos(a) * far); b.rotation.y = a + Math.PI; b.scale.setScalar(0.8 + far / 1900); this.thunder(far / 343, this.hard * Math.min(1, 1100 / far) * amount); }
    // Two strokes, then a slow fade: never a strobe
    const t = this.t, k = t < 0.5 ? (Math.exp(-t * 22) + (t > 0.11 ? 0.75 * Math.exp(-(t - 0.11) * 9) : 0)) * this.hard : 0; this.power.value = k; U.flash.value = this.calm ? 0 : k * 0.55; if (t > 0.5) for (const q of this.bolts) q.visible = false;
  }
}
