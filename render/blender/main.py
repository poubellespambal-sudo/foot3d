"""Step 2 of the final render, inside Blender: build the scene, then compute the pictures.

Started by render/render.py, either as
    blender -b -P main.py -- <folder> <settings as JSON>
or, with Blender installed as a Python package (pip install bpy), as
    python main.py <folder> <settings as JSON>

Only bpy, mathutils and numpy are used: they all come with Blender.
"""
import json
from pathlib import Path
import sys
import time

import bpy
from mathutils import Vector
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from arena import build_arena, floodlights  # noqa: E402
from crowd import Crowd  # noqa: E402
from data import Dump  # noqa: E402
from pitch import build_pitch  # noqa: E402
from players import NOW, Ball, Players  # noqa: E402

# How much of the picture is out of focus: the f-number of the lens. None: everything is sharp.
APERTURE = {"strike": 2.2, "field": 2.8, "follow": 5.6, "gk": 8., "tv": None, "top": None}


def settings_for_cycles(s):
    """Cycles follows rays of light. Fewer rays = faster and noisier; the denoiser cleans the rest."""
    scene, cycles = bpy.context.scene, bpy.context.scene.cycles
    scene.render.engine = "CYCLES"
    cycles.samples, cycles.use_adaptive_sampling, cycles.adaptive_threshold = s["samples"], True, .03
    cycles.use_denoising, cycles.denoiser = True, "OPENIMAGEDENOISE"
    cycles.max_bounces, cycles.diffuse_bounces, cycles.glossy_bounces, cycles.transmission_bounces, cycles.transparent_max_bounces = 6, 3, 3, 3, 12
    cycles.sample_clamp_indirect = 4                       # no isolated white dots
    cycles.use_light_tree = False                          # only pays off with many lamps
    cycles.use_animated_seed = False                       # same noise everywhere: less flicker
    r = scene.render
    r.resolution_x, r.resolution_y = s["size"]
    r.use_persistent_data = True                           # keep what did not change between two pictures
    r.use_motion_blur, r.motion_blur_shutter = True, .36
    view = scene.view_settings
    view.view_transform, view.look, view.exposure = "AgX", "AgX - Medium High Contrast", s["exposure"]
    bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"


def main(folder, s):
    started = time.time()
    dump = Dump(folder)
    frames = dump.frames
    todo = [i for i, f in enumerate(frames) if not f.get("repeat") and (not s["only"] or i in s["only"])]
    out = Path(folder) / s["pictures"]
    out.mkdir(exist_ok=True)
    todo = [i for i in todo if not (out / f"{i:05d}.png").exists()]        # start again where we stopped
    if not todo:
        return

    bpy.ops.wm.read_factory_settings(use_empty=True)
    settings_for_cycles(s)
    scene, rng = bpy.context.scene, np.random.default_rng(3)
    middle = frames[len(frames) // 2]
    build_arena(dump)
    floodlights(middle["pos"], middle["look"], close=middle["pos"][2] < 8)
    patches = build_pitch(dump, frames, rng)
    crowd = Crowd(dump, frames, rng)
    players, ball = Players(dump, s["smoothness"], rng), Ball(dump)
    lens = bpy.data.cameras.new("camera")
    camera = scene.camera = bpy.data.objects.new("camera", lens)
    scene.collection.objects.link(camera)
    lens.clip_end, lens.sensor_fit, lens.sensor_height = 2000, "VERTICAL", 36
    aperture = APERTURE[s["camera"]]
    lens.dof.use_dof = aperture is not None
    lens.dof.aperture_fstop = aperture or 22
    print(f"  scene ready in {time.time() - started:.0f} s: {crowd.count} spectators, {patches} m2 of grass", flush=True)

    for done, i in enumerate(todo, 1):
        started, f = time.time(), frames[i]
        meshes, instants, visible = dump.poses(i)
        way = (f["look"] - f["pos"]) / np.linalg.norm(f["look"] - f["pos"])
        players.place(meshes, visible, f["pos"], way)
        ball.place(instants, f["ball"])
        crowd.move(f["t"])
        camera.location = f["pos"]
        camera.rotation_euler = Vector(way).to_track_quat("-Z", "Y").to_euler()
        lens.lens = lens.sensor_height / 2 / np.tan(np.radians(f["fov"]) / 2)
        lens.dof.focus_distance = f["focus"]
        scene.frame_set(NOW)
        scene.render.filepath = str((out / f"{i:05d}.png").resolve())
        bpy.ops.render.render(write_still=True)
        print(f"  picture {done}/{len(todo)} (no. {i}): {time.time() - started:.1f} s", flush=True)


if __name__ == "__main__":
    arguments = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    main(arguments[0], json.loads(arguments[1]))
