import * as THREE from "three/webgpu";
import type { MapId } from "../maps";
import type { Air } from "../weather";
import { U } from "./shading";

/** The light over one map on a fair day (or night). The weather bends it from there. Colours are written as you would pick them on screen. */
export type Look = {
  zenith: string; mid: string; low: string; warm: string; glow: string; core: string; under: string; cloudLit: string; cloudDark: string;
  /** Direction to the sun: [x, z] on the ground, then degrees above the horizon. */ sun: [number, number]; high: number; tint: string; power: number;
  stars: number; moon: number; fill: [number, number, number]; env: number; fogCool: string; fogWarm: string; fogK: number; exposure: number;
  /** 0 in full daylight, 1 at night: lights in windows, lamps, neon. */ night: number;
};
export const LOOKS: Record<MapId, Look> = {
  harbour: { zenith: "#070d18", mid: "#22364f", low: "#2b4362", warm: "#8f4a3c", glow: "#d9734a", core: "#ffb27a", under: "#0a1018", cloudLit: "#c46a4b", cloudDark: "#101a2b", sun: [-0.55, 0.83], high: -4, tint: "#ffb27a", power: 0, stars: 0.9, moon: 1, fill: [0.115, 0.165, 0.27], env: 1.75, fogCool: "#1b2c44", fogWarm: "#7a4636", fogK: 0.00125, exposure: 1, night: 1 },
  coast: { zenith: "#33588f", mid: "#7296bf", low: "#d7bfb4", warm: "#ffb98c", glow: "#ff9d5e", core: "#ffe3b4", under: "#5e6d72", cloudLit: "#ffd9b8", cloudDark: "#7d83a0", sun: [-0.62, 0.78], high: 9, tint: "#ffb576", power: 9.5, stars: 0, moon: 0, fill: [0.33, 0.38, 0.52], env: 0.95, fogCool: "#a3b4c8", fogWarm: "#ffcb9e", fogK: 0.0009, exposure: 0.92, night: 0.3 },
  snow: { zenith: "#1d4b94", mid: "#4e86c9", low: "#b4d0ea", warm: "#dbe5ec", glow: "#fff0da", core: "#ffffff", under: "#aebccb", cloudLit: "#ffffff", cloudDark: "#9aabc4", sun: [0.62, -0.42], high: 30, tint: "#fff0da", power: 10.5, stars: 0, moon: 0, fill: [0.36, 0.45, 0.66], env: 0.85, fogCool: "#93aeca", fogWarm: "#d0d6da", fogK: 0.0006, exposure: 0.64, night: 0.25 },
  neon: { zenith: "#05060f", mid: "#11132c", low: "#2c1f4c", warm: "#46245a", glow: "#6d2b64", core: "#8c3a72", under: "#0c0a16", cloudLit: "#55285f", cloudDark: "#110e20", sun: [0.4, 0.9], high: -10, tint: "#ffffff", power: 0, stars: 0.12, moon: 0, fill: [0.13, 0.105, 0.24], env: 1.5, fogCool: "#1b1636", fogWarm: "#43204e", fogK: 0.0017, exposure: 1, night: 1 },
  canyon: { zenith: "#2360ae", mid: "#5c98d8", low: "#c9d8df", warm: "#e9dcc9", glow: "#fff1d8", core: "#ffffff", under: "#8a5538", cloudLit: "#ffffff", cloudDark: "#a7b2c3", sun: [-0.72, 0.5], high: 50, tint: "#fff1dc", power: 11.5, stars: 0, moon: 0, fill: [0.42, 0.42, 0.50], env: 0.9, fogCool: "#c8bcb1", fogWarm: "#ecd6ba", fogK: 0.00055, exposure: 0.80, night: 0.12 },
};
const sm = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, t: number) => a + (b - a) * t;
const lin = new Map<string, THREE.Color>(), rgb = (h: string) => { let c = lin.get(h); if (!c) lin.set(h, (c = new THREE.Color(h))); return c; };
const lum = (c: THREE.Color) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722, T = new THREE.Color(), G = new THREE.Color(), F = new THREE.Color();

