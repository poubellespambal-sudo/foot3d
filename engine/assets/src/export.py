"""Assemble every player part, head variants and textures into raw arrays (packed by pack.mjs)."""

import paths
import json, pickle, re, sys, bpy, bmesh
import numpy as np
from scipy.spatial import cKDTree
import mh, rig, garments as G

D = pickle.load(open(paths.WORK / "geo.pkl", "rb"))
b, v0, R, J, S, y0 = D["b"], D["b"]["v"], D["R"], D["J"], D["S"], D["y0"]
P = lambda x: (x - [0, y0, 0]) * S
sm = lambda a, c, x: (lambda u: u * u * (3 - 2 * u))(np.clip((x - a) / (c - a), 0, 1))
OUT, META = {}, {"parts": {}, "heads": {}, "bones": []}


def put(name, a):
    OUT[name] = np.ascontiguousarray(a)


def top4(w):
    i = np.argsort(-w, 1)[:, :4]
    x = np.take_along_axis(w, i, 1)
    x = x / np.maximum(x.sum(1, keepdims=True), 1e-9)
    q = np.round(x * 255).astype(int)
    q[:, 0] += 255 - q.sum(1)
    return i.astype(np.uint8), q.astype(np.uint8)


def tri(f):
    return np.array(
        [t for q in f for t in ([q[:3]] if len(q) == 3 else [[q[0], q[1], q[2]], [q[0], q[2], q[3]]])], int
    )


def weld_uv(f, fu):
    """Split vertices along UV seams: returns source vertex ids, uv ids and new faces."""
    key, nf = {}, []
    for q, u in zip(f, fu):
        nf.append([key.setdefault((int(a), int(c)), len(key)) for a, c in zip(q, u)])
    k = np.array(list(key))
    return k[:, 0], k[:, 1], nf


def part(name, pos, nor, uv, w, f, extra=None):
    i, x = top4(w)
    put(name + ".pos", pos.astype(np.float32))
    put(name + ".nor", np.round(nor * 127).astype(np.int8))
    put(name + ".uv", uv.astype(np.float32))
    put(name + ".si", i)
    put(name + ".sw", x)
    put(name + ".idx", tri(f).astype(np.uint32).ravel())
    if extra is not None:
        put(name + ".ex", extra)
    META["parts"][name] = dict(verts=len(pos), tris=len(tri(f)))
    print(name, META["parts"][name])


for n in rig.BONES:
    META["bones"].append(
        [n, rig.RIG[n]["parent"] if rig.RIG[n]["parent"] in rig.BONES else None, J[n][0].round(5).tolist()]
    )
# ---------------------------------------------------------------- skin
pv = P(D["vc"])
cen = lambda q: pv[q].mean(0)


def arm(q, s):
    a, c = J[f"upperarm_{s}"][0], J[f"lowerarm_{s}"][0]
    e = c - a
    return (cen(q) - a) @ e / (e @ e)


names, F, FU = b["names"], [], []
HEADTOP = J["neck_01"][0][1]
keep_id = []
for q, u, g in zip(b["f"], b["fuv"], b["fg"]):
    if names[g] != "body":
        continue
    c = cen(q)
    s = "l" if c[0] > 0 else "r"
    ax = abs(c[0])
    neck = c[1] > 1.505 and ax < 0.115
    legs = (
        0.40 < c[1] < 0.71
        and ax < 0.34
        and R[q][:, [rig.BONES.index(k + "_" + s) for k in ("thigh", "calf")]].sum(1).mean() > 0.8
    )
    arms = (
        arm(q, s) > 0.42
        and R[q][:, [rig.BONES.index(k + "_" + s) for k in ("upperarm", "lowerarm", "hand")]].sum(1).mean() > 0.75
    )
    if neck or legs or arms:
        F.append(q)
        FU.append(u)
    keep_id.append(neck)
