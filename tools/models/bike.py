"""MONSOON GP superbike. Original design, built from silhouettes. Run: python3 tools/models/bike.py"""
import sys, time
import numpy as np
from sdf import *

T0 = time.time()
Q = 1.0 if "--draft" not in sys.argv else 1.6          # grid coarseness
RA, FA = np.array([0, .326, -.70]), np.array([0, .300, .72])   # axles
RAKE = np.radians(24); STEER = np.array([0, np.cos(RAKE), -np.sin(RAKE)]); HEAD = np.array([0, .90, .418])
parts = []
def put(name, part, mat, parent="chassis", paint=None):
    if paint is not None: part = refine(part, paint)
    parts.append(dict(name=name, part=part, material=mat, parent=parent)); print(f"{name:16s} {len(part.t):6d} tris  {time.time()-T0:5.1f}s", flush=True)

# ------------------------------------------------------------------ bodywork
FAIR = Sil([(.885, .775), (.870, .815), (.80, .880), (.70, .938), (.57, .985), (.44, .985), (.345, .945), (.275, .875), (.235, .795), (.235, .795),
            (.12, .745), (.02, .655), (-.045, .555), (-.045, .555), (.015, .470), (-.02, .385), (-.17, .315), (-.33, .262), (-.355, .225), (-.355, .225), (-.30, .165),
            (-.10, .138), (.10, .138), (.24, .175), (.325, .260), (.352, .360), (.372, .470), (.425, .565), (.520, .640), (.640, .682), (.780, .718)])
FTOP = Prof([-.40, -.34, -.10, .05, .20, .35, .50, .62, .72, .80, .86, .89], [.07, .098, .158, .186, .212, .222, .206, .176, .134, .088, .040, .004])
FFRO = Prof([.12, .16, .22, .32, .45, .58, .70, .78, .86, .93, .99, 1.02], [.03, .078, .125, .172, .196, .208, .224, .220, .196, .160, .110, .07])
DUCT = Sil([(.215, .660), (.120, .640), (.030, .560), (.030, .560), (.075, .470), (.170, .440), (.170, .440), (.225, .520)])
SCOOP = Sil([(.55, .735), (.36, .700), (.30, .665), (.40, .650), (.56, .690)])
def fair_solid(x, y, z): return hull(x, y, z, FAIR, FTOP, FFRO, .030, .016)
def fairing(x, y, z):
    d = fair_solid(x, y, z); ax = np.abs(x)
    inner = hull(x, y, z, lambda u, v: FAIR(u, v) + .004, lambda q: FTOP(q) - .011, lambda q: FFRO(q) - .011, .03, .012)
    inner = np.maximum(inner, z - .60); d = smax(d, -inner, .004)                                             # hollow, so you see thickness from behind
    w = smin(FTOP(z), FFRO(y), .03) - .012 - .035 * np.clip((z - .40) / .14, 0, 1)
    d = smax(d, -np.maximum(np.maximum(ax - w, .62 - y), z - .55), .006)                                      # open cockpit, side panels keep their full height
    d = smax(d, -np.maximum(DUCT(z, y), .13 - ax), .012)                                                      # side opening onto the radiator
    d = smax(d, -np.maximum(SCOOP(z, y), .200 - ax), .010)                                                    # recessed blade
    d = smax(d, -np.maximum(np.maximum(.20 - y, y - .66), np.maximum(ax - .115, .30 - z)), .014)                # room for the front wheel
    d = smax(d, -ellipsoid(ax, y, z, (0, .795, .90), (.050, .026, .16)), .008)                                # ram-air mouth
    d = smax(d, -bar(ax, y, z, (.055, .838, .885), (.150, .800, .735), .040, .0135, .010), .006)              # lamp recess
    for c in (.0015,): 
        ln = np.abs(z - (.30 + .55 * (y - .60))) - c; d = smax(d, -np.maximum(ln, .10 - ax), .002)             # shut line
    return d
def P_body(v):
    ax, y, z = np.abs(v[:, 0]), v[:, 1], v[:, 2]
    a = (y - (.735 + .42 * (z - .30))) * .92                                    # lower half goes dark
    b = np.maximum(-(y - (.700 + .42 * (z - .30))) * .92, a) * -1               # pale band between the two
    c = np.minimum(z - .635 - .5 * (y - .8), .9 - z)                            # pale nose flash
    e = np.where(y < .27, .27 - y, -.06)                                        # bare carbon belly
    f = fair_solid(*v.T.astype(F)); rim = np.where((ax <= .012) | (f > -.0045), .06, np.where(f < -.0075, -.06, f + .006)); a, b, c, e = (np.minimum(k, rim) for k in (a, b, c, e))   # unpainted inside, with a clean line along the rim
    return a, b, c, e
