"""Rider for the MONSOON GP bike, posed on it, with bones for hanging off. Run: python3 tools/models/rider.py"""
import json, sys, time
import numpy as np
from sdf import *

T0 = time.time(); Q = 1.0 if "--draft" not in sys.argv else 1.5
N = lambda v: np.asarray(v, float) / np.linalg.norm(v)
def ik(a, c, l1, l2, pole):
    """Middle joint of a two-bone limb from a to c, bending towards pole."""
    a, c = np.asarray(a, float), np.asarray(c, float); d = c - a; L = min(np.linalg.norm(d), (l1 + l2) * .999); d = N(d); x = (l1 * l1 - l2 * l2 + L * L) / (2 * L); h = np.sqrt(max(l1 * l1 - x * x, 0)); p = np.asarray(pole, float) - a; p -= d * (p @ d); return a + d * x + N(p) * h

# ---- rest pose (left side; right is mirrored)
J = dict(pelvis=(0, .950, -.345), spine=(0, 1.030, -.245), chest=(0, 1.120, -.090), neck=(0, 1.232, .085), head=(0, 1.300, .165))
J = {k: np.array(v, float) for k, v in J.items()}
SH, HA = np.array([.170, 1.185, .055]), np.array([.262, .905, .322]); HI, AN = np.array([.088, .930, -.330]), np.array([.196, .508, -.405])
L1, L2, L3, L4 = .285, .262, .425, .415
EL = ik(SH, HA, L1, L2, SH + [.42, -.12, -.12]); KN = ik(HI, AN, L3, L4, HI + [.16, -.02, 1.0]); BALL = np.array([.200, .447, -.300])
UP = N(J["neck"] - J["pelvis"]); BACK = N(np.cross(UP, [1, 0, 0])) * (1 if np.cross(UP, [1, 0, 0])[1] > 0 else -1)
print("elbow", EL.round(3), "knee", KN.round(3))

noise = lambda x, y, z: (np.sin(x * 61 + 1.3 * np.sin(z * 47)) * np.sin(y * 53 + 1.1 * np.sin(x * 39)) * np.sin(z * 57 + 1.7 * np.sin(y * 43)))
def oriented(x, y, z, c, r, up=UP, fwd=BACK):
    c = np.asarray(c); a = np.array([1.0, 0, 0]); p = (x - F(c[0]), y - F(c[1]), z - F(c[2])); q = [p[0], sum(p[i] * F(fwd[i]) for i in range(3)), sum(p[i] * F(up[i]) for i in range(3))]; return ellipsoid(*q, (0, 0, 0), r)
def torso(x, y, z):
    ax = np.abs(x)
    d = oriented(x, y, z, J["pelvis"] + [0, -.008, -.010], (.158, .112, .135)); d = smin(d, sphere(ax, y, z, (.074, .925, -.392), .102), .045)
    d = smin(d, oriented(x, y, z, (0, 1.018, -.225), (.142, .098, .150)), .055)
    d = smin(d, oriented(x, y, z, (0, 1.112, -.070), (.170, .118, .190)), .055)
    d = smin(d, capsule(ax, y, z, (0, 1.185, .030), (.150, 1.178, .040), .078, .070), .045)
    d = smin(d, capsule(x, y, z, (0, 1.205, .070), (0, 1.300, .185), .070, .062), .030)
    w = np.exp(-((y - 1.0) ** 2 + (z + .24) ** 2) / .012); s = (y - .95) * F(UP[1]) + (z + .345) * F(UP[2])
    return d + .0022 * w * np.sin(s * 210 + 9 * ax) + .0012 * noise(x, y, z)
