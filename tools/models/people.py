"""Spectators: one figure with every haircut, hat and garment built in. The game shows each person their own set.
Run: PYTHONPATH=tools/models python3 tools/models/people.py public/models/people.glb"""
import sys
import numpy as np
import sdf
from sdf import *

PART = dict(torso=0, head=1, upper=2, fore=3, thigh=4, shin=5, skirt=6)
# what a piece belongs to: 0 is always there, the rest are worn or not
WEAR = dict(always=0, short=1, swept=2, long=3, bun=4, plait=5, cap=6, turban=7, beanie=8, kurta=9, saree=10, collar=11, phone=12)
SKIN, HAIR, TOP, BOTTOM, SHOE, HATC, FACE = range(7)

def cranium(x, y, z, o=0.0): return smin(ellipsoid(x, y, z, (0, 1.645, -.005), (.075 + o, .083 + o, .094 + o)), ellipsoid(x, y, z, (0, 1.578, .020), (.060 + o * .8, .078 + o * .6, .072 + o * .8)), .03)
def head(x, y, z):
    ax = np.abs(x); d = cranium(x, y, z); d = smin(d, sphere(x, y, z, (0, 1.513, .060), .023), .028); d = smin(d, ellipsoid(ax, y, z, (.041, 1.594, .056), (.022, .016, .018)), .02)
    d = smin(d, capsule(ax, y, z, (.012, 1.6455, .0835), (.043, 1.647, .070), .0085), .012); d = smax(d, -ellipsoid(ax, y, z, (.0315, 1.6225, .0965), (.0185, .0118, .0135)), .008); d = smin(d, sphere(ax, y, z, (.0305, 1.6215, .0715), .0140), .003)
    d = smin(d, capsule(x, y, z, (0, 1.634, .0885), (0, 1.584, .1085), .0068, .0112), .008); d = smin(d, sphere(ax, y, z, (.0100, 1.5795, .0995), .0083), .006)
    d = smin(d, ellipsoid(x, y, z, (0, 1.5598, .0905), (.0245, .0066, .0085)), .005); d = smin(d, ellipsoid(x, y, z, (0, 1.5490, .0885), (.0205, .0072, .0090)), .005); d = smax(d, -ellipsoid(x, y, z, (0, 1.5545, .1005), (.024, .0014, .0060)), .002)
    d = smin(d, ellipsoid(ax, y, z, (.0765, 1.602, -.006), (.009, .030, .018)), .006); return smin(d, capsule(x, y, z, (0, 1.415, -.014), (0, 1.53, -.006), .054, .050), .02)
def hairline(y, z, top=1.700, slope=.80): return (top - y) - (.085 - z) * slope
wave = lambda x, y, z, k=1.0: .0022 * k * np.sin(x * 170 + 3 * np.sin(z * 60)) * np.sin(z * 120 + y * 40)
def short(x, y, z): return smax(cranium(x, y, z, .0085) + wave(x, y, z), hairline(y, z) * .8, .006)
def swept(x, y, z): return smax(smin(cranium(x, y, z, .013), ellipsoid(x, y, z, (.012, 1.722, .052), (.062, .026, .046)), .02) + wave(x, y, z, 1.8), hairline(y, z, 1.703, .78) * .8, .008)
def long_(x, y, z):
    ax = np.abs(x); cap = smax(cranium(x, y, z, .012), hairline(y, z, 1.706, .62) * .8, .008); fall = smax(ellipsoid(x, y, z, (0, 1.52, -.040), (.099, .20, .068)), -(cranium(x, y, z, -.004)), .01); fall = smax(fall, z - .030 + .0 * ax, .012); return smin(cap, fall, .02) + wave(x * 1.6, y * .2, z, 1.6)
def bun(x, y, z): return smin(smax(cranium(x, y, z, .0085), hairline(y, z, 1.702, .72) * .8, .006), sphere(x, y, z, (0, 1.672, -.118), .041), .012) + wave(x, y, z, .8)
def plait(x, y, z):
    d = smax(cranium(x, y, z, .0085), hairline(y, z, 1.702, .72) * .8, .006)
    for i in range(9): d = smin(d, ellipsoid(x, y, z, (.006 * (-1) ** i, 1.585 - i * .036, -.100 - .010 * np.sin(i * .5)), (.024 - i * .0011, .024, .020)), .008)
    return d
