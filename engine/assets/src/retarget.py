"""CMU motion capture -> foot3d gait cycles on the 22-bone game skeleton (identity rest orientation)."""

import paths
import h5py, numpy as np, pickle
from scipy.spatial.transform import Rotation as Ro, Slerp
import rig

R = np.load(paths.WORK / "rest.npz")
RN = R["names"].tolist()
rp = dict(zip(RN, R["pos"]))
rq = {n: Ro.from_quat(q[[1, 2, 3, 0]]) for n, q in zip(RN, R["quat"])}
CH = [
    "lhipjoint",
    "lfemur",
    "ltibia",
    "lfoot",
    "ltoes",
    "rhipjoint",
    "rfemur",
    "rtibia",
    "rfoot",
    "rtoes",
    "lowerback",
    "upperback",
    "thorax",
    "lowerneck",
    "upperneck",
    "head",
    "camera",
    "lclavicle",
    "lhumerus",
    "lradius",
    "lwrist",
    "lhand",
    "lfingers",
    "lthumb",
    "rclavicle",
    "rhumerus",
    "rradius",
    "rwrist",
    "rhand",
    "rfingers",
    "rthumb",
]
G = pickle.load(open(paths.WORK / "geo.pkl", "rb"))
J = G["J"]
B = rig.BONES
PARENT = {b: (rig.RIG[b]["parent"] if rig.RIG[b]["parent"] in B else None) for b in B}
SRC = {
    "pelvis": "root",
    "spine_01": "lowerback",
    "spine_02": "upperback",
    "spine_03": "thorax",
    "neck_01": "lowerneck",
    "head": "head",
}
for s in "lr":
    SRC.update(
        {
            f"clavicle_{s}": s + "clavicle",
            f"upperarm_{s}": s + "humerus",
            f"lowerarm_{s}": s + "radius",
            f"hand_{s}": s + "hand",
            f"thigh_{s}": s + "femur",
            f"calf_{s}": s + "tibia",
            f"foot_{s}": s + "foot",
            f"ball_{s}": s + "toes",
        }
    )
CD = {}
for s in "lr":
    CD.update(
        {
            f"upperarm_{s}": (s + "humerus", s + "radius", f"lowerarm_{s}"),
            f"lowerarm_{s}": (s + "radius", s + "wrist", f"hand_{s}"),
            f"thigh_{s}": (s + "femur", s + "tibia", f"calf_{s}"),
            f"calf_{s}": (s + "tibia", s + "foot", f"foot_{s}"),
        }
    )