vi, ui, f = weld_uv(F, FU)
nall = G.normals(pv, D["bf"])
hand = np.maximum(R[vi][:, rig.BONES.index("hand_l")], R[vi][:, rig.BONES.index("hand_r")])
# landmarks for beard and scalp masks
tm, _ = mh.target("mouth/mouth-trans-up")
tn, _ = mh.target("nose/nose-trans-up")
hb = P(v0)


def head_masks(p, q):
    """beard zone, moustache + chin zone, scalp: 0..1 per vertex, from landmarks of the head p (metres)."""
    lip = LIPS
    my, mz = p[lip][:, 1].mean(), p[lip][:, 2].max()
    cy = p[CHIN][:, 1].min()
    nb = p[NOSE][:, 1].min()
    x, y, z = np.abs(q[:, 0]), q[:, 1], q[:, 2]
    lipd = np.hypot(x / 0.027, (y - my) / 0.0105)
    off = sm(1.0, 1.45, lipd)
    line = np.interp(
        x,
        [0, 0.022, 0.034, 0.05, 0.066, 0.08],
        [nb - 0.001, nb - 0.004, my + 0.004, my + 0.018, my + 0.05, my + 0.075],
    )
    beard = (1 - sm(-0.006, 0.004, y - line)) * sm(cy - 0.034, cy - 0.006, y) * off
    beard *= sm(mz - 0.125, mz - 0.10, z)
    goat = (
        (1 - sm(0.026, 0.036, x))
        * (1 - sm(-0.004, 0.003, y - (nb - 0.002)))
        * sm(cy - 0.02, cy - 0.004, y)
        * off
        * sm(mz - 0.06, mz - 0.035, z)
    )
    return beard, goat


def tex_lips():
    ids = np.unique(np.concatenate([q for q, g in zip(b["f"], b["fg"]) if names[g] == "body"]))
    p = hb[ids]
    c = hb[tm]
    return ids


lipi, _ = mh.target("mouth/mouth-upperlip-volume-incr")
lip2, _ = mh.target("mouth/mouth-lowerlip-volume-incr")
LIPS = np.unique(np.r_[lipi, lip2])
LIPS = LIPS[LIPS < 13380]
LIPS = LIPS[hb[LIPS][:, 2] > hb[LIPS][:, 2].max() - 0.02]
CHIN, _ = mh.target("chin/chin-height-incr")
CHIN = CHIN[CHIN < 13380]
CHIN = CHIN[(np.abs(hb[CHIN][:, 0]) < 0.015) & (hb[CHIN][:, 2] > hb[LIPS][:, 2].max() - 0.03)]
NOSE, _ = mh.target("nose/nose-point-up")
NOSE = NOSE[NOSE < 13380]
print(
    "lips y",
    hb[LIPS][:, 1].mean().round(3),
    "chin",
    hb[CHIN][:, 1].min().round(3),
    "nose base",
    hb[NOSE][:, 1].min().round(3),
    "top",
    hb[:13380, 1].max().round(3),
)
beard, goat = head_masks(hb, hb[vi])
p = hb[vi]
hl = p[:, 1] > np.interp(
    p[:, 2] - J["head"][0][2], [-0.12, -0.02, 0.02, 0.05, 0.09, 0.13], [1.585, 1.60, 1.70, 1.735, 1.775, 1.785]
)
ishead = (pv[vi][:, 1] > 1.5) & (np.abs(pv[vi][:, 0]) < 0.13)


def ear_vertices(side):
    """The target also nudges the skin around the ear: keep only what it really moves."""
    ids, move = mh.target(f"ears/{side}-ear-scale-incr")
    size = np.linalg.norm(move, axis=1)
    return ids[size > 0.3 * size.max()]


ear = np.isin(vi, np.r_[ear_vertices("l"), ear_vertices("r")])
scalp = (hl & ishead & ~ear).astype(float)
# Soften the hairline over the neighbouring vertices.
around = G.adjacency(len(vi), f)
for _ in range(2):
    scalp = 0.5 * scalp + 0.5 * (around @ scalp)
