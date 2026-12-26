import type { WeatherId } from "./weather";

export type MapId = "harbour" | "coast" | "snow" | "neon" | "canyon";
export type P3 = [x: number, y: number, z: number];
/** A stretch of road, in metres from the start line. */
export type Span = readonly [number, number];
/** Stretches with their own scenery. Only the grandstand exists everywhere. */
export type Zones = { stand: Span; tunnel?: Span; bridge?: Span; sea?: Span; town?: Span; market?: Span; farm?: Span; arch?: Span };
export type MapInfo = {
  id: MapId; name: string; about: string; weather: WeatherId; points: P3[]; zones: Zones;
  /** Street lamps: how far apart, how strong, and whether they are lit at all at this time of day. */
  lamps: { every: number; power: number; lit: boolean };
};

/** Streets that meet at corners: each corner is rounded with its own radius. x is left, z is forward. */
function streets(c: [x: number, z: number, r: number, y: number][]): P3[] {
  const n = c.length, out: P3[] = [];
  const cut = c.map(([x, z, r], i) => {
    const [ax, az] = c[(i + n - 1) % n], [bx, bz] = c[(i + 1) % n], la = Math.hypot(ax - x, az - z), lb = Math.hypot(bx - x, bz - z), u = [(ax - x) / la, (az - z) / la], w = [(bx - x) / lb, (bz - z) / lb];
    const half = Math.acos(Math.max(-1, Math.min(1, u[0] * w[0] + u[1] * w[1]))) / 2, t = r / Math.tan(half), m = [u[0] + w[0], u[1] + w[1]], l = Math.hypot(m[0], m[1]) || 1, q = r / Math.sin(half);
    return { a: [x + u[0] * t, z + u[1] * t], b: [x + w[0] * t, z + w[1] * t], o: [x + (m[0] / l) * q, z + (m[1] / l) * q], r, arc: Math.PI - half * 2, len: r * (Math.PI - half * 2) };
  });
  for (let i = 0; i < n; i++) {
    const q = cut[i], next = cut[(i + 1) % n], y0 = c[i][3], y1 = c[(i + 1) % n][3], steps = Math.max(2, Math.round(q.len / 11)), a0 = Math.atan2(q.a[1] - q.o[1], q.a[0] - q.o[0]); let d = Math.atan2(q.b[1] - q.o[1], q.b[0] - q.o[0]) - a0; d = Math.atan2(Math.sin(d), Math.cos(d));
    for (let k = 0; k <= steps; k++) { const a = a0 + (d * k) / steps; out.push([q.o[0] + Math.cos(a) * q.r, y0, q.o[1] + Math.sin(a) * q.r]); }
    const L = Math.hypot(next.a[0] - q.b[0], next.a[1] - q.b[1]), m = Math.max(1, Math.round(L / 45)); for (let k = 1; k < m; k++) { const f = k / m, e = f * f * (3 - 2 * f); out.push([q.b[0] + (next.a[0] - q.b[0]) * f, y0 + (y1 - y0) * e, q.b[1] + (next.a[1] - q.b[1]) * f]); }
  }
  // The first point has to be the start line, in the middle of the street that runs through (0, 0)
  let k = 0, best = 1e9; out.forEach((p, i) => { const e = Math.hypot(p[0], p[2]); if (e < best) { best = e; k = i; } }); const turned = [...out.slice(k), ...out.slice(0, k)]; turned[0] = [0, turned[0][1], 0]; return turned;
}
const mirror = (p: P3[]): P3[] => p.map(([x, y, z]) => [-x, y, z]);

