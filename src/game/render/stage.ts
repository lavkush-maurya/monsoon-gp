import * as THREE from "three/webgpu";
import { MAPS, type MapId } from "../maps";
import { Line } from "../sim/race";
import { buildTrack, gap, type Track } from "../sim/track";
import type { Air } from "../weather";
import { headlamp, LampPool, Sun } from "./lights";
import { setMood } from "./look";
import { FX, type Level } from "./pipeline";
import { LAMP, U } from "./shading";
import { SkyLight } from "./sky";
import { buildWorld, type Shared, type World } from "./world";

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
/** One map, built and lit. Made behind the loader, and thrown away when another map is picked. */
export class Stage {
  scene = new THREE.Scene(); track: Track; line: Line; world!: World; day: boolean; /** The rider's own headlight, on maps where it is dark. */ beam: ReturnType<typeof headlamp> | null = null;
  private sun: Sun | null = null; private pool: LampPool | null = null; private sky!: SkyLight; private shot = -9; private guests: THREE.Object3D[] = [];
  constructor(private renderer: THREE.WebGPURenderer, public map: MapId, private size: number) { this.track = buildTrack(1, MAPS[map]); this.line = new Line(this.track); this.day = !MAPS[map].lamps.lit; }
  async build(shared: Shared, air: Air, level: Level, guests: THREE.Object3D[], say: (share: number, label: string) => Promise<void>) {
    this.world = await buildWorld({ scene: this.scene, track: this.track, line: this.line, shared, air, level, say }); this.sky = new SkyLight(this.renderer, this.world.sky);
    if (this.day) this.sun = new Sun(this.scene, this.size * 2); else { this.pool = new LampPool(this.track, this.scene, this.size, (i) => this.world.ctx.recipe.tint?.(i) ?? LAMP); this.beam = headlamp(this.size); this.beam.group.matrixAutoUpdate = false; this.scene.add(this.beam.group); }
    this.guests = guests; this.scene.add(...guests); this.weather(air, true);
  }
  /** Bend the light to the weather. A changing sky calls this on every frame; reflections of it are taken again only now and then. */
  weather(air: Air, now = false) { const m = setMood(this.map, air); FX.exposure.value = m.exposure; this.scene.environmentIntensity = m.env; if (now || U.time.value - this.shot > 1.6 || U.time.value < this.shot) { this.shot = U.time.value; this.scene.environment = this.sky.shoot(); } }
  /** 1 deep inside the tunnel, 0 outside, with a short fade at the mouths. */
  inside(s: number, soft = 16) { const z = this.track.zones.tunnel; return z ? clamp(Math.min(gap(this.track, z[0], s), gap(this.track, s, z[1])) / soft + 0.5, 0, 1) : 0; }
  /** Metres to the nearest end of a zone, 0 inside it, a lot if there is none. */
  far(s: number, zone: "stand" | "sea" | "town" | "market" | "bridge" | "tunnel") { const z = this.track.zones[zone]; if (!z) return 1e4; const a = gap(this.track, z[0], s), b = gap(this.track, s, z[1]); return a > 0 && b > 0 ? 0 : Math.min(Math.abs(a), Math.abs(b)); }
  update(eye: THREE.Vector3, ahead: THREE.Vector3, s: number, rider: THREE.Matrix4) {
    this.world.tick(U.time.value, eye); this.sun?.update(eye, ahead); this.pool?.update(s); U.lit.value = this.far(s, "tunnel") < 170 ? 1 : 0; if (this.beam) { this.beam.group.matrix.copy(rider); this.beam.group.matrixWorldNeedsUpdate = true; }
  }
  /** Free the graphics memory of everything that belongs to this map alone. */
  dispose() {
    this.scene.remove(...this.guests); const mats = new Set<THREE.Material>(); this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry && !(o as THREE.Sprite).isSprite) m.geometry.dispose(); if (m.material) for (const x of Array.isArray(m.material) ? m.material : [m.material]) mats.add(x); if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose(); const l = o as THREE.SpotLight; if (l.isLight || l.shadow) l.shadow?.dispose(); }); for (const m of mats) m.dispose(); this.sky?.dispose(); this.scene.environment = null; this.scene.clear();
  }
}