scalp *= ~ear
ex = np.round(np.c_[beard * ishead, goat * ishead, scalp, hand] * 255).astype(np.uint8)
part("skin", pv[vi], nall[vi], b["vt"][ui], R[vi], f, ex)
# gloves: the same hands, a little thicker
gf = [q for q, u in zip(F, FU) if R[q][:, [rig.BONES.index("hand_l"), rig.BONES.index("hand_r")]].max(1).min() > 0.35]
gv, gq, gi = G.compact(pv, gf)
part("gloves", gv + nall[gi] * 0.0055, nall[gi], np.c_[gv[:, 0] * 5, gv[:, 1] * 5], R[gi], gq)


# ---------------------------------------------------------------- kit
def near(src, dst, w, k=4):
    d, i = cKDTree(src).query(dst, k=k)
    a = 1 / np.maximum(d, 1e-5) ** 2
    a /= a.sum(1, keepdims=True)
    return (w[i] * a[..., None]).sum(1)


def unwrap(v, f, front):
    """Front and back panels, like a real sewing pattern. Returns split vertices with metric UVs."""
    res = []
    for side in (True, False):
        fs = [q for q, z in zip(f, front) if z == side]
        sv, sf, ids = G.compact(v, fs)
        m = bpy.data.meshes.new("u")
        m.from_pydata(sv.tolist(), [], sf)
        o = bpy.data.objects.new("u", m)
        bpy.context.scene.collection.objects.link(o)
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        m.uv_layers.new()
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=0)
        bpy.ops.object.mode_set(mode="OBJECT")
        uv = np.zeros((len(sv), 2))
        L = np.zeros(len(m.loops) * 2)
        m.uv_layers[0].data.foreach_get("uv", L)
        L = L.reshape(-1, 2)
        li = np.zeros(len(m.loops), int)
        m.loops.foreach_get("vertex_index", li)
        uv[li] = L
        o.select_set(False)
        # similarity (with reflection allowed) onto the x, y plane
        tgt = sv[:, :2]
        w = np.exp(-((sv[:, 0] / 0.12) ** 2))
        mu, mt = np.average(uv, 0, w), np.average(tgt, 0, w)
        H = ((uv - mu) * w[:, None]).T @ (tgt - mt)
        U, s_, Vt = np.linalg.svd(H)
        Q = U @ Vt
        k = s_.sum() / (w[:, None] * (uv - mu) ** 2).sum()
        uv = (uv - mu) @ Q * k + mt
        res.append((ids, uv, sf))
        print(
            "panel",
            side,
            len(ids),
            uv.min(0).round(3),
            uv.max(0).round(3),
            "err",
            np.abs(uv - tgt)[w > 0.5].max().round(3),
        )
    return res


import rend

rend.reset()
v2, f2, sim, keep, low, _ = pickle.load(open(paths.WORK / "shirt.pkl", "rb"))
w = near(low, v2, D["tw"][keep])
A = G.adjacency(len(v2), f2)
for _ in range(4):
    w = 0.5 * w + 0.5 * (A @ w)
# The hem has to follow the shorts below it: same weights there, and a little more room.
sh = pickle.load(open(paths.WORK / "shorts.pkl", "rb"))
shw = near(sh[4], sh[0], R[sh[3]])
As = G.adjacency(len(sh[0]), sh[1])
for _ in range(25):
    shw = 0.5 * shw + 0.5 * (As @ shw)
hk = 1 - sm(1.0, 1.12, sim[:, 1])
w = w * (1 - hk[:, None]) + near(sh[2], sim, shw) * hk[:, None]
for _ in range(6):
    w = 0.5 * w + 0.5 * (A @ w)