def cap(x, y, z): return smin(smax(cranium(x, y, z, .0155), 1.672 - y, .005), smax(ellipsoid(x, y, z, (0, 1.678, .098), (.070, .008, .088)), .055 - z, .005), .008)
def turban(x, y, z): return smax(ellipsoid(x, y, z, (0, 1.708, -.010), (.106, .074, .120)) + .0042 * np.sin((y + .45 * np.abs(x)) * 210), -(cranium(x, y, z, -.004)), .004)
def beanie(x, y, z): return smin(smax(cranium(x, y, z, .0145), 1.668 - y, .005), smax(cranium(x, y, z, .0215), np.maximum(1.664 - y, y - 1.700), .006), .004)

def torso(x, y, z):
    ax = np.abs(x); d = ellipsoid(x, y, z, (0, 1.265, -.002), (.158, .165, .103)); d = smin(d, capsule(ax, y, z, (.03, 1.395, -.010), (.140, 1.378, -.006), .050, .052), .05); d = smin(d, ellipsoid(x, y, z, (0, 1.08, .008), (.140, .165, .106)), .06); d = smin(d, ellipsoid(x, y, z, (0, .945, .0), (.152, .10, .112)), .05)
    return smax(d, .885 - y, .012) + .0016 * np.sin(y * 95 + 8 * ax) * np.exp(-((y - 1.05) / .12) ** 2)
def collar(x, y, z): return smax(np.abs(length(x / 1.0, (z + .012) / .95) - .066 + .25 * (y - 1.44)) - .009, np.abs(y - 1.437) - .026, .006)
def upper(x, y, z): return smin(capsule(x, y, z, (.186, 1.372, -.004), (.220, 1.118, -.006), .052, .040), ellipsoid(x, y, z, (.196, 1.30, -.004), (.053, .10, .053)), .02)
def fore(x, y, z):
    d = capsule(x, y, z, (.220, 1.118, -.006), (.230, .885, .014), .0385, .0265); d = smin(d, ellipsoid(x, y, z, (.232, .812, .020), (.0185, .056, .034)), .016); return smin(d, capsule(x, y, z, (.226, .850, .040), (.222, .800, .062), .0115, .009), .008)
def phone(x, y, z): return box(x, y, z, (.232, .745, .040), (.0055, .075, .037), .004)
def thigh(x, y, z): return smin(capsule(x, y, z, (.082, .905, .0), (.094, .488, .004), .083, .057), ellipsoid(x, y, z, (.075, .90, -.018), (.082, .085, .095)), .03) + .0014 * np.sin(y * 120)
def shin(x, y, z): return smin(capsule(x, y, z, (.094, .488, .004), (.098, .105, -.012), .055, .044), smax(ellipsoid(x, y, z, (.102, .052, .040), (.043, .056, .118)), .004 - y, .006), .014)
def cloth(P, uvs=None):
    """A sheet of cloth from a grid of points, with smooth normals."""
    P = np.asarray(P, float); r, c = P.shape[:2]; du = np.gradient(P, axis=1); dv = np.gradient(P, axis=0); n = np.cross(du, dv); n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9); k = np.arange(r * c).reshape(r, c); a, b, d, e = k[:-1, :-1].ravel(), k[:-1, 1:].ravel(), k[1:, :-1].ravel(), k[1:, 1:].ravel()
    return Part(P.reshape(-1, 3), n.reshape(-1, 3), np.vstack([np.stack([a, b, d], 1), np.stack([b, e, d], 1)]))
def skirt(top, bot, ra, rb, pleat, sides, rows):
    a = np.linspace(0, 2 * np.pi, sides + 1); out = []
    for t in np.linspace(0, 1, rows + 1): q = 1 + pleat * t * np.sin(a * 7) * np.clip(np.cos(a), 0, 1); w = np.stack([ra[0] + (rb[0] - ra[0]) * t ** .8, ra[1] + (rb[1] - ra[1]) * t ** .8]); out.append(np.stack([np.sin(a) * w[0] * q, np.full_like(a, top + (bot - top) * t), np.cos(a) * w[1] * q], 1))
    return cloth(out[::-1])
