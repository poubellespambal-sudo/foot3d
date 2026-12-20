# Foot3D — Changelog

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