def hump(x, y, z): return smax(oriented(x, y, z, J["chest"] + UP * .085 + BACK * .098, (.078, .060, .165)), -(BACK[1] * (y - J["chest"][1]) + BACK[2] * (z - J["chest"][2]) - .060), .01)
def limb_wrinkle(x, y, z, j, r=.055, k=.0026): q = length(x - j[0], y - j[1], z - j[2]); return k * np.exp(-(q / r) ** 2) * np.sin(q * 330 + noise(x, y, z) * 2)
CUFF = SH * 0 + EL + (HA - EL) * .60; WR = EL + (HA - EL) * .93; GRIP = N([.195, -.037, -.067])
def arm(x, y, z):
    d = sphere(x, y, z, SH + [-.004, .0, 0], .076); d = smin(d, capsule(x, y, z, SH, EL, .064, .051), .035); d = smin(d, capsule(x, y, z, EL, WR, .053, .036), .022)
    d = smin(d, ellipsoid(x, y, z, SH + N(EL - SH) * .045 + [.022, .020, -.008], (.052, .058, .062)), .014)       # shoulder cup
    d = smin(d, ellipsoid(x, y, z, EL + N(EL - (SH + HA) / 2) * .020, (.043, .043, .043)), .012); return d + limb_wrinkle(x, y, z, EL) + .001 * noise(x, y, z)
PALM = HA + np.array([.004, .010, -.004])
def glove(x, y, z):
    d = capsule(x, y, z, CUFF, WR, .050, .043); d = smin(d, capsule(x, y, z, WR, PALM + [0, .012, -.012], .037, .036), .015)
    d = smin(d, bar(x, y, z, PALM - GRIP * .044 + [0, .012, .006], PALM + GRIP * .046 + [0, .012, .006], .030, .022, .018), .015)
    for i in range(4):
        b = PALM + GRIP * (-.034 + .0225 * i) + [0, .016, .026]; f = capsule(x, y, z, b, b + [0, -.012, .016], .0125, .0118); f = smin(f, capsule(x, y, z, b + [0, -.012, .016], b + [0, -.040, .006], .0118, .0105), .006); f = smin(f, capsule(x, y, z, b + [0, -.040, .006], b + [0, -.046, -.018], .0105, .0095), .006); d = smin(d, f, .005)
    d = smin(d, capsule(x, y, z, PALM - GRIP * .050 + [0, .004, -.010], PALM - GRIP * .044 + [0, -.022, .018], .014, .0115), .010)
    return smin(d, box(x, y, z, PALM + [0, .030, .014], (.034, .009, .015), .007), .006)
ANK = AN; HEEL = np.array([.196, .452, -.440]); TOE = np.array([.206, .432, -.215])
def leg(x, y, z):
    kd = N(KN - (HI + AN) / 2); d = capsule(x, y, z, HI + [.006, .0, .02], KN, .097, .064); d = smin(d, capsule(x, y, z, KN, KN + (AN - KN) * .55, .062, .058), .022)
    d = smin(d, ellipsoid(x, y, z, KN + kd * .012, (.055, .058, .055)), .018); d = smin(d, ellipsoid(x, y, z, HI + (KN - HI) * .35 + [.012, .012, 0], (.085, .085, .13)), .04)
    return d + limb_wrinkle(x, y, z, KN + (HI + AN) * .5 * .12 - KN * .12, .075, .003) + .001 * noise(x, y, z)
SO = N([.92, -.28, .28]); PUCK = KN + SO * .058 + (AN - KN) * .03
def slider(x, y, z): return smax(cyl(x, y, z, PUCK, PUCK + SO * .020, .040, .008), -(np.abs(length(x - PUCK[0], y - PUCK[1], z - PUCK[2]) - .030) - .0014), .002)
def boot(x, y, z):
    a, b = KN + (AN - KN) * .40, AN; d = capsule(x, y, z, a, KN + (AN - KN) * .62, .061, .061); d = smin(d, capsule(x, y, z, KN + (AN - KN) * .62, b, .060, .046), .02)
    d = smax(d, -(((x - a[0]) * F(N(b - a)[0]) + (y - a[1]) * F(N(b - a)[1]) + (z - a[2]) * F(N(b - a)[2])) - .010), .006)
    f = capsule(x, (y - .447) * 1.18 + .447, z, HEEL + [0, .012, 0], TOE, .040, .031); f = smin(f, capsule(x, y, z, AN, BALL + [0, .012, 0], .044, .034), .03); d = smin(d, f, .025)
    sole = bar(x, y, z, HEEL + [0, -.030, .004], TOE + [0, -.024, .004], .039, .0085, .006); d = smin(d, sole, .004); d = smin(d, box(x, y, z, HEEL + [0, -.034, -.002], (.034, .012, .032), .006), .006)
    sh = N(AN - KN); fr = N(np.array([0, .3, 1.0]) - sh * (np.array([0, .3, 1.0]) @ sh)); c = KN + (AN - KN) * .66 + fr * .046; d = smin(d, capsule(x, y, z, c - sh * .085, c + sh * .075, .026, .022), .008); return smin(d, ellipsoid(x, y, z, AN + [.030, .004, -.004], (.022, .030, .030)), .006)

