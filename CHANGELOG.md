# Foot3D — Changelog

## 2026-12-20

- Added local camera tracking from a calibrated frame, with coverage on the timeline, recovery after cuts, undo and JSON export.
- Added a browser regression using generated match footage with known camera motion.

- Fixed disappearing kicks after importing a raw replay and exporting it from the editor.
- Saved calibration landmarks and video timing in the project JSON. Added interpolation between manual camera adjustments.
- Added browser tests for replay and calibration round trips.

Earlier work and implementation notes are in the [development log](DEVLOG.md).