def pallu(along, across):
    """The loose end of a saree: up from the right hip, across the chest, over the left shoulder and down the back."""
    def surf(x, y, front):
        z = np.linspace(.22, -.02, 400) if front else np.linspace(-.22, .02, 400); d = torso(np.full(400, x, F), np.full(400, y, F), z.astype(F)); i = np.argmax(d < .013); return z[i] if d.min() < .013 else (.03 if front else -.03)
    path = [(-.120, .99, 1), (-.075, 1.09, 1), (-.010, 1.20, 1), (.055, 1.31, 1), (.092, 1.385, 1), (.105, 1.452, 0), (.106, 1.38, -1), (.104, 1.22, -1), (.100, 1.02, -1), (.098, .80, -1), (.097, .62, -1)]; t = np.linspace(0, len(path) - 1, along + 1); out = []
    for q in t:
        i = min(int(q), len(path) - 2); f = q - i; A, B = np.array(path[i]), np.array(path[i + 1]); c = A + (B - A) * f; d = B[:2] - A[:2]; d /= max(np.linalg.norm(d), 1e-6); n = np.array([d[1], -d[0]]) if c[2] > 0 else np.array([-1., 0]); row = []
        for w in np.linspace(-.5, .5, across + 1):
            wide = .125 if c[2] > .2 else .115; x, y = c[0] + n[0] * w * wide, c[1] + n[1] * w * wide * (1 if c[2] > .2 else 0); z = -.012 if abs(c[2]) < .35 else surf(x, y, c[2] > 0); z = min(z, -.105 - .012 * np.cos(w * 14)) if c[2] < -.5 and y < 1.12 else z; row.append((x, y + (.006 if abs(c[2]) < .35 else 0), z))
        out.append(row)
    P = np.array(out)
    for _ in range(2): P[1:-1] = P[1:-1] * .5 + (P[:-2] + P[2:]) * .25
    return cloth(P)
def slim(f, lo, hi, h, faces):
    """Mesh finely, then take triangles away until only `faces` are left, and put what remains back on the surface."""
    p = mesh(f, lo, hi, h, None, project=1); v, t = p.v.astype(F), p.t.astype(np.int32)
    for agg in (5, 7, 9, 11):
        if len(t) <= faces * 1.12: break
        v, t = sdf.fast_simplification.simplify(v, t, target_count=faces, agg=agg); v, t = v.astype(F), t.astype(np.int32)
    v = v.astype(float); d, g = field(f, v); v -= np.clip(d, -h, h)[:, None] * g; n = field(f, v)[1]; fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); ok = np.linalg.norm(fn, axis=1) > 1e-10; t, fn = t[ok], fn[ok]
    if np.einsum("ij,ij->i", fn, n[t[:, 0]]).sum() < 0: t = t[:, ::-1]
    return Part(v, n, t)

def sheet(P, closed=True, flip=False):
    """Grid of points (rows down, columns round) as a surface with smooth normals. Closed grids repeat their first column."""
    P = np.asarray(P, float); r, c = P.shape[:2]; Q = np.concatenate([P[:, -2:-1], P, P[:, 1:2]], 1) if closed else P; du = np.gradient(Q, axis=1); du = du[:, 1:-1] if closed else du; dv = np.gradient(P, axis=0); n = np.cross(du, dv); l = np.linalg.norm(n, axis=2, keepdims=True); n = np.where(l > 1e-9, n / np.maximum(l, 1e-9), [0, 1, 0]); n = -n if flip else n
    k = np.arange(r * c).reshape(r, c); a, b, d, e = k[:-1, :-1].ravel(), k[:-1, 1:].ravel(), k[1:, :-1].ravel(), k[1:, 1:].ravel(); t = np.vstack([np.stack([a, b, d], 1), np.stack([b, e, d], 1)]); V = P.reshape(-1, 3); fn = np.cross(V[t[:, 1]] - V[t[:, 0]], V[t[:, 2]] - V[t[:, 0]]); ok = np.linalg.norm(fn, axis=1) > 1e-10; t = t[ok]; fn = fn[ok]; N = n.reshape(-1, 3)
    if np.einsum("ij,ij->i", fn, N[t[:, 0]]).sum() < 0: t = t[:, ::-1]
    return Part(V, N, t)
def tube_(rows, sides):
    """A limb from rings: each row is (x, y, z, half width, half depth). Ends are closed."""
    a = np.linspace(0, 2 * np.pi, sides + 1); R = [np.array(q, float) for q in rows]; first, last = R[0].copy(), R[-1].copy(); first[3:] = last[3:] = 0; R = [first, *R, last]; return sheet([[(q[0] + np.sin(k) * q[3], q[1], q[2] + np.cos(k) * q[4]) for k in a] for q in R], True, True)
