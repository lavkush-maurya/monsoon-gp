"""Small signed-distance modelling kit.

Game axes: x = left, y = up, z = forward, metres. Shapes are functions of (x, y, z) arrays that
return distance. `mesh()` turns one into triangles whose normals come from the field itself, so
fillets shade perfectly even after simplification.
"""
import json, struct, sys
import numpy as np
import fast_simplification
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import map_coordinates
from skimage.measure import marching_cubes

F = np.float32
LOD = next((float(a.split("=")[1]) for a in sys.argv if a.startswith("--faces=")), 1.0)   # share of the full triangle budget

def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def length(*v): return np.sqrt(sum(c * c for c in v))

def sphere(x, y, z, c, r): return length(x - c[0], y - c[1], z - c[2]) - r
def ellipsoid(x, y, z, c, r):
    p = ((x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2])
    k0 = length(*p); k1 = length(p[0] / r[0], p[1] / r[1], p[2] / r[2])
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
def box(x, y, z, c, h, r=0.0):
    q = [np.abs(x - c[0]) - h[0] + r, np.abs(y - c[1]) - h[1] + r, np.abs(z - c[2]) - h[2] + r]
    return length(*[np.maximum(k, 0) for k in q]) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r
def capsule(x, y, z, a, b, ra, rb=None):
    rb = ra if rb is None else rb
    a, b = np.asarray(a, F), np.asarray(b, F); d = b - a
    t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / float(d @ d), 0, 1)
    return length(x - a[0] - d[0] * t, y - a[1] - d[1] * t, z - a[2] - d[2] * t) - (ra + (rb - ra) * t)
def cyl(x, y, z, a, b, r, e=0.0):
    a, b = np.asarray(a, F), np.asarray(b, F); d = b - a; L = float(np.linalg.norm(d)); d = d / L
    px, py, pz = x - a[0], y - a[1], z - a[2]; t = px * d[0] + py * d[1] + pz * d[2]
    rad = length(px - d[0] * t, py - d[1] * t, pz - d[2] * t)
    q0, q1 = rad - r + e, np.abs(t - L / 2) - L / 2 + e
    return length(np.maximum(q0, 0), np.maximum(q1, 0)) + np.minimum(np.maximum(q0, q1), 0) - e
def frame(a, b, up=(0, 1, 0)):
    """Local axes for a bar from a to b: u across, v up, w along."""
    a, b = np.asarray(a, float), np.asarray(b, float); w = b - a; L = np.linalg.norm(w); w /= L
    u = np.cross(up, w); u /= np.linalg.norm(u); return a, L, u, np.cross(w, u), w
def local(x, y, z, fr):
    a, _, u, v, w = fr; p = (x - a[0], y - a[1], z - a[2])
    return tuple(p[0] * F(k[0]) + p[1] * F(k[1]) + p[2] * F(k[2]) for k in (u, v, w))
def bar(x, y, z, a, b, hw, hh, r, taper=1.0, up=(0, 1, 0)):
    """Rounded box beam from a to b, optionally tapering."""
    fr = frame(a, b, up); u, v, w = local(x, y, z, fr); L = fr[1]; t = np.clip(w / L, 0, 1); s = 1 + (taper - 1) * t
    q = [np.abs(u) - hw * s + r, np.abs(v) - hh * s + r, np.abs(w - L / 2) - L / 2 + r]
    return length(*[np.maximum(k, 0) for k in q]) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r
def tube(x, y, z, pts, r):
    """Round tube through points; r may be a list."""
    pts = np.asarray(pts, float); rs = np.full(len(pts), r) if np.isscalar(r) else np.asarray(r, float); d = None
    for i in range(len(pts) - 1):
        c = capsule(x, y, z, pts[i], pts[i + 1], rs[i], rs[i + 1]); d = c if d is None else np.minimum(d, c)
    return d

