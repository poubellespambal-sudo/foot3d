"""Assemble the replay viewer with Python 3, without a JS bundler."""
import argparse
import json
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent
SAMPLE = HERE.parent / "data" / "example_counter_attack.json"


def assemble(offline=None, template_name="template.html"):
    """The viewer page, with the __REPLAY_JSON__ placeholder still in it."""
    template = (HERE / template_name).read_text(encoding="utf-8")
    page = re.sub(r"/\* include: ([\w-]+\.js) \*/",
                  lambda m: (HERE / "src" / m[1]).read_text(encoding="utf-8"), template)
    if offline:
        three = (offline / "build" / "three.min.js").read_text(encoding="utf-8")
        license_text = (offline / "LICENSE").read_text(encoding="utf-8")
        page = re.sub(r'^<link [^>]+>\n', '', page, flags=re.MULTILINE)
        page = re.sub(r'<script src="[^"]+/three.min.js"></script>',
                      lambda _: f"<script>/*{license_text}*/\n{three}\n</script>", page)
    return page


def build(replay=SAMPLE, offline=None):
    text = replay.read_text(encoding="utf-8").strip()
    json.loads(text)
    page = assemble(offline)
    # A caption may legitimately contain HTML, including a closing script tag.
    return page.replace("__REPLAY_JSON__", text.replace("<", r"\u003c"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("replay", type=Path, nargs="?", default=SAMPLE)
    parser.add_argument("-o", "--output", type=Path, default=HERE / "index.html")
    parser.add_argument("--offline", type=Path, help="Local three@0.128.0 package directory")
    parser.add_argument("--studio", action="store_true", help="Build the interactive player gallery")
    args = parser.parse_args()
    if args.studio and args.output == HERE / "index.html":
        args.output = HERE / "studio.html"
    page = assemble(args.offline, "studio-template.html") if args.studio else build(args.replay, args.offline)
    args.output.write_text(page, encoding="utf-8")
    print(f"{args.output} built")
