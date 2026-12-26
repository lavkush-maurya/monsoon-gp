import type { BikeInfo } from "../bikes";
import { bytes } from "../bytes";
import type { Bike } from "../sim/bike";
import { FILES } from "../store";
import type { Air } from "../weather";
import { weatherSounds } from "./synth";

const RPM = [2600, 4400, 6400, 8400, 10400, 12400, 14200];
/** Files with a lead-in are looped inside it, so the padding an MP3 adds is never heard. */
const LOOPS: Record<string, [string, number, number]> = { wind: ["mp3", 0.27, 5], wet: ["mp3", 0.27, 5], crowd: ["mp3", 0.27, 7], night: ["mp3", 0.27, 6], music: ["mp3", 0.52, 44.13793650793651], scrape: ["flac", 0, 0] };
const SHOTS = ["bump", "shift", "boost", "near", "echo"];
const FILE_LIST = [...RPM.flatMap((_, i) => [`eng_on_${i}.flac`, `eng_off_${i}.flac`]), ...Object.entries(LOOPS).map(([n, [e]]) => `${n}.${e}`), ...SHOTS.map((n) => `${n}.flac`)];
export type Heard = { d: number; side: number; v: number; closing: number; rpm: number };

/** The live mix. Every level moves on a short glide, so nothing ever clicks. */
export class Mixer {
  ctx: AudioContext; ready = false; muted = false; private buf: Record<string, AudioBuffer> = {}; private master: GainNode; private out: GainNode; private eng: { on: Voice; off: Voice }[] = []; private bus!: Record<"engine" | "world" | "music" | "fx", GainNode>; private loops: Record<string, Voice> = {}; private tone!: BiquadFilterNode; private windF!: BiquadFilterNode; private rumble!: BiquadFilterNode; private musicF!: BiquadFilterNode; private send!: GainNode; private rivals: { src: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode; f: BiquadFilterNode }[] = []; private rough!: GainNode; private rainF!: BiquadFilterNode; private gustF!: BiquadFilterNode; private beat!: OscillatorNode; private beatF!: BiquadFilterNode; private beatG!: GainNode; private kind = { redline: 14200, pitch: 1, thump: 0, edge: 1 };
  constructor() {
    this.ctx = new AudioContext({ latencyHint: "interactive" }); const c = this.ctx, limit = c.createDynamicsCompressor(); limit.threshold.value = -10; limit.knee.value = 8; limit.ratio.value = 9; limit.attack.value = 0.004; limit.release.value = 0.16; this.out = c.createGain(); this.master = c.createGain(); this.master.gain.value = 0; this.out.connect(this.master).connect(limit).connect(c.destination);
  }
  async load(step: () => void) {
    await Promise.all(FILE_LIST.map(async (f) => { for (let k = 0; ; k++) { try { this.buf[f.split(".")[0]] = await this.ctx.decodeAudioData(await bytes(`${FILES}audio/${f}`)); break; } catch (e) { if (k >= 2) { console.warn(`sound ${f} did not load`, e); break; } await new Promise((q) => setTimeout(q, 300 * (k + 1))); } } step(); }));
    Object.assign(this.buf, weatherSounds(this.ctx)); this.wire(); this.ready = true;
  }
  readonly files = FILE_LIST.length;
  private gain(v: number, to: AudioNode) { const g = this.ctx.createGain(); g.gain.value = v; g.connect(to); return g; }
  private loop(name: string, to: AudioNode, level = 0): Voice { const c = this.ctx, g = this.gain(level, to), s = c.createBufferSource(), L = LOOPS[name]; if (this.buf[name]) s.buffer = this.buf[name]; s.loop = true; if (L && L[2]) { s.loopStart = L[1]; s.loopEnd = L[1] + L[2]; } s.connect(g); s.start(0, L ? L[1] : Math.random() * 0.5); return { src: s, gain: g }; }
  private wire() {
    const c = this.ctx, filt = (type: BiquadFilterType, f: number, q = 0.7) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }; this.bus = { engine: this.gain(0.62, this.out), world: this.gain(0.8, this.out), music: this.gain(0.34, this.out), fx: this.gain(0.9, this.out) };
    // The rider's own engine, with a little weight under it and an echo that opens up in the tunnel
    this.tone = filt("lowpass", 9000); const low = filt("lowshelf", 140); low.gain.value = 5; this.tone.connect(low).connect(this.bus.engine); this.eng = RPM.map((_, i) => ({ on: this.loop(`eng_on_${i}`, this.tone), off: this.loop(`eng_off_${i}`, this.tone) }));
    const echo = c.createConvolver(); if (this.buf.echo) echo.buffer = this.buf.echo; this.send = this.gain(0, echo); echo.connect(this.gain(0.75, this.out)); low.connect(this.send); this.bus.world.connect(this.send); this.bus.fx.connect(this.send);
    this.windF = filt("bandpass", 500, 0.5); this.windF.connect(this.bus.world); this.loops.wind = this.loop("wind", this.windF); this.loops.wet = this.loop("wet", this.bus.world); this.rumble = filt("lowpass", 160, 2); this.rumble.connect(this.bus.world); this.rough = this.gain(0, this.rumble); const r = this.loop("wind", this.rough, 1); r.src.playbackRate.value = 1.7; this.loops.crowd = this.loop("crowd", this.bus.world); this.loops.night = this.loop("night", this.bus.world, 0.25); this.loops.scrape = this.loop("scrape", this.bus.fx);
    // Weather and places
    this.rainF = filt("lowpass", 9000); this.rainF.connect(this.bus.world); this.loops.rain = this.loop("rain", this.rainF); this.loops.patter = this.loop("rain", this.bus.world); this.loops.patter.src.playbackRate.value = 0.62; for (const n of ["waves", "city", "birds"]) this.loops[n] = this.loop(n, this.bus.world); this.gustF = filt("bandpass", 420, 0.9); this.gustF.connect(this.bus.world); this.loops.gust = this.loop("wind", this.gustF);
    // Twins and singles: a slow, heavy beat under the recorded engine
    const real = new Float32Array(20), imag = new Float32Array(20); for (let k = 1; k < 20; k++) { real[k] = Math.cos(k * 1.7) / k ** 0.75; imag[k] = Math.sin(k * 2.3) / k ** 0.75; } this.beat = c.createOscillator(); this.beat.setPeriodicWave(c.createPeriodicWave(real, imag)); this.beatF = filt("lowpass", 700, 1.2); this.beatG = this.gain(0, this.beatF); this.beatF.connect(this.tone); this.beat.connect(this.beatG); this.beat.start();
    this.musicF = filt("lowpass", 20000); this.musicF.connect(this.bus.music); this.loops.music = this.loop("music", this.musicF, 0);
    for (let i = 0; i < 3; i++) { const pan = c.createStereoPanner(), f = filt("lowpass", 5000), g = this.gain(0, f); f.connect(pan).connect(this.bus.world); const s = c.createBufferSource(); if (this.buf.eng_on_3) s.buffer = this.buf.eng_on_3; s.loop = true; s.connect(g); s.start(0, i * 0.4); this.rivals.push({ src: s, gain: g, pan, f }); }
  }
  /** Browsers keep sound off until a key is pressed, so this runs on the first one. */
  async wake() { if (this.ctx.state !== "running") await this.ctx.resume().catch(() => {}); if (this.ready) { this.to(this.master.gain, this.muted ? 0 : 1, 0.25); this.to(this.loops.music.gain.gain, 1, 0.9); } }
  mute(on: boolean) { this.muted = on; this.to(this.master.gain, on ? 0 : 1, 0.06); }
  pause(on: boolean) { if (!this.ready) return; for (const b of ["engine", "world", "fx"] as const) this.to(this.bus[b].gain, on ? 0 : { engine: 0.62, world: 0.8, fx: 0.9 }[b], 0.08); this.to(this.musicF.frequency, on ? 520 : 20000, 0.18); this.to(this.bus.music.gain, on ? 0.2 : 0.34, 0.2); }
  private to(p: AudioParam, v: number, tc: number) { p.setTargetAtTime(v, this.ctx.currentTime, tc); }
  private last = 0;
  /** Tune the engine to the machine you ride. */
  bike(b: BikeInfo) { this.kind = { redline: b.spec.redline, ...b.tone }; }
  /** Behind the loader only the music goes on. */
  idle(on: boolean) { if (!this.ready) return; for (const b of ["engine", "world", "fx"] as const) this.to(this.bus[b].gain, on ? 0 : { engine: 0.62, world: 0.8, fx: 0.9 }[b], 0.15); }
  update(b: Bike, o: { tunnel: number; crowd: number; helmet: boolean; rivals: Heard[]; over: boolean; air: Air; sea: number; city: number; day: boolean }) {
    if (!this.ready || this.ctx.state !== "running") return; const now = this.ctx.currentTime; if (now - this.last < 0.014) return; this.last = now; const K = this.kind, sp = Math.min(1, b.v / 88), rpm = Math.max(1700, (b.rpm / K.redline) * 14200 * K.pitch), load = Math.min(1, b.throttle * (b.cut > 0 ? 0.15 : 1) + b.boosting * 0.25); let i = 0; while (i < RPM.length - 2 && rpm > RPM[i + 1]) i++; const x = Math.max(0, Math.min(1, (rpm - RPM[i]) / (RPM[i + 1] - RPM[i])));
    this.eng.forEach((e, k) => { const w = k === i ? Math.cos((x * Math.PI) / 2) : k === i + 1 ? Math.sin((x * Math.PI) / 2) : 0, r = Math.max(0.4, Math.min(2.2, rpm / RPM[k])); if (w > 0 || e.on.live) { this.to(e.on.src.playbackRate, r, 0.012); this.to(e.off.src.playbackRate, r, 0.012); } e.on.live = w > 0; this.to(e.on.gain.gain, w * Math.sin((load * Math.PI) / 2) * 0.92, 0.022); this.to(e.off.gain.gain, w * Math.cos((load * Math.PI) / 2) * 0.62, 0.03); });
    this.to(this.tone.frequency, ((o.helmet ? 2600 : 5200) + 6000 * load * sp + 3000 * b.boosting) * (0.45 + 0.55 * K.edge), 0.05); this.to(this.beat.frequency, (b.rpm / 60) * 0.5 * (K.thump > 0.6 ? 1 : 1.5), 0.015); this.to(this.beatG.gain, K.thump * (0.16 + 0.30 * load), 0.04); this.to(this.beatF.frequency, 380 + 1100 * load, 0.05); this.to(this.send.gain, 0.02 + 0.55 * o.tunnel, 0.12);
    this.to(this.loops.wind.gain.gain, sp ** 2.1 * (o.helmet ? 1.25 : 0.8) * (1 - 0.35 * b.draft), 0.08); this.to(this.windF.frequency, 260 + 1500 * sp ** 1.4, 0.08); this.to(this.loops.wind.src.playbackRate, 0.8 + 0.6 * sp, 0.1); const A = o.air, out = 1 - o.tunnel; this.to(this.loops.wet.gain.gain, sp ** 1.2 * 0.34 * out * A.wet * (1 + Math.abs(b.lean) * 0.5), 0.1);
    this.to(this.loops.rain.gain.gain, A.rain * out * (o.helmet ? 0.34 : 0.52), 0.3); this.to(this.rainF.frequency, o.helmet ? 2400 : 8000, 0.2); this.to(this.loops.patter.gain.gain, A.rain * out * (o.helmet ? 0.42 : 0.06), 0.3); this.to(this.loops.waves.gain.gain, o.sea * 0.34, 0.5); this.to(this.loops.city.gain.gain, o.city * 0.36, 0.5); this.to(this.loops.birds.gain.gain, o.day && !A.rain && !A.snow ? 0.10 * out * (1 - 0.8 * sp) : 0, 0.5); this.to(this.loops.gust.gain.gain, (A.gust * 0.55 + A.snow * 0.16) * out * (0.6 + 0.4 * Math.sin(now * 0.9) * Math.sin(now * 2.3 + 1)), 0.2); this.to(this.gustF.frequency, 340 + 260 * Math.sin(now * 0.7), 0.3); this.to(this.loops.night.gain.gain, o.day ? 0 : 0.25 * (1 - o.city) * (1 - 0.7 * A.rain), 0.4); this.to(this.loops.wet.src.playbackRate, 0.75 + 0.5 * sp, 0.1);
    this.to(this.rough.gain, b.verge * sp * 2.4, 0.04); this.to(this.loops.scrape.gain.gain, Math.min(0.75, b.scrape * 0.8) * Math.min(1, b.v / 8), 0.03); this.to(this.loops.scrape.src.playbackRate, 0.8 + sp * 0.6, 0.05); this.to(this.loops.crowd.gain.gain, o.crowd * 0.55, 0.3);
    this.rivals.forEach((r, k) => { const q = o.rivals[k]; if (!q || q.d > 90) { this.to(r.gain.gain, 0, 0.1); return; } this.to(r.gain.gain, (0.5 / (1 + (q.d / 5.5) ** 1.5)) * (0.4 + 0.6 * Math.min(1, q.v / 50)), 0.05); this.to(r.pan.pan, Math.max(-0.85, Math.min(0.85, -q.side * 0.32)), 0.05); this.to(r.src.playbackRate, Math.max(0.5, Math.min(1.9, (q.rpm / 8400) * (343 / (343 - q.closing)))), 0.03); this.to(r.f.frequency, 900 + 7000 / (1 + q.d / 9), 0.05); });
    void o.over;
  }
  /** Thunder, as late as the lightning was far away. */
  thunder(delay: number, power: number) { if (!this.ready || this.ctx.state !== "running") return; const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(); s.buffer = this.buf.thunder; s.playbackRate.value = 0.75 + Math.random() * 0.45; f.type = "lowpass"; f.frequency.value = 400 + 5200 * power; g.gain.value = Math.min(1, 0.35 + power * 0.8); s.connect(f).connect(g).connect(this.bus.world); s.start(c.currentTime + Math.min(8, delay)); }
  splash(power: number) { this.play("splash", 0.35 + 0.5 * power, 0.85 + Math.random() * 0.3); } skid(power: number) { this.play("skid", 0.12 + 0.3 * power, 0.9 + Math.random() * 0.25); }
  /** The start screen's small click. */
  tick() { void this.wake(); this.play("click", 0.16, 1); }
  play(name: string, level = 1, rate = 1, pan = 0) { if (level <= 0) return; if (!this.ready || this.ctx.state !== "running" || !this.buf[name]) return; const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = this.buf[name]; s.playbackRate.value = rate; g.gain.value = level; p.pan.value = pan; s.connect(g).connect(p).connect(this.bus.fx); s.start(); }
  /** Start-light tones, and small confirmations, in tune with the music. */
  beep(freq: number, len = 0.16, level = 0.2) { if (!this.ready || this.ctx.state !== "running") return; const c = this.ctx, t = c.currentTime, g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.006); g.gain.setValueAtTime(level, t + len * 0.6); g.gain.exponentialRampToValueAtTime(0.0004, t + len + 0.12); g.connect(this.bus.fx); for (const [m, a] of [[1, 1], [2, 0.35], [3.01, 0.12]] as const) { const o = c.createOscillator(), h = c.createGain(); o.frequency.value = freq * m; h.gain.value = a; o.connect(h).connect(g); o.start(t); o.stop(t + len + 0.2); } }
  dispose() { this.ctx.close().catch(() => {}); }
}
type Voice = { src: AudioBufferSourceNode; gain: GainNode; live?: boolean };
