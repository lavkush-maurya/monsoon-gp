import * as THREE from "three/webgpu";
import { attribute, cameraPosition, cameraViewMatrix, float, max, mix, normalize, positionWorld, sin, smoothstep, texture, vec2, vec3 } from "three/tsl";
import { U, type Maps } from "./shading";
type N1 = THREE.Node<"float">; type N3 = THREE.Node<"vec3">;
const tone = (h: string) => { const c = new THREE.Color(h); return vec3(c.r, c.g, c.b) as unknown as N3; };

/** Open water. `clear` lets things below show through near by; `shore` geometry carries metres from the beach, which paints shallows and rolls foam onto the sand. */
export function water(maps: Maps, o: { deep: string; shallow?: string; clear?: number; shore?: boolean; rough?: number; wave?: number } = { deep: "#0f1f2e" }) {
  const P = positionWorld, m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: true }), k = o.wave ?? 1, w1 = texture(maps.water, P.xz.mul(0.021).add(vec2(U.time.mul(0.006), U.time.mul(0.004)))), w2 = texture(maps.water, P.xz.mul(0.0063).sub(vec2(U.time.mul(0.002), 0))), w3 = texture(maps.water, P.xz.mul(0.09).add(vec2(U.time.mul(0.02), U.time.mul(-0.016)))), dist = max(cameraPosition.sub(P).length(), 1);
  const nn = w1.xy.add(w2.xy).add(w3.xy.sub(0.5).mul(0.5)).sub(1).mul(smoothstep(900, 40, dist).mul(0.32 * k).add(0.05 * k)).mul(U.wind.mul(0.6).add(0.8)); m.normalNode = normalize(vec3(nn.x, 1, nn.y)).transformDirection(cameraViewMatrix); let col = tone(o.deep), rough = float(o.rough ?? 0.12) as unknown as N1, op = smoothstep(260, 900, dist).mul(-(o.clear ?? 0.42)).add(0.94) as unknown as N1;
  if (o.shore) {
    const d = attribute<"float">("shore", "float"), n = texture(maps.noise, P.xz.mul(0.027)).x, n2 = texture(maps.noise, P.xz.mul(0.21).add(vec2(0, U.time.mul(0.012)))).y, swell = sin(d.mul(0.17).add(U.time.mul(0.85)).add(n.mul(9))), crest = smoothstep(0.86, 0.99, swell).mul(smoothstep(46, 9, d)), lap = smoothstep(2.6, 0.2, d.add(sin(U.time.mul(0.55).add(n.mul(12))).mul(2.0)).sub(1.0)), foam = crest.max(lap).mul(smoothstep(0.34, 0.62, n2.add(crest.mul(0.12)).add(lap.mul(0.2)))).clamp(0, 1);
    col = mix(mix(tone(o.shallow ?? "#4fa39a"), tone(o.deep), smoothstep(4, 90, d)), vec3(0.80, 0.86, 0.88), foam) as unknown as N3; rough = mix(rough, float(0.75), foam) as unknown as N1; op = mix(smoothstep(-2.5, 10, d).mul(0.72).add(0.2), float(1), foam.max(smoothstep(40, 90, d))) as unknown as N1;
  }
  m.colorNode = col; m.roughnessNode = rough; m.metalnessNode = float(0); m.opacityNode = op; m.emissiveNode = col.mul(U.fill).mul(0.55) as unknown as N3; return m;
}