sim = sim + G.normals(sim, f2) * (0.007 * (1 - sm(1.0, 1.1, sim[:, 1])))[:, None]
c = np.array([v2[q].mean(0) for q in f2])
axz = np.where(
    np.abs(c[:, 0]) > 0.2,
    np.interp(np.abs(c[:, 0]), [0.2, 0.4], [J["upperarm_l"][0][2], J["lowerarm_l"][0][2]]),
    np.interp(c[:, 1], [0.95, 1.2, 1.45, 1.55], [0.035, 0.03, 0.02, 0.02]),
)
front = c[:, 2] > axz
panels = unwrap(v2, f2, front)
W_, H_ = 2048, 1280
PX = 1000.0
KIT = {}
kp, kn, ku, kw, kf, kx = [], [], [], [], [], []
off = 0


def add(pos, nor, uvpx, w, f, kind):
    global off
    kp.append(pos)
    kn.append(nor)
    ku.append(np.c_[uvpx[:, 0] / W_, 1 - uvpx[:, 1] / H_])
    kw.append(w)
    kf.extend([[i + off for i in q] for q in f])
    kx.append(kind)
    off += len(pos)


n = G.normals(sim, f2)
rg = G.rings(len(sim), f2)
neck_ = [r for r in rg if sim[r, 1].mean() > 1.5]
cuff_ = [r for r in rg if abs(sim[r, 0].mean()) > 0.2]
hem_ = [r for r in rg if sim[r, 1].mean() < 1.2]
edge = lambda v, rs: np.clip(cKDTree(np.concatenate([v[r] for r in rs])).query(v)[0] / 0.05, 0, 1)
EDGE = np.c_[edge(sim, neck_), edge(sim, cuff_), edge(sim, hem_)]
for (ids, uv, sf), cx, nm in zip(panels, (512, 1536), ("front", "back")):
    if nm == "back":
        uv = uv * [-1, 1]  # seen from behind, the player's left is on the left
    k = min(PX, 1016 / np.ptp(uv[:, 0]))
    top = uv[:, 1].max()
    KIT[nm] = dict(cx=cx, top=float(top), px=float(k), y0=4)
    add(
        sim[ids],
        n[ids],
        np.c_[cx + uv[:, 0] * k, 4 + (top - uv[:, 1]) * k],
        w[ids],
        sf,
        np.c_[np.zeros(len(ids)), EDGE[ids] * 255],
    )
    KIT[nm]["bottom"] = float(4 + (top - uv[:, 1].min()) * k)
    print(nm, KIT[nm])
v2, f2, sim, ids0, low, _ = pickle.load(open(paths.WORK / "shorts.pkl", "rb"))
w = near(low, v2, R[ids0])
A = G.adjacency(len(v2), f2)
for _ in range(25):
    w = 0.5 * w + 0.5 * (A @ w)
c = np.array([v2[q].mean(0) for q in f2])
front = c[:, 2] > np.interp(c[:, 1], [0.65, 0.9, 1.07], [0.02, 0.02, 0.035])
n = G.normals(sim, f2)
sim = sim - n * (0.017 * sm(0.955, 1.01, sim[:, 1]))[:, None]
panels = [
    (i_, sv_[:, :2], sf_)
    for sv_, sf_, i_ in (G.compact(v2, [q for q, z in zip(f2, front) if z == sd]) for sd in (True, False))
]
base = 760
for (ids, uv, sf), cx, nm in zip(panels, (330, 990), ("shortsFront", "shortsBack")):
    if nm == "shortsBack":
        uv = uv * [-1, 1]
    k = min(PX, 640 / np.ptp(uv[:, 0]), 500 / np.ptp(uv[:, 1]))
    top = uv[:, 1].max()
    KIT[nm] = dict(cx=cx, top=float(top), px=float(k), y0=base)
    add(
        sim[ids],
        n[ids],
        np.c_[cx + uv[:, 0] * k, base + (top - uv[:, 1]) * k],
        w[ids],
        sf,
        np.c_[np.full(len(ids), 100), np.full((len(ids), 3), 255)],
    )
    KIT[nm]["bottom"] = float(base + (top - uv[:, 1].min()) * k)
    print(nm, KIT[nm])
