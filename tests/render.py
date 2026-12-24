"""Check the Blender render on the example: the shots, the files handed over, the annotations, the edit, one small picture.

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
from annotate import W, H, Annotator, Camera, read_replay, save_masks  # noqa: E402
from data import Dump  # noqa: E402
from export_scene import computed, export_scene  # noqa: E402
import montage  # noqa: E402
import sound  # noqa: E402
from PIL import Image  # noqa: E402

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

    # A shot of an edited video: 1 s, frozen half-way for 2 s, while the camera moves.
    folder = Path(tmp) / "montage"
    places = [{"time": 0, "pos": [50, -20, 20], "look": [60, 34, 0], "fov": 50}, {"time": 1, "pos": [60, -20, 20], "look": [70, 34, 0], "fov": 40}]
    clip = {"montage": True, "camera": places, "subject": None, "from": 1, "to": 2, "speed": 1, "stops": [{"at": 1.52, "hold": 2}], "fps": 25}
    export_scene(SAMPLE, folder, clip, [0])
    dump = Dump(folder)
    frames = dump.frames                                 # same list, with Blender's axes
    assert len(frames) == 26 + 50 and frames[0]["t"] == 1 and abs(frames[-1]["t"] - 2) < 1e-6
    assert np.allclose(frames[0]["pos"], [50 - 52.5, -20 - 34, 20], atol=.01) and frames[-1]["fov"] == 40, "the camera follows the file"
    assert sum(bool(f.get("repeat")) for f in frames) > 30, "pictures are only repeated once the camera has stopped"

    # A camera that follows the ball keeps its distance, whatever the ball does.
    clip = {"montage": True, "camera": {"follow": "ball", "offset": [-30, 0, 20], "fov": 46}, "subject": None, "from": 0, "to": 4, "speed": 2, "stops": [], "fps": 25}
    export_scene(SAMPLE, Path(tmp) / "follow", clip, [0])
    follow = Dump(Path(tmp) / "follow").frames
    assert len(follow) == 51 and all(np.allclose(np.subtract(f["pos"], f["look"]), [-30, 0, 19.1], atol=.01) for f in follow)
    part = export_scene(SAMPLE, Path(tmp) / "part", {**shot("strike"), "part": [.4, 1.2]}, [0])
    assert [f["t"] for f in part] == times[10:30], "a part of the strike is the same strike"

    # The camera of the annotations is the one of the pictures.
    camera = Camera(frames[0])
    assert np.allclose(camera.project(frames[0]["look"]), [W / 2, H / 2]), "what we look at is in the middle"
    save_masks(folder, [0])
    mask = np.asarray(Image.open(folder / "masks" / "00000.png"))
    inside = []
    for who, (x, y, z) in frames[0]["people"].items():
        u, v = camera.project([x, -z, y + 1])
        if 20 < u < W - 20 and 20 < v < H - 20:
            inside.append(who)
            assert mask[int(v) - 12:int(v) + 12, int(u) - 12:int(u) + 12].max() > 200, "a player is where we expect him"
    assert len(inside) >= 4 and (mask > 0).mean() < .1

    replay, people = read_replay(SAMPLE), inside
    grass = Image.new("RGB", (W, H), (50, 90, 30))
    draw = lambda i, *what: np.asarray(Annotator(replay, folder, list(what), 25).draw(grass, i, 0)).astype(int)
    arrow = {"draw": "arrow", "from": [52, 20], "to": [68, 20], "color": "red", "start": 1, "end": 2}
    assert (draw(24, arrow) == np.asarray(grass)).all() and (draw(50, arrow) == np.asarray(grass)).all(), "nothing before nor after"
    u, v = camera.project([67 - 52.5, 20 - 34, 0]).astype(int)
    red = draw(41, arrow)[v, u]
    assert red[0] > 200 and red[1] < 110, "the head of the arrow is where the pitch says"
    zone = draw(40, {"draw": "zone", "points": [[0, 0], [105, 0], [105, 68], [0, 68]], "color": "red"})
    assert np.abs(zone - np.asarray(grass))[mask == 255].max() <= 1, "players hide what is painted on the ground"
    for what in ({"draw": "ring", "player": people[0], "label": "{speed} km/h"}, {"draw": "line", "players": people[:4]}, {"draw": "measure", "from": people[:4], "to": "goal"},
                 {"draw": "measure", "from": people[0], "to": people[1]}, {"draw": "arrow", "path": {"of": "ball", "between": [0, 3]}, "dashed": True}, {"draw": "arrow", "from": people[0], "to": people[1], "height": 3}):
        assert (draw(40, what) != np.asarray(grass)).any(), what
    walk = {"frames": [{"t": t / 10, "players": [{"id": "A", "x": 10 + t / 10, "y": 5}], "ball": [0, 0, 0]} for t in range(41)]}
    tracks = Annotator(walk, folder, [], 25).tracks
    assert abs(tracks.speed("A", 2) - 3.6) < 1e-6 and abs(tracks.speed("A", 0) - 3.6) < 1e-6, "1 m/s is 3.6 km/h"
    print("annotations: ok")

    # The edit: subtitles find the pauses of the voice, sounds stay in range.
    groups = montage.cut_evenly("Doué sprinte à *26 à l'heure* sur Porro, vers la touche.")
    assert all(len(g.replace("*", "")) <= 20 for g in groups) and " ".join(groups).count("*") == 2 and any("*26 à l'heure*" in g for g in groups)
    speech = lambda seconds: .3 * np.sin(np.arange(int(seconds * sound.RATE)) * .05)
    said = np.concatenate([speech(1.4), np.zeros(sound.RATE // 2), speech(.6)])        # the first phrase is slow, the pause says so
    starts = {text: start for start, text in montage.subtitles("Une passe. Et le but.", said)[0]}
    assert abs(starts["Une passe"]) < .1 and abs(starts["Et le but"] - 1.9) < .1, starts
    said = np.concatenate([speech(1.4), np.zeros(sound.RATE // 4), speech(.06), np.zeros(sound.RATE // 4), speech(1.4)])      # a last consonant in the middle of a pause
    assert abs(montage.subtitles("Une seule passe. Cinq joueurs.", said)[0][1][0] - 1.96) < .1, "one pause, not two"
    assert [start for start, _ in montage.subtitles("Une passe. Et le but.", said, [0, .7])[0]][1] == .7, "cues decide when there are some"
    empty = np.zeros((H, W, 3), np.uint8)
    board = {"score": [[0, "0-0"], [1, "0-1"]], "score_appears": True, "texts": [{"text": "# passes", "count": 6, "at": 0, "y": 300}]}
    for t in (0, .04, 1):
        montage.information(empty, board, t, {"teams": ["FRA", "ESP"], "minute": "57'"}, None)
    assert empty[200].any(), "the score shows, even on the first picture of a clip"
    for name, effect in sound.EFFECTS.items():
        assert .05 < np.abs(effect()).max() < 1.5, name
    print("edit: ok")

    if len(sys.argv) > 1:
        from render import compute, deliver
        deliver(*compute(SAMPLE, Path(tmp) / "test", shot("strike"), "draft", aperture=2.2, only=[30], blender=sys.argv[1]), Path(tmp) / "test.mp4", 25, [30])
        picture = np.asarray(Image.open(Path(tmp) / "test-30.jpg"), float)
        assert picture.shape == (1920, 1080, 3)
        red, green, blue = picture[1500:].mean((0, 1))
        assert green > 1.3 * red and green > 1.3 * blue, "grass at the bottom"
        assert 40 < picture.mean() < 160, "neither black nor burnt out"
        print("Blender: ok")