def slice_(f, ys, sides, c=lambda y: (0, 0), far=.34):
    """Rings cut from a solid at given heights, as seen from its middle."""
    a = np.linspace(0, 2 * np.pi, sides + 1); r = np.linspace(far, 0, 500).astype(F); out = []
    for y in ys:
        cx, cz = c(y); row = []
        for k in a: d = f(cx + np.sin(k) * r, np.full(500, y, F), cz + np.cos(k) * r); i = np.argmax(d < 0) if (d < 0).any() else 499; row.append((cx + np.sin(k) * r[i], y, cz + np.cos(k) * r[i]))
        out.append(row)
    return out
def shell(off, line, sides, rows, tuck=.004):
    """Hair or cloth lying on the skull: from the crown down to wherever `line` ends it."""
    C = np.array([0, 1.638, -.004]); r = np.linspace(.20, .02, 420).astype(F); out = [[] for _ in range(rows + 3)]
    def hit(a, e, o): d = np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)]); q = cranium(*(C[i] + d[i] * r for i in range(3)), o); k = np.argmax(q < 0); return C + d * r[k]
    for a in np.linspace(0, 2 * np.pi, sides + 1):
        es = np.linspace(np.pi / 2, -1.25, 90); end = es[-1]
        for e in es:
            p = hit(a, e, 0.0)
            if line(p[0], p[1], p[2]) > 0: end = e; break
        for j in range(rows + 1): e = np.pi / 2 + (end - np.pi / 2) * (j / rows) ** .85; q = hit(a, e, 0.0); out[j].append(hit(a, e, off(q[0], q[1], q[2])))
        out[rows + 1].append(hit(a, end - .02, .002)); out[rows + 2].append(hit(a, end + .03, -tuck))
    return sheet(out, True, True)
def join(*q):
    r = q[0]
    for k in q[1:]: r = r + k
    return r