# socks: from the leg surface, thicker over the shin pad, drawn on a height strip
hv = D["hv"]
sf = [
    q
    for q in D["tights"]
    if hv[q][:, 1].mean() < 0.485 and hv[q][:, 1].mean() > 0.075 and np.abs(hv[q][:, 0]).max() < 0.4
]
sv, sf, ids = G.compact(hv, sf)
sn = G.normals(sv, sf)
for r in G.rings(len(sv), sf):
    sv[r, 1] = sv[r, 1].mean()
s2, f2 = G.subdivide(sv, sf)
w = near(sv, s2, R[ids])
n = G.normals(s2, f2)
pad = sm(0.10, 0.16, s2[:, 1]) * (1 - sm(0.36, 0.42, s2[:, 1])) * np.clip(n[:, 2], 0, 1)
s2 = s2 + n * (0.004 + 0.006 * pad + 0.002 * sm(0.455, 0.475, s2[:, 1]))[:, None]
a = np.arctan2(s2[:, 0] - np.sign(s2[:, 0]) * 0.19, s2[:, 2]) / np.pi
SOCK = dict(x0=1340, x1=2040, y0=770, y1=1270, h=0.5)
KIT["socks"] = SOCK
add(
    s2,
    G.normals(s2, f2),
    np.c_[1340 + 350 + 345 * (np.abs(a) * 2 - 1), 770 + (1 - s2[:, 1] / 0.5) * 500],
    w,
    f2,
    np.c_[np.full(len(s2), 200), np.full((len(s2), 3), 255)],
)
part(
    "kit",
    np.concatenate(kp),
    np.concatenate(kn),
    np.concatenate(ku),
    np.concatenate(kw),
    kf,
    np.concatenate(kx).astype(np.uint8),
)
META["kit"] = KIT
# ---------------------------------------------------------------- boots
p = mh.pack("shoes_shoes05")
bf_, _, _ = mh.proxy_faces(p)
bp = P(mh.fit(p, v0))
r = p["refs"].reshape(-1, 3)
bw = (R[r] * p["weights"].reshape(-1, 3)[..., None]).sum(1)
low_ = bp[:, 1].min()
bp[:, 1] += (0.012 - low_) * (1 - sm(0.0, 0.06, bp[:, 1]))
n = G.normals(bp, bf_)
bp = bp - n * 0.002
studs, sfc, k = [], [], len(bp)
for s in (1, -1):
    ft = bp[bp[:, 0] * s > 0]
    ank = J["foot_l" if s > 0 else "foot_r"][0]
    dirf = J["ball_l" if s > 0 else "ball_r"][0] - ank
    dirf[1] = 0
    dirf /= np.linalg.norm(dirf)
    lat = np.array([dirf[2], 0, -dirf[0]])
    for fz, fx in (
        (-0.045, 0.02),
        (-0.045, -0.02),
        (-0.01, 0.024),
        (-0.01, -0.024),
        (0.115, 0.034),
        (0.115, -0.034),
        (0.155, 0.036),
        (0.155, -0.030),
        (0.195, 0.026),
        (0.195, -0.02),
    ):
        c0 = ank + dirf * fz + lat * fx
        ring = [np.array([np.cos(t), 0, np.sin(t)]) for t in np.arange(6) * np.pi / 3]
        for y, rr in ((0.022, 0.0085), (0.0, 0.0055)):
            studs += [np.array([c0[0], y, c0[2]]) + q * rr for q in ring]
        sfc += [[k + i, k + 6 + i, k + 6 + (i + 1) % 6, k + (i + 1) % 6][::-1] for i in range(6)] + [
            [k + 6 + i for i in range(6)][:4],
            [k + 6, k + 9, k + 10, k + 11],
        ]
        k += 12

