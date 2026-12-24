"""Export a replay as a vertical 1080x1920 MP4 video.

How it works:
1. build.py puts the replay into the engine page (a temporary HTML file).
2. Playwright opens that page in a hidden Chromium window, in 9:16 mode.
3. The page's real-time loop is stopped. We advance the replay by exactly
   1/fps second, take a screenshot of the stage, and repeat. Slow motion and
   freeze-frames from the annotations are played like in the browser.
4. Each screenshot is piped into ffmpeg, which encodes an H.264 MP4.

Because frames are rendered one by one, the video is smooth even if the
computer cannot draw 30 frames per second in real time.

Usage (from the repo root, inside the venv):
    python engine/export_video.py
    python engine/export_video.py data/example_counter_attack.json -o videos/action.mp4 --camera tv
"""
import argparse
import os
import subprocess
import tempfile
from pathlib import Path

import imageio_ffmpeg
from playwright.sync_api import sync_playwright

from build import SAMPLE, build, offline_argument

# The 9:16 stage is 450x800 CSS pixels; a device scale of 2.4 gives 1080x1920.
STAGE_W, STAGE_H, SCALE = 450, 800, 2.4

# Applied only during export: exact stage size, square corners, no UI around it.
EXPORT_CSS = f"""
#stage.vert {{ width: {STAGE_W}px !important; height: {STAGE_H}px !important; border-radius: 0 !important; }}
header, .bar, .keys, details, #err {{ display: none !important; }}
main {{ padding: 0 !important; }}
"""


def export(replay, output, camera="tv", fps=30, subject=None, annotations=True,
           numbers=True, intro=0.5, outro=1.5, offline=False, quality="ultra"):
    # The temporary page holds everything: the engine, three.js and the player models.
    page_html = build(replay, offline=True, fonts=not offline)
    with tempfile.TemporaryDirectory() as tmp:
        page_path = Path(tmp) / "replay.html"
        page_path.write_text(page_html, encoding="utf-8")

        ffmpeg = subprocess.Popen(
            [imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error",
             "-f", "image2pipe", "-framerate", str(fps), "-i", "-",   # PNG frames on stdin
             "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18",   # quality H.264
             "-movflags", "+faststart", str(output)],                 # plays before full download
            stdin=subprocess.PIPE)

        with sync_playwright() as pw:
            # SwiftShader is a software WebGL fallback, used if no GPU is available.
            browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"), args=["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
            page = browser.new_page(viewport={"width": 600, "height": 1000}, device_scale_factor=SCALE)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(page_path.as_uri())
            page.wait_for_function("window.foot3d && !document.getElementById('loading')", timeout=120_000)
            if errors:
                raise RuntimeError(f"The engine page failed: {errors[0]}")
            # Set the view like a user would, by clicking the page's own buttons.
            page.click("#tVert")
            if not annotations:
                page.click("#tAnn")
            if not numbers and page.get_attribute("#tNum", "aria-pressed") == "true":
                page.click("#tNum")
            page.click(f'[data-cam="{camera}"]')
            if subject:
                page.select_option("#subject", subject)
            page.add_style_tag(content=EXPORT_CSS)
            page.evaluate("foot3d.setQuality('" + quality + "'); foot3d.startExport(); foot3d.seek(0)")

            stage = page.locator("#stage")
            dt = 1 / fps

            def frame():
                page.evaluate(f"foot3d.step({dt})")
                # animations="disabled" finishes CSS fades at once, so captions
                # look the same whatever the speed of the computer.
                ffmpeg.stdin.write(stage.screenshot(animations="disabled"))

            # seek() put the camera in place; two frames warm up the graphics card.
            for _ in range(2):
                page.evaluate(f"foot3d.step({dt})")
            for _ in range(round(intro * fps)):
                frame()
            page.evaluate("foot3d.setPlaying(true)")
            count = 0
            while page.evaluate("foot3d.playing"):
                frame()
                count += 1
                if count % fps == 0:
                    print(f"  {count // fps} s of video rendered", flush=True)
            for _ in range(round(outro * fps)):
                frame()
            browser.close()

        ffmpeg.stdin.close()
        if ffmpeg.wait() != 0:
            raise RuntimeError("ffmpeg could not encode the video")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Export a replay as a 1080x1920 MP4.")
    parser.add_argument("replay", type=Path, nargs="?", default=SAMPLE)
    parser.add_argument("-o", "--output", type=Path, default=Path("videos/replay.mp4"))
    parser.add_argument("--camera", default="tv", choices=["tv", "follow", "top", "gk", "field"])
    parser.add_argument("--subject", help="Player id to follow with --camera field, e.g. H9")
    parser.add_argument("--fps", type=int, default=30)
    parser.add_argument("--no-annotations", action="store_true")
    parser.add_argument("--no-numbers", action="store_true")
    parser.add_argument("--quality", default="ultra", choices=["low", "medium", "high", "ultra"],
                        help="Lower it for a quick draft on a computer without a graphics card")
    offline_argument(parser)
    args = parser.parse_args()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    export(args.replay, args.output, args.camera, args.fps, args.subject,
           not args.no_annotations, not args.no_numbers, offline=bool(args.offline), quality=args.quality)
    print(f"{args.output} written")
