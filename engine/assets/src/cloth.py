import paths
import pickle, sys, numpy as np, garments as G, rend

d = pickle.load(open(paths.WORK / "geo.pkl", "rb"))
bv, bf, hv = d["bv"], d["bf"], d["hv"]
sm = lambda a, b, x: (lambda u: u * u * (3 - 2 * u))(np.clip((x - a) / (b - a), 0, 1))


def trim(v, f, k=1):
    for t in range(5):
        hem = [r for r in G.rings(len(v), f) if v[r, 1].mean() < 1.2 or (t < 1 and abs(v[r, 0].mean()) > 0.2)]
        bad = set(np.concatenate(hem).tolist())
        f = [q for q in f if not bad & set(q)]
    return f


def shirt():
    v, f = d["tv"].copy(), d["tf"]
    keep = trim(v, f)
    global KEEP
    v, f, KEEP = G.compact(v, f if keep is None else keep)
    n = G.normals(v, f)
    A = G.adjacency(len(v), f)
    low = [r for r in G.rings(len(v), f) if v[r, 1].mean() < 1.2][0]
    print("hem", len(low))
    base = v[low, 1].min()
    v[low, 1] = base
    ax = np.abs(v[:, 0])
    torso = 1 - sm(0.19, 0.25, ax) * sm(1.12, 1.2, v[:, 1])
    lo = 1 - sm(0.98, 1.28, v[:, 1])
    v[:, 1] -= 0.075 * lo * torso
    v += n * [1, 0, 1] * (0.003 + 0.011 * lo * torso)[:, None]
    for s in "lr":  # a longer, wider sleeve
        a, b = d["J"][f"upperarm_{s}"][0], d["J"][f"lowerarm_{s}"][0]
        D = (b - a) / np.linalg.norm(b - a)
        q = (v - a) @ D
        side = (v[:, 0] * (1 if s == "l" else -1)) > 0.2
        k = sm(0.02, 0.2, q) * side
        v += np.outer(0.035 * k, D) + n * (0.007 * k)[:, None]
    v2, f2 = G.subdivide(v, f)
    pin = np.zeros(len(v2))
    neck = np.array([0, 1.55, 0.02])
    r = np.linalg.norm((v2 - neck) * [1, 0.6, 1], axis=1)
    pin = np.maximum(1 - sm(0.075, 0.12, r), 0.35 * sm(1.40, 1.47, v2[:, 1]))
    out = G.drape(v2, f2, pin, bv, bf, frames=40, shrink=-0.022, bend=0.25)
    A2 = G.adjacency(len(v2), f2)
    w = 0.8 * (1 - sm(0.96, 1.06, out[:, 1]))[:, None]
    for _ in range(12):
        out = out * (1 - w) + w * (A2 @ out)
    return v2, f2, out, KEEP, v, f


def shorts():
    f = d["tights"]
    y = hv[:, 1]
    crotch = d["J"]["thigh_l"][0][1] - 0.09
    top, hem = 1.075, 0.665
    f = [
        q
        for q in f
        if hem < y[q].mean() < top
        and np.abs(hv[q][:, 0]).max() < 0.32
        and not (np.abs(hv[q][:, 0]).min() > 0.19 and y[q].mean() > 0.95)
    ]
    v, f, ids = G.compact(hv, f)
    n = G.normals(v, f)
    A = G.adjacency(len(v), f)
    rr = G.rings(len(v), f)
    print("shorts", len(v), [(len(r), v[r].mean(0).round(2).tolist()) for r in rr])
    for r in rr:
        v[r, 1] = np.where(v[r, 1].mean() > 0.9, top, hem - 0.0)  # straight hems
    k = 1 - sm(hem, 0.98, v[:, 1])
    v += n * (0.006 + 0.030 * k)[:, None] * [1, 0.2, 1]
    for _ in range(3):
        v[:] = 0.5 * v + 0.5 * (A @ v)
    v2, f2 = G.subdivide(v, f)
    v2, f2 = G.subdivide(v2, f2)
    pin = sm(1.03, 1.06, v2[:, 1])
    out = G.drape(v2, f2, pin, bv, bf, frames=40, shrink=-0.03, bend=0.5)
    return v2, f2, out, ids, v, f


which = sys.argv[1]
r = globals()[which]()
pickle.dump(r, open(paths.WORK / f"{which}.pkl", "wb"))
print(which, len(r[0]), np.abs(r[2] - r[0]).max())
rend.reset()
rend.mesh("b", bv, bf, color=(0.7, 0.5, 0.4))
rend.mesh("c", r[2], r[1], color=(0.15, 0.25, 0.6) if which == "shirt" else (0.8, 0.8, 0.8))
o = str(paths.WORK / which)
y = 1.25 if which == "shirt" else 0.85
for i, a in enumerate((20, 100, 200)):
    rend.shot(o + f"{i}.png", (0, y, 0), 2, a, res=(500, 500))
rend.sheet([o + f"{i}.png" for i in range(3)], o + ".png")