bp2 = np.r_[bp, np.array(studs)]
bff = bf_ + sfc
lut = near(bp, np.array(studs), bw)
nn = G.normals(bp2, bff)
part(
    "boots",
    bp2,
    nn,
    np.c_[(bp2[:, 2] + 0.14) / 0.36, bp2[:, 1] / 0.13],
    np.r_[bw, lut],
    bff,
    (np.r_[np.zeros(len(bp)), np.ones(len(studs))] * 255).astype(np.uint8),
)
print("boot z", bp[:, 2].min().round(3), bp[:, 2].max().round(3), bp[:, 1].max().round(3))
# ---------------------------------------------------------------- head cards, eyes, hair
HI = rig.BONES.index("head")


def proxy(n):
    p = mh.pack(n)
    f, u, uv = mh.proxy_faces(p)
    vi, ui, f = weld_uv(f, u)
    return p, vi, uv[ui], f


EY = proxy("eyes_high-poly")
keepf = [q for q in EY[3] if not (EY[2][q][:, 0].mean() > 0.82 and EY[2][q][:, 1].mean() < 0.18)]
u_, inv = np.unique(np.concatenate([np.array(q) for q in keepf]), return_inverse=True)
l_ = -np.ones(len(EY[1]), int)
l_[u_] = np.arange(len(u_))
EY = (EY[0], EY[1][u_], EY[2][u_], [l_[q].tolist() for q in keepf])
BR, LA = proxy("eyebrows_eyebrow001"), proxy("eyelashes_eyelashes02")
cards = dict(
    p=[BR, LA],
    uv=np.r_[BR[2] * [0.5, 1], LA[2] * [0.5, 1] + [0.5, 0]],
    f=BR[3] + [[i + len(BR[1]) for i in q] for q in LA[3]],
)
HAIR = {
    k: proxy("hair_" + n)
    for k, n in dict(
        short01="short01",
        short02="short02",
        slick="short04",
        sweep="culturalibre_hair_02",
        afro="afro01",
        bun="rehmanpolanski_hair_bun_brown",
        long="culturalibre_hair_01",
    ).items()
}
one = lambda n: np.eye(len(rig.BONES))[np.full(n, HI)]


def head_geo(v):
    """All head-attached parts for the body vertices v, in metres, relative to the standard head joint."""
    Jv = rig.joints(b, v)["head"][0]
    q = (v - Jv) * S + J["head"][0]
    mask = np.clip(R[:, HI] + R[:, rig.BONES.index("neck_01")], 0, 1)
    std = P(v0)
    full = std + (q - std) * sm(0.15, 0.9, mask)[:, None]
    nb = G.normals(full, D["bf"])
    fix = lambda x: (x - Jv) * S + J["head"][0]
    out = {"skin": (full[HV], nb[HV])}
    for k, pr in (("eyes", EY),) + tuple(HAIR.items()):
        x = fix(mh.fit(pr[0], v))
        fo = mh.proxy_faces(pr[0])[0]
        out[k] = (x[pr[1]], G.normals(x, fo)[pr[1]])
    xs = [fix(mh.fit(pr[0], v)) for pr in cards["p"]]
    out["cards"] = (
        np.concatenate([x[pr[1]] for x, pr in zip(xs, cards["p"])]),
        np.concatenate([nb[pr[0]["refs"].reshape(-1, 3)[pr[1], 0] % 13380] for pr in cards["p"]]),
    )
    return out


hs = np.where(ishead)[0]
HV = vi[hs]
put("headIndex", hs.astype(np.uint16))
base_h = head_geo(v0)
part("eyes", *base_h["eyes"], EY[2], one(len(EY[1])), EY[3])
part("cards", *base_h["cards"], cards["uv"], one(len(cards["uv"])), cards["f"])
for k, pr in HAIR.items():
    t = J["head"][0]
    ww = one(len(pr[1]))
    if k == "long":
        y = base_h[k][0][:, 1]
        d = 1 - sm(1.50, 1.62, y)
        ww = ww * (1 - 0.75 * d)[:, None]
        ww[:, rig.BONES.index("neck_01")] += 0.4 * d
        ww[:, rig.BONES.index("spine_03")] += 0.35 * d
    part("hair_" + k, *base_h[k], pr[2], ww, pr[3])
