# Foot3D — Changelog

## 2026-12-22

- Added a film-quality render with Blender (`render/`): one command computes a 1080×1920 video of any replay, from a slow-motion camera around a strike or from the engine's cameras. No graphics card needed.
- Added tactical annotations to the Blender pictures: arrows, lines through players, distances in metres, zones and rings, painted on the grass and hidden behind the players. `render/video.py` computes a video described as a list of shots.

## 2026-12-21

- Replaced the procedural players with real human models: 25 stylised France and Spain heads, 10 generic ones, simulated cloth, printed kits, real hair, beards and skin.
- Running, walking and side steps now come from motion capture. New short-pass, dive and fall poses.
- Shots and long balls now replay a real strike from motion capture: run-up, planted foot, contact and follow-through.
- New stadium with stepped stands, a roof, LED boards, giant screens and an animated crowd that celebrates goals.
- New pitch with sharp lines at any distance, view-dependent mowing stripes and denser 3D grass. The net moves when the ball hits it.
- Added ambient occlusion, depth of field, bloom and sharper shadows, with a **Qualité** menu (automatic by default).
- Moved from three.js r128 to r188, stored in the repo: the pages now work without the Internet.
- Video export: *Ultra* quality by default, and a `--quality` option.

## 2026-12-20

- Added individual facial proportions and hairstyles for all 25 players, a face framing option in the editor and a lower triangle count at match distance.

- Added 25 France and Spain profiles, procedural portraits, named shirts, articulated limbs, goalkeeper equipment and an interactive squad gallery.
- Added three editable highlights with source offsets, freezes, slow motion, a goalkeeper dive and falls. Switching projects seeks the linked video.
- Prefer explicitly assigned keepers when an attacker starts close to the opposite goal. Respect hidden numbers during video export.

- Added local camera tracking from a calibrated frame, with coverage on the timeline, recovery after cuts, undo and JSON export.
- Added a browser regression using generated match footage with known camera motion.

- Fixed disappearing kicks after importing a raw replay and exporting it from the editor.
- Saved calibration landmarks and video timing in the project JSON. Added interpolation between manual camera adjustments.
- Added browser tests for replay and calibration round trips.

Earlier work and implementation notes are in the [development log](DEVLOG.md).
