import * as THREE from "three/webgpu";
import { texture, uv, vec3 } from "three/tsl";

export type Reading = { speed: number; gear: number; rev: number; boost: number; lap: string; time: string; place: number };
const W = 512, H = 256, SEG = 22;
/** The clocks behind the screen. Only drawn, and only updated, when you look out of the helmet. */
export class Dash {
  group = new THREE.Group(); private x: CanvasRenderingContext2D; private t: THREE.CanvasTexture; private wait = 0; private font: string;
  constructor(font: string) {
    const c = document.createElement("canvas"); c.width = W; c.height = H; this.x = c.getContext("2d")!; this.t = new THREE.CanvasTexture(c); this.t.colorSpace = THREE.SRGBColorSpace; this.t.anisotropy = 8; this.font = font;
    // Local axes: x across, y up the face, z out of the face towards the rider
    const face = new THREE.MeshBasicNodeMaterial(), glass = uv().y.mul(0.05).add(0.012); face.colorNode = texture(this.t, uv()).rgb.mul(1.55).add(vec3(0.25, 0.3, 0.4).mul(glass)); const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.150, 0.075), face); screen.position.z = 0.0072;
    const shell = new THREE.MeshStandardNodeMaterial({ color: "#0b0c0e", roughness: 0.5, metalness: 0.2 }), body = new THREE.Mesh(new THREE.BoxGeometry(0.168, 0.122, 0.014), shell); body.position.y = -0.0145; this.group.add(body, screen); for (const m of [body, screen]) m.frustumCulled = false;
    this.group.matrixAutoUpdate = false; this.group.visible = false; this.fit([0, 1.004, 0.476]); this.draw({ speed: 0, gear: 0, rev: 0, boost: 0, lap: "1/2", time: "0:00.00", place: 1 });
  }
  private mount = new THREE.Matrix4();
  /** Bolt it to a different machine. */
  fit(at: [number, number, number], lean = 0.62) { this.mount.compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(-lean, Math.PI, 0, "YXZ")), new THREE.Vector3(1, 1, 1)); }
  update(on: boolean, chassis: THREE.Matrix4, r: () => Reading, dt: number) { this.group.visible = on; if (!on) return; this.group.matrix.multiplyMatrices(chassis, this.mount); this.group.matrixWorldNeedsUpdate = true; if ((this.wait -= dt) <= 0) { this.wait = 1 / 15; this.draw(r()); } }
  private draw(r: Reading) {
    const x = this.x, f = (w: number, px: number, style = "") => (x.font = `${style} ${w} ${px}px ${this.font}`); x.fillStyle = "#05070a"; x.fillRect(0, 0, W, H); x.textBaseline = "alphabetic";
    for (let i = 0; i < SEG; i++) { const on = i / SEG < r.rev, hot = i >= SEG - 4; x.fillStyle = on ? (r.rev > 0.93 ? "#ff3b1d" : hot ? "#ff7a1d" : "#e9f1ff") : "#1a2029"; const h = 22 + 14 * (i / SEG); x.fillRect(18 + i * 21.8, 54 - h, 17, h); }
    x.fillStyle = "#f3efe6"; x.textAlign = "left"; f(900, 150, "italic"); x.fillText(r.gear ? String(r.gear) : "N", 22, 196); x.textAlign = "right"; f(900, 104, "italic"); x.fillText(String(Math.round(r.speed)), 484, 164); x.fillStyle = "#8e98a6"; f(600, 24); x.fillText("km/h", 484, 194);
    x.fillStyle = "#f3efe6"; f(700, 30); x.textAlign = "left"; x.fillText(r.time, 22, 238); x.textAlign = "right"; x.fillText(`P${r.place}   ${r.lap}`, 484, 238); x.fillStyle = "#262d38"; x.fillRect(190, 222, 128, 14); x.fillStyle = "#ff3b1d"; x.fillRect(190, 222, 128 * r.boost, 14); this.t.needsUpdate = true;
  }
}