put("fairing", mesh(fairing, (-.01, .11, -.38), (.25, 1.04, .91), .0030 * Q, 17000, True), "paint", paint=P_body)
def rim(r=.0056, sides=8):
    """Rubber edging round the cockpit opening: follows the cut line, so the rider looks at a clean edge."""
    P = []; f = lambda x, y, z: fair_solid(x.astype(F), y.astype(F), np.full_like(y, z).astype(F)) + .0045
    for z in np.linspace(.245, .549, 64):
        y = np.linspace(.64, 1.045, 1600); w = smin(FTOP(np.full_like(y, z)), FFRO(y), .03) - .012 - .035 * np.clip((z - .40) / .14, 0, 1); g = f(w, y, z); i = np.where((g[:-1] < 0) & (g[1:] >= 0))[0][-1]; P.append((w[i], y[i], z))
    y = np.linspace(.80, 1.045, 1600)
    for x in np.linspace(P[-1][0], 0, 26)[1:]: g = f(np.full_like(y, x), y, .549); P.append((x, y[np.where((g[:-1] < 0) & (g[1:] >= 0))[0][-1]], .549))
    P = np.array(P); P = np.vstack([P, P[-2::-1] * [-1, 1, 1]])
    for _ in range(6): P[1:-1] = P[1:-1] * .5 + (P[:-2] + P[2:]) * .25                                       # soften the front corners
    T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); n = np.array([1., 0, 0]); v, nn, t = [], [], []
    for i in range(len(P)):
        n = n - n.dot(T[i]) * T[i]; n /= np.linalg.norm(n); b = np.cross(T[i], n)
        for k in range(sides): a = 2 * np.pi * k / sides; d = np.cos(a) * n + np.sin(a) * b; v.append(P[i] + d * r); nn.append(d)
    for i in range(len(P) - 1):
        for k in range(sides): a, b_, c, d = i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + k, (i + 1) * sides + (k + 1) % sides; t += [(a, b_, c), (b_, d, c)]
    return Part(np.array(v), np.array(nn), np.array(t))
put("rim", rim(), "rubber")

def wings(x, y, z):
    ax = np.abs(x); d = None
    for (y0, z0, sp, ch) in ((.785, .640, .115, .046), (.705, .600, .100, .040)):
        u = np.clip((ax - .185) / sp, 0, 1); yy = y0 - .030 * u - .02 * u * u; zz = z0 - .055 * u; c = ch * (1 - .25 * u)
        w = length((y - yy - .10 * (z - zz)) / .0052, (z - zz) / c); e = (w - 1) * .0052 * .9; e = np.maximum(e, np.maximum(.17 - ax, ax - .185 - sp)); d = e if d is None else np.minimum(d, e)
    end = np.maximum(np.maximum(np.abs(ax - .296) - .0028, Sil_END(z, y)), -1); return np.minimum(d, end)
Sil_END = Sil([(.635, .775), (.560, .770), (.480, .690), (.500, .655), (.590, .665), (.640, .715)])
put("wings", mesh(wings, (.16, .63, .44), (.31, .82, .72), .0024 * Q, 7000, False, 1), "carbon")
m = parts[-1]["part"]; o = Part(m.v * [-1, 1, 1], m.n * [-1, 1, 1], m.t[:, ::-1]); parts[-1]["part"] = m + o

TANK = Sil([(.315, .895), (.295, .955), (.22, 1.018), (.10, 1.050), (-.02, 1.040), (-.12, .990), (-.195, .905), (-.245, .852), (-.245, .852), (-.20, .800), (-.05, .765), (.15, .775), (.29, .835)])
TTOP = Prof([-.26, -.21, -.14, -.06, .03, .12, .20, .27, .32], [.072, .082, .096, .126, .160, .170, .158, .128, .085])
TFRO = Prof([.75, .80, .87, .93, .98, 1.02, 1.045, 1.06], [.10, .132, .158, .162, .146, .110, .066, .02])
def tank(x, y, z):
    ax = np.abs(x); d = hull(x, y, z, TANK, TTOP, TFRO, .034, .020)
    d = smax(d, -ellipsoid(ax, y, z, (.208, .845, -.075), (.075, .085, .150)), .022)     # knee pocket
    d = smax(d, -(np.abs(y - (.985 + .10 * (z - .05))) - .0014 + np.maximum(0, .06 - ax)), .002)
    d = np.minimum(d, cyl(x, y, z, (0, 1.035, .075), (0, 1.058, .077), .030, .004)); return d