def spline(pts, n=24, closed=False):
    """Centripetal Catmull-Rom through points. A point given twice stays a hard corner."""
    P = [np.asarray(p, float) for p in pts]; N = len(P); out = []
    rng = range(N if closed else N - 1)
    for i in rng:
        p1, p2 = P[i], P[(i + 1) % N]
        if np.allclose(p1, p2): continue
        p0 = P[(i - 1) % N] if closed or i > 0 else 2 * p1 - p2
        p3 = P[(i + 2) % N] if closed or i + 2 < N else 2 * p2 - p1
        if np.allclose(p0, p1): p0 = 2 * p1 - p2
        if np.allclose(p3, p2): p3 = 2 * p2 - p1
        t0 = 0; t1 = t0 + np.linalg.norm(p1 - p0) ** 0.5; t2 = t1 + np.linalg.norm(p2 - p1) ** 0.5; t3 = t2 + np.linalg.norm(p3 - p2) ** 0.5
        t = np.linspace(t1, t2, n, endpoint=False)[:, None]
        a1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1; a2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2; a3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
        b1 = (t2 - t) / (t2 - t0) * a1 + (t - t0) / (t2 - t0) * a2; b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3
        out.append((t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2)
    out = np.vstack(out)
    return out if closed else np.vstack([out, P[-1]])

class Sil:
    """2D silhouette: signed distance baked on a grid, then sampled."""
    def __init__(self, pts, smooth=True, h=0.002, pad=0.25):
        p = spline(pts, 12, True) if smooth else np.asarray(pts, float)
        self.p = p; lo, hi = p.min(0) - pad, p.max(0) + pad; self.lo, self.h = lo, h
        n = np.ceil((hi - lo) / h).astype(int) + 1
        gu, gv = np.meshgrid(lo[0] + np.arange(n[0]) * h, lo[1] + np.arange(n[1]) * h, indexing="ij"); gu, gv = gu.astype(F), gv.astype(F)
        d2 = np.full(gu.shape, 1e9, F); inside = np.zeros(gu.shape, bool)
        for i in range(len(p)):
            a, b = p[i], p[(i + 1) % len(p)]; e = b - a; L2 = e @ e
            if L2 < 1e-14: continue
            wu, wv = gu - F(a[0]), gv - F(a[1]); t = np.clip((wu * F(e[0]) + wv * F(e[1])) / F(L2), 0, 1)
            d2 = np.minimum(d2, (wu - F(e[0]) * t) ** 2 + (wv - F(e[1]) * t) ** 2)
            c = (gv >= a[1]) != (gv >= b[1])
            with np.errstate(divide="ignore", invalid="ignore"): xi = a[0] + (gv - a[1]) * (e[0] / e[1]) if e[1] else gu
            inside ^= c & (gu < xi)
        self.g = np.where(inside, -1, 1) * np.sqrt(d2)
    def __call__(self, u, v):
        c = np.stack([((u - F(self.lo[0])) / F(self.h)).ravel(), ((v - F(self.lo[1])) / F(self.h)).ravel()])
        return map_coordinates(self.g, c, order=1, mode="nearest").astype(F).reshape(np.shape(u))

class Prof:
    """1D profile: half-width against a coordinate, with its slope for true distances."""
    def __init__(self, xs, ys):
        o = np.argsort(xs); f = PchipInterpolator(np.asarray(xs, float)[o], np.asarray(ys, float)[o], extrapolate=False)
        self.x = np.linspace(min(xs), max(xs), 800); self.y = f(self.x)
    def __call__(self, x): return np.interp(x, self.x, self.y).astype(F)

def hull(x, y, z, side, top, front, k=0.03, r=0.02):
    """Body from its side silhouette (z, y), half-width along z and half-width along y."""
    w = smin(top(z), front(y), k); return smax((np.abs(x) - w) * 0.93, side(z, y), r)

def mesh(f, lo, hi, h, faces=None, mirror=False, project=2):
    lo, hi = np.asarray(lo, float), np.asarray(hi, float); B = 10
    if mirror: lo[0] = -2 * h
    nb = np.ceil((hi - lo) / (h * B)).astype(int); n = nb * B + 1
    cc = [lo[i] + (np.arange(nb[i]) + 0.5) * h * B for i in range(3)]
    C = np.meshgrid(*cc, indexing="ij"); cd = f(*[c.astype(F) for c in C])
    vol = np.repeat(np.repeat(np.repeat(np.where(cd > 0, 1, -1).astype(F), B, 0), B, 1), B, 2)
    vol = np.pad(vol, ((0, 1),) * 3, mode="edge") * F(h * B)
    act = np.argwhere(np.abs(cd) < h * B * 1.25)
    off = np.arange(B + 1)
    for s in range(0, len(act), 600):
        a = act[s:s + 600]; I = [a[:, i, None] * B + off[None] for i in range(3)]
        gx = (lo[0] + I[0] * h)[:, :, None, None]; gy = (lo[1] + I[1] * h)[:, None, :, None]; gz = (lo[2] + I[2] * h)[:, None, None, :]
        shp = (len(a),) + (B + 1,) * 3
        d = f(*[np.broadcast_to(g, shp).astype(F) for g in (gx, gy, gz)])
        ix = np.broadcast_to(I[0][:, :, None, None], shp); iy = np.broadcast_to(I[1][:, None, :, None], shp); iz = np.broadcast_to(I[2][:, None, None, :], shp)
        vol[ix, iy, iz] = d
    v, t, _, _ = marching_cubes(vol, 0.0); v = v * h + lo; t = t[:, ::-1]
    if faces: faces = max(int(faces * LOD), 60)
    if faces and len(t) > faces: v, t = fast_simplification.simplify(v.astype(F), t.astype(np.int32), target_count=faces, agg=4)
    v = v.astype(float)
    for _ in range(project):
        d, g = field(f, v); v -= np.clip(d, -h, h)[:, None] * g
    if mirror:
        # one half was meshed slightly past the centre; pull the seam flat and copy it across
        v[:, 0] = np.where(v[:, 0] < 1.4 * h, 0, v[:, 0]); a = v[t]; keep = (np.linalg.norm(np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]), axis=1) > 1e-10) & (a[:, :, 0] > 0).any(1); t = t[keep]
        nrm = field(f, v)[1]; nrm[np.abs(v[:, 0]) < 1e-9, 0] = 0
        m = v * [-1, 1, 1]; mn = nrm * [-1, 1, 1]; t = np.vstack([t, t[:, ::-1] + len(v)]); v = np.vstack([v, m]); nrm = np.vstack([nrm, mn])
    else: nrm = field(f, v)[1]
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
    use = np.unique(t); mp = np.full(len(v), -1); mp[use] = np.arange(len(use)); v, nrm, t = v[use], nrm[use], mp[t]
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    if np.einsum("ij,ij->i", fn, nrm[t[:, 0]]).sum() < 0: t = t[:, ::-1]
    r = Part(v, nrm, t); r.f = f; return r

