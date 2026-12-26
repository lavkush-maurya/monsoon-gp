/** Weather, as numbers. The same values set the grip, the look and the sound, so what you see is what you feel. */
export type WeatherId = "summer" | "rain" | "storm" | "winter" | "fog" | "change";
export type Air = {
  /** Water film on the road, standing water, falling rain. */ wet: number; puddle: number; rain: number;
  /** Snow lying, snow falling, ice patches on the road. */ snow: number; flakes: number; ice: number;
  /** Cover of the sky, mist, gusts that push the bike, lightning. */ cloud: number; fog: number; gust: number; bolt: number;
  /** 1 is a tuned bike on a wet road. */ grip: number;
};
export type WeatherInfo = { id: WeatherId; name: string; about: string };
export const WEATHERS: WeatherInfo[] = [
  { id: "summer", name: "Summer", about: "Dry road, full grip" },
  { id: "rain", name: "Rain", about: "Shiny road, puddles that make you run wide" },
  { id: "storm", name: "Storm", about: "Heavy rain, lightning and gusts that push the bike" },
  { id: "winter", name: "Winter", about: "Snow, low grip and patches of ice" },
  { id: "fog", name: "Fog", about: "You see each corner late" },
  { id: "change", name: "Changing sky", about: "Starts dry, then the monsoon breaks partway through" },
];
export const WEATHER_IDS = WEATHERS.map((w) => w.id);

const AIR: Record<Exclude<WeatherId, "change">, Air> = {
  summer: { wet: 0, puddle: 0, rain: 0, snow: 0, flakes: 0, ice: 0, cloud: 0.18, fog: 0, gust: 0, bolt: 0, grip: 1.08 },
  rain: { wet: 1, puddle: 1, rain: 0.42, snow: 0, flakes: 0, ice: 0, cloud: 0.55, fog: 0.12, gust: 0, bolt: 0, grip: 1 },
  storm: { wet: 1, puddle: 1, rain: 1, snow: 0, flakes: 0, ice: 0, cloud: 1, fog: 0.4, gust: 1, bolt: 1, grip: 0.96 },
  winter: { wet: 0.18, puddle: 0, rain: 0, snow: 1, flakes: 0.75, ice: 1, cloud: 0.62, fog: 0.26, gust: 0.15, bolt: 0, grip: 0.87 },
  fog: { wet: 0.42, puddle: 0.3, rain: 0, snow: 0, flakes: 0, ice: 0, cloud: 0.8, fog: 1, gust: 0, bolt: 0, grip: 1.02 },
};
const KEYS = Object.keys(AIR.summer) as (keyof Air)[];
const ease = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** One race's weather. For a changing sky everything follows from the seed, so friends in one room get the same rain at the same moment. */
export class Weather {
  /** Seconds into the race when the first drops fall, or null if it never changes. */
  breaks: number | null = null; private now: Air;
  constructor(public id: WeatherId, seed = 1, expected = 150) {
    this.now = { ...AIR[id === "change" ? "summer" : id] }; if (id === "change") this.breaks = expected * (0.24 + 0.2 * (((Math.imul(seed, 48271) >>> 0) % 1000) / 1000));
  }
  /** The air at a moment of the race. The same object is reused, so read it, don't keep it. */
  at(time: number): Air {
    if (this.breaks === null) return this.now; const t = time - this.breaks, a = AIR.summer, b = AIR.storm, r = AIR.rain, o = this.now, cloud = ease(-16, 2, t), rain = ease(0, 9, t), wet = ease(1, 26, t), pool = ease(9, 42, t), late = ease(48, 80, t);
    for (const k of KEYS) { const w = k === "cloud" || k === "fog" || k === "gust" || k === "bolt" ? cloud : k === "rain" ? rain : k === "puddle" ? pool : wet; const full = b[k] + (r[k] - b[k]) * late; o[k] = a[k] + (full - a[k]) * w; } return o;
  }
}
