import { rng } from "../render/geo";

/** Weather and places, made from noise when the game starts, so there is nothing extra to download. */
type Fill = (i: number, t: number, r: () => number) => number;
function loop(c: BaseAudioContext, sec: number, make: () => Fill, fade = 0.4): AudioBuffer {
  const sr = 22050, n = Math.floor(sec * sr), f = Math.floor(fade * sr), b = c.createBuffer(1, n, sr), d = b.getChannelData(0), r = rng(7 + Math.floor(sec * 1000)), g = make(), all = new Float32Array(n + f); for (let i = 0; i < n + f; i++) all[i] = g(i, i / sr, r);
  // The tail is folded into the start, so the loop has no seam
  let peak = 1e-6; for (let i = 0; i < n; i++) { const k = i < f ? i / f : 1; d[i] = i < f ? all[i] * Math.sqrt(k) + all[n + i] * Math.sqrt(1 - k) : all[i]; peak = Math.max(peak, Math.abs(d[i])); } for (let i = 0; i < n; i++) d[i] *= 0.8 / peak; return b;
}
const low = (hz: number) => { const a = 1 - Math.exp((-2 * Math.PI * hz) / 22050); let y = 0; return (x: number) => (y += (x - y) * a); };
export function weatherSounds(c: BaseAudioContext): Record<string, AudioBuffer> {
  const rain = loop(c, 4.7, () => { const l = low(5200), h = low(900), b = low(260); let drop = 0, k = 0, w = 0; return (_, __, r) => { const x = r() * 2 - 1, y = l(x), s = y - h(y); if (r() < 0.006) { drop = 0.25 + r() * 0.9; w = 0.10 + r() * 0.25; k = 0; } drop *= 0.985; k += w; return s * 0.5 + b(x) * 0.9 + Math.sin(k * 6.283) * drop * 0.16; }; });
  const waves = loop(c, 13, () => { const l = low(700), m = low(2600), b = low(120); return (_, t, r) => { const x = r() * 2 - 1, p = (t % 6.5) / 6.5, swell = p < 0.3 ? (p / 0.3) ** 2 : Math.exp(-(p - 0.3) * 4.4), q = ((t + 3.6) % 6.5) / 6.5, second = (q < 0.35 ? (q / 0.35) ** 2 : Math.exp(-(q - 0.35) * 5)) * 0.5; return l(x) * (0.25 + swell + second) + m(x) * swell * swell * 0.28 + b(x) * 0.8; }; }, 1.2);
  const city = loop(c, 9, () => { const l = low(210), m = low(900); let horn = 0, f = 0, ph = 0, len = 0; return (i, t, r) => { const x = r() * 2 - 1; if (i % 22050 === 0 && r() < 0.4) { horn = 1; f = [370, 440, 523][Math.floor(r() * 3)]; len = 0.12 + r() * 0.25; } if (horn > 0) { horn -= 1 / (22050 * len); ph += f / 22050; } return l(x) * 2.6 + m(x) * 0.18 * (1 + 0.6 * Math.sin(t * 1.9)) + (horn > 0 ? (Math.sin(ph * 6.283) + 0.5 * Math.sin(ph * 6.283 * 1.26)) * 0.035 : 0) + Math.sin(t * 6.283 * 50) * 0.02; }; }, 0.8);
  const birds = loop(c, 11, () => { let on = 0, len = 1, f0 = 3000, f1 = 4000, ph = 0, rep = 0, amp = 0; return (_, __, r) => { if (on <= 0) { if (rep > 0 && r() < 0.0009) { rep--; on = len; } else if (r() < 0.00011) { rep = 1 + Math.floor(r() * 5); f0 = 2300 + r() * 2600; f1 = f0 * (0.8 + r() * 0.6); len = 1100 + r() * 2200; amp = 0.15 + r() * 0.85; on = len; } return 0; } on--; const u = 1 - on / len; ph += (f0 + (f1 - f0) * u + Math.sin(u * 40) * 180) / 22050; return Math.sin(ph * 6.283) * Math.sin(u * Math.PI) * amp; }; });
  const shot = (sec: number, make: () => Fill) => { const sr = 22050, n = Math.floor(sec * sr), b = c.createBuffer(1, n, sr), d = b.getChannelData(0), r = rng(91 + Math.floor(sec * 977)), g = make(); let peak = 1e-6; for (let i = 0; i < n; i++) { d[i] = g(i, i / sr, r) * Math.min(1, (n - i) / 900); peak = Math.max(peak, Math.abs(d[i])); } for (let i = 0; i < n; i++) d[i] *= 0.9 / peak; return b; };
  const thunder = shot(6, () => { const l = low(130), m = low(420), h = low(1800); let k = 0, roll = 1; return (i, t, r) => { const x = r() * 2 - 1; if (i % 1500 === 0) roll = 0.35 + r() * 0.9; k += (roll - k) * 0.0012; return l(x) * 5 * k * Math.exp(-t * 0.75) + m(x) * 1.6 * Math.exp(-t * 2.4) + h(x) * Math.exp(-t * 14) * 0.9; }; });
  const splash = shot(0.75, () => { const l = low(3400), h = low(420); return (_, t, r) => { const x = r() * 2 - 1, y = l(x); return (y - h(y)) * Math.min(1, t * 90) * (Math.exp(-t * 8) + 0.25 * Math.exp(-t * 3.4)); }; });
  const skid = shot(0.55, () => { const l = low(2600), h = low(700); let p = 0; return (_, t, r) => { const x = r() * 2 - 1; p += (1020 - 260 * t + x * 90) / 22050; const saw = (p % 1) * 2 - 1, y = l(saw * 0.6 + x * 0.5); return (y - h(y)) * Math.min(1, t * 40) * Math.exp(-t * 4.2); }; });
  const click = shot(0.07, () => (_, t, r) => (Math.sin(t * 6.283 * 1500) + (r() - 0.5) * 0.5) * Math.exp(-t * 90));
  return { rain, waves, city, birds, thunder, splash, skid, click };
}