def P_tank(v):
    ax, y, z = np.abs(v[:, 0]), v[:, 1], v[:, 2]
    return (y - (.845 + .28 * (z + .05))), np.minimum(.010 - np.abs(ax - .052), y - .985), np.full(len(v), -.06), np.minimum(.0315 - length(v[:, 0], v[:, 2] - .075), y - 1.0)
put("tank", mesh(tank, (-.01, .74, -.27), (.19, 1.07, .34), .0028 * Q, 8000, True), "paint", paint=P_tank)

SEAT = Sil([(-.185, .872), (-.27, .848), (-.36, .848), (-.440, .872), (-.470, .925), (-.470, .925), (-.500, .930), (-.500, .880), (-.42, .815), (-.25, .795), (-.17, .815)])
STOP = Prof([-.52, -.46, -.36, -.26, -.17, -.14], [.090, .112, .128, .112, .078, .06])
put("seat", mesh(lambda x, y, z: hull(x, y, z, SEAT, STOP, Prof([.78, .82, .85, .88, .95], [.11, .125, .122, .108, .07]), .018, .012), (-.01, .77, -.53), (.14, .96, -.12), .0028 * Q, 2500, True), "suede")

TAIL = Sil([(-.455, .875), (-.475, .945), (-.475, .945), (-.56, .985), (-.68, 1.020), (-.80, 1.043), (-.835, 1.043), (-.835, 1.043), (-.832, 1.024), (-.755, .980), (-.64, .930), (-.50, .862), (-.38, .806), (-.22, .765), (-.17, .785), (-.24, .815), (-.36, .832)])
TLT = Prof([-.85, -.835, -.78, -.70, -.60, -.50, -.40, -.28, -.16], [.030, .040, .062, .086, .112, .128, .134, .122, .10])
TLF = Prof([.75, .79, .85, .90, .95, 1.0, 1.05], [.10, .124, .134, .132, .116, .084, .040])
def tail(x, y, z):
    ax = np.abs(x); d = hull(x, y, z, TAIL, TLT, TLF, .024, .012)
    d = smax(d, -capsule(ax, y, z, (.064, .905, -.52), (.040, 1.004, -.90), .021, .017), .008)                     # twin outlets
    d = smax(d, -np.maximum(np.abs(y - (.905 - .42 * (z + .60))) - .0016, .05 - ax), .002)
    d = smax(d, -bar(ax, y, z, (.0, 1.033, -.838), (.036, 1.033, -.834), .006, .0045, .002), .002); return d           # lamp slot
def P_tail(v):
    ax, y, z = np.abs(v[:, 0]), v[:, 1], v[:, 2]
    return (y - (.905 - .42 * (z + .60))), np.minimum(np.minimum(-.545 - z, z + .745), y - (.918 - .30 * (z + .60))), np.full(len(v), -.06), np.full(len(v), -.06)
put("tail", mesh(tail, (-.01, .74, -.86), (.15, 1.06, -.14), .0026 * Q, 8000, True), "paint", paint=P_tail)

def screen_surface():
    U, W = np.linspace(-1, 1, 41), np.linspace(0, 1, 25); v = []
    for w in W:
        for u in U:
            au = abs(u); zc, yc = .735 - .30 * w ** 1.05, .925 + .205 * w - .035 * w * w; zs, ys = .565 - .215 * w, .958 + .085 * w; hw = .148 - .030 * w; k = au ** 2.3
            v.append((u * hw * (1 - .05 * (1 - au)), yc + (ys - yc) * k, zc + (zs - zc) * k))
    v = np.array(v); nu = len(U); t = []
    for j in range(len(W) - 1):
        for i in range(nu - 1): a = j * nu + i; t += [(a, a + 1, a + nu), (a + 1, a + nu + 1, a + nu)]
    t = np.array(t); fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); n = np.zeros_like(v)
    for i in range(3): np.add.at(n, t[:, i], fn)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    if n[:, 1].mean() < 0: n, t = -n, t[:, ::-1]
    return Part(v, n, t)
put("screen", screen_surface(), "glass")

# ------------------------------------------------------------------ lights
def strip(a, b, hw, hh, r=.002): return lambda x, y, z: bar(np.abs(x), y, z, a, b, hw, hh, r)
put("headlight", mesh(strip((.066, .8325, .858), (.142, .8030, .738), .016, .0062, .004), (.03, .78, .70), (.17, .86, .89), .0020, 1500), "headlight"); p = parts[-1]["part"]; parts[-1]["part"] = p + Part(p.v * [-1, 1, 1], p.n * [-1, 1, 1], p.t[:, ::-1])
put("taillight", mesh(lambda x, y, z: bar(x, y, z, (-.034, 1.033, -.8345), (.034, 1.033, -.8345), .0035, .0036, .0015), (-.05, 1.02, -.85), (.05, 1.045, -.82), .0012, 700), "taillight")
put("rainlight", mesh(lambda x, y, z: box(x, y, z, (0, .902, -.6585), (.020, .0135, .006), .004), (-.03, .88, -.68), (.03, .925, -.64), .0014, 500), "rainlight")