def refine(p, paint, size=.0075, rounds=5):
    """Split triangles that a paint edge crosses until the edge is drawn cleanly."""
    size = size if LOD >= 1 else (.020 if LOD > .1 else .055); rounds = rounds if LOD > .1 else 2; P = lambda v: np.stack([np.clip(np.broadcast_to(q, len(v)), -.06, .06) for q in paint(v)], 1).astype(float)
    v, n, t, c = p.v, p.n, p.t, P(p.v)
    for _ in range(rounds):
        e = np.sort(np.vstack([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1); ue, inv = np.unique(e, axis=0, return_inverse=True); inv = inv.reshape(3, -1).T
        a, b = ue[:, 0], ue[:, 1]; L = np.linalg.norm(v[a] - v[b], axis=1); ca, cb = c[a], c[b]
        near = ((ca * cb < 0) | (np.minimum(np.abs(ca), np.abs(cb)) < L[:, None] * .6) & (np.maximum(np.abs(ca), np.abs(cb)) < .0599)).any(1); sp = near & (L > size)
        if not sp.any(): break
        nid = np.full(len(ue), -1); nid[sp] = np.arange(sp.sum()) + len(v); mv = (v[a[sp]] + v[b[sp]]) / 2; mn = n[a[sp]] + n[b[sp]]; mn /= np.maximum(np.linalg.norm(mn, axis=1, keepdims=True), 1e-9)
        if getattr(p, 'f', None) is not None:
            d, g = field(p.f, mv); ok = (np.abs(d) < L[sp] * .4) & (np.einsum('ij,ij->i', g, mn) > .5); mv[ok] -= d[ok, None] * g[ok]; mn[ok] = g[ok]
        v, n, c = np.vstack([v, mv]), np.vstack([n, mn]), np.vstack([c, P(mv)]); m = nid[inv]; k = (m >= 0).sum(1); out = [t[k == 0]]
        q = k == 3; T, M = t[q], m[q]; out += [np.stack(x, 1) for x in ((T[:, 0], M[:, 0], M[:, 2]), (M[:, 0], T[:, 1], M[:, 1]), (M[:, 2], M[:, 1], T[:, 2]), (M[:, 0], M[:, 1], M[:, 2]))]
        for r in range(3):
            i0, i1, i2 = r, (r + 1) % 3, (r + 2) % 3
            q = (k == 1) & (m[:, i0] >= 0); T, M = t[q], m[q]; out += [np.stack((T[:, i0], M[:, i0], T[:, i2]), 1), np.stack((M[:, i0], T[:, i1], T[:, i2]), 1)]
            q = (k == 2) & (m[:, i2] < 0); T, M = t[q], m[q]; out += [np.stack((M[:, i0], T[:, i1], M[:, i1]), 1), np.stack((T[:, i0], M[:, i0], M[:, i1]), 1), np.stack((T[:, i0], M[:, i1], T[:, i2]), 1)]
        t = np.vstack(out)
    r = Part(v, n, t); r.f = getattr(p, 'f', None); r.paint = c; return r

def field(f, v, e=0.0008):
    ev = lambda o: f(*[(v[:, i] + o[i]).astype(F) for i in range(3)]).astype(float)
    g = np.stack([ev([e if j == i else 0 for j in range(3)]) - ev([-e if j == i else 0 for j in range(3)]) for i in range(3)], 1) / (2 * e)
    return ev([0, 0, 0]), g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)

class Part:
    def __init__(self, v, n, t, uv=None): self.v, self.n, self.t, self.uv = np.asarray(v, float), np.asarray(n, float), np.asarray(t, int), uv; self.ao = None; self.paint = None
    def __add__(self, o):
        uv = None if self.uv is None or o.uv is None else np.vstack([self.uv, o.uv])
        return Part(np.vstack([self.v, o.v]), np.vstack([self.n, o.n]), np.vstack([self.t, o.t + len(self.v)]), uv)
    def move(self, d): self.v = self.v + np.asarray(d); return self
    def rot(self, R, c=(0, 0, 0)): c = np.asarray(c); self.v = (self.v - c) @ np.asarray(R).T + c; self.n = self.n @ np.asarray(R).T; return self

def lathe(profile, n=96, axis="x", uvrep=(1, 1)):
    """Spin (radius, along) points about an axis. Repeat a point for a hard edge."""
    n = max(int(n * LOD ** .5) // 8 * 8, 16); p = np.asarray(profile, float); seg = np.diff(p, axis=0); L = np.linalg.norm(seg, axis=1)
    nv = np.zeros_like(p); 
    for i in range(len(p)):
        a = seg[i - 1] if i > 0 and L[i - 1] > 1e-9 else None; b = seg[i] if i < len(seg) and L[i] > 1e-9 else None
        s = (a / np.linalg.norm(a) if a is not None else 0) + (b / np.linalg.norm(b) if b is not None else 0); nv[i] = (s[1], -s[0]) if not np.isscalar(s) else (1, 0)
    nv /= np.maximum(np.linalg.norm(nv, axis=1, keepdims=True), 1e-9)
    th = np.linspace(0, 2 * np.pi, n + 1); c, s = np.cos(th), np.sin(th); m = len(p)
    v = np.stack([np.tile(p[:, 1], n + 1), np.outer(c, p[:, 0]).ravel(), np.outer(s, p[:, 0]).ravel()], 1)
    N = np.stack([np.tile(nv[:, 1], n + 1), np.outer(c, nv[:, 0]).ravel(), np.outer(s, nv[:, 0]).ravel()], 1)
    cl = np.concatenate([[0], np.cumsum(L)]); uv = np.stack([np.repeat(th / (2 * np.pi) * uvrep[0], m), np.tile(cl / cl[-1] * uvrep[1], n + 1)], 1)
    t = [];
    for j in range(m - 1):
        if L[j] < 1e-9: continue
        a = np.arange(n) * m + j; t += [np.stack([a, a + 1, a + m], 1), np.stack([a + 1, a + m + 1, a + m], 1)]
    t = np.vstack(t); fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); bad = np.einsum("ij,ij->i", fn, N[t[:, 0]]) < 0; t[bad] = t[bad][:, ::-1]
    return Part(v, N, t, uv)

def write_glb(path, nodes, extras=None):
    """nodes: list of dict(name, part, material, pivot=(0,0,0), parent=None). Normals are packed to bytes, paint to shorts."""
    buf, views, accs, meshes, gnodes, mats, mid = bytearray(), [], [], [], [], [], {}
    def add(a, comp, typ, target=None, norm=False, mm=False):
        while len(buf) % 4: buf.append(0)
        views.append({"buffer": 0, "byteOffset": len(buf), "byteLength": a.nbytes, **({"target": target} if target else {})}); buf.extend(a.tobytes())
        ac = {"bufferView": len(views) - 1, "componentType": comp, "count": len(a), "type": typ}
        if norm: ac["normalized"] = True
        if mm: ac["min"], ac["max"] = a.min(0).tolist(), a.max(0).tolist()
        accs.append(ac); return len(accs) - 1
    idx = {}
    for nd in nodes:
        p = nd.get("part"); g = {"name": nd["name"]}; piv = np.asarray(nd.get("pivot", (0, 0, 0)), float)
        if p is not None:
            m = nd["material"]
            if m not in mid: mid[m] = len(mats); mats.append({"name": m})
            pad = lambda a: np.hstack([a, np.zeros((len(a), 1), a.dtype)])
            at = {"POSITION": add((p.v - piv).astype(F), 5126, "VEC3", 34962, mm=True), "NORMAL": add(pad(np.clip(np.round(p.n * 127), -127, 127).astype(np.int8)), 5120, "VEC3", 34962, True)}
            views[-1]["byteStride"] = 4
            if p.uv is not None: at["TEXCOORD_0"] = add(p.uv.astype(F), 5126, "VEC2", 34962)
            pt = np.zeros((len(p.v), 4)) if p.paint is None else p.paint
            at["_PAINT"] = add(np.clip(np.round(pt / 0.06 * 32767), -32767, 32767).astype(np.int16), 5122, "VEC4", 34962, True)
            ao = np.ones(len(p.v)) if p.ao is None else p.ao
            at["_AO"] = add(pad(pad(pad(np.clip(np.round(ao * 255), 0, 255).astype(np.uint8)[:, None]))), 5121, "VEC4", 34962, True)
            if getattr(p, 'rgba', None) is not None: at['COLOR_0'] = add(np.clip(np.round(p.rgba * 255), 0, 255).astype(np.uint8), 5121, 'VEC4', 34962, True)
            if getattr(p, "skin", None) is not None: at["JOINTS_0"] = add(p.skin[0].astype(np.uint8), 5121, "VEC4", 34962); at["WEIGHTS_0"] = add(p.skin[1].astype(F), 5126, "VEC4", 34962)
            ix = p.t.astype(np.uint32).ravel(); ia = add(ix[:, None] if False else ix, 5125, "SCALAR", 34963)
            meshes.append({"name": nd["name"], "primitives": [{"attributes": at, "indices": ia, "material": mid[m]}]}); g["mesh"] = len(meshes) - 1
        par = nd.get("parent"); base = np.asarray(next((q.get("pivot", (0, 0, 0)) for q in nodes if q["name"] == par), (0, 0, 0)), float) if par else 0
        g["translation"] = (piv - base).tolist(); idx[nd["name"]] = len(gnodes); gnodes.append(g)
    for nd in nodes:
        if nd.get("parent"): gnodes[idx[nd["parent"]]].setdefault("children", []).append(idx[nd["name"]])
    roots = [idx[n["name"]] for n in nodes if not n.get("parent")]
    js = {"asset": {"version": "2.0", "generator": "monsoon tools"}, "scene": 0, "scenes": [{"nodes": roots}], "nodes": gnodes, "meshes": meshes, "materials": mats, "accessors": accs, "bufferViews": views, "buffers": [{"byteLength": len(buf)}]}
    if extras: js["extras"] = extras
    while len(buf) % 4: buf.append(0)
    j = json.dumps(js, separators=(",", ":")).encode(); j += b" " * (-len(j) % 4)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(j) + 8 + len(buf))); fh.write(struct.pack("<II", len(j), 0x4E4F534A)); fh.write(j); fh.write(struct.pack("<II", len(buf), 0x004E4942)); fh.write(buf)

