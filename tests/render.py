"""Check the Blender render on the example: the shot, the files handed over, one small picture.

    python tests/render.py [path to Blender, or to a Python with bpy]

Without the argument, only the part before Blender is checked.
"""
import json
from pathlib import Path
import sys
import tempfile

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "render"), str(ROOT / "render" / "blender")]
from export_scene import computed, export_scene  # noqa: E402

SAMPLE = ROOT / "data" / "example_counter_attack.json"
shot = lambda camera, start=0, to=None: {"camera": camera, "subject": None, "from": start, "to": to, "fps": 25}

with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp) / "strike"
    frames = export_scene(SAMPLE, folder, shot("strike"), [30])
    assert len(frames) == 75, "a strike shot lasts 3 s"
    times = [f["t"] for f in frames]
    assert all(b > a for a, b in zip(times, times[1:])), "time moves forward"
    meta, data = json.loads((folder / "scene.json").read_text()), (folder / "scene.bin").read_bytes()
    heroes = {p["id"] for p in meta["players"] if p["hero"]}
    assert heroes, "somebody is in close-up"
    assert len({p["id"] for p in meta["players"]}) == len(json.loads(SAMPLE.read_text())["frames"][0]["players"]), "everybody is there"
    for p in meta["players"]:
        index = np.frombuffer(data, "u4", p["idx"][2], p["idx"][1])
        assert index.max() == p["rest"][2] // 3 - 1, "only the useful vertices are exported"
    info = json.loads((folder / "poses" / "00030.json").read_text())
    pose = np.frombuffer((folder / "poses" / "00030.bin").read_bytes(), "f4")
    assert np.isfinite(pose).all() and len(info["ball"]) == 3
    assert -.05 < pose.reshape(-1, 3)[:, 1].min() < .05, "feet on the grass (y is up in the engine)"

    frames = export_scene(SAMPLE, Path(tmp) / "tv", shot("tv", 2, 4), [0])
    repeats = [i for i, f in enumerate(frames) if f.get("repeat")]
    assert repeats, "a freeze-frame is computed once"
    assert not frames[computed(frames, repeats[0])].get("repeat")
    print("export: ok")

    if len(sys.argv) > 1:
        from PIL import Image
        from render import render
        render(SAMPLE, Path(tmp) / "test.mp4", shot("strike"), "draft", only=[30], blender=sys.argv[1])
        picture = np.asarray(Image.open(Path(tmp) / "test-30.jpg"), float)
        assert picture.shape == (1920, 1080, 3)
        red, green, blue = picture[1500:].mean((0, 1))
        assert green > 1.3 * red and green > 1.3 * blue, "grass at the bottom"
        assert 40 < picture.mean() < 160, "neither black nor burnt out"
        print("Blender: ok")
