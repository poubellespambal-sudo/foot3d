import paths
import numpy as np, pickle, sys
import mh, rig, rend, garments as G

b = mh.body(muscle=0.86, weight=0.4, height=0.5)
v = b["v"]
J = rig.joints(b, v)
names, m = rig.full_weights(len(v))
vc = rig.curl(b, v, names, m, J)
y0 = v[:13380, 1].min()
S = 1.82 / np.ptp(v[:13380, 1])
P = lambda x: (x - [0, y0, 0]) * S


def faces(n):
    return [q for q, g in zip(b["f"], b["fg"]) if b["names"][g] == n]


R = rig.reduced(names, m)
# --- shirt
p = mh.pack("outfit_male_casualsuit06")
f, u, uv = mh.proxy_faces(p)
sv = P(mh.fit(p, v))
k, l = G.components(len(sv), f)
tee = l[np.argmax(sv[:, 1])]
f = [q for q in f if l[q[0]] == tee]
tv, tf, ids = G.compact(sv, f)
r = p["refs"].reshape(-1, 3)[ids]
w = p["weights"].reshape(-1, 3)[ids]
tw = (R[r] * w[..., None]).sum(1)
print("tee", len(tv), len(tf))
rr = G.rings(len(tv), tf)
print(
    [
        (len(q), tv[q].mean(0).round(2).tolist(), tv[q].min(0).round(2).tolist(), tv[q].max(0).round(2).tolist())
        for q in rr
    ]
)
bv, bf = P(vc), [q for q in faces("body")]
tights = faces("helper-tights")
hv = P(v)
pickle.dump(
    dict(
        b=b,
        vc=vc,
        bv=bv,
        bf=bf,
        R=R,
        tv=tv,
        tf=tf,
        tw=tw,
        hv=hv,
        tights=tights,
        J={k: (P(a), P(c)) for k, (a, c) in J.items()},
        S=S,
        y0=y0,
    ),
    open(paths.WORK / "geo.pkl", "wb"),
)