# ---------------------------------------------------------------- head variants
src = open(paths.ENGINE / "src/portrait.js").read()
sq = open(paths.ENGINE / "src/squads.js").read()
PORT = {
    m[0]: json.loads("[" + m[1].replace("'", '"') + "]")
    for m in re.findall(r"^\s+'([^']+)':\s*\[(.*)\],\s*$", src, re.M)
    for m in [(m[0], re.sub(r"(?<![\d])\.(\d)", r"0.\1", re.sub(r"-\.(\d)", r"-0.\1", m[1])))]
}
SQ = {m[0]: m[1] for m in re.findall(r"\['([^']+)',[\d.]+,[\d.]+,'(#\w+)'", sq)}
STY = {m[0]: m[1] for m in re.findall(r"\['([^']+)',[\d.]+,[\d.]+,'#\w+','(\w+)'", sq)}
print(len(PORT), len(SQ))
lum = lambda h: np.dot([int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)], [0.3, 0.59, 0.11])
STYLE = dict(
    crop="buzz",
    fade="short01",
    coils="afro",
    locks="afro",
    braids="slick",
    sweep="sweep",
    waves="short02",
    mane="long",
    bun="bun",
    band="afro",
    bleach="short01",
)


def pair(n, x, k=1.0):
    return [(n % ("incr" if x > 0 else "decr"), min(1.0, abs(x) * k))]


def features(P_, skin, seed):
    (tw, jaw, chin, cheek), (es, lv, op, cant, br), (nw, tip, pr), (mw, lip, smile), *_ = P_
    r = np.random.default_rng(seed)
    e = []
    e += pair("head/head-scale-horiz-%s", tw - 1, 5)
    e += pair("chin/chin-width-%s", jaw - 1, 6)
    e += pair("chin/chin-height-%s", chin - 3, 0.11)
    for s in "lr":
        e += (
            pair(f"cheek/{s}-cheek-volume-%s", cheek - 1, 0.15)
            + pair(f"cheek/{s}-cheek-bones-%s", r.normal() * 0.35)
            + pair(f"eyes/{s}-eye-height2-%s", op - 0.9, 3.0)
            + [
                (f'eyes/{s}-eye-trans-{"out" if es > 32 else "in"}', min(1, abs(es - 32) * 0.25)),
                (f'eyes/{s}-eye-corner1-{"up" if cant > 1 else "down"}', min(1, abs(cant - 1) * 0.2)),
            ]
        )
    e += pair("nose/nose-scale-horiz-%s", nw - 18.5, 0.14)
    e += pair("nose/nose-scale-depth-%s", pr - 24, 0.07)
    e += [("nose/nose-point-" + ("up" if tip > 87.5 else "down"), min(1, abs(tip - 87.5) * 0.15))]
    e += pair("mouth/mouth-scale-horiz-%s", mw - 27, 0.16)
    for u in ("upper", "lower"):
        e += pair(f"mouth/mouth-{u}lip-volume-%s", lip - 1.1, 1.5)
    e += [
        ("mouth/mouth-angles-" + ("up" if smile > 0 else "down"), min(1, abs(smile) * 0.25)),
        ("eyebrows/eyebrows-trans-" + ("down" if br > 6 else "up"), min(1, abs(br - 6) * 0.25)),
    ]
    e += (
        pair("nose/nose-hump-%s", r.normal() * 0.3)
        + pair("forehead/forehead-temple-%s", r.normal() * 0.3)
        + pair("head/head-fat-%s", -0.45 + r.normal() * 0.2)
    )
    e += [
        (k, 0.5 * abs(r.normal()))
        for k in r.choice(
            [
                "head/head-oval",
                "head/head-rectangular",
                "head/head-square",
                "head/head-diamond",
                "head/head-triangular",
            ],
            1,
        )
    ]
    return e


