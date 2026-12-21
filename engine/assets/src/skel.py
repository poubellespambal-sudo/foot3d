import paths
import mujoco, numpy as np

m = mujoco.MjModel.from_xml_path(str(paths.SOURCES / "humanoid.xml"))
d = mujoco.MjData(m)
mujoco.mj_forward(m, d)
N = [mujoco.mj_id2name(m, 1, i) for i in range(m.nbody)]
par = [m.body_parentid[i] for i in range(m.nbody)]
print([(n, N[p], d.xpos[i].round(2).tolist()) for i, (n, p) in enumerate(zip(N, par))])
np.savez(paths.WORK / "rest.npz", names=N, parent=par, pos=d.xpos, quat=d.xquat)
