import type { Bike } from "../sim/bike";
import { FILES } from "../store";

const RPM = [2600, 4400, 6400, 8400, 10400, 12400, 14200];
/** Files with a lead-in are looped inside it, so the padding an MP3 adds is never heard. */
const LOOPS: Record<string, [string, number, number]> = { wind: ["mp3", 0.27, 5], wet: ["mp3", 0.27, 5], crowd: ["mp3", 0.27, 7], night: ["mp3", 0.27, 6], music: ["mp3", 0.52, 44.13793650793651], scrape: ["flac", 0, 0] };
const SHOTS = ["bump", "shift", "boost", "near", "echo"];
export type Heard = { d: number; side: number; v: number; closing: number; rpm: number };

/** The live mix. Every level moves on a short glide, so nothing ever clicks. */
export class Mixer {
  ctx: AudioContext; ready = false; muted = false; private buf: Record<string, AudioBuffer> = {}; private master: GainNode; private out: GainNode; private eng: { on: Voice; off: Voice }[] = []; private bus!: Record<"engine" | "world" | "music" | "fx", GainNode>; private loops: Record<string, Voice> = {}; private tone!: BiquadFilterNode; private windF!: BiquadFilterNode; private rumble!: BiquadFilterNode; private musicF!: BiquadFilterNode; private send!: GainNode; private rivals: { src: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode; f: BiquadFilterNode }[] = []; private rough!: GainNode;
  constructor() {
    this.ctx = new AudioContext({ latencyHint: "interactive" }); const c = this.ctx, limit = c.createDynamicsCompressor(); limit.threshold.value = -10; limit.knee.value = 8; limit.ratio.value = 9; limit.attack.value = 0.004; limit.release.value = 0.16; this.out = c.createGain(); this.master = c.createGain(); this.master.gain.value = 0; this.out.connect(this.master).connect(limit).connect(c.destination);
  }
  async load(step: () => void) {
    const files = [...RPM.flatMap((_, i) => [`eng_on_${i}.flac`, `eng_off_${i}.flac`]), ...Object.entries(LOOPS).map(([n, [e]]) => `${n}.${e}`), ...SHOTS.map((n) => `${n}.flac`)];
    await Promise.all(files.map(async (f) => { for (let k = 0; ; k++) { try { const r = await fetch(`${FILES}audio/${f}`); if (!r.ok) throw new Error(String(r.status)); this.buf[f.split(".")[0]] = await this.ctx.decodeAudioData(await r.arrayBuffer()); break; } catch (e) { if (k >= 2) { console.warn(`sound ${f} did not load`, e); break; } await new Promise((q) => setTimeout(q, 300 * (k + 1))); } } step(); }));
    this.wire(); this.ready = true;
  }
  private gain(v: number, to: AudioNode) { const g = this.ctx.createGain(); g.gain.value = v; g.connect(to); return g; }
  private loop(name: string, to: AudioNode, level = 0): Voice { const c = this.ctx, g = this.gain(level, to), s = c.createBufferSource(), L = LOOPS[name]; if (this.buf[name]) s.buffer = this.buf[name]; s.loop = true; if (L && L[2]) { s.loopStart = L[1]; s.loopEnd = L[1] + L[2]; } s.connect(g); s.start(0, L ? L[1] : Math.random() * 0.5); return { src: s, gain: g }; }
  private wire() {
    const c = this.ctx, filt = (type: BiquadFilterType, f: number, q = 0.7) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }; this.bus = { engine: this.gain(0.62, this.out), world: this.gain(0.8, this.out), music: this.gain(0.34, this.out), fx: this.gain(0.9, this.out) };
    // The rider's own engine, with a little weight under it and an echo that opens up in the tunnel
    this.tone = filt("lowpass", 9000); const low = filt("lowshelf", 140); low.gain.value = 5; this.tone.connect(low).connect(this.bus.engine); this.eng = RPM.map((_, i) => ({ on: this.loop(`eng_on_${i}`, this.tone), off: this.loop(`eng_off_${i}`, this.tone) }));
    const echo = c.createConvolver(); if (this.buf.echo) echo.buffer = this.buf.echo; this.send = this.gain(0, echo); echo.connect(this.gain(0.75, this.out)); low.connect(this.send); this.bus.world.connect(this.send); this.bus.fx.connect(this.send);
    this.windF = filt("bandpass", 500, 0.5); this.windF.connect(this.bus.world); this.loops.wind = this.loop("wind", this.windF); this.loops.wet = this.loop("wet", this.bus.world); this.rumble = filt("lowpass", 160, 2); this.rumble.connect(this.bus.world); this.rough = this.gain(0, this.rumble); const r = this.loop("wind", this.rough, 1); r.src.playbackRate.value = 1.7; this.loops.crowd = this.loop("crowd", this.bus.world); this.loops.night = this.loop("night", this.bus.world, 0.25); this.loops.scrape = this.loop("scrape", this.bus.fx);
    this.musicF = filt("lowpass", 20000); this.musicF.connect(this.bus.music); this.loops.music = this.loop("music", this.musicF, 0);
    for (let i = 0; i < 3; i++) { const pan = c.createStereoPanner(), f = filt("lowpass", 5000), g = this.gain(0, f); f.connect(pan).connect(this.bus.world); const s = c.createBufferSource(); if (this.buf.eng_on_3) s.buffer = this.buf.eng_on_3; s.loop = true; s.connect(g); s.start(0, i * 0.4); this.rivals.push({ src: s, gain: g, pan, f }); }
  }
  /** Browsers keep sound off until a key is pressed, so this runs on the first one. */
  async wake() { if (this.ctx.state !== "running") await this.ctx.resume().catch(() => {}); if (this.ready) { this.to(this.master.gain, this.muted ? 0 : 1, 0.25); this.to(this.loops.music.gain.gain, 1, 0.9); } }
  mute(on: boolean) { this.muted = on; this.to(this.master.gain, on ? 0 : 1, 0.06); }
  pause(on: boolean) { if (!this.ready) return; for (const b of ["engine", "world", "fx"] as const) this.to(this.bus[b].gain, on ? 0 : { engine: 0.62, world: 0.8, fx: 0.9 }[b], 0.08); this.to(this.musicF.frequency, on ? 520 : 20000, 0.18); this.to(this.bus.music.gain, on ? 0.2 : 0.34, 0.2); }
  private to(p: AudioParam, v: number, tc: number) { p.setTargetAtTime(v, this.ctx.currentTime, tc); }
  private last = 0;
  update(b: Bike, o: { tunnel: number; crowd: number; helmet: boolean; rivals: Heard[]; over: boolean }) {
    if (!this.ready || this.ctx.state !== "running") return; const now = this.ctx.currentTime; if (now - this.last < 0.014) return; this.last = now; const sp = Math.min(1, b.v / 88), rpm = Math.max(1700, b.rpm), load = Math.min(1, b.throttle * (b.cut > 0 ? 0.15 : 1) + b.boosting * 0.25); let i = 0; while (i < RPM.length - 2 && rpm > RPM[i + 1]) i++; const x = Math.max(0, Math.min(1, (rpm - RPM[i]) / (RPM[i + 1] - RPM[i])));
    this.eng.forEach((e, k) => { const w = k === i ? Math.cos((x * Math.PI) / 2) : k === i + 1 ? Math.sin((x * Math.PI) / 2) : 0, r = Math.max(0.4, Math.min(2.2, rpm / RPM[k])); if (w > 0 || e.on.live) { this.to(e.on.src.playbackRate, r, 0.012); this.to(e.off.src.playbackRate, r, 0.012); } e.on.live = w > 0; this.to(e.on.gain.gain, w * Math.sin((load * Math.PI) / 2) * 0.92, 0.022); this.to(e.off.gain.gain, w * Math.cos((load * Math.PI) / 2) * 0.62, 0.03); });
    this.to(this.tone.frequency, (o.helmet ? 2600 : 5200) + 6000 * load * sp + 3000 * b.boosting, 0.05); this.to(this.send.gain, 0.02 + 0.55 * o.tunnel, 0.12);
    this.to(this.loops.wind.gain.gain, sp ** 2.1 * (o.helmet ? 1.25 : 0.8) * (1 - 0.35 * b.draft), 0.08); this.to(this.windF.frequency, 260 + 1500 * sp ** 1.4, 0.08); this.to(this.loops.wind.src.playbackRate, 0.8 + 0.6 * sp, 0.1); this.to(this.loops.wet.gain.gain, sp ** 1.2 * 0.34 * (1 - o.tunnel) * (1 + Math.abs(b.lean) * 0.5), 0.1); this.to(this.loops.wet.src.playbackRate, 0.75 + 0.5 * sp, 0.1);
    this.to(this.rough.gain, b.verge * sp * 2.4, 0.04); this.to(this.loops.scrape.gain.gain, Math.min(0.75, b.scrape * 0.8) * Math.min(1, b.v / 8), 0.03); this.to(this.loops.scrape.src.playbackRate, 0.8 + sp * 0.6, 0.05); this.to(this.loops.crowd.gain.gain, o.crowd * 0.55, 0.3);
    this.rivals.forEach((r, k) => { const q = o.rivals[k]; if (!q || q.d > 90) { this.to(r.gain.gain, 0, 0.1); return; } this.to(r.gain.gain, (0.5 / (1 + (q.d / 5.5) ** 1.5)) * (0.4 + 0.6 * Math.min(1, q.v / 50)), 0.05); this.to(r.pan.pan, Math.max(-0.85, Math.min(0.85, -q.side * 0.32)), 0.05); this.to(r.src.playbackRate, Math.max(0.5, Math.min(1.9, (q.rpm / 8400) * (343 / (343 - q.closing)))), 0.03); this.to(r.f.frequency, 900 + 7000 / (1 + q.d / 9), 0.05); });
    void o.over;
  }
  play(name: string, level = 1, rate = 1, pan = 0) { if (!this.ready || this.ctx.state !== "running" || !this.buf[name]) return; const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = this.buf[name]; s.playbackRate.value = rate; g.gain.value = level; p.pan.value = pan; s.connect(g).connect(p).connect(this.bus.fx); s.start(); }
  /** Start-light tones, and small confirmations, in tune with the music. */
  beep(freq: number, len = 0.16, level = 0.2) { if (!this.ready || this.ctx.state !== "running") return; const c = this.ctx, t = c.currentTime, g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.006); g.gain.setValueAtTime(level, t + len * 0.6); g.gain.exponentialRampToValueAtTime(0.0004, t + len + 0.12); g.connect(this.bus.fx); for (const [m, a] of [[1, 1], [2, 0.35], [3.01, 0.12]] as const) { const o = c.createOscillator(), h = c.createGain(); o.frequency.value = freq * m; h.gain.value = a; o.connect(h).connect(g); o.start(t); o.stop(t + len + 0.2); } }
  dispose() { this.ctx.close().catch(() => {}); }
}
type Voice = { src: AudioBufferSourceNode; gain: GainNode; live?: boolean };
