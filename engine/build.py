"""Embed a replay.json into the engine page.

The engine is one self-contained HTML file (so it opens with a double-click
and can be shared as a single page). This script copies template.html and
puts the replay data inside it.

Usage: python engine/build.py data/example_counter_attack.json
"""
import json
import pathlib
import sys

here = pathlib.Path(__file__).parent
replay_path = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else here.parent / "data" / "example_counter_attack.json")
text = replay_path.read_text(encoding="utf-8")
json.loads(text)  # fail early if the file is not valid JSON
page = (here / "template.html").read_text(encoding="utf-8").replace("__REPLAY_JSON__", text.strip())
(here / "index.html").write_text(page, encoding="utf-8")
print(f"engine/index.html built with {replay_path.name}")