# ------------------------------------------------------------------ frame, engine, swingarm, exhaust
def framef(x, y, z):
    ax = np.abs(x); a = bar(ax, y, z, (.050, .875, .36), (.142, .760, .10), .020, .052, .010); b = bar(ax, y, z, (.142, .760, .10), (.132, .560, -.145), .019, .050, .010, .92); c = bar(ax, y, z, (.132, .580, -.140), (.124, .385, -.185), .019, .046, .010)
    d = smin(smin(a, b, .03), c, .03); s = bar(ax, y, z, (.115, .700, -.10), (.082, .840, -.46), .011, .017, .005); return smin(d, s, .015)
put("frame", mesh(framef, (.0, .33, -.50), (.18, .95, .42), .0030 * Q, 5000), "frame"); p = parts[-1]["part"]; parts[-1]["part"] = p + Part(p.v * [-1, 1, 1], p.n * [-1, 1, 1], p.t[:, ::-1])
def engine(x, y, z):
    ax = np.abs(x); d = box(x, y, z, (0, .400, .015), (.150, .105, .175), .030); d = smin(d, bar(x, y, z, (0, .46, .08), (0, .690, .180), .165, .095, .02), .02)
    for i in range(7): d = smax(d, -(np.abs((y - .52 - .42 * (z - .10)) - i * .021) - .0045 + np.maximum(0, .150 - ax)), .003)
    d = smin(d, cyl(x, y, z, (-.140, .400, -.055), (-.196, .400, -.055), .088, .010), .008); d = smin(d, cyl(x, y, z, (.140, .385, .075), (.186, .385, .075), .072, .010), .008)
    for a in np.arange(0, 2 * np.pi, np.pi / 4): d = np.minimum(d, cyl(x, y, z, (-.17, .400 + .078 * np.sin(a), -.055 + .078 * np.cos(a)), (-.200, .400 + .078 * np.sin(a), -.055 + .078 * np.cos(a)), .0065, .0015))
    d = smin(d, box(x, y, z, (0, .235, .02), (.085, .070, .13), .02), .02); return d
put("engine", mesh(engine, (-.21, .15, -.19), (.20, .80, .29), .0034 * Q, 9000), "cast")
put("radiator", mesh(lambda x, y, z: bar(x, y, z, (0, .400, .325), (0, .660, .405), .148, .016, .004), (-.16, .37, .29), (.16, .70, .44), .004, 600), "rubber")

def swing(x, y, z):
    ax = np.abs(x); d = bar(ax, y, z, (.112, .405, -.170), (.128, .345, -.50), .0175, .040, .010, .80); d = smin(d, bar(ax, y, z, (.128, .345, -.50), (.130, .326, -.735), .0165, .032, .008, .85), .02)
    brace = bar(ax, y, z, (.112, .470, -.225), (.126, .385, -.560), .0125, .020, .007, .7); d = smin(d, brace, .022); d = smin(d, box(x, y, z, (0, .405, -.200), (.11, .045, .035), .015), .02)
    d = smax(d, -np.maximum(bar(ax, y, z, (.112, .425, -.29), (.128, .372, -.47), .05, .009, .008), .0), .006)
    return smax(d, -cyl(ax, y, z, (.08, .326, -.70), (.18, .326, -.70), .014), .003)
put("swingarm", mesh(swing, (.0, .28, -.77), (.16, .51, -.14), .0026 * Q, 5500), "alloy", "swing"); p = parts[-1]["part"]; parts[-1]["part"] = p + Part(p.v * [-1, 1, 1], p.n * [-1, 1, 1], p.t[:, ::-1])
def hugger(x, y, z):
    r = length(y - RA[1], z - RA[2]); a = np.arctan2(y - RA[1], z - RA[2]); s = np.abs(r - .352 + 1.2 * x * x) - .0028; s = np.maximum(s, np.abs(x) - .098); return smax(s, np.maximum(np.radians(12) - a, a - np.radians(98)) * .33, .006)
