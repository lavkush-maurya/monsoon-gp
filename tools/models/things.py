"""Things that stand by the road: an auto-rickshaw, a painted truck, a fishing boat, a cow and a parked scooter. Colours sit on the corners.
Run: PYTHONPATH=tools/models python3 tools/models/things.py public/models/things.glb"""
import sys
import numpy as np
import sdf
from sdf import *
from people import slim

lin = lambda h: np.array([((int(h[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 if int(h[i:i + 2], 16) > 10 else int(h[i:i + 2], 16) / 255 / 12.92 for i in (1, 3, 5)])
class Thing:
    def __init__(self, name): self.name, self.parts = name, []
    def add(self, f, lo, hi, h, faces, col, rough=.5, metal=0., both=False, tint=0., paint=None):
        """tint 1 means: this part takes the colour picked in the game. col is what shows otherwise."""
        p = f if isinstance(f, Part) else slim(f, lo, hi, h, faces); n = len(p.v); c = np.tile(lin(col), (n, 1)) if paint is None else paint(p.v); q = [p] + ([Part(p.v * [-1, 1, 1], p.n * [-1, 1, 1], p.t[:, ::-1])] if both else [])
        for k, s in zip(q, (1, -1)): k.rgba = np.hstack([np.clip(c if paint is None or s > 0 else paint(k.v), 0, 1) ** .5, np.ones((n, 1))]); k.paint = np.tile([rough * .06, metal * .06, tint * .06, 0], (n, 1)); self.parts.append(k)
        return self
    def wheel(self, x, y, z, R, W, hub="#b9bcc0", spokes=0):
        t = lathe([(R * .62, -W * .42), (R * .70, -W * .5), (R * .93, -W * .5), (R, -W * .28), (R, W * .28), (R * .93, W * .5), (R * .70, W * .5), (R * .62, W * .42)], 20); self.add(t.move((x, y, z)), 0, 0, 0, 0, "#121214", .85)
        d = lathe([(.0, -W * .34), (R * .2, -W * .40), (R * .26, -W * .28), (R * .62, -W * .30), (R * .64, W * .30), (R * .26, W * .28), (R * .2, W * .40), (.0, W * .34)], 16); return self.add(d.move((x, y, z)), 0, 0, 0, 0, hub, .4, .6)
    def done(self):
        bake_ao(self.parts, rays=40, dist=.8); a = self.parts[0]; ao = [a.ao]; c = [a.rgba]; k = [a.paint]
        for p in self.parts[1:]: a = a + p; ao.append(p.ao); c.append(p.rgba); k.append(p.paint)
        a.uv = None; a.ao = None; a.rgba = np.vstack(c); a.rgba[:, 3] = np.concatenate(ao); a.paint = np.vstack(k); print(f"{self.name:10s} {len(a.t)} tris"); return dict(name=self.name, part=a, material=self.name)

def rickshaw():
    T = Thing("rickshaw"); side = Sil([(1.28, .52), (1.34, .78), (1.20, 1.02), (.98, 1.08), (.98, 1.08), (.62, 1.04), (.62, 1.04), (.60, .46), (.60, .46), (-.02, .44), (-.02, .44), (-.10, .98), (-.10, .98), (-1.18, 1.02), (-1.30, .92), (-1.32, .52), (-1.22, .40), (1.10, .38)])
    top = Prof([-1.36, -1.2, -.6, -.1, .4, .8, 1.1, 1.36], [.58, .64, .66, .66, .60, .50, .38, .20]); front = Prof([.3, .45, .7, 1.0, 1.15], [.52, .62, .66, .64, .58])
    T.add(lambda x, y, z: hull(x, y, z, side, top, front, .05, .05), (-.72, .32, -1.42), (.72, 1.16, 1.42), .016, 1500, "#1d8a3a", .35, tint=1)
    hood = Sil([(1.02, 1.62), (.92, 1.80), (.50, 1.90), (-.50, 1.92), (-1.05, 1.86), (-1.26, 1.60), (-1.30, 1.00), (-1.22, 1.00), (-1.18, 1.56), (-1.00, 1.74), (-.50, 1.80), (.50, 1.78), (.86, 1.70), (.94, 1.60)]); T.add(lambda x, y, z: smax(hood(z, y), np.abs(x) - .66 + .22 * np.clip((y - 1.62) / .3, 0, 1) ** 2, .05), (-.74, .94, -1.38), (.74, 1.98, 1.10), .018, 700, "#e8b21a", .75)
    for s in (1, -1): T.add(lambda x, y, z, s=s: np.minimum(capsule(x, y, z, (s * .50, 1.02, 1.06), (s * .55, 1.72, .90), .022), capsule(x, y, z, (s * .62, .98, -.08), (s * .60, 1.78, -.06), .022)), (s * .56 - .14, .95, -.14), (s * .56 + .14, 1.82, 1.14), .016, 140, "#17181a", .5, .3)
    T.add(lambda x, y, z: smin(box(x, y, z, (0, .66, -.62), (.56, .10, .26), .06), box(x, y, z, (0, .96, -.98), (.56, .30, .07), .05), .05), (-.62, .50, -1.10), (.62, 1.32, -.30), .02, 260, "#7a1d18", .7); T.add(lambda x, y, z: box(x, y, z, (0, .72, .30), (.30, .07, .20), .05), (-.36, .60, .06), (.36, .84, .54), .02, 120, "#17181a", .7)
    scr = np.array([[-.46, 1.06, 1.08], [.46, 1.06, 1.08], [.50, 1.64, .94], [-.50, 1.64, .94]]); T.add(Part(scr, np.tile([0, .23, .97], (4, 1)), np.array([[0, 1, 2], [0, 2, 3]])), 0, 0, 0, 0, "#27343c", .08, .2)
    T.add(lambda x, y, z: np.minimum(capsule(x, y, z, (-.30, 1.10, .78), (.30, 1.10, .78), .018), capsule(x, y, z, (0, 1.10, .78), (0, .60, 1.04), .024)), (-.36, .56, .70), (.36, 1.16, 1.10), .014, 140, "#17181a", .4, .4)
    T.add(lambda x, y, z: ellipsoid(x, y, z, (0, .92, 1.235), (.105, .10, .06)), (-.13, .80, 1.15), (.13, 1.04, 1.32), .010, 160, "#fff2cc", .15, .1); T.add(lambda x, y, z: ellipsoid(np.abs(x), y, z, (.50, .80, -1.31), (.05, .07, .03)), (-.57, .70, -1.36), (.57, .90, -1.26), .010, 120, "#c0180c", .2)
    T.add(lambda x, y, z: smax(np.abs(length(y - .28, z - 1.02) - .30) - .012, np.maximum(np.abs(x) - .11, .36 - y), .01), (-.14, .34, .66), (.14, .62, 1.38), .012, 200, "#1d8a3a", .4, tint=1)
    T.wheel(0, .245, 1.02, .245, .12, "#d8b11c"); T.wheel(.58, .245, -.78, .245, .13, "#d8b11c"); return T.wheel(-.58, .245, -.78, .245, .13, "#d8b11c").done()

def truck():
    T = Thing("truck"); cab = Sil([(3.40, .62), (3.46, 1.55), (3.30, 1.72), (3.06, 2.62), (2.86, 2.80), (1.70, 2.84), (1.62, 2.70), (1.62, .60)]); T.add(lambda x, y, z: smax(cab(z, y), np.abs(x) - 1.18 + .10 * np.clip((y - 1.7) / 1.0, 0, 1), .06), (-1.26, .5, 1.5), (1.26, 2.95, 3.56), .030, 700, "#e0661a", .4, tint=1)
    band = [lin("#c8321a"), lin("#f2b705"), lin("#1f6f93"), lin("#e8e2d2"), lin("#2f7a4a")]
    def deck(v): k = (np.floor((v[:, 2] + 10) / .62) + np.floor(v[:, 1] / .42)).astype(int) % 5; c = np.array(band)[k]; c[(np.abs(v[:, 1] - 1.34) < .05) | (np.abs(v[:, 1] - 2.42) < .05)] = lin("#f2e2a0"); return c
    G = []; nz, ny = 30, 9
    for sx in (1, -1):
        Z, Y = np.linspace(1.45, -3.35, nz), np.linspace(1.10, 2.62, ny); V = np.array([[sx * 1.24, y, z] for y in Y for z in Z]); k = np.arange(nz * ny).reshape(ny, nz); a, b, c, d = k[:-1, :-1].ravel(), k[:-1, 1:].ravel(), k[1:, :-1].ravel(), k[1:, 1:].ravel(); t = np.vstack([np.stack([a, b, c], 1), np.stack([b, d, c], 1)]); T.add(Part(V, np.tile([sx, 0, 0], (len(V), 1)), t if sx > 0 else t[:, ::-1]), 0, 0, 0, 0, "#fff", .45, paint=deck)
    T.add(lambda x, y, z: np.minimum(box(x, y, z, (0, 1.05, -.95), (1.24, .07, 2.42), .02), np.minimum(box(x, y, z, (0, 1.86, -3.36), (1.24, .78, .05), .02), box(x, y, z, (0, 1.86, 1.48), (1.24, .84, .05), .02))), (-1.3, .9, -3.5), (1.3, 2.8, 1.6), .035, 260, "#b0321a", .5, paint=lambda v: np.where((np.floor(v[:, 0] / .5) % 2 == 0)[:, None], lin("#b0321a"), lin("#e8b21a")))
    T.add(lambda x, y, z: smin(ellipsoid(x, y, z, (0, 2.45, -1.0), (1.16, .72, 2.30)), box(x, y, z, (0, 2.3, -1.0), (1.14, .30, 2.30), .2), .2) + .02 * np.sin(z * 9) * np.cos(x * 6), (-1.25, 1.95, -3.4), (1.25, 3.25, 1.4), .045, 420, "#8a7a55", .9)
    scr = np.array([[-1.02, 1.80, 3.31], [1.02, 1.80, 3.31], [.98, 2.52, 3.115], [-.98, 2.52, 3.115]]); T.add(Part(scr, np.tile([0, .26, .965], (4, 1)), np.array([[0, 1, 2], [0, 2, 3]])), 0, 0, 0, 0, "#1c272e", .08, .2)
    T.add(lambda x, y, z: np.minimum(box(x, y, z, (0, 1.18, 3.44), (.78, .28, .05), .02) , box(x, y, z, (0, .72, 3.50), (1.22, .13, .08), .03)), (-1.3, .55, 3.3), (1.3, 1.5, 3.62), .022, 200, "#d8d2c2", .35, .3); T.add(lambda x, y, z: ellipsoid(np.abs(x), y, z, (.98, 1.12, 3.44), (.12, .12, .07)), (-1.12, .98, 3.36), (1.12, 1.26, 3.53), .014, 160, "#fff2cc", .15)
    T.add(lambda x, y, z: box(np.abs(x), y, z, (.42, .82, -.2), (.06, .12, 3.2), .02), (-.52, .66, -3.45), (.52, .96, 3.05), .03, 90, "#1a1b1e", .7)
    for z in (2.45, -1.35, -2.45): T.wheel(1.05, .50, z, .50, .30, "#c8321a"); T.wheel(-1.05, .50, z, .50, .30, "#c8321a")
    return T.done()

def boat():
    T = Thing("boat"); keel = Sil([(3.55, 1.38), (2.6, .62), (1.2, .18), (-.8, .08), (-2.6, .30), (-3.30, .96), (-3.18, 1.10), (-1.4, .78), (1.2, .84), (2.6, 1.06), (3.45, 1.52)]); w = Prof([-3.4, -2.8, -1.5, 0, 1.4, 2.6, 3.3, 3.62], [.10, .52, .82, .90, .80, .50, .17, .03]); f = Prof([0, .15, .5, .9, 1.6], [.16, .42, .80, .95, 1.0])
    def hullf(x, y, z): d = hull(x, y, z, keel, w, f, .12, .05); return smax(d, -np.maximum(np.maximum(np.abs(x) - np.minimum(w(z), .95) + .10, .34 + .06 * z ** 2 * .3 - y), np.abs(z) - 2.75), .03)
    def pt(v): y = v[:, 1] - .055 * np.abs(v[:, 2]) ** 1.55; c = np.tile(lin("#1f7f93"), (len(v), 1)); c[y > .52] = lin("#f3efe6"); c[y > .64] = lin("#d2541a"); inn = (np.abs(v[:, 0]) < w(v[:, 2]) - .07) & (v[:, 1] < .9); c[inn] = lin("#8a6a42"); return c
    T.add(hullf, (-1.02, .0, -3.45), (1.02, 1.62, 3.72), .030, 1500, "#1f7f93", .55, paint=pt)
    for z in (-1.7, -.2, 1.3): T.add(lambda x, y, z_, z=z: box(x, y, z_, (0, .66, z), (.76, .03, .14), .01), (-.85, .58, z - .2), (.85, .74, z + .2), .02, 40, "#a5824f", .8)
    T.add(lambda x, y, z: np.minimum(capsule(x, y, z, (.42, .78, -2.4), (.30, .86, 2.6), .028), capsule(x, y, z, (.5, .74, -2.2), (.46, .84, 2.2), .022)), (.2, .68, -2.5), (.6, .95, 2.7), .02, 80, "#b89a62", .8); return T.add(lambda x, y, z: ellipsoid(x, y, z, (-.1, .74, -1.0), (.5, .20, .62)) + .03 * np.sin(x * 26) * np.sin(z * 24), (-.7, .5, -1.7), (.5, 1.0, -.3), .025, 260, "#2f6f5a", .95).done()

def cow():
    T = Thing("cow")
    def f(x, y, z):
        ax = np.abs(x); d = ellipsoid(x, y, z, (0, 1.02, -.05), (.29, .33, .68)); d = smin(d, ellipsoid(x, y, z, (0, 1.06, .46), (.24, .32, .30)), .10); d = smin(d, ellipsoid(x, y, z, (0, 1.36, .40), (.09, .13, .17)), .08); d = smin(d, ellipsoid(x, y, z, (0, 1.05, -.58), (.25, .28, .24)), .10)
        d = smin(d, capsule(x, y, z, (0, 1.12, .60), (0, 1.30, .98), .16, .11), .10); d = smin(d, capsule(x, y, z, (0, 1.36, 1.02), (0, 1.16, 1.30), .110, .068), .05); d = smin(d, smax(ellipsoid(x, y, z, (0, .92, .66), (.035, .26, .16)), -.05 - z, .02), .06)
        for z0, zk, zf in ((.44, .47, .44), (-.55, -.64, -.56)): d = smin(d, capsule(ax, y, z, (.15, .86, z0), (.15, .46, zk), .095, .050), .05); d = smin(d, capsule(ax, y, z, (.15, .46, zk), (.15, .06, zf), .046, .042), .02); d = smin(d, ellipsoid(ax, y, z, (.15, .045, zf + .02), (.055, .045, .07)), .02)
        d = smin(d, ellipsoid(ax, y, z, (.17, 1.34, .97), (.10, .035, .055)), .02); return smin(d, tube(x, y, z, [(0, 1.18, -.80), (.02, 1.10, -.88), (.03, .72, -.90)], [.030, .022, .016]), .02)
    n = lambda v: np.sin(v[:, 0] * 5 + 2 * np.sin(v[:, 2] * 3)) * np.sin(v[:, 2] * 4.2 + 1.5 * np.sin(v[:, 1] * 5))
    def pt(v): c = np.tile(lin("#d9d2c4"), (len(v), 1)); c[n(v) > .62] = lin("#8a5a36"); c[v[:, 1] < .10] = lin("#2a221c"); c[(v[:, 2] > 1.25) & (v[:, 1] < 1.24)] = lin("#5a4038"); return c
    T.add(f, (-.36, 0, -.98), (.36, 1.55, 1.42), .018, 1900, "#d9d2c4", .85, paint=pt); T.add(lambda x, y, z: tube(np.abs(x), y, z, [(.07, 1.43, .98), (.17, 1.52, .98), (.20, 1.68, 1.02)], [.026, .020, .007]), (-.25, 1.38, .90), (.25, 1.72, 1.08), .010, 160, "#c8452a", .5); T.add(lambda x, y, z: ellipsoid(np.abs(x), y, z, (.098, 1.345, 1.08), (.016, .018, .020)), (-.13, 1.31, 1.04), (.13, 1.38, 1.12), .006, 60, "#0a0807", .15)
    return T.add(lambda x, y, z: length(length(x, y - 1.10 - .5 * (z - .72)) - .215, z - .72) - .020, (-.26, .84, .64), (.26, 1.36, .80), .012, 200, "#e8901a", .8).done()

def scooter():
    T = Thing("scooter"); T.add(lambda x, y, z: smin(smin(ellipsoid(x, y, z, (0, .60, -.42), (.20, .20, .40)), box(x, y, z, (0, .33, .10), (.16, .035, .30), .03), .08), bar(x, y, z, (0, .36, .38), (0, .92, .52), .19, .030, .025, .8), .05), (-.26, .24, -.88), (.26, 1.0, .62), .014, 900, "#1f6f93", .3, tint=1)
    T.add(lambda x, y, z: ellipsoid(x, y, z, (0, .79, -.40), (.15, .055, .36)), (-.18, .70, -.80), (.18, .88, .0), .014, 160, "#17181a", .7); T.add(lambda x, y, z: np.minimum(capsule(x, y, z, (0, .90, .50), (0, .28, .72), .028), capsule(np.abs(x), y, z, (.0, 1.02, .47), (.30, 1.04, .40), .016)), (-.34, .22, .34), (.34, 1.10, .80), .012, 160, "#26282c", .4, .5)
    T.add(lambda x, y, z: smin(ellipsoid(x, y, z, (0, 1.00, .50), (.13, .09, .10)), smax(np.abs(length(y - .24, z - .74) - .27) - .012, np.maximum(np.abs(x) - .06, .30 - y), .01), .02), (-.16, .24, .36), (.16, 1.12, 1.06), .012, 320, "#1f6f93", .3, tint=1); T.add(lambda x, y, z: ellipsoid(x, y, z, (0, .99, .595), (.062, .055, .03)), (-.08, .92, .55), (.08, 1.06, .64), .008, 90, "#fff2cc", .15); T.add(lambda x, y, z: ellipsoid(x, y, z, (0, .64, -.815), (.07, .035, .025)), (-.09, .59, -.85), (.09, .69, -.77), .008, 60, "#c0180c", .2)
    T.wheel(0, .24, .74, .24, .10); return T.wheel(0, .24, -.60, .24, .11).done()

if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "public/models/things.glb"; write_glb(out, [rickshaw(), truck(), boat(), cow(), scooter()]); import os; print("KB", os.path.getsize(out) // 1024)