BONES = ["pelvis", "spine", "chest", "head", "armL", "foreL", "handL", "thighL", "shinL", "footL", "armR", "foreR", "handR", "thighR", "shinR", "footR"]
MX = np.array([-1, 1, 1])
SEG = {"pelvis": (J["pelvis"] - UP * .06, J["spine"]), "spine": (J["spine"], J["chest"]), "chest": (J["chest"], J["neck"]), "head": (J["neck"], J["head"]), "armL": (SH, EL), "foreL": (EL, WR), "handL": (WR, PALM), "thighL": (HI, KN), "shinL": (KN, AN), "footL": (AN, TOE)}
PAR = {"pelvis": None, "spine": "pelvis", "chest": "spine", "head": "chest", "armL": "chest", "foreL": "armL", "handL": "foreL", "thighL": "pelvis", "shinL": "thighL", "footL": "shinL"}
for k in list(SEG):
    if k.endswith("L"): SEG[k[:-1] + "R"] = tuple(p * MX for p in SEG[k]); PAR[k[:-1] + "R"] = PAR[k][:-1] + "R" if PAR[k].endswith("L") else PAR[k]
def skin(v, only=None, sig=.020):
    d = np.stack([capsule(v[:, 0], v[:, 1], v[:, 2], *SEG[b], 0) for b in BONES], 1).astype(float); bias = np.array([-.075, -.085, -.095, -.05] + [-.03, -.02, -.02, -.045, -.03, -.02] * 2); d = d + bias
    if only: ok = np.array([b in only for b in BONES]); d[:, ~ok] = 9
    pr = d.argmin(1); adj = np.array([[a == b or PAR[a] == b or PAR[b] == a for b in BONES] for a in BONES]); d = np.where(adj[pr], d, 9); w = np.exp(-(d - d.min(1, keepdims=True)) / sig); i = np.argsort(-w, 1)[:, :4]; q = np.take_along_axis(w, i, 1); q[q < .02] = 0; q /= q.sum(1, keepdims=True); return i, q

nodes = []
def put(name, part, mat, paint, only=None, two=False, uv=None):
    part = refine(part, paint, .009)
    if two: c = part.paint; part = part + Part(part.v * MX, part.n * MX, part.t[:, ::-1]); part.paint = np.vstack([c, c])
    part.uv = uv(part.v) if uv else np.zeros((len(part.v), 2)); part.skin = skin(part.v, only); nodes.append(dict(name=name, part=part, material=mat)); print(f"{name:10s} {len(part.t):6d} tris {time.time()-T0:5.1f}s", flush=True)
no = -.06
def unroll(v, a, b, c, la):
    """Offset of each point from the limb a-b-c, and how far along it lies."""
    u, w = N(b - a), N(c - b); t0, t1 = (v - a) @ u, (v - b) @ w; o = np.where((t1 > 0)[:, None], b + np.maximum(t1, 0)[:, None] * w, a + np.clip(t0, 0, la)[:, None] * u); return v - o, t0, t1

# paint channels: x primary, y dark stretch panels, z accent stripe, w hard parts
def P_torso(v):
    ax = np.abs(v[:, 0]); s = (v - J["pelvis"]) @ UP
    return s - (.300 + .55 * ax), np.maximum(ax - (.108 + .10 * np.clip(s, 0, .3)), .040 - s - .25 * ax), no, s - .488
put("torso", mesh(torso, (-.01, .80, -.52), (.27, 1.33, .24), .0045 * Q, 8000, True), "leather", P_torso, ["pelvis", "spine", "chest", "head"])
put("hump", mesh(hump, (-.01, 1.0, -.30), (.10, 1.45, .25), .0035 * Q, 1800, True), "leather", lambda v: (.06, no, no, no), ["chest"])
out = N([.62, .78, 0]); ud = N(EL - SH); fd = N(WR - EL)
def P_arm(v):
    rad, tU, tF = unroll(v, SH, EL, WR, L1); oc = rad @ out
    return np.maximum(oc - .010, .055 - np.linalg.norm(v - SH - ud * .045, axis=1)), -.020 - oc, no, .031 - np.linalg.norm(v - EL - N(EL - (SH + HA) / 2) * .045, axis=1)
