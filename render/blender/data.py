"""Read what render/export_scene.py wrote, and change axes (three.js: y up; Blender: z up)."""
import json
from pathlib import Path

import numpy as np

TYPES = {"Float32Array": "f4", "Uint32Array": "u4", "Uint8Array": "u1"}


def to_blender(points):
    """three.js (x, y up, z towards us) -> Blender (x, y away, z up)."""
    p = np.asarray(points, float).reshape(-1, 3)
    return np.column_stack([p[:, 0], -p[:, 2], p[:, 1]])


class Dump:
    """The still part of the scene, and its pictures one by one."""

    def __init__(self, folder):
        self.folder = Path(folder)
        self.meta = json.loads((self.folder / "scene.json").read_text(encoding="utf-8"))
        self.data = (self.folder / "scene.bin").read_bytes()
        self.frames = json.loads((self.folder / "frames.json").read_text(encoding="utf-8"))
        self.cast = self.meta["players"]
        for f in self.frames:
            f["pos"], f["look"] = to_blender(f["pos"])[0], to_blender(f["look"])[0]

    def array(self, ref, width=1):
        kind, offset, length = ref
        a = np.frombuffer(self.data, TYPES[kind], length, offset)
        return a.reshape(-1, width) if width > 1 else a

    def texture(self, name):
        return str((self.folder / f"{name}.png").resolve())

    def poses(self, i):
        """{(instant, number of the mesh): vertices}, ball positions, who is visible."""
        path = self.folder / "poses" / f"{i:05d}"
        info = json.loads(path.with_suffix(".json").read_text(encoding="utf-8"))
        data = path.with_suffix(".bin").read_bytes()
        meshes = {(instant, n): to_blender(np.frombuffer(data, TYPES[kind], length, offset))
                  for instant, n, kind, offset, length in info["blocks"]}
        return meshes, info["ball"], info["visible"]