put("hugger", mesh(hugger, (-.11, .38, -.77), (.11, .72, -.33), .0026 * Q, 4000), "carbon", "swing")
EX = spline([(-.03, .205, .02), (-.075, .215, -.16), (-.125, .275, -.30), (-.158, .365, -.42), (-.172, .415, -.49)], 8)
put("pipe", mesh(lambda x, y, z: tube(x, y, z, EX, .0285), (-.23, .15, -.54), (.03, .47, .08), .0030, 5000), "titanium", paint=lambda v: (v[:, 2] * .1 + .02, np.full(len(v), -.06), np.full(len(v), -.06), np.full(len(v), -.06)))
CA, CB = np.array([-.171, .412, -.485]), np.array([-.214, .545, -.800])
def can(x, y, z):
    fr = frame(CA, CB); u, v, w = local(x, y, z, fr); L = fr[1]; t = np.clip(w / L, 0, 1); r = .043 + .017 * np.sin(np.pi * np.clip(t * 1.05, 0, 1)) ** .7
    d = np.maximum(length(u / .90, v / 1.12) - r, np.abs(w - L / 2) - L / 2); d = smax(d, -(np.abs(np.abs(t - .5) - .36) * L - .0016), .002); return smax(d, -np.maximum(length(u, v) - .0285, L - .10 - w), .004)
def P_can(v):
    fr = frame(CA, CB); w = local(v[:, 0], v[:, 1], v[:, 2], fr)[2] / fr[1]; r = length(*local(v[:, 0], v[:, 1], v[:, 2], fr)[:2]); return (w - .86) * .3, (.029 - r) * 3 + np.where(w > .7, 0, -.06), (.16 - w) * .3, w * .06
put("canister", mesh(can, (-.30, .32, -.85), (-.09, .64, -.45), .0024 * Q, 9000), "titanium", paint=P_can)
def rearsets(x, y, z):
    ax = np.abs(x); d = bar(ax, y, z, (.135, .520, -.180), (.150, .425, -.335), .0055, .030, .004); d = np.minimum(d, cyl(ax, y, z, (.150, .425, -.335), (.232, .432, -.340), .0100, .002)); d = np.minimum(d, cyl(ax, y, z, (.165, .400, -.300), (.172, .395, -.170), .0055, .002))
    d = np.minimum(d, cyl(ax, y, z, (.168, .395, -.172), (.205, .395, -.172), .0065, .002)); g = Sil_HEEL(z, y); return np.minimum(d, np.maximum(np.abs(ax - .158) - .002, g))
Sil_HEEL = Sil([(-.33, .44), (-.33, .53), (-.42, .57), (-.45, .50), (-.40, .42)])
put("rearsets", mesh(rearsets, (.12, .37, -.47), (.245, .59, -.14), .0026 * Q, 5000), "black"); p = parts[-1]["part"]; parts[-1]["part"] = p + Part(p.v * [-1, 1, 1], p.n * [-1, 1, 1], p.t[:, ::-1])

# ------------------------------------------------------------------ wheels
def tyre(R, W, rim, n=112 if LOD >= 1 else 72):
    h = R - rim; hw = W / 2; th = np.linspace(-1, 1, 29); prof = [(rim - .004, -hw * .70), (rim + .006, -hw * .80), (rim + h * .30, -hw * .97)]
    for a in th: ang = a * np.radians(66); prof.append((R - hw * .93 * (1 - np.cos(ang)) * 1.02, hw * .985 * np.sin(ang) / np.sin(np.radians(66))))
    prof += [(rim + h * .30, hw * .97), (rim + .006, hw * .80), (rim - .004, hw * .70)]
    return lathe(prof, n, uvrep=(8, 1))
def rim(R, W, spokes=5, dish=.0):
    def f(x, y, z):
        r = length(y, z); a = np.arctan2(z, y); hw = W / 2
        d = np.abs(r - R + .010 + .010 * np.clip(1 - (np.abs(x) / hw) ** 6, 0, 1)) - .0045; d = np.maximum(d, np.abs(x) - hw); lip = length(r - R + .001, np.abs(x) - hw + .004) - .0075; d = smin(d, lip, .005)
        s = 2 * np.pi / spokes; q = (a + s / 2) % s - s / 2; px, py = r * np.cos(q), np.abs(r * np.sin(q)); t = np.clip((px - .035) / (R - .035), 0, 1)
        y0 = .010 + .034 * t; sp = np.maximum(np.abs(py - y0) - (.0125 - .0045 * t), np.abs(x - dish * (1 - t)) - (.021 - .010 * t)); sp = smax(sp, np.maximum(px - R + .008, .02 - px), .004); d = smin(d, sp * .9, .012)
        hub = np.maximum(r - .042, np.abs(x) - .052); d = smin(d, hub, .014); return smax(d, -(r - .013), .003)
    return f