def minrot(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    c = np.cross(a, b)
    n = np.linalg.norm(c)
    return Ro.identity() if n < 1e-8 else Ro.from_rotvec(c / n * np.arctan2(n, a @ b))


ALIGN = {b: minrot(J[t][0] - J[b][0], rp[y] - rp[x]) for b, (x, y, t) in CD.items()}
for s in "lr":
    ALIGN[f"hand_{s}"] = ALIGN[f"lowerarm_{s}"]
    ALIGN[f"clavicle_{s}"] = Ro.identity()
C = Ro.from_matrix([[1, 0, 0], [0, 0, 1], [0, -1, 0]])  # z-up -> y-up
F = h5py.File(paths.SOURCES / "cmu.h5", "r")


def clip(k):
    w = F[k]["walkers/walker_0"]
    T = w["position"].shape[1]
    q = w["body_quaternions"][:].T.reshape(T, 31, 4)
    q = {n: Ro.from_quat(q[:, i][:, [1, 2, 3, 0]]) for i, n in enumerate(CH)}
    q["root"] = Ro.from_quat(w["quaternion"][:].T[:, [1, 2, 3, 0]])
    p = C.apply(w["position"][:].T.astype(float))
    wr = {}
    for b in B:
        s = SRC[b]
        wr[b] = C * q[s] * rq[s].inv() * ALIGN.get(b, Ro.identity())
    return p, wr


SRCLEG = np.linalg.norm(rp["ltibia"] - rp["lfemur"]) + np.linalg.norm(rp["lfoot"] - rp["ltibia"])
LEG = np.linalg.norm(J["calf_l"][0] - J["thigh_l"][0]) + np.linalg.norm(J["foot_l"][0] - J["calf_l"][0])
DATA_LEG = None


def yaw_fix(p, wr, travel):
    """Turn the clip so the pelvis faces +Z on average (the travel direction follows)."""
    f = wr["pelvis"].apply([0, 0, 1.0]).mean(0)
    a = np.arctan2(f[0], f[2])
    Y = Ro.from_rotvec([0, -a, 0])
    if travel:  # straight gaits: face the way we go, exactly
        d = p[-1] - p[0]
        a = np.arctan2(d[0], d[2]) + (np.pi if travel == "back" else 0)
        Y = Ro.from_rotvec([0, -a, 0])
    return Y.apply(p), {b: Y * r for b, r in wr.items()}


def fk(p, wr):
    out = {"pelvis": p}
    for b in B[1:]:
        out[b] = out[PARENT[b]] + wr[PARENT[b]].apply(J[b][0] - J[PARENT[b]][0])
    return out


N = 32


def cycle(k, a, b, travel, axis=2, PER=(17, 28)):
    """[a, b] rough search window; phase 0 is the left foot at its furthest reach."""
    p, wr = clip(k)
    p, wr = yaw_fix(p, wr, travel)
    s = (
        LEG
        / np.linalg.norm(
            F[k]["walkers/walker_0/body_positions"][3:6, 0] - F[k]["walkers/walker_0/body_positions"][6:9, 0]
        )
        / (LEG and 1)
        if False
        else None
    )
    bp = F[k]["walkers/walker_0/body_positions"][:].T.reshape(-1, 31, 3)[0]
    sl = np.linalg.norm(bp[1] - bp[2]) + np.linalg.norm(bp[2] - bp[3])
    s = LEG / sl
    p = p * s
    pos = fk(p, wr)
    reach = (pos["foot_l"] - pos["pelvis"])[:, axis]
    rel = np.stack(
        [pos[x] - pos["pelvis"] for x in ("foot_l", "foot_r", "calf_l", "calf_r", "hand_l", "hand_r")], 1
    ).reshape(len(p), -1)
    dv = np.gradient(rel, axis=0) * 3
    cand = [
        (np.linalg.norm(rel[i] - rel[i + n]) + np.linalg.norm(dv[i] - dv[i + n]), i, n)
        for i in range(a + 1, b - 1)
        for n in range(PER[0], PER[1])
        if i + n < b - 1
    ]
    e, i0, n0 = min(cand)
    err = [np.linalg.norm(rel[i0] - rel[i0 + n0 + j]) for j in (-1, 0, 1)]
    o = 0.5 * (err[0] - err[2]) / max(1e-9, err[0] - 2 * err[1] + err[2])
    t0 = float(i0)
    t1 = i0 + n0 + np.clip(o, -0.5, 0.5)
    per = t1 - t0
    ts = t0 + per * np.arange(N) / N
    tt = np.arange(len(p))
    M = len(p) - 1
    pk = (i0, n0, round(e, 2))
    P_ = lambda t: np.stack([np.interp(t, tt, p[:, c]) for c in range(3)], 1)
    w = {b: Slerp(tt, r) for b, r in wr.items()}
    v = (P_([t1]) - P_([t0]))[0] / per
    q0 = {b: w[b](np.clip(ts, 0, M)) for b in B}
    h = P_(np.clip(ts, 0, M)) - np.outer(ts - t0, v * [1, 0, 1])
    h[:, [0, 2]] -= h[:, [0, 2]].mean(0)
    # close the loop: spread the mismatch between start and end over the whole cycle
    gap = {b: (w[b](t0) * w[b](t1).inv()).as_rotvec() for b in B}
    u = np.arange(N) / N - 0.0
    for b in B:
        q0[b] = Ro.from_rotvec(np.outer(u, gap[b])) * q0[b]
    h[:, 1] += u * (P_([t0]) - P_([t1]))[0, 1]
    r = np.array(
        [
            (
                q0["thigh_l"][i].apply(J["calf_l"][0] - J["thigh_l"][0])
                + q0["calf_l"][i].apply(J["foot_l"][0] - J["calf_l"][0])
            )[axis]
            for i in range(N)
        ]
    )
    k0 = int(r.argmax())
    q0 = {b: q[(np.arange(N) + k0) % N] for b, q in q0.items()}
    h = np.roll(h, -k0, 0)
    vel = v / 0.03
    sp = np.linalg.norm(vel[[0, 2]])
    print(f"{k} peaks {pk} period {per*.03:.2f}s speed {sp:.2f} stride {sp*per*.03:.2f} dir {vel.round(1)}")
    return dict(q=q0, h=h, stride=sp * per * 0.03, speed=sp, v=vel)


def still(k, a, b):
    p, wr = clip(k)
    p, wr = yaw_fix(p, wr, None)
    bp = F[k]["walkers/walker_0/body_positions"][:].T.reshape(-1, 31, 3)[0]
    s = LEG / (np.linalg.norm(bp[1] - bp[2]) + np.linalg.norm(bp[2] - bp[3]))
    ts = a + (b - a) * (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(N) / N))
    tt = np.arange(len(p))
    h = np.stack([np.interp(ts, tt, p[:, c] * s) for c in range(3)], 1)
    h[:, [0, 2]] -= h[:, [0, 2]].mean(0)
    return dict(q={x: Slerp(tt, r)(ts) for x, r in wr.items()}, h=h, stride=0, speed=0, v=np.zeros(3))


