import { sampleAt, WALL, type Track } from "./track";

export const DT = 1 / 120, G = 9.81;
/** One set of numbers for every machine. Tuned so a rider with only on/off keys can lap cleanly. */
export const SPEC = {
  mass: 260, power: 160_000, maxDrive: 10.5, maxBrake: 10.5, dragUpright: 0.24, dragTuck: 0.19, roll: 40,
  maxLean: (55 * Math.PI) / 180, leanOmega: 7.5, minTurnSpeed: 8, followAssist: 0.35, steerIn: 5.5, steerOut: 9, verge: 6.3, vergeDrag: 5,
  gears: [30, 43, 55, 66.5, 77.5, 97], redline: 14_200,
};
export type Input = { throttle: number; brake: number; steer: number; tuck: boolean; boost: boolean };
export const idle = (): Input => ({ throttle: 0, brake: 0, steer: 0, tuck: false, boost: false });

export class Bike {
  s = 0; d = 0; h = 0; v = 0; lean = 0; leanV = 0; steer = 0; acc = 0; lap = 0; dist = 0; gear = 1; rpm = 1500; cut = 0; hits = 0; scrape = 0; verge = 0; boosting = 0; draft = 0; throttle = 0; brake = 0;
  susF = 0; susR = 0; vF = 0; vR = 0; spin = 0;
  constructor(s = 0, d = 0) { this.s = s; this.d = d; }
  /** Positive steer, lean, d and curvature all mean left. `push` scales drive, `grip` scales braking. */
  step(i: Input, t: Track, dt = DT, push = 1, grip = 1) {
    const P = SPEC, k = sampleAt(t, this.s).k;
    // Keys are 0 or 1, so ramp them into an analogue stick
    const rate = Math.abs(i.steer) > Math.abs(this.steer) || i.steer * this.steer < 0 ? P.steerIn : P.steerOut; this.steer += clamp(i.steer - this.steer, -rate * dt, rate * dt); this.throttle += clamp(i.throttle - this.throttle, -10 * dt, 7 * dt); this.brake += clamp(i.brake - this.brake, -12 * dt, 9 * dt);
    this.boosting += ((i.boost ? 1 : 0) - this.boosting) * Math.min(1, dt * 6);
    // Drive, drag and brakes
    this.cut = Math.max(0, this.cut - dt); const drive = this.cut > 0 ? 0 : this.throttle * push * (1 + 0.42 * this.boosting) * Math.min(P.maxDrive, P.power / (P.mass * Math.max(this.v, 1)));
    const drag = ((i.tuck ? P.dragTuck : P.dragUpright) * (1 - 0.34 * this.draft) * (1 - 0.18 * this.boosting) * this.v * this.v + (this.v > 0.1 ? P.roll : 0)) / P.mass, off = Math.abs(this.d) > P.verge;
    let a = drive - drag - this.brake * P.maxBrake * grip - (1 - this.throttle) * Math.min(1.6, this.v * 0.05); if (off) a -= P.vergeDrag * clamp(this.v / 25, 0, 1); const v0 = this.v; this.v = Math.max(0, this.v + a * dt); this.acc = (this.v - v0) / dt;
    // Lean follows as a critically damped spring; a leaning bike turns at g*tan(lean)/v
    const follow = P.followAssist * Math.atan((this.v * this.v * k) / G), target = clamp(this.steer * P.maxLean + follow, -P.maxLean, P.maxLean); this.leanV += ((target - this.lean) * P.leanOmega ** 2 - 2 * P.leanOmega * this.leanV) * dt; this.lean += this.leanV * dt;
    const yaw = (G * Math.tan(this.lean)) / Math.max(this.v, P.minTurnSpeed), sd = (this.v * Math.cos(this.h)) / Math.max(0.2, 1 - this.d * k); this.s += sd * dt; this.dist += sd * dt; this.d += this.v * Math.sin(this.h) * dt; this.h = clamp(this.h + (yaw * clamp(this.v / 3, 0, 1) - k * sd) * dt, -1.2, 1.2);
    this.verge = off ? 1 : 0; this.scrape = Math.max(0, this.scrape - dt * 4); const wall = WALL - 0.45;
    if (Math.abs(this.d) > wall) { this.d = Math.sign(this.d) * wall; if (Math.sign(this.h) === Math.sign(this.d)) { const hit = Math.min(1, Math.abs(Math.sin(this.h)) * this.v * 0.11); this.h *= -0.28; this.v *= 1 - 0.05 - hit * 0.32; this.hits++; this.scrape = Math.max(this.scrape, 0.35 + hit); } }
    if (this.s >= t.length) { this.s -= t.length; this.lap++; } else if (this.s < 0) { this.s += t.length; this.lap--; }
    // Gearbox and suspension
    const top = P.gears[this.gear - 1], want = Math.max(this.v < 6 ? 3800 + 6200 * this.throttle : 0, (this.v / top) * P.redline); this.rpm += (Math.max(1500, want) - this.rpm) * Math.min(1, dt * 22);
    if (this.cut <= 0) { if (this.v > top * 0.985 && this.gear < 6) { this.gear++; this.cut = 0.055; } else if (this.gear > 1 && this.v < P.gears[this.gear - 2] * 0.80) { this.gear--; this.cut = 0.045; } }
    const load = this.acc / G, bump = off ? (Math.sin(this.dist * 4.1) + Math.sin(this.dist * 7.3)) * 0.006 : (Math.sin(this.dist * 0.9) + Math.sin(this.dist * 2.3)) * 0.0016 * clamp(this.v / 40, 0, 1), press = (1 / Math.max(0.55, Math.cos(this.lean)) - 1) * 0.02, tf = clamp(-load * 0.050 + press + bump, -0.03, 0.075), tr = clamp(load * 0.030 + press - bump, -0.025, 0.05);
    this.vF += ((tf - this.susF) * 520 - 30 * this.vF) * dt; this.susF += this.vF * dt; this.vR += ((tr - this.susR) * 460 - 27 * this.vR) * dt; this.susR += this.vR * dt; this.spin += (this.v / 0.326) * dt; if (this.spin > 6283.185) this.spin -= 6283.185;
  }
}
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