def disc(R, r0, x0, t=.0045, holes=36):
    def f(x, y, z):
        r = length(y, z); a = np.arctan2(z, y); w = .0035 * np.cos(a * 10); d = np.maximum(np.maximum(r - R - w, r0 + w - r), np.abs(x - x0) - t / 2)
        for k, rr in enumerate((r0 + .012, (R + r0) / 2, R - .012)):
            s = 2 * np.pi / holes; q = (a + s * k / 3 + s / 2) % s - s / 2; d = np.maximum(d, .0042 - length(r - rr, r * q))
        c = np.maximum(np.maximum(r - r0 - .004, .045 - r), np.abs(x - x0 * .92) - .003); s = 2 * np.pi / 6; q = (a + s / 2) % s - s / 2; c = np.maximum(c, np.abs(r * np.sin(q)) - .011); return np.minimum(d, c)
    return f
def tape(v): r = length(v[:, 1], v[:, 2]); return r, 
for name, C, R, W, rr, ds in (("R", RA, .326, .200, .222, .012), ("F", FA, .300, .122, .222, 0)):
    par = "wheel" + name
    put("tyre" + name, tyre(R, W, rr).move(C), "tyre", par)
    q = mesh(rim(rr, W * .80, 5, ds), (-W / 2, -.24, -.24), (W / 2, .24, .24), .0030 * Q, 8500); q.paint = np.stack([np.clip(length(q.v[:, 1], q.v[:, 2]) - rr + .0125, -.06, .06)] + [np.full(len(q.v), -.06)] * 3, 1); put("rim" + name, q.move(C), "rim", par)
    if name == "F":
        for s in (-1, 1): put(f"discF{s:+d}", mesh(disc(.163, .118, s * .066), (s * .066 - .012, -.17, -.17), (s * .066 + .012, .17, .17), .0022 * Q, 4500, project=1).move(C), "steel", par)
    else: put("discR", mesh(disc(.110, .080, -.078, holes=24), (-.09, -.12, -.12), (-.06, .12, .12), .0022 * Q, 4000, project=1).move(C), "steel", par)
# sprocket and chain on the left
CHX, r1, r2, c1, c2 = .092, .084, .040, RA, np.array([0, .415, -.135])
def sprocket(x, y, z):
    r = length(y, z); a = np.arctan2(z, y); d = np.maximum(r - r1 - .004 * np.cos(a * 40), np.abs(x - CHX) - .0028); s = 2 * np.pi / 5; q = (a + s / 2) % s - s / 2; return smax(d, -(length(r * np.cos(q) - .056, r * np.sin(q)) - .015), .002)
put("sprocket", mesh(sprocket, (CHX - .006, -.092, -.092), (CHX + .006, .092, .092), .0018 * Q, 5000, project=1).move(RA), "alloy", "wheelR")
def chain():
    dv = c2 - c1; D = np.hypot(dv[1], dv[2]); base = np.arctan2(dv[1], dv[2]); b = np.arccos((r1 - r2) / D); P = []
    A = lambda c, r, t: np.stack([np.full_like(t, c[1]) + r * np.sin(t), np.full_like(t, c[2]) + r * np.cos(t)], 1)
    P.append(A(c2, r2, np.linspace(base - b, base + b, 24))); P.append(A(c1, r1, np.linspace(base + b, base + 2 * np.pi - b, 40))); p = np.vstack(P); p = np.vstack([p, p[:1]]); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; n = int(round(L[-1] / .0159 / 2) * 2); out = None
    ref = mesh(lambda x, y, z: np.minimum(np.maximum(smin(length(y, z - .008) - .0062, length(y, z + .008) - .0062, .012), np.abs(np.abs(x) - .0065) - .0014), cyl(np.abs(x), y, z - .008, (0, 0, 0), (.0085, 0, 0), .0030)), (-.012, -.009, -.018), (.012, .009, .018), .0014, 90, project=0)
    V, N, T = [], [], []
    for i in range(n):
        s = L[-1] * i / n; q = np.array([np.interp(s, L, p[:, 0]), np.interp(s, L, p[:, 1])]); e = np.array([np.interp((s + .004) % L[-1], L, p[:, 0]), np.interp((s + .004) % L[-1], L, p[:, 1])]) - q; e /= np.linalg.norm(e); w = 1.0 if i % 2 else .78
        R = np.array([[w, 0, 0], [0, e[1], e[0]], [0, -e[0], e[1]]]); V.append(ref.v @ R.T + [CHX, q[0], q[1]]); N.append(ref.n @ R.T); T.append(ref.t + i * len(ref.v))
    return Part(np.vstack(V), np.vstack(N), np.vstack(T))