def flip(r):
    q = r.as_quat()
    return Ro.from_quat(q * [1, -1, -1, 1])


def other(b):
    return b[:-1] + ("r" if b[-1] == "l" else "l") if b[-2:] in ("_l", "_r") else b


def symmetric(c, amount=0.5):
    """Average a gait with its own mirror image half a cycle later: no limp left."""
    k = (np.arange(N) + N // 2) % N
    q = {}
    for b in B:
        m = flip(c["q"][other(b)][k])
        q[b] = Ro.from_rotvec((m * c["q"][b].inv()).as_rotvec() * amount) * c["q"][b]
    c["q"] = q
    h = c["h"][k] * [-1, 1, 1]
    c["h"] = c["h"] * (1 - amount) + h * amount
    return c


def soften_toes(c):
    for s in "lr":
        l = (c["q"][f"foot_{s}"].inv() * c["q"][f"ball_{s}"]).as_rotvec()
        a = np.clip(l[:, 0] * 0.7, -0.75, 0.1)
        c["q"][f"ball_{s}"] = c["q"][f"foot_{s}"] * Ro.from_rotvec(np.c_[a, a * 0, a * 0])
    return c


def stand(c):
    """Legs of the idle pose are posed by hand: the captured actor stood on tiptoe."""
    for s, k in (("l", 1), ("r", -1)):
        n = [N, 1]
        c["q"][f"thigh_{s}"] = Ro.from_rotvec(np.tile([-0.13, 0.1 * k, 0.03 * k], n))
        c["q"][f"calf_{s}"] = Ro.from_rotvec(np.tile([0.12, 0.1 * k, 0], n))
        for b in ("foot", "ball"):
            c["q"][f"{b}_{s}"] = Ro.from_rotvec(np.tile([0, 0.16 * k, 0], n))
    return c


def ground(c):
    """Shift the clip so the sole just touches the pitch at its lowest point."""
    pos = fk(c["h"], c["q"])
    low = []
    for s in "lr":
        for part, o in (
            (f"foot_{s}", [0, -J[f"foot_{s}"][0][1], -0.05]),
            (f"ball_{s}", [0, -J[f"ball_{s}"][0][1], 0]),
            (f"ball_{s}", [0, -J[f"ball_{s}"][0][1], 0.07]),
        ):
            low.append((pos[part] + c["q"][part].apply(o))[:, 1])
    m = np.min(low, 0)
    c["h"][:, 1] -= np.percentile(m, 20)
    return m


if __name__ == "__main__":
    clips = dict(
        idle=still("CMU_010_04", 0, 18),
        walk=cycle("CMU_016_15", 5, 120, "fwd", PER=(30, 48)),
        jog=cycle("CMU_016_35", 1, 42, "fwd"),
        run=cycle("CMU_016_46", 0, 35, "fwd"),
        sprint=cycle("CMU_127_07", 6, 38, "fwd"),
        back=cycle("CMU_006_06", 15, 95, "back", PER=(18, 40)),
        side=cycle("CMU_143_40", 20, 240, None, axis=0, PER=(18, 45)),
    )
    stand(clips["idle"])
    for k in ("idle", "walk", "jog", "run", "sprint", "back"):
        symmetric(clips[k])
    for k in clips:
        soften_toes(clips[k])
    for k, c in clips.items():
        m = ground(c)
        print(k, "sole height range", m.min().round(3), m.max().round(3), "hips", c["h"][:, 1].mean().round(3))
    pickle.dump(clips, open(paths.WORK / "clips.pkl", "wb"))
