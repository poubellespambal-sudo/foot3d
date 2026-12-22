"""Step 1 of the final render: ask the engine page for the scene.

The replay is opened in a hidden Chromium window, exactly like in
engine/export_video.py. Instead of photographing the page, we copy what it
contains (shapes, textures, and the position of every vertex at every picture)
into files that Blender can read. The engine stays the only place that knows
how a player runs or kicks.
"""
import base64
import json
import os
from pathlib import Path
import sys
import tempfile

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "engine"))
from build import build  # noqa: E402

HOOK = "let prev = performance.now();"       # a line of the engine's main script


def computed(frames, i):
    """The picture shown at place i: during a freeze-frame, the last one that was computed."""
    while frames[i].get("repeat"):
        i -= 1
    return i


def export_scene(replay, folder, options, only=None):
    """Write scene.json/.bin, textures, and one .json/.bin per picture. Return the frame list."""
    page_html = build(replay, offline=True)
    if HOOK not in page_html:
        raise RuntimeError("engine/template.html changed: update HOOK in render/export_scene.py")
    code = (HERE / "page_export.js").read_text(encoding="utf-8")
    page_html = page_html.replace(HOOK, code + "\n" + HOOK)
    # Placing the camera must not draw anything: that would take most of the time.
    page_html = page_html.replace("  post.render(R.scene, camera, lensBlur(), t);", "  if (!window.noDrawing) post.render(R.scene, camera, lensBlur(), t);")

    (folder / "poses").mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        path = Path(tmp) / "replay.html"
        path.write_text(page_html, encoding="utf-8")
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"), args=["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        page = browser.new_page(viewport={"width": 200, "height": 340})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        # No live animation: we decide when time moves.
        page.add_init_script("window.requestAnimationFrame = () => 0; window.noDrawing = true;")
        page.goto(path.as_uri())
        page.wait_for_function("!document.getElementById('loading')", timeout=120_000, polling=200)
        if errors:
            raise RuntimeError(f"The engine page failed: {errors[0]}")
        page.evaluate("foot3d.setQuality('ultra')")

        plan = page.evaluate("o => sceneExport.plan(o)", options)
        frames = plan["frames"]
        print(f"  {len(frames)} pictures, {plan['pictures']} to compute, close-up on: {', '.join(plan['heroes']) or 'nobody'}", flush=True)

        only = only and {computed(frames, i) for i in only if i < len(frames)}

        still = page.evaluate("sceneExport.scene()")
        (folder / "scene.json").write_text(json.dumps(still["meta"]), encoding="utf-8")
        (folder / "scene.bin").write_bytes(base64.b64decode(still["data"]))
        for name, data in still["textures"].items():
            (folder / f"{name}.png").write_bytes(base64.b64decode(data))

        for i, frame in enumerate(frames):
            if frame.get("repeat") or (only is not None and i not in only):
                continue
            pose = page.evaluate("i => sceneExport.poses(i)", i)
            (folder / "poses" / f"{i:05d}.json").write_text(json.dumps(pose["info"]), encoding="utf-8")
            (folder / "poses" / f"{i:05d}.bin").write_bytes(base64.b64decode(pose["data"]))
            if i % 25 == 0:
                print(f"  poses {i}/{len(frames)}", flush=True)
        browser.close()
    (folder / "frames.json").write_text(json.dumps(frames), encoding="utf-8")       # written last: "the export is complete"
    return frames
