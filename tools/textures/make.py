"""Original tiling surfaces. Each file packs normal XY in RG, colour variation in B and height in the top half of A
(alpha stays above 0.5 so browsers that premultiply do not damage the other channels)."""
import numpy as np, cv2
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter
R = np.random.default_rng(11); OUT = "public/textures/"
blur = lambda a, s: gaussian_filter(a, s, mode="wrap")
norm = lambda a: (a - a.min()) / (a.max() - a.min())
def fbm(n, octaves, base, gain=.5, seed=0):
    r = np.random.default_rng(seed); f = np.fft.fftfreq(n) * n; q = np.hypot(*np.meshgrid(f, f)); out = np.zeros((n, n))
    for o in range(octaves):
        c = base * 2 ** o; w = np.exp(-((np.log2(np.maximum(q, 1e-3)) - np.log2(c)) ** 2) / .18); s = np.fft.ifft2(np.fft.fft2(r.normal(size=(n, n))) * w).real; out += s / s.std() * gain ** o
    return norm(out)
def voronoi(n, count, seed):
    r = np.random.default_rng(seed); p = r.random((count, 2)) * n; q = np.vstack([p + [i * n, j * n] for i in (-1, 0, 1) for j in (-1, 0, 1)]); k = np.tile(np.arange(count), 9); m = ((q > -60) & (q < n + 60)).all(1); q, k = q[m], k[m]
    y, x = np.mgrid[:n, :n] + .5; d, i = cKDTree(q).query(np.stack([x.ravel(), y.ravel()], 1), k=2); return d[:, 0].reshape(n, n), d[:, 1].reshape(n, n), k[i[:, 0]].reshape(n, n)
def pack(name, h, col, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength; l = np.sqrt(dx * dx + dy * dy + 1)
    a = np.stack([-dx / l * .5 + .5, -dy / l * .5 + .5, col, norm(h) * .5 + .5], -1); a = (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8); cv2.imwrite(OUT + name + ".webp", a[..., [2, 1, 0, 3]], [cv2.IMWRITE_WEBP_QUALITY, 101]); print(name, a.shape)

# tarmac: big and small stones sunk in binder, a few hairline cracks
n = 1024; h = np.zeros((n, n)); col = np.full((n, n), .30)
for cnt, amp, sd in ((5200, 1.0, 1), (17000, .55, 2)):
    d1, d2, i = voronoi(n, cnt, sd); r = np.random.default_rng(sd); top = r.random(cnt)[i]; tint = r.normal(.5, .17, cnt)[i]; e = np.clip((d2 - d1) / (n / np.sqrt(cnt)) * 2.4, 0, 1); s = e ** .6 * (.45 + .55 * top) * amp
    m = s > h; h = np.where(m, s, h); col = np.where(m & (e > .22), tint, col)
h = h * .8 + .2 * fbm(n, 4, 24, seed=5); h = blur(h, .8); pack("tarmac", h, np.clip(col * .8 + .2 * fbm(n, 4, 6, seed=9), 0, 1), 5.0)
# rock and scrub for the hillside
a = fbm(n, 6, 3, .55, 21); rid = 1 - np.abs(fbm(n, 6, 4, .58, 22) * 2 - 1); d1, d2, i = voronoi(n, 260, 7); cr = np.clip((d2 - d1) / 18, 0, 1); h = .45 * a + .4 * rid ** 1.4 + .15 * cr; pack("ground", h, np.clip(.5 * fbm(n, 5, 8, .6, 23) + .5 * h, 0, 1), 16.0)
# concrete: shutter boards, pores, water stains
y, x = np.mgrid[:n, :n]; seam = np.minimum(np.minimum(y % 256, 256 - y % 256), 4) / 4; vs = np.minimum(np.minimum(x % 1024, 1024 - x % 1024), 4) / 4; d1, _, _ = voronoi(n, 1500, 8); pore = np.clip(d1 / 3.2, 0, 1); st = blur(np.repeat(np.random.default_rng(4).random((1, n)), n, 0), (0, 9)); h = .6 * np.minimum(seam, vs) + .25 * pore + .15 * fbm(n, 5, 10, .6, 31); pack("concrete", h, np.clip(.62 * fbm(n, 5, 4, .6, 32) + .38 * norm(st), 0, 1), 6.0)
# four independent noise fields for puddles, colour drift and cloud
m = 512; t = np.stack([fbm(m, 5, 3, .52, 41), fbm(m, 5, 5, .55, 42), 1 - np.abs(fbm(m, 6, 4, .55, 43) * 2 - 1), fbm(m, 7, 2, .6, 44)], -1); t = np.stack([np.interp(c.ravel(), np.sort(c.ravel())[::64], np.linspace(0, 1, m * m // 64)).reshape(m, m) for c in np.moveaxis(t, -1, 0)], -1)
t[..., 3] = t[..., 3] * .5 + .5; cv2.imwrite(OUT + "noise.webp", (t * 255).astype(np.uint8)[..., [2, 1, 0, 3]], [cv2.IMWRITE_WEBP_QUALITY, 101])
# water: summed waves, tiling
w = sum(fbm(m, 3, b, .6, 50 + b) * g for b, g in ((5, 1), (11, .6), (23, .35))); pack("water", w, norm(w), 10.0)
