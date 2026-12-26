"""Every sound in the game, synthesised here. Loops are built in the frequency domain, so they join without a click."""
import os, subprocess, sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, fftconvolve
SR = 44100; OUT = "public/audio/"; TMP = "/tmp/mgp_audio/"; os.makedirs(TMP, exist_ok=True); os.makedirs(OUT, exist_ok=True); R = np.random.default_rng(3)
def save(name, x, peak=.89, fmt="flac", pre=0.0, rate="160k"):
    x = np.asarray(x, float); x = x / np.abs(x).max() * peak if peak else np.clip(x, -1, 1)
    if pre: n = int(pre * SR); x = np.concatenate([x[-n:], x, x[:n]])
    wavfile.write(TMP + name + ".wav", SR, (x * 32767).astype(np.int16)); args = ["-c:a", "flac", "-compression_level", "12"] if fmt == "flac" else ["-c:a", "libmp3lame", "-b:a", rate]
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", TMP + name + ".wav", *args, OUT + name + "." + fmt], check=True); print(f"{name}.{fmt} {os.path.getsize(OUT + name + '.' + fmt) // 1024} KB {len(x) / SR:.2f}s")
def cnoise(n, shape):
    f = np.fft.rfftfreq(n, 1 / SR); return np.fft.irfft(np.fft.rfft(R.normal(size=n)) * shape(np.maximum(f, 1)), n)
bp = lambda x, lo, hi, o=2: sosfilt(butter(o, [lo, hi], "bandpass", fs=SR, output="sos"), x)
lp = lambda x, f, o=2: sosfilt(butter(o, f, "lowpass", fs=SR, output="sos"), x)
hp = lambda x, f, o=2: sosfilt(butter(o, f, "highpass", fs=SR, output="sos"), x)

# ---- engine: a crossplane four, so the firing order is uneven (270-180-90-180 degrees) and it growls instead of screaming
FIRE = np.array([0, 270, 450, 540]) / 720; CYL = np.array([1.0, .90, .96, .87])
def engine(rpm, load, seconds=1.25):
    cyc = max(8, int(round(seconds * rpm / 120))); n = int(round(cyc * 120 / rpm * SR)); f = np.fft.rfftfreq(n, 1 / SR); t0 = ((np.arange(cyc)[:, None] + FIRE + R.normal(0, .0016 + .0022 * (1 - load), (cyc, 4))) / cyc * n / SR).ravel(); a = (CYL * (1 + R.normal(0, .035 + .10 * (1 - load), (cyc, 4)))).ravel()
    X = np.zeros(len(f), complex)
    for s in range(0, len(a), 64): X += (a[s:s + 64, None] * np.exp(-2j * np.pi * f[None] * t0[s:s + 64, None])).sum(0)
    fc = 520 + 1250 * load + rpm * .055 * (.4 + load); body = 1 / (1 + (f / fc) ** 2) ** (.98 if load > .5 else 1.0) * (f / (f + 24)) ** 1.2 * (1 + (3.4 + 1.6 * (1 - load)) / (1 + (f / 165) ** 2.4)); res = np.ones(len(f), complex) * .30
    for fr, q, g in ((62, 1.6, 2.4), (104, 2.4, 2.2), (178, 4, 1.5), (312, 5, 1.1), (505, 5, .95), (820, 6, .85), (1290, 6, .62), (2050, 7, .5), (3150, 8, .36), (4700, 7, .2)): fr *= 1 + .10 * (rpm - 8000) / 8000; res += g / (1 + 1j * q * (f / fr - fr / np.maximum(f, 1)))
    comb = 1 / (1 - (.42 + .12 * load) * np.exp(-2j * np.pi * f * .0047)) / (1 + .22 * np.exp(-2j * np.pi * f * .0112)); x = np.fft.irfft(X * body * res * comb, n); x /= np.abs(x).max()
    env = np.fft.irfft(X * np.exp(-2j * np.pi * f * .0004) / (1 + (f / 260) ** 2), n); env = np.clip(env / env.max(), 0, 1); hiss = cnoise(n, lambda q: (q / 1800) / (1 + (q / 2600) ** 2.2)); hiss /= hiss.std()
    t = np.arange(n) / SR; k = cyc * 2; whine = sum(np.sin(2 * np.pi * np.round(k * m) * t * SR / n + p) * g for m, p, g in ((17, .3, .5), (23, 1.1, .8), (34, 2, .35))); x = x + hiss * env * (.03 + .045 * load) + whine * (.012 + .012 * rpm / 14000); drive = 1.2 + 1.7 * load; y = np.tanh(x * drive); y -= y.mean(); return np.tanh(y / y.std() * (.26 if load > .5 else .20))   # every step equally loud, so the note climbs without surges
for i, rpm in enumerate((2600, 4400, 6400, 8400, 10400, 12400, 14200)):
    for load, tag in ((1.0, "on"), (.12, "off")): save(f"eng_{tag}_{i}", engine(rpm, load), 0)

# ---- air, water, crowd
n = SR * 5; m = 1 + .22 * np.sin(2 * np.pi * np.arange(n) / n * 3) * np.sin(2 * np.pi * np.arange(n) / n * 7 + 1); save("wind", np.stack([cnoise(n, lambda f: (f / 90) / (1 + (f / 240) ** 1.9)) * m, cnoise(n, lambda f: (f / 90) / (1 + (f / 240) ** 1.9)) * np.roll(m, n // 3)], 1), .7, "mp3", .25, "128k")
drops = np.zeros(n); idx = R.integers(0, n, 5200); drops[idx] = R.random(5200) ** 3; F = np.fft.rfftfreq(n, 1 / SR); drops = np.fft.irfft(np.fft.rfft(drops) * (1 / (1 + 1j * 5 * (F / 3900 - 3900 / np.maximum(F, 1)))), n); h = cnoise(n, lambda f: (f / 2200) ** 1.2 / (1 + (f / 5200) ** 2.4)); save("wet", h / h.std() + drops / drops.std() * .55, .6, "mp3", .25, "128k")
n = SR * 7; t = np.arange(n) / SR; crowd = np.zeros((n, 2))
for q in range(240): fr = R.choice([260, 330, 420, 560, 720, 980]) * R.uniform(.8, 1.25); c = cnoise(n, lambda f, fr=fr: 1 / (1 + ((f - fr) / (fr * .13)) ** 2)); a = np.clip(np.sin(2 * np.pi * (t * R.integers(1, 9) / 7 + R.random())) + R.uniform(-.2, .5), 0, 1); p = R.random(); crowd += np.outer(c / c.std() * a, [np.sqrt(p), np.sqrt(1 - p)])
save("crowd", crowd, .7, "mp3", .25, "128k")
n = SR * 6; amb = cnoise(n, lambda f: 1 / (1 + (f / 420) ** 1.5)) * .5; amb = amb / amb.std() * .35
for q in range(70): f0 = R.uniform(900, 2600); L = int(.05 * SR); p = R.integers(0, n); s = np.sin(2 * np.pi * f0 * np.arange(L) / SR * (1 + .5 * np.arange(L) / L)) * np.exp(-np.arange(L) / (.007 * SR)); amb[(p + np.arange(L)) % n] += s * R.uniform(.1, .6)
save("night", amb, .5, "mp3", .25, "96k")

# ---- one-shots and scrapes
def shot(sec): return np.arange(int(sec * SR)) / SR
t = shot(.42); x = np.sin(2 * np.pi * (62 * t + 40 * (1 - np.exp(-t * 30)) / 30)) * np.exp(-t * 13) + bp(R.normal(size=len(t)), 180, 1400) * np.exp(-t * 26) * .9 + bp(R.normal(size=len(t)), 1800, 5200) * np.exp(-t * 60) * .3; save("bump", np.tanh(x * 1.6), .9)
t = shot(.16); x = bp(R.normal(size=len(t)), 140, 900) * np.exp(-t * 34) * 1.5 + np.sin(2 * np.pi * 92 * t) * np.exp(-t * 30) + bp(R.normal(size=len(t)), 1500, 4000) * np.exp(-t * 90) * .5; save("shift", np.tanh(x * 2), .85)
n = int(SR * 1.1); g = np.abs(cnoise(n, lambda f: 1 / (1 + (f / 34) ** 2))); x = sum(cnoise(n, lambda f, c=c, q=q: 1 / (1 + ((f - c) / (c / q)) ** 2)) * a for c, q, a in ((840, 14, .8), (1730, 22, 1), (2650, 26, .9), (4100, 30, .7), (6200, 20, .4))); save("scrape", np.tanh(x / x.std() * (.4 + g / g.std() * .7)), .75)
t = shot(1.25); x = hp(lp(R.normal(size=len(t)), 5200), 180); sw = np.zeros(len(t)); 
for c0 in range(6): sw += bp(x, 260 * 1.75 ** c0, 420 * 1.75 ** c0) * np.exp(-((t - .10 - c0 * .075) / .16) ** 2)
x = sw * 2.2 + np.sin(2 * np.pi * (48 * t + 30 * (1 - np.exp(-t * 9)) / 9)) * np.exp(-t * 4.5) * .9; save("boost", np.tanh(x * 1.4) * np.minimum(1, (1.25 - t) * 5), .85)
t = shot(.5); x = bp(R.normal(size=len(t)), 300, 2600, 1) * np.exp(-((t - .16) / .085) ** 2); save("near", x, .6)
# tunnel echo
t = shot(1.9); ir = np.stack([R.normal(size=len(t)), R.normal(size=len(t))], 1) * np.exp(-t * 3.3)[:, None] * (t > .012)[:, None]; ir = np.stack([lp(hp(ir[:, c], 130), 3600) for c in (0, 1)], 1)
for d, a in ((.021, .9), (.034, .75), (.047, .6), (.071, .5), (.093, .4)): ir[int(d * SR), 0] += a * 9; ir[int(d * SR) + 37, 1] -= a * 9
save("echo", ir, .8)

# ---- music: 174 bpm, D minor, 32 bars. Breakbeat, rolling bass, glassy arpeggio, a tune in the second half
BPM = 174; beat = 60 / BPM; bars = 32; N = int(round(bars * 4 * beat * SR)); mix = np.zeros((N, 2)); hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def put(x, at, pan=0., g=1.):
    i = int(round(at * beat * SR)); x = np.asarray(x); x = np.stack([x, x], 1) if x.ndim == 1 else x; w = np.array([np.sqrt(.5 - pan / 2), np.sqrt(.5 + pan / 2)]) * 1.414; k = (i + np.arange(len(x))) % N; np.add.at(mix, k, x * w * g)
def saw(f, n, det=0, ph=None): t = np.arange(n) / SR; p = (f * (1 + det) * t + (R.random() if ph is None else ph)) % 1; dt = f / SR; y = 2 * p - 1; y -= np.where(p < dt, 2 * p / dt - (p / dt) ** 2 - 1, 0); q = p - 1; y -= np.where(p > 1 - dt, 2 * q / dt + (q / dt) ** 2 + 1, 0); return y
t = shot(.30); kick = np.tanh(np.sin(2 * np.pi * (47 * t + 118 * (1 - np.exp(-t * 42)) / 42)) * np.exp(-t * 10) * 2.1) + hp(R.normal(size=len(t)), 3000) * np.exp(-t * 260) * .3
t = shot(.26); snare = (np.sin(2 * np.pi * 192 * t) * np.exp(-t * 26) * .8 + np.sin(2 * np.pi * 286 * t) * np.exp(-t * 34) * .4 + bp(R.normal(size=len(t)), 1300, 9000, 1) * np.exp(-t * 17) * .95); snare = np.tanh(snare * 1.7)
hat = lambda d: hp(R.normal(size=int(.12 * SR)), 7800) * np.exp(-shot(.12) * d); ghost = snare * .22
chords = [(50, (62, 65, 69, 72, 76)), (46, (62, 65, 70, 74, 77)), (41, (60, 65, 69, 72, 79)), (48, (60, 64, 67, 74, 76))]; prog = [0, 0, 1, 1, 2, 2, 3, 3]
for b in range(bars):
    B = b * 4; root, ch = chords[prog[b % 8]]; full = b >= 4; second = b >= 16; brk = b in (15,)
    if full or b >= 2:
        for p, g in ((0, 1), (2.5, .92)): put(kick, B + p, 0, .62 * g)
        if b % 4 == 3: put(kick, B + 3.75, 0, .4)
        for p in (1, 3): put(snare, B + p, 0, .50)
        for p in (1.75, 2.25) if b % 2 else (1.75, 3.5): put(ghost, B + p, .1, .6)
    for h in range(8 if not second else 16): st = .5 if not second else .25; put(hat(46 if h % 4 else 24), B + h * st, .28 if h % 2 else -.22, (.17 if h % 2 else .11) * (1 if b >= 2 else .5))
    # rolling bass: two detuned saws, filter moving with the bar
    if b >= 4 and not brk:
        for p, l, o in ((0, .72, 0), (.75, .5, 0), (1.5, .72, 0), (2.25, .22, 12), (2.5, .72, 0), (3.25, .5, 7 if b % 4 == 3 else 0)):
            n = int(l * beat * SR); f0 = hz(root - 12 + o); s = saw(f0, n, .0045) + saw(f0, n, -.0045); s = lp(s, 240 + 420 * (.5 + .5 * np.sin(b * .7 + p * 1.9)), 3) * .5 + np.sin(2 * np.pi * f0 * np.arange(n) / SR) * .62; e = np.minimum(1, np.arange(n) / 160) * np.minimum(1, (n - np.arange(n)) / 700); put(np.tanh(s * 1.5) * e, B + p, 0, .40)
    # pad, ducked under the kick
    n = int(4 * beat * SR) + 6000; T = np.arange(n) / SR; duck = 1 - .55 * np.exp(-((T / beat) % 2.0) * 4.2); e = np.minimum(1, T / .12) * np.minimum(1, (n / SR - T) / .13)
    for q, m in enumerate(ch[:4]): put(np.stack([lp(saw(hz(m), n, .003 + q * .0006) + saw(hz(m), n, -.0038), 900 + 700 * (b % 8) / 8 + (500 if second else 0), 2), lp(saw(hz(m), n, .0047) + saw(hz(m), n, -.0021), 900 + 700 * (b % 8) / 8 + (500 if second else 0), 2)], 1) * (e * duck)[:, None], B, 0, .038)
    # arpeggio with a dotted echo
    for s in range(16):
        if b < 2 and s % 2: continue
        m = ch[(s * 3 + b) % 5] + (12 if s % 5 == 0 else 0); n = int(.30 * SR); T = np.arange(n) / SR; v = (np.sin(2 * np.pi * hz(m) * T + 1.6 * np.exp(-T * 18) * np.sin(2 * np.pi * hz(m) * 2.005 * T)) * np.exp(-T * 13)); g = .085 * (1 if s % 4 == 0 else .62)
        for d, k in ((0, 1), (.75, .42), (1.5, .2), (2.25, .09)): put(v, B + s * .25 + d, (.5 if (s + int(d * 4)) % 2 else -.5), g * k)
    # tune
    if second:
        for p, m, l in {0: ((0, 81, 1.5), (1.5, 79, .5), (2, 77, 2)), 1: ((0, 76, 1), (1, 77, 1), (2, 74, 2)), 2: ((0, 77, 1.5), (1.5, 79, .5), (2, 81, 2)), 3: ((0, 82, 1), (1, 81, 1), (2, 77, 2)), 4: ((0, 81, 1.5), (1.5, 84, .5), (2, 79, 2)), 5: ((0, 77, 1), (1, 79, 1), (2, 72, 2)), 6: ((0, 76, 1.5), (1.5, 79, .5), (2, 74, 2)), 7: ((0, 76, 2), (2, 79, 1), (3, 76, 1))}[b % 8]:
            n = int(l * beat * SR * .97); T = np.arange(n) / SR; vib = 1 + .0035 * np.sin(2 * np.pi * 5.4 * T) * np.clip(T * 5, 0, 1); ph = np.cumsum(hz(m) * vib) / SR; s = lp(((ph % 1) * 2 - 1) * .6 + ((ph * 1.004 % 1) * 2 - 1) * .6, 2600, 2) * np.minimum(1, T / .012) * np.minimum(1, (n - np.arange(n)) / 1500)
            for d, k in ((0, 1), (.75, .35), (1.5, .16)): put(s, B + p + d, .15 if d == 0 else (-.4 if d == .75 else .45), .085 * k)
rv = np.stack([R.normal(size=int(1.4 * SR)), R.normal(size=int(1.4 * SR))], 1) * np.exp(-shot(1.4) * 4.6)[:, None]; H = np.fft.rfft(np.vstack([rv, np.zeros((N - len(rv), 2))]), axis=0); send = np.fft.irfft(np.fft.rfft(mix, axis=0) * H * (np.fft.rfftfreq(N, 1 / SR) > 420)[:, None], N, axis=0); mix = mix + send / np.abs(send).max() * .16
mix = np.tanh(mix / np.percentile(np.abs(mix), 99.6) * .95); save("music", mix, .86, "mp3", .5, "192k"); print("loop seconds", N / SR)
