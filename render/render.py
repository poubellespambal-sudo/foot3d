"""Final render of a shot, computed by Blender: 1080x1920 MP4.

    python render/render.py data/example_counter_attack.json --camera strike
    python render/render.py action.json --camera strike --subject A12 -o videos/frappe.mp4
    python render/render.py action.json --camera tv --from 2 --to 6 --quality fast
    python render/render.py action.json --camera strike --pictures 48          (one still, to check)

Cameras: "strike" is a low slow-motion shot around the strongest kick (of the
subject, if given). The others are the engine's own cameras, with the freezes
and slow motion written in the replay.

If it is interrupted, run the same command again: finished pictures are kept.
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

from export_scene import computed, export_scene
from finish import corners, encode, grade

# size of the computed picture, rays per pixel, rounder shapes. Times: see README.md.
QUALITY = {
    "draft": {"size": [360, 640], "samples": 4, "smoothness": 0},
    "fast": {"size": [720, 1280], "samples": 4, "smoothness": 0},
    "balanced": {"size": [720, 1280], "samples": 8, "smoothness": 0},
    "high": {"size": [1080, 1920], "samples": 20, "smoothness": 1},
}


def blender_command(program):
    """Blender itself, or a Python that has the bpy package."""
    script = str(Path(__file__).resolve().parent / "blender" / "main.py")
    if "python" in Path(program).stem.lower():
        return [program, script]
    return [program, "-b", "--factory-startup", "--python-exit-code", "1", "-P", script, "--"]


def render(replay, output, shot, quality="balanced", exposure=-1., only=None, blender="blender", keep=False):
    folder = output.with_suffix(".frames")
    request = {"replay": replay.read_text(encoding="utf-8"), "shot": shot, "only": only}
    marker = folder / "request.json"
    if not (folder / "frames.json").exists() or not marker.exists() or json.loads(marker.read_text(encoding="utf-8")) != request:
        if folder.exists():
            if not marker.exists():
                raise SystemExit(f"{folder} exists and was not made by this program: choose another -o")
            shutil.rmtree(folder)                       # another shot was computed there
        folder.mkdir(parents=True)
        marker.write_text(json.dumps(request), encoding="utf-8")
        print("1/3 Reading the scene from the engine", flush=True)
        export_scene(replay, folder, shot, only)
    frames = json.loads((folder / "frames.json").read_text(encoding="utf-8"))

    print(f"2/3 Computing the pictures ({quality})", flush=True)
    pictures = folder / quality
    only = only and sorted({computed(frames, i) for i in only if i < len(frames)})
    settings = {**QUALITY[quality], "exposure": exposure, "camera": shot["camera"], "only": only, "pictures": quality}
    started = time.time()
    with open(folder / "blender.log", "w", encoding="utf-8") as log:
        process = subprocess.Popen([*blender_command(blender), str(folder), json.dumps(settings)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
        for line in process.stdout:
            log.write(line)
            if line.startswith("  picture") or line.startswith("  scene"):       # Blender itself is very talkative
                print(line, end="", flush=True)
        if process.wait() != 0:
            raise SystemExit(f"Blender stopped with an error, details in {folder / 'blender.log'}")
    print(f"  {time.time() - started:.0f} s", flush=True)

    print("3/3 Finishing", flush=True)
    if only:
        for i in only:
            still = output.with_name(f"{output.stem}-{i}.jpg")
            grade(pictures / f"{i:05d}.png", corners()).save(still, quality=95)
            print(f"{still} written")
    else:
        encode(frames, pictures, output, shot["fps"])
        print(f"{output} written")
        if not keep:
            shutil.rmtree(folder)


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
    render(args.replay, args.output, {"camera": args.camera, "subject": args.subject, "from": args.start, "to": args.to, "fps": args.fps},
           args.quality, args.exposure, [int(n) for n in args.pictures.split(",")] if args.pictures else None, args.blender, args.keep)
