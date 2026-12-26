export type BikeId = "super" | "naked" | "cafe" | "adv";
const deg = Math.PI / 180;
/** The first set is the superbike the whole game was tuned around. A rider with only on/off keys can lap cleanly on any of them. */
export const SPEC = {
  mass: 260, power: 160_000, maxDrive: 10.5, maxBrake: 10.5, dragUpright: 0.24, dragTuck: 0.19, roll: 40,
  maxLean: 55 * deg, leanOmega: 7.5, minTurnSpeed: 8, followAssist: 0.35, steerIn: 5.5, steerOut: 9, verge: 6.3, vergeDrag: 5,
  gears: [30, 43, 55, 66.5, 77.5, 97], redline: 14_200,
  /** How much of a slippery road this bike feels, and how fast its boost fills. */ rough: 1, charge: 1,
};
export type Spec = typeof SPEC;
export type BikeInfo = {
  id: BikeId; name: string; maker: string; about: string; spec: Spec;
  /** Bars on the start screen, 0 to 1: speed, turning, loose surfaces. */ show: [speed: number, turn: number, grip: number];
  /** Engine note: pitch against the superbike, and how much slow thump sits under it. */ tone: { pitch: number; thump: number; edge: number };
};
export const BIKES: Record<BikeId, BikeInfo> = {
  super: { id: "super", name: "Superbike", maker: "Nammaro RR", about: "Fastest on the straights", spec: SPEC, show: [1, 0.62, 0.5], tone: { pitch: 1, thump: 0, edge: 1 } },
  naked: {
    id: "naked", name: "Street fighter", maker: "Bengavolt N9", about: "Pulls hardest out of slow corners", show: [0.76, 0.8, 0.58], tone: { pitch: 0.84, thump: 0.25, edge: 0.85 },
    spec: { ...SPEC, mass: 262, power: 138_000, maxDrive: 11.8, maxBrake: 10.9, dragUpright: 0.27, dragTuck: 0.215, maxLean: 56 * deg, leanOmega: 8.6, steerIn: 6.4, gears: [28, 40, 51, 62, 73, 90], redline: 11_800, rough: 0.9, charge: 1.1 },
  },
  cafe: {
    id: "cafe", name: "Café racer", maker: "Surtiva 650", about: "Light, and drops into bends the quickest", show: [0.6, 1, 0.52], tone: { pitch: 0.66, thump: 0.7, edge: 0.6 },
    spec: { ...SPEC, mass: 230, power: 119_000, maxDrive: 11.0, maxBrake: 10.6, dragUpright: 0.222, dragTuck: 0.178, maxLean: 57.5 * deg, leanOmega: 9.6, steerIn: 7.2, gears: [26, 37, 48, 59, 70, 86], redline: 9_600, rough: 0.95, charge: 1.35 },
  },
  adv: {
    id: "adv", name: "Adventure", maker: "Tapivo X", about: "Hardly notices rain, snow or gravel", show: [0.56, 0.56, 1], tone: { pitch: 0.58, thump: 0.55, edge: 0.7 },
    spec: { ...SPEC, mass: 284, power: 132_000, maxDrive: 11.0, maxBrake: 10.4, dragUpright: 0.29, dragTuck: 0.235, maxLean: 55.5 * deg, leanOmega: 7.1, steerIn: 5.4, vergeDrag: 1.8, gears: [26, 37, 48, 59, 70, 86], redline: 9_800, rough: 0.55, charge: 1.15 },
  },
};
export const BIKE_IDS = Object.keys(BIKES) as BikeId[];