put("arms", mesh(arm, (.05, .82, -.14), (.44, 1.30, .36), .0040 * Q, 7000), "leather", P_arm, ["armL", "foreL", "armR", "foreR", "chest"], True)
def P_glove(v): cf = (v - WR) @ fd; return np.minimum(.004 - cf, cf + .070), np.maximum(cf - .004, -.074 - cf), no, np.minimum(v[:, 1] - (PALM[1] + .031), .05 - np.linalg.norm(v - PALM, axis=1))
put("gloves", mesh(glove, (.16, .81, .10), (.38, 1.06, .41), .0028 * Q, 6000), "leather", P_glove, ["foreL", "handL", "foreR", "handR"], True)
o2 = N([.80, .60, 0]); td = N(KN - HI); sd = N(AN - KN); x2 = N(np.cross(td, o2)); lo = N([0, -.75, -.65])
def P_leg(v): rad, tT, tS = unroll(v, HI, KN, AN, L3); oc = rad @ o2; return np.minimum(.015 - np.abs(rad @ x2 - .012), oc), np.maximum(rad @ lo - .020, -.030 - oc), no, no
put("legs", mesh(leg, (.0, .50, -.46), (.34, 1.08, .14), .0042 * Q, 7000), "leather", P_leg, ["thighL", "shinL", "thighR", "shinR", "pelvis"], True)
put("sliders", mesh(slider, PUCK - .07, PUCK + .07, .0022 * Q, 900), "leather", lambda v: (.06, no, no, no), ["shinL", "shinR"], True)
def P_boot(v): q = (v - KN) @ sd; return .010 - np.abs(q - .235), np.minimum(q - .247, .06), no, np.minimum(.445 - v[:, 1], .03)
put("boots", mesh(boot, (.10, .385, -.53), (.30, .74, -.13), .0032 * Q, 6000), "leather", P_boot, ["shinL", "footL", "shinR", "footR"], True)

# ---- helmet: own node on the head bone
HC = np.array([0, 1.334, .226]); TI = np.radians(4)
def loc(x, y, z): c, s = np.cos(TI), np.sin(TI); dy, dz = y - F(HC[1]), z - F(HC[2]); return x, dy * c - dz * s, dy * s + dz * c
def shell(x, y, z):
    x, y, z = loc(x, y, z); ax = np.abs(x); d = ellipsoid(x, y, z, (0, .012, -.012), (.124, .134, .158)); d = smin(d, ellipsoid(x, y, z, (0, -.062, .062), (.094, .062, .104)), .040); d = smin(d, ellipsoid(x, y, z, (0, -.050, -.055), (.106, .078, .100)), .04)
    sp = np.maximum(bar(ax, y, z, (0, .080, -.120), (0, .052, -.232), .060, .0085, .006, .72), -9); d = smin(d, sp, .030); d = smin(d, capsule(ax, y, z, (.040, .140, .030), (.044, .112, -.110), .0085, .006), .012)
    d = smax(d, -.112 - y, .012); return smax(d, -np.maximum(np.abs(y + .070) - .010, np.maximum(ax - .032, .152 - z)), .004)
VS = Sil([(.182, .052), (.120, .068), (.030, .064), (-.028, .040), (-.030, .004), (.020, -.024), (.120, -.032), (.185, -.020)])
def visor(x, y, z): lx, ly, lz = loc(x, y, z); return smax(shell(x, y, z) - .0022, np.maximum(VS(lz, ly), .02 - lz * 1.0 - .045), .002)
def helmet(x, y, z):
    """The shell, the step the visor sits in, and a hollow behind it with room for a face."""
    lx, ly, lz = loc(x, y, z); s = shell(x, y, z); v = VS(lz, ly); d = smax(s, -np.maximum(v - .0012, -(s + .006)), .0015)
    room = np.maximum(np.maximum(s + .020, -.052 - lz), np.maximum(-.085 - ly, ly - .105)); eye = np.maximum(v + .007, -(s + .030)); return smax(d, -np.minimum(room, eye), .003)