export const MAPS: Record<MapId, MapInfo> = {
  harbour: {
    id: "harbour", name: "Monsoon Harbour", about: "A wet mountain road above the bay, at the last of the light", weather: "rain", lamps: { every: 28, power: 1, lit: true },
    zones: { tunnel: [835, 1085], bridge: [2185, 2395], stand: [-150, 215], sea: [-260, 760] },
    points: [
      [0, 2, 0], [0, 2, 260], [0, 3, 520], [8, 6, 740], [70, 11, 890], [190, 18, 950], [310, 25, 900], [360, 31, 790], [430, 37, 700], [545, 42, 700], [640, 45, 640], [655, 45, 540],
      [590, 42, 470], [470, 37, 440], [405, 32, 360], [430, 26, 250], [480, 20, 130], [450, 14, 20], [350, 9, -60], [290, 6, -160], [200, 4, -255], [80, 2.5, -265], [8, 2, -170],
    ],
  },
  coast: {
    id: "coast", name: "Sunrise Coast", about: "Palms, fishing boats and a painted village as the sun comes up", weather: "summer", lamps: { every: 42, power: 1, lit: false },
    zones: { stand: [-140, 160], sea: [-330, 1010], town: [1430, 1800], bridge: [2010, 2210], farm: [2260, 2900] },
    points: [
      [0, 2.6, 0], [0, 2.6, 230], [-16, 2.8, 430], [-12, 3.4, 620], [24, 7, 790], [34, 13, 930], [92, 20, 1046], [196, 24, 1062], [270, 22, 984], [270, 18, 870],
      [338, 14, 786], [446, 11, 776], [526, 9, 696], [504, 7.4, 588], [412, 6.6, 536], [374, 6.4, 446], [422, 6, 336], [524, 5.4, 258], [548, 4.8, 130], [468, 4.2, 38], [346, 3.8, 18], [264, 3.6, -62], [240, 3.2, -184], [150, 2.9, -272], [42, 2.7, -244], [3, 2.6, -130],
    ],
  },
  snow: {
    id: "snow", name: "Himalayan Pass", about: "Hairpins, prayer flags and ice patches on the way to the top", weather: "winter", lamps: { every: 46, power: 1, lit: false },
    zones: { stand: [-120, 130], town: [-200, 330], tunnel: [1620, 1800], bridge: [2290, 2440] },
    points: mirror([
      [0, 20, 0], [0, 21, 190], [8, 26, 340], [64, 33, 446], [156, 40, 478], [238, 47, 436], [254, 54, 346], [204, 61, 280], [122, 67, 262], [92, 73, 206], [130, 79, 152], [222, 86, 156], [314, 93, 196], [394, 99, 268],
      [488, 102, 300], [570, 99, 232], [582, 92, 112], [520, 84, 22], [428, 76, -22], [386, 68, -104], [424, 60, -194], [404, 52, -294], [304, 44, -336], [206, 37, -294], [112, 30, -304], [32, 23, -244], [2, 20, -122],
    ]),
  },
  neon: {
    id: "neon", name: "Neon Nagar", about: "A city that never sleeps: bright signs, a night market and a flyover", weather: "rain", lamps: { every: 24, power: 0.8, lit: true },
    zones: { stand: [-110, 110], tunnel: [1640, 1800], bridge: [650, 1165], market: [2010, 2330] },
    points: mirror(streets([
      [0, 430, 36, 2], [176, 430, 32, 3], [176, 640, 78, 11], [450, 640, 78, 11], [450, 384, 34, 3], [616, 384, 40, 1], [616, 110, 36, 1], [436, 110, 30, 2], [436, -120, 58, 2], [204, -120, 32, 2], [204, -292, 46, 2], [0, -292, 50, 2],
    ])),
  },
  canyon: {
    id: "canyon", name: "Red Canyon", about: "Flat out between red cliffs, under a stone arch, in the midday heat", weather: "summer", lamps: { every: 60, power: 1, lit: false },
    zones: { stand: [-140, 150], arch: [600, 640], bridge: [1420, 1580], tunnel: [2240, 2400] },
    points: [
      [0, 34, 0], [0, 34, 300], [12, 36, 560], [74, 42, 780], [204, 48, 902], [364, 50, 902], [486, 45, 800], [506, 39, 650], [446, 36, 520], [464, 32, 380], [584, 28, 300], [704, 30, 200], [728, 35, 40], [646, 40, -92], [504, 42, -136], [402, 40, -226], [300, 37, -364], [160, 35, -404], [40, 34, -322], [3, 34, -180],
    ],
  },
};
export const MAP_IDS = Object.keys(MAPS) as MapId[];