def build(level):
    """level 0 is seen from two metres, 1 from the track, 2 is a dot in the stand."""
    sdf.LOD = 1.0; h = (.0040, .0060, .0090)[level]; N = lambda a, b, c: (a, b, c)[level]; out = []
    def put(name, p, part, wear, tone, uv=None, both=False, split=None):
        if p is None: return
        n = len(p.v); t = np.full(n, tone, float) if split is None else split(p.v); q = [p] if not both else [p, Part(p.v * [-1, 1, 1], p.n * [-1, 1, 1], p.t[:, ::-1])]
        for k in q: k.uv = np.zeros((n, 2)) if uv is None else uv(k.v); k.code = np.stack([np.full(n, PART[part] / 16), np.full(n, WEAR[wear] / 16), t / 8, np.ones(n)], 1); out.append(k)
        print(f"  {name:8s} {len(p.t):5d}", flush=True)
    def face_uv(v): a = np.arctan2(v[:, 0], v[:, 2] + .02); return np.stack([.5 + np.clip(a / (np.pi / 2), -1.04, 1.04) * .46, np.clip((v[:, 1] - 1.49) / .25, .02, .98)], 1)
    put("head", slim(head, (-.10, 1.40, -.11), (.10, 1.74, .13), h, N(760, 190, 44)), "head", "always", FACE, face_uv)
    S, R = N(18, 11, 7), N(7, 4, 2); up = lambda top, slope: (lambda x, y, z: hairline(y, z, top, slope)); ripple = lambda x, z, k: k * np.sin(np.arctan2(x, z) * 9 + 1.3)
    put("short", shell(lambda x, y, z: .0115 + ripple(x, z, .0012), up(1.697, .74), S, R), "head", "short", HAIR)
    put("swept", shell(lambda x, y, z: .0135 + .024 * np.exp(-((z - .055) / .045) ** 2 - ((y - 1.715) / .03) ** 2 - ((x - .012) / .055) ** 2) + ripple(x, z, .002), up(1.700, .72), S, R), "head", "swept", HAIR)
    fall = lambda y0, y1, w: sheet([[(np.sin(a) * (.086 + w * t + .003 * np.sin(a * 11)), y0 + (y1 - y0) * t, -.014 + np.cos(a) * (.094 - .018 * t) - .012 * t) for a in np.linspace(np.radians(66), np.radians(294), N(17, 9, 5))] for t in np.linspace(0, 1, N(5, 3, 2))], False, True)
    put("long", join(shell(lambda x, y, z: .0145 + ripple(x, z, .0014), up(1.704, .62), S, R), fall(1.652, 1.335, .012)), "head", "long", HAIR)
    if level < 2:
        ball = lambda c, r, k: sheet([[(c[0] + np.sin(a) * np.cos(e) * r[0], c[1] + np.sin(e) * r[1], c[2] + np.cos(a) * np.cos(e) * r[2]) for a in np.linspace(0, 2 * np.pi, k + 1)] for e in np.linspace(np.pi / 2, -np.pi / 2, k // 2 + 1)], True, True)
        put("bun", join(shell(lambda x, y, z: .0110, up(1.702, .70), S, R), ball((0, 1.672, -.122), (.042, .040, .034), N(10, 6, 0))), "head", "bun", HAIR)
        put("plait", join(shell(lambda x, y, z: .0110, up(1.702, .70), S, R), tube_([(0, 1.63 - i * .021, -.098 - .012 * np.sin(i * .28), (.021 if i % 2 else .028) * (1 - i * .02), (.017 if i % 2 else .023) * (1 - i * .02)) for i in range(N(18, 7, 0))] if level == 0 else [(0, 1.62 - i * .06, -.105, .025 - i * .002, .021 - i * .002) for i in range(6)], N(7, 5, 0))), "head", "plait", HAIR)
    level_line = lambda y0: (lambda x, y, z: y0 - y)
    brim = sheet([[(np.sin(a) * (.066 + .026 * k), 1.684 - .010 * k - .010 * np.abs(np.sin(a)) + .004 * (k > 0), .040 + np.cos(a) * (.058 + .072 * k)) for a in np.linspace(-1.45, 1.45, N(9, 5, 4))] for k in (0, .5, 1)], False, True)
    put("cap", join(shell(lambda x, y, z: .0175, level_line(1.676), S, R), brim), "head", "cap", HATC)
    put("turban", sheet([[(np.sin(a) * np.cos(e) * (.107 + .005 * np.sin(e * 16 + 2 * np.abs(np.sin(a)))), 1.700 + np.sin(e) * .080 + .012 * np.cos(a), -.008 + np.cos(a) * np.cos(e) * (.121 + .005 * np.sin(e * 16 + 1))) for a in np.linspace(0, 2 * np.pi, S + 1)] for e in np.linspace(np.pi / 2, -.62, N(12, 5, 3))], True, True), "head", "turban", HATC)
    if level < 2: put("beanie", join(shell(lambda x, y, z: .0165, level_line(1.690), S, R), shell(lambda x, y, z: .0225 if y < 1.70 else .0165, level_line(1.664), S, R)), "head", "beanie", HATC)
    ys = N((1.448, 1.432, 1.412, 1.385, 1.34, 1.28, 1.20, 1.12, 1.03, .945, .925, .86, .80), (1.44, 1.405, 1.33, 1.20, 1.05, .925, .82), (1.44, 1.36, 1.10, .84)); solid = lambda x, y, z: smin(smin(torso(x, np.maximum(y, .90), z), capsule(x, y, z, (0, 1.40, -.012), (0, 1.46, -.010), .060), .025), ellipsoid(np.abs(x), y, z, (.062, .86, -.006), (.098, .10, .108)), .05)
    rows = slice_(solid, ys, N(18, 11, 7)); rows.append([(p[0] * .3, ys[-1] - .02, p[2] * .3) for p in rows[-1]]); put("torso", sheet(rows, True, True), "torso", "always", TOP, split=lambda v: np.where(v[:, 1] < .935, BOTTOM, TOP))
    if level == 0: put("collar", sheet([[(np.sin(a) * r, y + .010 * np.cos(a), -.012 + np.cos(a) * r * .95) for a in np.linspace(0, 2 * np.pi, 15)] for r, y in ((.070, 1.420), (.074, 1.446), (.066, 1.472), (.058, 1.462))], True, True), "torso", "collar", TOP)
    k = N(9, 6, 4); arm = N(((.176, 1.392, -.004, .030, .034), (.182, 1.372, -.004, .048, .052), (.190, 1.330, -.004, .050, .054), (.202, 1.240, -.005, .045, .047), (.212, 1.165, -.006, .041, .043), (.220, 1.112, -.006, .037, .039)), ((.180, 1.385, -.004, .042, .046), (.196, 1.28, -.005, .049, .052), (.220, 1.112, -.006, .037, .039)), ((.185, 1.38, -.004, .046, .05), (.220, 1.112, -.006, .037, .039)))
    put("upper", tube_(arm, k), "upper", "always", TOP, both=True); f = N(((.219, 1.140, -.006, .034, .036), (.221, 1.095, -.005, .040, .042), (.225, 1.02, .0, .037, .039), (.228, .93, .009, .030, .032), (.230, .878, .014, .027, .029), (.2302, .872, .0145, .0225, .025)), ((.220, 1.135, -.006, .036, .038), (.226, .99, .003, .036, .038), (.230, .874, .014, .025, .027)), ((.220, 1.13, -.006, .038, .04), (.230, .874, .014, .027, .03)))
    put("fore", tube_(f, k), "fore", "always", TOP + .5, both=True); hand = lambda x, y, z: smin(smin(ellipsoid(x, y, z, (.232, .828, .020), (.0175, .044, .036)), ellipsoid(x, y, z, (.231, .775, .024), (.0135, .040, .031)), .012), capsule(x, y, z, (.226, .850, .044), (.221, .800, .066), .0115, .009), .008)
    put("hand", slim(hand, (.19, .72, -.03), (.26, .89, .09), .004, 120) if level == 0 else tube_(((.231, .872, .016, .022, .026), (.232, .82, .021, .019, .036), (.231, .745, .024, .010, .022)), N(0, 6, 4)), "fore", "always", SKIN, both=True)
    if level == 0: B = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float) * [.0055, .075, .037] + [.232, .745, .040]; T = np.array([[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]]); V = B[T].reshape(-1, 3); n = np.cross(V[1::3] - V[0::3], V[2::3] - V[0::3]); n /= np.linalg.norm(n, axis=1, keepdims=True); put("phone", Part(V, np.repeat(n, 3, 0), np.arange(36).reshape(-1, 3)), "fore", "phone", SHOE)
    th = N(((.080, .905, -.004, .070, .088), (.082, .84, -.002, .084, .096), (.086, .74, .002, .077, .084), (.091, .60, .004, .065, .068), (.094, .50, .004, .057, .060), (.094, .465, .003, .050, .053)), ((.082, .88, -.003, .082, .094), (.088, .68, .003, .072, .077), (.094, .475, .003, .054, .057)), ((.082, .88, -.003, .084, .094), (.094, .475, .003, .056, .058)))
    put("thigh", tube_(th, N(10, 7, 5)), "thigh", "always", BOTTOM, both=True); sh = N(((.094, .510, .003, .050, .052), (.094, .47, .002, .056, .058), (.096, .36, -.010, .054, .060), (.098, .20, -.010, .047, .050), (.099, .105, -.008, .046, .052), (.099, .085, -.008, .044, .050)), ((.094, .50, .003, .054, .056), (.096, .34, -.010, .053, .058), (.099, .09, -.008, .046, .052)), ((.094, .50, .003, .055, .057), (.099, .09, -.008, .047, .052)))
    put("shin", tube_(sh, N(10, 7, 5)), "shin", "always", BOTTOM, both=True); put("shoe", sheet([[(.101 + np.sin(a) * w, y, c + np.cos(a) * d) for a in np.linspace(0, 2 * np.pi, N(12, 8, 6) + 1)] for w, d, c, y in ((.0, .0, .0, .115), (.036, .046, -.004, .108), (.041, .075, .022, .075), (.045, .118, .044, .045), (.046, .126, .046, .020), (.044, .122, .046, .004))[::N(1, 1, 2)]], True, True), "shin", "always", SHOE, both=True)
    put("kurta", skirt(1.06, .47, (.162, .120), (.215, .165), .05, N(16, 9, 6), N(4, 2, 1)), "skirt", "kurta", TOP); put("saree", skirt(1.03, .03, (.160, .120), (.205, .180), .10, N(22, 11, 6), N(5, 3, 1)), "skirt", "saree", BOTTOM)
    if level < 2: put("pallu", pallu(N(16, 8, 0), N(4, 2, 0)), "torso", "saree", BOTTOM)
    return out

if __name__ == "__main__":
    nodes = []
    for i, name in enumerate(("near", "mid", "far")):
        print(name); ps = build(i); a = ps[0]; codes = [a.code]
        for p in ps[1:]: a = a + p; codes.append(p.code)
        a.rgba = np.vstack(codes); dark = np.clip(1 - np.exp(-((a.v[:, 1] - 1.44) / .05) ** 2) * .45, 0, 1); a.ao = dark; nodes.append(dict(name=name, part=a, material=name)); print(name, len(a.t), "tris", len(a.v), "corners")
    out = sys.argv[1] if len(sys.argv) > 1 else "public/models/people.glb"; write_glb(out, nodes); import os; print("KB", os.path.getsize(out) // 1024)
