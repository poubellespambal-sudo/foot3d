"""Assemble the replay viewer with Python 3, without a JS bundler.

The pages load two large files that sit next to them: vendor/three.js and
assets/players.js. With --offline, both are embedded in the page: one big
file that works anywhere.
"""
import argparse
import json
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent
SAMPLE = HERE.parent / "data" / "example_counter_attack.json"


def assemble(offline=False, template_name="template.html", prefix="", fonts=None):
    """The viewer page, with the __REPLAY_JSON__ placeholder still in it.

    prefix: path from the final page to the engine folder (used by the editor).
    fonts: load the web fonts; by default, everywhere except in offline pages.
    """
    template = (HERE / template_name).read_text(encoding="utf-8")
    page = re.sub(r"/\* include: ([\w-]+\.js) \*/",
                  lambda m: (HERE / "src" / m[1]).read_text(encoding="utf-8"), template)

    def script(match):
        path = match[1]
        if not offline:
            return f'<script src="{prefix}{path}"></script>'
        code = (HERE / path).read_text(encoding="utf-8").replace("</script", r"<\/script")
        return f"<script>\n{code}\n</script>"

    page = re.sub(r'<script src="((?:vendor|assets)/[^"]+)"></script>', script, page)
    if not (not offline if fonts is None else fonts):
        page = re.sub(r'^<link [^>]+>\n', '', page, flags=re.MULTILINE)
    return page


def build(replay=SAMPLE, offline=False, fonts=None):
    text = replay.read_text(encoding="utf-8").strip()
    json.loads(text)
    page = assemble(offline, fonts=fonts)
    # A caption may legitimately contain HTML, including a closing script tag.
    return page.replace("__REPLAY_JSON__", text.replace("<", r"\u003c"))


def offline_argument(parser):
    # An optional value is still accepted (and ignored): it used to be the three.js folder.
    parser.add_argument("--offline", nargs="?", const=True, default=False,
                        help="Embed three.js and the player models: a single standalone file")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("replay", type=Path, nargs="?", default=SAMPLE)
    parser.add_argument("-o", "--output", type=Path, default=HERE / "index.html")
    offline_argument(parser)
    parser.add_argument("--studio", action="store_true", help="Build the interactive player gallery")
    args = parser.parse_args()
    if args.studio and args.output == HERE / "index.html":
        args.output = HERE / "studio.html"
    page = assemble(bool(args.offline), "studio-template.html") if args.studio else build(args.replay, bool(args.offline))
    args.output.write_text(page, encoding="utf-8")
    print(f"{args.output} built")
