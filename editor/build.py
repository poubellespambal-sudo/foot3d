"""Assemble the manual editor: editor/template.html + the 3D viewer for the preview.

The viewer page (engine/build.py) is embedded as a JavaScript string with its
__REPLAY_JSON__ placeholder left in; the editor fills it with the current
replay each time "Voir en 3D" is pressed.
"""
import argparse
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "engine"))
from build import assemble  # noqa: E402  (engine/build.py)


def build(offline=None, action=""):
    template = (HERE / "template.html").read_text(encoding="utf-8")
    template = template.replace("/* include: squads.js */", (HERE.parent / "engine/src/squads.js").read_text(encoding="utf-8"))
    for module in ("camera-motion.js", "camera-tracking.js", "france-espagne.js"):
        include = f"/* include: {module} */"
        assert template.count(include) == 1
        template = template.replace(include, (HERE / module).read_text(encoding="utf-8"))
    template = template.replace('data-start=""', f'data-start="{action}"')
    engine = assemble(offline)
    # "<" escaped so the viewer's own </script> tags can't end ours.
    js = json.dumps(engine, ensure_ascii=False).replace("<", r"\u003c")
    marker = "/* ENGINE_HTML */null"
    assert marker in template
    return template.replace(marker, js)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("-o", "--output", type=Path, default=HERE / "index.html")
    parser.add_argument("--offline", type=Path, help="Local three@0.128.0 package directory")
    parser.add_argument("--action", choices=["centre", "penalty", "porro"], default="")
    args = parser.parse_args()
    args.output.write_text(build(args.offline, args.action), encoding="utf-8")
    print(f"{args.output} built")
