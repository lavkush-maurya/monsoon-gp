import * as THREE from "three/webgpu";
import { place } from "../../sim/track";
import { inZone, rng } from "../geo";
import { fbm, lerp, MOUNTAIN, sm, type Shape } from "../land";
import { Skyline } from "../skyline";
import { water } from "../water";
import type { Ctx, Recipe } from "../world";

const shape: Shape = {
  // A mountain that leans over the outside of the lap, and a bay on the other side
  wild(x, z, q, L) {
    const e = Math.max(sm(900, 1300, z), sm(-320, -760, z)), inland = sm(lerp(-26, -430, e), lerp(60, 330, e), x), far = L.inside(x, z) ? 0 : Math.max(0, x > 40 ? Math.max(x - 560, z - 900, -z - 290, 0) + Math.max(0, (q?.dist ?? 130) - 14) * 0.6 : Math.max(z - 860, -z - 260, 0));
    const rid = 1 - Math.abs(fbm(x / 210 + 3, z / 210, 5) * 2 - 1), slope = 1.6 + 0.06 * Math.max(0, x - 16) + 9 * (fbm(x / 90, z / 90) - 0.5) * sm(20, 90, x);
    return lerp(-9, slope + sm(0, 640, far) * (150 + 190 * rid) + sm(0, 90, far) * (14 + 26 * fbm(x / 60, z / 60)), inland);
  },
  shore: (x, _z, q, a) => (x < 6 && q.d < 0 ? sm(11, 15, a) : 0), sea: -6, pads: [{ s: [2440, 2930], d: [13, 30] }, { s: [2520, 2900], d: [-30, -13] }],
};
/** The harbour town, the city over the water, and everything on the hillsides. */
function build(c: Ctx) {
  const { t, land, maps, grove, scene, street } = c, r = rng(23), stucco = ["#c9b28a", "#b98a5a", "#8fa8a0", "#c2a79a", "#a5b0b8", "#d8c9a8", "#9a6a52"], tiles = ["#7a3420", "#8a4a2a", "#5a2a20"];
  // The harbour town on the way back down
  c.row({ from: 2442, to: 2925, d: 12.6, side: 1, styles: ["plaster", "plaster", "flats"], colors: stucco, roofs: tiles, floors: [1, 3], w: [9, 15], gap: [2, 7], shops: 0.5, pitched: 0.4, balconies: 0.45 }); c.row({ from: 2524, to: 2895, d: 12.8, side: -1, styles: ["plaster", "flats"], colors: stucco, roofs: tiles, floors: [1, 2.6], w: [8, 13], gap: [4, 14], shops: 0.35, pitched: 0.5, balconies: 0.3 });
  street.along(2560, 2700, 10.2); for (const s of [2600, 2640, 2680]) street.across(s, { flags: true }); street.chai(2716, 12.6, 6); street.park("rickshaw", 2584, -11.6, 1.5); street.park("scooter", 2632, 11.4, 1.3, "#e0a92a"); street.fair(t.zones.stand[1] + 6); street.poles(-190, 740, 13.6);
  for (let i = 0, made = 0; i < 26000 && made < 3400; i++) {
    const x = -20 + r() * 800, z = -430 + r() * 1540, q = land.near(x, z); if (!q || q.dist < 13.5 || q.dist > 118 || x < 20) continue; if (r() > (q.dist < 40 ? 0.95 : 0.55) * sm(0.36, 0.60, fbm(x / 70, z / 70, 3) + (q.dist < 30 ? 0.12 : 0))) continue;
    if (inZone(t, q.s, "stand", 60) && q.d > 0 && q.dist < 48) continue; if (inZone(t, q.s, "bridge", 5) && q.dist < 24) continue; if (c.portal(q.s, q.dist) || c.built(x, z, 5)) continue;
    const y = land.y(x, z); if (y < 0.6 || Math.abs(land.y(x + 2, z) - y) > 3.4) continue; grove.add(r() < 0.8 ? "pine" : "tree", x, y - 0.3, z, 6 + 8.5 * r() ** 1.5, r() * 6.3, 0.85 + 0.35 * r()); made++;
  }
  for (let s = -250; s < 745; s += 17) { const q = place(t, s + r() * 3, -10.4 - r() * 0.8, -0.2), h = 8.2 + r() * 3.4; grove.add("palm", q.x, q.y, q.z, h, r() * 6.3, 0.92); } for (let s = 240; s < 745; s += 22) { const q = place(t, s + r() * 4, 11.5 + r() * 2, -0.2), h = 7.6 + r() * 3; grove.add("palm", q.x, q.y, q.z, h, r() * 6.3, 0.92); }
  c.verge("grass", 2600, 9.6, 17, 0.5, 0.9, 5); c.verge("shrub", 520, 11, 34, 0.9, 1.9, 9);
  // City over the bay, with its reflection
  const sky = new Skyline(77), core = new THREE.Vector2(-760, 1130); for (let i = 0; i < 430; i++) { const down = r() < 0.46, a = down ? r() * 6.283 : -0.42 + 1.95 * r(), R = down ? 40 + 330 * Math.sqrt(r()) : 1040 + 520 * r(), x = down ? core.x + Math.cos(a) * R * 1.35 : -Math.cos(a) * R - 60, z = down ? core.y + Math.sin(a) * R * 0.6 : 330 + Math.sin(a) * R; if (x > -520) continue; const near = Math.max(0, 1 - Math.hypot(x - core.x, (z - core.y) * 1.5) / 460), h = 12 + 34 * r() + near ** 1.5 * (60 + 190 * r() ** 2); sky.tower(x, z, 16 + 22 * r(), 16 + 22 * r(), h, r() * 0.7, 1); }
  scene.add(sky.build(maps, { water: true, lit: 0.36 })); const sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), water(maps, { deep: "#0a1822" })); sea.position.set(-4520 + 14, -1.2, 400); sea.renderOrder = 2; scene.add(sea);
  c.hamlet(420, 90); street.kite(26, -190, 330, 420, 46, 130);
}
export const harbour: Recipe = { shape, soil: MOUNTAIN, build };
