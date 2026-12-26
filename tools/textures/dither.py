"""Blue-noise tile (void and cluster, 64 x 64) for the lens effects. Evenly spread, so leftover grain looks like film, never like lines.
Writes src/game/render/dither.ts:  python3 tools/textures/dither.py"""
import base64, os, numpy as np
N, S = 64, 1.9
d = np.minimum(np.arange(N), N - np.arange(N)); g = np.exp(-(d[:, None] ** 2 + d[None, :] ** 2) / (2 * S * S))
E = np.zeros((N, N)); on = np.zeros((N, N), bool); rng = np.random.default_rng(5)
add = lambda y, x, s: np.add(E, s * np.roll(np.roll(g, y, 0), x, 1), out=E)
for y, x in rng.integers(0, N, (410, 2)):
    if not on[y, x]: on[y, x] = True; add(y, x, 1)
while True:  # settle the starting dots: move the most crowded one into the widest gap until nothing changes
    a = np.unravel_index(np.argmax(np.where(on, E, -1e9)), E.shape); on[a] = False; add(*a, -1)
    b = np.unravel_index(np.argmin(np.where(on, 1e9, E)), E.shape); on[b] = True; add(*b, 1)
    if a == b: break
rank = np.zeros((N, N), int); start, E0 = on.copy(), E.copy(); n = int(on.sum())
for k in range(n - 1, -1, -1): a = np.unravel_index(np.argmax(np.where(on, E, -1e9)), E.shape); on[a] = False; add(*a, -1); rank[a] = k
on, E = start.copy(), E0.copy()
for k in range(n, N * N): b = np.unravel_index(np.argmin(np.where(on, 1e9, E)), E.shape); on[b] = True; add(*b, 1); rank[b] = k
v = (rank * 256 // (N * N)).astype(np.uint8); assert (np.bincount(v.ravel(), minlength=256) == 16).all()
F = np.abs(np.fft.fft2(v / 255 - .5)) ** 2; r = np.hypot(*np.meshgrid(np.fft.fftfreq(N), np.fft.fftfreq(N))); print("low / high frequency power:", round(F[(r > 0) & (r < .12)].mean() / F[r > .35].mean(), 4))
out = os.path.join(os.path.dirname(__file__), "../../src/game/render/dither.ts")
open(out, "w").write('import * as THREE from "three/webgpu";\n\n/** 64 x 64 blue noise made by tools/textures/dither.py. */\nconst TILE = "%s";\nexport function ditherTile() {\n  const t = new THREE.DataTexture(Uint8Array.from(atob(TILE), (c) => c.charCodeAt(0)), 64, 64, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;\n}\n' % base64.b64encode(v.tobytes()).decode())
