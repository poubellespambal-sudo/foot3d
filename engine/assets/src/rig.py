"""Game skeleton: joints from the MakeHuman joint cubes, weights reduced to 22 bones."""

import json
import numpy as np
import mh

BONES = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head"] + [
    f"{n}_{s}" for s in "lr" for n in ("clavicle", "upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "ball")
]
RIG = json.load(open(mh.MPFB / "rigs/standard/rig.game_engine.json"))
W = json.load(open(mh.MPFB / "rigs/standard/weights.game_engine.json"))["weights"]


def joints(b, v):
    cubes = {}
    for q, g in zip(b["f"], b["fg"]):
        n = b["names"][g]
        if n.startswith("joint-"):
            cubes.setdefault(n, set()).update(q)

    def at(e):
        if e["strategy"] == "CUBE":
            return v[list(cubes[e["cube_name"]])].mean(0)
        if e["strategy"] == "VERTEX":
            return v[e["vertex_index"]]
        if e["strategy"] == "MEAN":
            return v[e["vertex_indices"]].mean(0)
        raise ValueError(e["strategy"])

    return {k: (at(r["head"]), at(r["tail"])) for k, r in RIG.items()}


def full_weights(n):
    names = list(RIG)
    m = np.zeros((n, len(names)))
    for k, rows in W.items():
        if k in names:
            for i, w in rows:
                if i < n:
                    m[i, names.index(k)] += w
    s = m.sum(1, keepdims=True)
    return names, m / np.where(s == 0, 1, s)


def reduced(names, m):
    out = np.zeros((len(m), len(BONES)))
    for j, k in enumerate(names):
        t = k
        while t not in BONES:
            t = RIG[t]["parent"] or "pelvis"
        out[:, BONES.index(t)] += m[:, j]
    return out


def rot(axis, a):
    x, y, z = axis / np.linalg.norm(axis)
    c, s = np.cos(a), np.sin(a)
    C = 1 - c
    return np.array(
        [
            [c + x * x * C, x * y * C - z * s, x * z * C + y * s],
            [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
            [z * x * C - y * s, z * y * C + x * s, c + z * z * C],
        ]
    )


def curl(b, v, names, m, J, amount=0.42):
    """Relax the open hands into a runner's half-closed fist."""
    T = {k: np.eye(4) for k in names}
    order = []

    def visit(k):
        order.append(k)
        [visit(c) for c in names if RIG[c]["parent"] == k]

    visit("Root")
    for k in order:
        p = RIG[k]["parent"]
        M = T[p].copy() if p else np.eye(4)
        f = k.split("_")[0]
        if f in ("index", "middle", "ring", "pinky", "thumb"):
            s = k[-1]
            wrist = J[f"hand_{s}"][0]
            i, pk = J[f"index_01_{s}"][0], J[f"pinky_01_{s}"][0]
            palm = np.cross(i - wrist, pk - wrist) * (1 if s == "l" else -1)
            d = J[k][1] - J[k][0]
            axis = np.cross(d, palm)
            a = (
                amount
                * {"index": 0.85, "middle": 1.0, "ring": 1.12, "pinky": 1.2, "thumb": 0.35}[f]
                * (1.25 if "_02_" in k else 0.9)
            )
            R = np.eye(4)
            R[:3, :3] = rot(axis, SIGN * a)
            h = J[k][0]
            R[:3, 3] = h - R[:3, :3] @ h
            M = M @ R
        T[k] = M
    Ms = np.stack([T[k] for k in names])
    hv = np.c_[v, np.ones(len(v))]
    return np.einsum("ij,jkl,il->ik", m, Ms, hv)[:, :3]


SIGN = -1