if LOD >= 1: put("chain", chain(), "chain", "swing")
else: put("chain", mesh(lambda x, y, z: smin(np.maximum(np.abs(np.abs(length(y - RA[1], z - RA[2]) - .084) - .001) - .004, np.abs(x - CHX) - .008), np.minimum(cyl(x, y, z, (CHX, .410, -.70), (CHX, .452, -.14), .007), cyl(x, y, z, (CHX, .242, -.70), (CHX, .378, -.14), .007)), .004), (CHX - .02, .22, -.80), (CHX + .02, .47, -.12), .005, 700, project=0), "chain", "swing")
put("caliperR", mesh(lambda x, y, z: smin(box(x, y, z, (-.082, .232, -.690), (.017, .024, .040), .010), box(x, y, z, (-.100, .285, -.690), (.006, .040, .020), .004), .008), (-.12, .19, -.75), (-.05, .34, -.63), .0026, 1500), "caliper", "swing")

# ------------------------------------------------------------------ front end (turns with the bars)
def along(t, off=0): return HEAD + STEER * t + np.array([0, np.sin(RAKE), np.cos(RAKE)]) * off
ax0 = FA; lowt = lambda x: np.array([x, FA[1], FA[2]]); top = lambda t: FA + STEER * t * 1.0
FX = .105
put("forkOuter", mesh(lambda x, y, z: smin(cyl(np.abs(x), y, z, top(.255) + [FX, 0, -.028], top(.690) + [FX, 0, -.028], .0275, .004), cyl(np.abs(x), y, z, top(.255) + [FX, 0, -.028], top(.300) + [FX, 0, -.028], .0300, .003), .004), (.06, .50, .35), (.15, .97, .64), .0028, 3500), "gold", "steer")
p = parts[-1]["part"]; parts[-1]["part"] = p + Part(p.v * [-1, 1, 1], p.n * [-1, 1, 1], p.t[:, ::-1])
def forklow(x, y, z):
    ax = np.abs(x); d = cyl(ax, y, z, top(-.01) + [FX, 0, -.028], top(.30) + [FX, 0, -.028], .0205, .002); d = smin(d, box(ax, y, z, (FX, FA[1] + .005, FA[2] - .012), (.0165, .036, .034), .010), .012); return np.minimum(d, cyl(x, y, z, (-.115, FA[1], FA[2]), (.115, FA[1], FA[2]), .0120, .002))
put("forkInner", mesh(forklow, (-.13, .25, .54), (.13, .60, .78), .0028 * Q, 5000), "steel", "steer")
put("caliperF", mesh(lambda x, y, z: smin(bar(np.abs(x), y, z, (.080, .385, .592), (.080, .462, .600), .0235, .030, .011), box(np.abs(x), y, z, (.100, .41, .622), (.010, .038, .016), .004), .008), (.04, .34, .53), (.13, .50, .66), .0026, 2500), "caliper", "steer"); p = parts[-1]["part"]; parts[-1]["part"] = p + Part(p.v * [-1, 1, 1], p.n * [-1, 1, 1], p.t[:, ::-1])
def fender(x, y, z):
    r = length(y - FA[1], z - FA[2]); a = np.arctan2(y - FA[1], z - FA[2]); s = np.abs(r - .322 + 2.2 * x * x) - .0026; s = np.maximum(s, np.abs(x) - .066 + .02 * np.clip((a - 2.2) / .6, 0, 1)); d = smax(s, np.maximum(np.radians(48) - a, a - np.radians(172)) * .3, .006); arm = Sil_FARM(z, y); return smin(d, np.maximum(np.abs(np.abs(x) - .075) - .0022, arm), .010)
Sil_FARM = Sil([(.66, .56), (.58, .56), (.565, .46), (.600, .42), (.66, .47)])
put("fender", mesh(fender, (-.09, .28, .37), (.09, .65, .95), .0026 * Q, 6000), "carbon", "steer")
def clamps(x, y, z):
    d = None
    for t in (.610, .700): c = top(t); e = smin(box(x, y, z, (0, c[1], c[2] - .045), (.085, .012, .030), .008), cyl(np.abs(x), y, z, c + [FX, -.014, -.028], c + [FX, .014, -.028], .036, .004), .02); d = e if d is None else np.minimum(d, e)
    return d