def bake_ao(parts, rays=96, dist=0.45, ground=0.0):
    """Sky-visibility per vertex against every part together."""
    import trimesh
    from trimesh.ray.ray_pyembree import RayMeshIntersector
    V, T, o = [], [], 0
    for p in parts: V.append(p.v); T.append(p.t + o); o += len(p.v)
    rt = RayMeshIntersector(trimesh.Trimesh(np.vstack(V), np.vstack(T), process=False))
    i = np.arange(rays) + 0.5; ph = np.pi * (1 + 5 ** 0.5) * i; ct = np.sqrt(1 - i / rays); st = np.sqrt(i / rays); D = np.stack([st * np.cos(ph), st * np.sin(ph), ct], 1)
    for p in parts:
        n = p.n; a = np.where(np.abs(n[:, :1]) > 0.8, [[0, 1, 0]], [[1, 0, 0]]); u = np.cross(a, n); u /= np.linalg.norm(u, axis=1, keepdims=True); w = np.cross(n, u); hit = np.zeros(len(n))
        for d in D:
            r = u * d[0] + w * d[1] + n * d[2]; org = p.v + n * 0.0025
            loc = rt.intersects_location(org, r, multiple_hits=False); h = np.zeros(len(n)); dd = np.linalg.norm(loc[0] - org[loc[1]], axis=1); h[loc[1]] = np.clip(1 - dd / dist, 0, 1) ** 0.6; hit += h
        p.ao = np.clip(1 - hit / rays, 0, 1) ** 1.15
