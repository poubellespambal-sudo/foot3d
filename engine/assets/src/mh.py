"""MakeHuman (CC0) data access: base mesh, targets, fitted proxies, rig."""

import paths
import gzip, json, struct
from pathlib import Path
import numpy as np

MPFB = Path(paths.SOURCES / "mpfb2")
ARA = Path(paths.SOURCES / "makehuman")
DT = {
    "Uint32Array": np.uint32,
    "Float32Array": np.float32,
    "Uint8Array": np.uint8,
    "Uint16Array": np.uint16,
    "Int16Array": np.int16,
    "Int32Array": np.int32,
}


def load_base():
    v, vt, faces, fuv, fgroup, g = [], [], [], [], [], None
    names = []
    for l in open(MPFB / "3dobjs/base.obj"):
        p = l.split()
        if not p:
            continue
        if p[0] == "v":
            v.append([float(x) for x in p[1:4]])
        elif p[0] == "vt":
            vt.append([float(x) for x in p[1:3]])
        elif p[0] == "g":
            if p[1] not in names:
                names.append(p[1])
            g = names.index(p[1])
        elif p[0] == "f":
            c = [q.split("/") for q in p[1:]]
            faces.append([int(q[0]) - 1 for q in c])
            fuv.append([int(q[1]) - 1 for q in c])
            fgroup.append(g)
    return dict(v=np.array(v), vt=np.array(vt), f=faces, fuv=fuv, fg=np.array(fgroup), names=names)


def target(name):
    out_i, out_d = [], []
    for l in gzip.open(MPFB / "targets" / (name + ".target.gz"), "rt"):
        if l.startswith("#") or not l.strip():
            continue
        a = l.split()
        out_i.append(int(a[0]))
        out_d.append([float(x) for x in a[1:4]])
    return np.array(out_i), np.array(out_d)


def apply(v, name, w):
    if abs(w) < 1e-6:
        return
    i, d = target(name)
    if len(i):
        np.add.at(v, i, d * w)


def pack(name):
    b = gzip.open(ARA / "proxies" / (name + ".pack"), "rb").read()
    n = struct.unpack("<I", b[4:8])[0]
    h = json.loads(b[8 : 8 + n])
    base = 8 + n
    out = {"meta": h["meta"]}
    for a in h["arrays"]:
        out[a["name"]] = np.frombuffer(b, DT[a["type"]], a["length"], base + a["offset"])
    return out


def fit(p, v):
    r = p["refs"].reshape(-1, 3)
    w = p["weights"].reshape(-1, 3)
    o = p["offsets"].reshape(-1, 3)
    s = np.array([abs(v[a][k] - v[b][k]) / d for k, (a, b, d) in enumerate(p["meta"]["scale"])])
    return (v[r] * w[..., None]).sum(1) + o * s


def proxy_faces(p):
    f, u, k = [], [], 0
    for n in p["faceSizes"].tolist():
        q = p["faceVerts"][k : k + n].tolist()
        t = p["faceUVs"][k : k + n].tolist()
        k += n
        if n == 4 and q[3] == q[0]:
            q, t = q[:3], t[:3]
        f.append(q)
        u.append(t)
    return f, u, p["uvs"].reshape(-1, 2)


M = "macrodetails/"


def body(muscle=0.9, weight=0.42, afr=0.0, cauc=1.0, asian=0.0, height=0.62, ideal=0.8, extra=()):
    """muscle/weight/height in 0..1 with .5 the average, as in MakeHuman."""
    b = load_base()
    v = b["v"].copy()
    for n, w in (("african", afr), ("caucasian", cauc), ("asian", asian)):
        apply(v, f"{M}{n}-male-young", w)

    def split(x, lo, mid, hi):
        return {lo: max(0, 1 - 2 * x), mid: 1 - abs(2 * x - 1), hi: max(0, 2 * x - 1)}

    mus = split(muscle, "minmuscle", "averagemuscle", "maxmuscle")
    wei = split(weight, "minweight", "averageweight", "maxweight")
    for m, a in mus.items():
        for w, c in wei.items():
            if a * c < 1e-6:
                continue
            apply(v, f"{M}universal-male-young-{m}-{w}", a * c)
            h = "maxheight" if height > 0.5 else "minheight"
            apply(v, f"{M}height/male-young-{m}-{w}-{h}", a * c * abs(2 * height - 1))
            apply(v, f"{M}proportions/male-young-{m}-{w}-idealproportions", a * c * ideal)
    for n, w in extra:
        apply(v, n, w)
    b["v"] = v
    return b