FACES = {n: (PORT[n], SQ[n], STYLE[STY[n]]) for n in PORT}
rng = np.random.default_rng(5)
for i, sk in enumerate(
    ["#eab791", "#e2ab86", "#d79b73", "#c98a63", "#b77950", "#a36644", "#915839", "#804c34", "#663e2b", "#563427"]
):
    dk = lum(sk) < 0.46
    g = [
        [0.95 + rng.random() * 0.1, 0.9 + rng.random() * 0.18, rng.random() * 8 - 2, rng.random() * 6 - 2],
        [30 + rng.random() * 4, 127, 0.8 + rng.random() * 0.2, rng.integers(-1, 4), rng.integers(4, 9)],
        [16 + rng.random() * 2 + (3 if dk else 0), 85 + rng.random() * 6, 21 + rng.random() * 9],
        [25 + rng.random() * 4, 0.9 + rng.random() * 0.4 + (0.2 if dk else 0), rng.integers(-1, 3)],
    ]
    FACES[f"generic{i}"] = (g, sk, None)
short = [k for k in HAIR if k not in ("bun", "long")]
for i, (n, (pr, sk, st)) in enumerate(FACES.items()):
    l = lum(sk)
    afr = float(np.clip((0.60 - l) / 0.28, 0, 1))
    vb = mh.body(muscle=0.86, weight=0.4, height=0.5, afr=afr, cauc=1 - afr, extra=features(pr, sk, i + 11))["v"]
    h = head_geo(vb)
    styles = short if st is None else [] if st == "buzz" else [st]
    ks = ["skin", "eyes", "cards"] + styles
    pos = np.concatenate([h[k][0] - base_h[k][0] for k in ks])
    nor = np.concatenate([h[k][1] for k in ks])
    sc = np.abs(pos).max()
    put(f"head.{n}.d", np.round(pos / sc * 32767).astype(np.int16))
    put(f"head.{n}.n", np.round(nor * 127).astype(np.int8))
    META["heads"][n] = dict(scale=float(sc), hair=styles, dark=afr > 0.5, afr=round(afr, 2), skin=sk)
print("heads", len(META["heads"]), "head verts", len(hs), {k: len(x[1]) for k, x in HAIR.items()})
# ---------------------------------------------------------------- motion
cl = pickle.load(open(paths.WORK / "clips.pkl", "rb"))
cl["strike"] = pickle.load(open(paths.WORK / "strike.pkl", "rb"))
PAR = {b: p for b, p, _ in META["bones"]}
META["clips"] = {}
for k, c in cl.items():
    loc = np.stack([((c["q"][PAR[b]].inv() * c["q"][b]) if PAR[b] else c["q"][b]).as_quat() for b in rig.BONES], 1)
    for i in range(1, len(loc)):
        loc[i] *= np.sign((loc[i] * loc[i - 1]).sum(1, keepdims=True))
    put(f"clip.{k}.q", np.round(loc * 32767).astype(np.int16))
    put(f"clip.{k}.h", c["h"].astype(np.float32))
    if "fps" in c:  # played once, by time
        META["clips"][k] = dict(t0=c["t0"], fps=c["fps"], n=len(loc))
    else:  # a loop, played by distance run
        META["clips"][k] = dict(stride=round(float(c["stride"]), 3), speed=round(float(c["speed"]), 3))
blob, META["arrays"], o = b"", {}, 0
T = {"float32": "f4", "int16": "i2", "int8": "i1", "uint8": "u1", "uint16": "u2", "uint32": "u4"}
chunks = []
for k, a in OUT.items():
    x = a.tobytes()
    x += b"\0" * (-len(x) % 4)
    META["arrays"][k] = [T[str(a.dtype)], o, a.size]
    chunks.append(x)
    o += len(x)
open(paths.WORK / "raw.bin", "wb").write(b"".join(chunks))
json.dump(META, open(paths.WORK / "raw.json", "w"))
print("raw", o)
