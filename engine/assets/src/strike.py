"""CMU soccer kick (BVH) -> one strike on the 22-bone game skeleton.

The clip is stored relative to the ball: the ball is at the origin at t = 0 and
leaves towards +Z. The engine can then drop it on any kick of a replay, and the
planted foot stays exactly where the real player put it.
"""

import pickle

import numpy as np
import paths
import rig
from scipy.spatial.transform import Rotation as Ro, Slerp

SOURCE = paths.SOURCES / "kick.bvh"  # CMU subject 11, trial 01: right-footed shot at 120 Hz
BEFORE, AFTER, FPS = 1.0, 1.25, 60

J = pickle.load(open(paths.WORK / "geo.pkl", "rb"))["J"]
B = rig.BONES
PARENT = {b: (rig.RIG[b]["parent"] if rig.RIG[b]["parent"] in B else None) for b in B}
SRC = dict(pelvis="Hips", spine_01="LowerBack", spine_02="Spine", spine_03="Spine1", neck_01="Neck1", head="Head")
NEXT = {}
for s, S in (("l", "Left"), ("r", "Right")):
    for bone, name in (
        ("clavicle", "Shoulder"),
        ("upperarm", "Arm"),
        ("lowerarm", "ForeArm"),
        ("hand", "Hand"),
        ("thigh", "UpLeg"),
        ("calf", "Leg"),
        ("foot", "Foot"),
        ("ball", "ToeBase"),
    ):
        SRC[f"{bone}_{s}"] = S + name
    for a, b in (("upperarm", "lowerarm"), ("lowerarm", "hand"), ("thigh", "calf"), ("calf", "foot")):
        NEXT[f"{a}_{s}"] = f"{b}_{s}"


def load_bvh(path):
    """World rotation and position of every joint, for every frame."""
    names, parent, offset, channels, stack = [], [], [], [], []
    lines = open(path).read().split("\n")
    i, current = 0, None
    while not lines[i].startswith("MOTION"):
        w = lines[i].split()
        i += 1
        if not w:
            continue
        if w[0] in ("ROOT", "JOINT"):
            names.append(w[1])
            parent.append(stack[-1] if stack else -1)
            current = len(names) - 1
        elif w[0] == "End":
            current = "end"
        elif w[0] == "{":
            stack.append(current)
        elif w[0] == "}":
            stack.pop()
        elif w[0] == "OFFSET" and stack[-1] != "end":
            offset.append([float(x) for x in w[1:4]])
        elif w[0] == "CHANNELS":
            channels.append(int(w[1]))
    frames, dt = int(lines[i + 1].split()[1]), float(lines[i + 2].split()[2])
    data = np.array([[float(x) for x in line.split()] for line in lines[i + 3 : i + 3 + frames]])
    rot, pos, k = [], [], 0
    for j, p in enumerate(parent):
        if channels[j] == 6:
            root = data[:, k : k + 3]
            k += 3
        local = Ro.from_euler("ZYX", data[:, k : k + 3], degrees=True)
        k += 3
        rot.append(local if p < 0 else rot[p] * local)
        pos.append(root if p < 0 else pos[p] + rot[p].apply(offset[j]))
    return dict(zip(names, rot)), dict(zip(names, pos)), dt


def minrot(a, b):
    """Shortest rotation that takes direction a to direction b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    c = np.cross(a, b)
    n = np.linalg.norm(c)
    return Ro.identity() if n < 1e-8 else Ro.from_rotvec(c / n * np.arctan2(n, a @ b))


def fk(p, w):
    out = {"pelvis": p}
    for b in B[1:]:
        out[b] = out[PARENT[b]] + w[PARENT[b]].apply(J[b][0] - J[PARENT[b]][0])
    return out


def leg(q, *joints):
    return sum(np.linalg.norm(q[a] - q[b]) for a, b in zip(joints, joints[1:]))


if __name__ == "__main__":
    rot, pos, dt = load_bvh(SOURCE)
    T = len(rot["Hips"])
    # Frame 0 of the file is a T-pose: it links the source bones to ours.
    w = {}
    for b in B:
        tail = NEXT.get(b)
        if tail:
            align = minrot(J[tail][0] - J[b][0], pos[SRC[tail]][0] - pos[SRC[b]][0])
        elif b.startswith("hand"):
            arm = "lowerarm_" + b[-1]
            align = minrot(J[b][0] - J[arm][0], pos[SRC[b]][0] - pos[SRC[arm]][0])
        else:
            align = Ro.identity()
        w[b] = rot[SRC[b]] * rot[SRC[b]][0].inv() * align
    ours = leg({b: J[b][0] for b in B}, "thigh_l", "calf_l", "foot_l")
    scale = ours / leg({k: v[1] for k, v in pos.items()}, "LeftUpLeg", "LeftLeg", "LeftFoot")
    # Our pelvis joint sits elsewhere than the source's: match the hip joints instead.
    p = (pos["LeftUpLeg"] + pos["RightUpLeg"]) / 2 * scale
    p = p - w["pelvis"].apply((J["thigh_l"][0] + J["thigh_r"][0]) / 2 - J["pelvis"][0])

    # Contact is when the toes are fastest; the shot leaves in their direction.
    v = np.gradient(fk(p, w)["ball_r"], dt, axis=0)
    hit = np.linalg.norm(v[5:], axis=1).argmax() + 5
    d = v[hit - 2 : hit + 3].mean(0)
    turn = Ro.from_rotvec([0, -np.arctan2(d[0], d[2]), 0])
    p, w = turn.apply(p), {b: turn * r for b, r in w.items()}
    o = fk(p, w)
    soles = []
    for s in "lr":
        for bone, z in ((f"foot_{s}", -0.05), (f"ball_{s}", 0), (f"ball_{s}", 0.07)):
            soles.append((o[bone] + w[bone].apply([0, -J[bone][0][1], z]))[:, 1])
    window = slice(max(1, hit - int(BEFORE / dt)), min(T, hit + int(AFTER / dt)))
    p[:, 1] -= np.percentile(np.min(soles, 0)[window], 25)
    o = fk(p, w)
    instep = o["foot_r"][hit] * 0.45 + o["ball_r"][hit] * 0.55
    p = p - [instep[0], 0, instep[2] + 0.135]  # the ball's centre, one radius past the instep

    t = np.arange(-int(BEFORE * FPS), int(AFTER * FPS) + 1) / FPS
    at = np.clip(hit + t / dt, 1, T - 1)
    q = {b: Slerp(np.arange(T), r)(at) for b, r in w.items()}
    h = np.stack([np.interp(at, np.arange(T), p[:, c]) for c in range(3)], 1)
    pickle.dump(dict(q=q, h=h, t0=-BEFORE, fps=FPS), open(paths.WORK / "strike.pkl", "wb"))
    print(f"contact at frame {hit}, toes at {np.linalg.norm(v[hit]):.1f} m/s, {len(t)} frames")
