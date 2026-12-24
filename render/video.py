"""Compute the shots of an edited video, each as its own 1080x1920 MP4.

    python render/video.py render/videos/porro.json
    python render/video.py render/videos/porro.json --shots 10 13 --quality draft
    python render/video.py render/videos/porro.json --shots 10 --at 3.5       (one still, at 3.5 s)

The file lists the shots: which camera, which moment, where it freezes, and
what is drawn on the grass. The shots are then put together, with the voice
and the texts, in an editing program.

Only what changed is computed again. Moving an arrow or changing its colour
takes a few seconds, because the pictures themselves stay the same.
The format is described in render/README.md.
"""
import argparse
import json
import os
from pathlib import Path
import shutil
import sys

from annotate import Annotator, read_replay
from render import APERTURE, QUALITY, compute, deliver

FPS = 25


def shift_time(shot, offset):
    """The file counts from the start of the action. If the replay gets a longer run-up, only "offset" changes."""
    shot = json.loads(json.dumps(shot))
    for key in ("from", "to"):
        if shot.get(key) is not None:
            shot[key] += offset
    for stop in shot.get("stops", []):
        stop["at"] += offset
    for a in shot.get("annotations", []):
        if "path" in a:
            a["path"]["between"] = [t + offset for t in a["path"]["between"]]
    return shot


def main(args):
    video = json.loads(args.video.read_text(encoding="utf-8"))
    replay = (args.video.parent / video["replay"]).resolve()
    names = [s["name"] for s in video["shots"]]
    chosen = [s for s in video["shots"] if not args.shots or s["name"] in args.shots or s["name"].split("-")[0].lstrip("0") in args.shots]
    if not chosen:
        sys.exit(f"No such shot. The file has: {', '.join(names)}")
    folder = args.output or Path("videos") / args.video.stem
    folder.mkdir(parents=True, exist_ok=True)
    for shot in chosen:
        print(f"Shot {shot['name']}", flush=True)
        shot = shift_time(shot, video.get("offset", 0))
        output, camera = folder / f"{shot['name']}.mp4", shot["camera"]
        request = {"montage": True, "camera": camera, "subject": shot.get("subject"), "from": shot["from"], "to": shot.get("to", shot["from"]),
                   "speed": shot.get("speed", 1), "stops": shot.get("stops", []), "fps": FPS}
        if camera == "strike":
            request = {"camera": camera, "subject": shot.get("subject"), "from": shot["from"], "to": None, "fps": FPS}
            if "part" in shot:
                request["part"] = shot["part"]
        aperture = shot.get("aperture", APERTURE.get(camera) if isinstance(camera, str) else None)
        only = [round(t * FPS) for t in args.at] if args.at else None
        files = output.with_suffix(".frames")
        frames, pictures = compute(replay, files, request, args.quality or shot.get("quality", "fast"), aperture=aperture, only=only, blender=args.blender)
        annotator = Annotator(read_replay(replay), files, shot["annotations"], FPS) if shot.get("annotations") else None
        deliver(frames, pictures, output, FPS, only, annotator)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("video", type=Path, help="The list of shots (JSON)")
    parser.add_argument("--shots", nargs="+", help="Only these, by number or name")
    parser.add_argument("--at", type=float, nargs="+", help="Only stills, at these seconds of the shot")
    parser.add_argument("--quality", choices=list(QUALITY), help="Instead of the one written in the file")
    parser.add_argument("-o", "--output", type=Path, help="Folder (default: videos/<name of the file>)")
    parser.add_argument("--blender", default=os.environ.get("BLENDER", "blender"), help="Path to Blender, or to a Python with bpy")
    args = parser.parse_args()
    if not shutil.which(args.blender):
        sys.exit("Blender was not found. Install it from blender.org, then give its path with --blender.")
    main(args)