put("clamps", mesh(clamps, (-.15, .80, .33), (.15, .98, .52), .0028 * Q, 4000), "black", "steer")
BA, BB = np.array([.120, .905, .385]), np.array([.315, .868, .318])
put("bars", mesh(lambda x, y, z: np.minimum(np.minimum(cyl(np.abs(x), y, z, BA, BB, .0112, .002), cyl(np.abs(x), y, z, BB, BB + [.022, -.004, -.0075], .0145, .004)), box(np.abs(x), y, z, (.188, .905, .368), (.020, .017, .020), .006)), (.08, .84, .28), (.36, .95, .43), .0026, 4000), "black", "steer"); p = parts[-1]["part"]; parts[-1]["part"] = p + Part(p.v * [-1, 1, 1], p.n * [-1, 1, 1], p.t[:, ::-1])
GR0, GR1 = BA + (BB - BA) * .42, BA + (BB - BA) * .985
put("grips", mesh(lambda x, y, z: cyl(np.abs(x), y, z, GR0, GR1, .0165, .003), (.18, .84, .29), (.34, .92, .38), .0022, 1500), "rubber", "steer"); p = parts[-1]["part"]; parts[-1]["part"] = p + Part(p.v * [-1, 1, 1], p.n * [-1, 1, 1], p.t[:, ::-1])
put("levers", mesh(lambda x, y, z: tube(np.abs(x), y, z, spline([(.185, .898, .392), (.215, .888, .425), (.275, .872, .402), (.335, .858, .372)], 6), [*np.linspace(.0062, .0045, 19)]), (.16, .83, .34), (.36, .92, .45), .0022, 2500), "steel", "steer"); p = parts[-1]["part"]; parts[-1]["part"] = p + Part(p.v * [-1, 1, 1], p.n * [-1, 1, 1], p.t[:, ::-1])
put("dash", mesh(lambda x, y, z: bar(x, y, z, (0, .955, .500), (0, .990, .530), .058, .034, .006, up=(0, 1, -.3)), (-.07, .92, .45), (.07, 1.03, .58), .0028, 600), "black")

if __name__ == "__main__":
    bake_ao([p["part"] for p in parts], rays=56 if Q == 1 else 24); print("ao", round(time.time() - T0, 1))
    piv = {"chassis": (0, 0, 0), "steer": tuple(HEAD), "swing": (0, .405, -.18), "wheelR": tuple(RA), "wheelF": tuple(FA)}
    # Low-detail machines fold every mechanical part into one material that reads colour, roughness and metal from the vertices
    MECH = dict(suede=("#101114", .96, 0), frame=("#23262a", .42, .9), cast=("#34373a", .58, .75), rubber=("#0b0c0d", .85, 0), alloy=("#a9afb6", .33, 1), steel=("#8b9097", .30, 1), black=("#121315", .45, .5), gold=("#c08a34", .26, 1), chain=("#b28b46", .42, 1), caliper=("#c9a24a", .32, .85), titanium=("#a08d7c", .32, 1), rim=("#0e0f11", .36, .7), tyre=("#131415", .62, 0), carbon=("#101214", .40, 0))
    GLOW = dict(headlight=("#dfe9ff", .45, 0), taillight=("#ff1806", .5, 0), rainlight=("#ff1806", 1, 0))
    lin = lambda h: [((int(h[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 if int(h[i:i + 2], 16) > 10 else int(h[i:i + 2], 16) / 255 / 12.92 for i in (1, 3, 5)]
    if LOD < 1:
        for p in parts:
            for table, name in ((MECH, "mech"), (GLOW, "glow")):
                if p["material"] in table:
                    h, r, m = table[p["material"]]; q = p["part"]; n = len(q.v); q.uv = None; q.rgba = np.tile([*lin(h), r], (n, 1)); q.paint = np.tile([m * .06, 0, 0, 0], (n, 1)); p["material"] = name
    merged = {}
    for p in parts:
        k = (p["parent"], p["material"]); q = p["part"]; q.paint = np.full((len(q.v), 4), -.06) if q.paint is None else q.paint
        if k in merged:
            a = merged[k]; r = a + q; r.ao = np.r_[a.ao, q.ao]; r.paint = np.vstack([a.paint, q.paint])
            if getattr(a, "rgba", None) is not None: r.rgba = np.vstack([a.rgba, q.rgba])
            merged[k] = r
        else: merged[k] = q
    nodes = [dict(name="chassis"), dict(name="steer", pivot=piv["steer"], parent="chassis"), dict(name="swing", pivot=piv["swing"], parent="chassis"), dict(name="wheelR", pivot=piv["wheelR"], parent="swing"), dict(name="wheelF", pivot=piv["wheelF"], parent="steer")]
    nodes += [dict(name=f"{k[0]}_{k[1]}", part=v, material=k[1], pivot=piv[k[0]], parent=k[0]) for k, v in merged.items()]
    out = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith("-") else "public/models/bike.glb"
    write_glb(out, nodes); import os; print("tris", sum(len(v.t) for v in merged.values()), "draws", len(merged), "MB", round(os.path.getsize(out) / 1e6, 2), "in", round(time.time() - T0, 1), "s")