def P_lid(v):
    lx, ly, lz = loc(*v.T); ax = np.abs(lx); sw = ly - (.030 + .35 * (lz + .02)) - .02 * np.sin(lz * 22); inside = -shell(*v.T) - .0042
    return np.minimum(np.minimum(.021 - np.abs(sw), ax - .030), -inside), np.maximum(-.062 - ly, inside), np.minimum(np.minimum(.0105 - ax, ly - .05), -inside), no
# ---- the face behind the visor: the same head the spectators have, so any painted face fits it
from people import head as HEAD
UPY = 1.5998
def face(x, y, z): lx, ly, lz = loc(x, y, z); return smax(HEAD(lx, ly + UPY, lz), np.maximum(-.030 - lz, np.maximum(-.080 - ly, ly - .098)), .003)
def face_uv(v): lx, ly, lz = loc(*v.T); a = np.arctan2(lx, lz + .02); return np.stack([.5 + np.clip(a / (np.pi / 2), -1.04, 1.04) * .46, np.clip((ly + UPY - 1.49) / .25, .02, .98)], 1)
put("helmet", mesh(helmet, (-.01, 1.19, -.04), (.14, 1.51, .43), .0030 * Q, 8000, True), "lid", P_lid, ["head"])
put("visor", mesh(visor, (-.01, 1.26, .15), (.135, 1.43, .43), .0026 * Q, 1500, True), "visor", lambda v: (no,) * 4, ["head"])
if LOD > .08 or LOD >= 1: put("face", mesh(face, (-.01, 1.24, .19), (.10, 1.45, .37), .0024 * Q, 5000, True), "face", lambda v: (no,) * 4, ["head"], uv=face_uv)
CLEAR = LOD > .08   # near enough to look through the visor: it stays a piece of its own

if __name__ == "__main__":
    bake_ao([n["part"] for n in nodes], rays=80 if Q == 1 else 24, dist=.35)
    M = {}
    for n in nodes:
        p, m = n["part"], n["material"]
        if m in M: a = M[m]; r = a + p; r.uv = np.vstack([a.uv, p.uv]); r.ao = np.r_[a.ao, p.ao]; r.paint = np.vstack([a.paint, p.paint]); r.skin = tuple(np.vstack([a.skin[i], p.skin[i]]) for i in (0, 1)); M[m] = r
        else: M[m] = p
    if LOD < 1:   # one material for the whole figure: red tells it leather, helmet or visor
        A = None; glass = M.pop("visor") if CLEAR else None
        for m, p in M.items():
            p.rgba = np.tile([dict(leather=0, face=.25, lid=.5, visor=1)[m], 0, 0, 1], (len(p.v), 1))
            if A is None: A = p
            else: r = A + p; r.uv = np.vstack([A.uv, p.uv]); r.ao = np.r_[A.ao, p.ao]; r.paint = np.vstack([A.paint, p.paint]); r.rgba = np.vstack([A.rgba, p.rgba]); r.skin = tuple(np.vstack([A.skin[i], p.skin[i]]) for i in (0, 1)); A = r
        M = {"kit": A, **({"visor": glass} if CLEAR else {})}
    rig = dict(bones=BONES, parent=[PAR[b] and BONES.index(PAR[b]) for b in BONES], head={b: SEG[b][0].round(5).tolist() if b != "pelvis" else J["pelvis"].tolist() for b in BONES}, SH=SH.tolist(), EL=EL.tolist(), WR=WR.tolist(), HA=HA.tolist(), HI=HI.tolist(), KN=KN.tolist(), AN=AN.tolist(), pelvis=J["pelvis"].tolist(), neck=J["neck"].tolist(), hinge=(HC + [0, .020, -.012]).tolist())
    out = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith("-") else "public/models/rider.glb"
    write_glb(out, [dict(name="rider_" + m, part=p, material=m) for m, p in M.items()], rig); import os; print("tris", sum(len(p.t) for p in M.values()), "MB", round(os.path.getsize(out) / 1e6, 2), round(time.time() - T0, 1), "s")