/** What the engine itself needs to know after a change: sun strength for the shadow light, and how bright reflections of the sky are. */
export const now = { sun: 0, tint: new THREE.Color(), env: 1, exposure: 1, dir: new THREE.Vector3(0, 1, 0) };
/** Turns a map's light and the weather into the numbers every material reads. Cheap enough to run on every frame of a changing sky. */
export function setMood(map: MapId, a: Air) {
  const L = LOOKS[map], over = sm(0.5, 1, a.cloud), veil = sm(0.40, 0.95, a.cloud), dim = 1 - 0.30 * over * (1 - a.snow * 0.6), grey = mix(lum(rgb(L.zenith)), lum(rgb(L.low)), 0.5) * dim * 1.05;
  G.setRGB(grey * 0.95, grey * 1.0, grey * 1.09); F.copy(rgb(L.fogCool)).lerp(G, over * 0.85);
  const put = (u: { value: THREE.Vector3 }, hex: string, k: number, shade = 1) => { T.copy(rgb(hex)).lerp(G, k).multiplyScalar(shade); u.value.set(T.r, T.g, T.b); };
  put(U.zenith, L.zenith, over * 0.8, 1); put(U.mid, L.mid, over * 0.85); put(U.low, L.low, over * 0.8); put(U.warm, L.warm, over * 0.8); put(U.glow, L.glow, over * 0.86); put(U.core, L.core, over * 0.9); put(U.cloudLit, L.cloudLit, over * 0.72); put(U.cloudDark, L.cloudDark, over * 0.55, 1 - 0.25 * over);
  put(U.under, L.under, 0); U.under.value.lerp(new THREE.Vector3(grey * 0.9, grey * 0.95, grey * 1.02), a.snow * 0.75); U.cloud.value = a.cloud; U.stars.value = L.stars * (1 - veil); U.moon.value = L.moon * (1 - 0.7 * over);
  // Sun: thin cloud softens it, thick cloud takes it away
  const h = (L.high * Math.PI) / 180, l = Math.hypot(L.sun[0], L.sun[1]); now.dir.set((L.sun[0] / l) * Math.cos(h), Math.sin(h), (L.sun[1] / l) * Math.cos(h)); U.sun.value.copy(now.dir); now.tint.copy(rgb(L.tint)); now.sun = L.power * (1 - 0.97 * veil) * (1 - 0.9 * a.fog); U.sunlight.value.set(now.tint.r, now.tint.g, now.tint.b).multiplyScalar(now.sun); U.disc.value = L.power > 0 ? 1 - veil : 0;
  const lift = 1 + 0.10 * veil * (L.power > 0 ? 1 : 0) + a.snow * 0.18, f = lum(T.setRGB(...L.fill)); U.fill.value.set(mix(L.fill[0], f * 0.97, over * 0.7), mix(L.fill[1], f, over * 0.7), mix(L.fill[2], f * 1.1, over * 0.7)).multiplyScalar(lift * dim); now.env = L.env * (1 + 0.1 * a.snow); now.exposure = L.exposure * mix(1, L.power > 0 ? 1.12 : 1.20, veil) * (1 - a.snow * (map === "snow" ? 0 : L.power > 0 ? 0.30 * Math.min(1, L.high / 45) : 0.14));
  // Air: rain and snow thicken it, fog closes it
  const mist = a.fog ** 1.4; U.mist.value = mist * 0.96; T.copy(F).lerp(rgb(L.low), 0.15 + mist * 0.45 * (1 - over)); U.fogCool.value.set(T.r, T.g, T.b); T.copy(rgb(L.fogWarm)).lerp(F, over * 0.9); U.fogWarm.value.set(T.r, T.g, T.b); U.fogK.value = L.fogK * (1 + over * 0.9 + a.rain * 0.9 + a.flakes * 1.8) + mist * 0.0125; U.fogNear.value = mix(260, 34, sm(0.1, 0.9, a.fog));
  U.wet.value = a.wet; U.pool.value = a.puddle; U.rain.value = a.rain; U.snow.value = a.snow; U.flakes.value = a.flakes; U.ice.value = a.ice; U.wind.value = 0.35 + a.gust; U.night.value = Math.min(1, L.night + (1 - L.night) * (0.55 * over + 0.25 * a.fog)); return now;
}
