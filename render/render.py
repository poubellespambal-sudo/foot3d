"""Final render of a shot, computed by Blender: 1080x1920 MP4.

    python render/render.py data/example_counter_attack.json --camera strike
    python render/render.py action.json --camera strike --subject A12 -o videos/frappe.mp4
    python render/render.py action.json --camera tv --from 2 --to 6 --quality fast
    python render/render.py action.json --camera strike --pictures 48          (one still, to check)

Cameras: "strike" is a low slow-motion shot around the strongest kick (of the
subject, if given). The others are the engine's own cameras, with the freezes
and slow motion written in the replay.

If it is interrupted, run the same command again: finished pictures are kept.
To compute the shots of an edited video, with arrows and distances: render/video.py.
See render/README.md for the installation and the computing times.
"""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time

from annotate import save_masks
from export_scene import computed, export_scene
from finish import corners, encode, grade

# size of the computed picture, rays per pixel, rounder shapes. Times: see README.md.
QUALITY = {
    "draft": {"size": [360, 640], "samples": 4, "smoothness": 0},
    "fast": {"size": [720, 1280], "samples": 4, "smoothness": 0},
    "balanced": {"size": [720, 1280], "samples": 8, "smoothness": 0},
    "high": {"size": [1080, 1920], "samples": 20, "smoothness": 1},
}

# How much of the picture is out of focus: the f-number of the lens. None: everything is sharp.
APERTURE = {"strike": 2.2, "field": 2.8, "follow": 5.6, "gk": 8., "tv": None, "top": None}


def blender_command(program):
    """Blender itself, or a Python that has the bpy package."""
    script = str(Path(__file__).resolve().parent / "blender" / "main.py")
    if "python" in Path(program).stem.lower():
        return [program, script]
    return [program, "-b", "--factory-startup", "--python-exit-code", "1", "-P", script, "--"]


def compute(replay, folder, shot, quality="balanced", exposure=-1., aperture=None, only=None, blender="blender"):
    """Export the scene and compute the pictures. What is already in the folder is not done again."""
    request = {"replay": replay.read_text(encoding="utf-8"), "shot": shot}
    marker, listing = folder / "request.json", folder / "frames.json"
    if not marker.exists() or json.loads(marker.read_text(encoding="utf-8")) != request:
        if folder.exists():
            if not marker.exists():
                raise SystemExit(f"{folder} exists and was not made by this program: choose another -o")
            shutil.rmtree(folder)                       # another shot was computed there
        folder.mkdir(parents=True)
        marker.write_text(json.dumps(request), encoding="utf-8")
    frames = json.loads(listing.read_text(encoding="utf-8")) if listing.exists() else None
    pictures = folder / quality

    def missing():
        wanted = {computed(frames, i) for i in (only or range(len(frames))) if i < len(frames)}
        return sorted(i for i in wanted if not ((pictures / f"{i:05d}.png").exists() and (folder / "masks" / f"{i:05d}.png").exists()))
    if frames is None or any(not (folder / "poses" / f"{i:05d}.json").exists() for i in missing()):
        print("  reading the scene from the engine", flush=True)
        frames = export_scene(replay, folder, shot, missing() if frames else only)
    todo = missing()
    if not todo:
        return frames, pictures

    save_masks(folder, todo)
    settings = {**QUALITY[quality], "exposure": exposure, "aperture": aperture, "only": todo, "pictures": quality}
    started = time.time()
    with open(folder / "blender.log", "w", encoding="utf-8") as log:
        process = subprocess.Popen([*blender_command(blender), str(folder), json.dumps(settings)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
        for line in process.stdout:
            log.write(line)
            if line.startswith("  picture") or line.startswith("  scene"):       # Blender itself is very talkative
                print(line, end="", flush=True)
        if process.wait() != 0:
            raise SystemExit(f"Blender stopped with an error, details in {folder / 'blender.log'}")
    print(f"  {len(todo)} pictures in {time.time() - started:.0f} s", flush=True)
    if not only:
        shutil.rmtree(folder / "poses")                 # by far the largest files, and quick to make again
    return frames, pictures


def deliver(frames, pictures, output, fps, only=None, annotator=None):
    """Finished pictures: some stills, or the video."""
    if not only:
        encode(frames, pictures, output, fps, annotator)
        print(f"{output} written")
        return
    for i in only:
        source = computed(frames, min(i, len(frames) - 1))
        still = output.with_name(f"{output.stem}-{i}.jpg")
        picture = grade(pictures / f"{source:05d}.png", corners())
        (annotator.draw(picture, i, source) if annotator else picture).save(still, quality=95)
        print(f"{still} written")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("replay", type=Path)
    parser.add_argument("-o", "--output", type=Path, default=Path("videos/render.mp4"))
    parser.add_argument("--camera", default="strike", choices=["strike", "tv", "follow", "top", "gk", "field"])
    parser.add_argument("--subject", help="Player id, e.g. H9: who strikes, or who the field camera follows")
    parser.add_argument("--from", dest="start", type=float, default=0, help="Start, in replay seconds")
    parser.add_argument("--to", type=float, help="End, in replay seconds (not used by --camera strike)")
    parser.add_argument("--fps", type=int, default=25)
    parser.add_argument("--quality", default="balanced", choices=list(QUALITY))
    parser.add_argument("--exposure", type=float, default=-1., help="Brightness, in photographic stops")
    parser.add_argument("--pictures", help="Only these picture numbers, as stills: 0,30,48")
    parser.add_argument("--blender", default=os.environ.get("BLENDER", "blender"), help="Path to Blender, or to a Python with bpy")
    parser.add_argument("--keep", action="store_true", help="Keep the intermediate files")
    args = parser.parse_args()
    if not shutil.which(args.blender):
        sys.exit("Blender was not found. Install it from blender.org, then give its path with --blender.")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    shot = {"camera": args.camera, "subject": args.subject, "from": args.start, "to": args.to, "fps": args.fps}
    only = [int(n) for n in args.pictures.split(",")] if args.pictures else None
    files = args.output.with_suffix(".frames")
    deliver(*compute(args.replay, files, shot, args.quality, args.exposure, APERTURE[args.camera], only, args.blender), args.output, args.fps, only)
    if not only and not args.keep:
        shutil.rmtree(files)
