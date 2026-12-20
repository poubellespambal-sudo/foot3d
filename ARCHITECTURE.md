# foot3d engine architecture

## Player assets and editable highlights

Edit facial landmarks in `engine/src/portrait.js` and hairstyles in `engine/src/hair.js`. They share skull sections in millimetres. Hair locks follow curved paths and attach to the head bone. The face and jersey share a 1024 × 512 texture. In `athlete.js`, two index ranges share the same positions, skin weights and normals. The camera selects the lighter range at 10 m from the head. Model inspection always uses full detail. The gallery test checks each profile, both index ranges and resource disposal.

`engine/src/squads.js` supplies the squad identifiers, kits and appearance parameters. The editor embeds the same catalogue. A match requires a squad key, number and player name to avoid assigning an old appearance to a renamed player. Unmatched players retain seeded defaults. `portrait.js` maps facial features onto a shaped skull. `athlete.js` builds one skinned mesh and one shared face and shirt atlas per actor. Knee and elbow rings blend weights between bones. Separate planes provide contact shadows.

`engine/build.py --studio` assembles `studio-template.html`. The studio and the replay share the skeleton, materials, neutral pose and gait. The studio disposes of the previous model before rendering its replacement. `editor/france-espagne.js` generates ordinary project keys in metres and seconds. Timed entries in `players[].motion` describe optional falls, dives or a striking foot. They affect skeletal animation only. Camera calibration and media are independent of these authored keys.

## How the page is built

`engine/build.py` replaces each `/* include: file.js */` comment in `engine/template.html` with that file from `engine/src/`, then inserts the replay JSON (escaped). The result, `engine/index.html`, is committed. All scripts share one scope so the page works when opened straight from disk. The `--offline` option also embeds three.js r128 and its licence.

## Who does what

| File in `engine/src/` | Role |
| --- | --- |
| `config.js` | Skeleton sizes, cadence limits, kick timing windows, ball radius, shadow budget. |
| `tracks.js` | Sorts samples, binary search, position interpolation, running-phase accumulation. |
| `athlete.js` | Articulated mesh per player, joint weights, printed shirts, accessories, contact shadows. |
| `motion.js` | Pose at a given time, leg inverse kinematics, kick detection, ball spin. |
| `pitch.js` | Pitch texture, fibres, wear, lines, corner flags, grass blades near the camera. |
| `stadium.js` | Stand rings, boxes, lighting, LED boards, sky. |
| `camera.js` | Five camera presets, transitions, label visibility, apparent ball size. |
| `annotations.js` | Tactical annotations and freeze / slow-motion windows. |

The template runs playback, controls, goals, loading and freeing resources. The camera follows positions without changing the tracks. Replay coordinates are in metres; the three.js world is `(x − length/2, z, width/2 − y)`. A player's front is its local +Z axis.

## Rendering and checks

Poses depend on replay time only; only camera transitions use real time. Near the camera the ball keeps its real 11 cm radius; far views enlarge it so its path stays readable. 3D grass blades are only used in low views. One light casts shadows, and rendering stops while paused once the camera has settled.

`tests/viewer.cjs` instruments an in-memory copy of the offline build. It checks the pose after seeking back, foot contact, the strikes, the five cameras, the score, playback effects, portrait mode and reloading. Software rendering catches WebGL errors; it does not tell how smooth it will be on a given GPU.

## The manual editor

`editor/template.html` is one page with no library. `editor/build.py` embeds the viewer (`assemble()` in `engine/build.py`, placeholder left in) as a JavaScript string, so "Voir en 3D" runs the real engine in an `iframe` on the current export.

- **Project**: players have an internal `uid`; the engine id (`H9`, `A12`) is built from team and shirt number at export, so renumbering a player keeps his keys and annotations.
- **Keys**: each player has his own sorted list of `{t, x, y}`. The ball has `{t, owner, x, y, z, loft}`: same owner on both sides of a gap = carried at his feet (0.5 m ahead in his running direction), otherwise a straight flight with a parabola of height `loft` on top.
- **Interpolation** uses cubic Hermite tangents in m/s for players. Binary search finds the surrounding keys. New projects export every 0.1 s and at explicit key times. Raw imports store all samples and keep the original clock in `sourceTimes`. Exporting the same clock avoids shifting kick detection and goal timing. Edited lofts also sample their apex.
- **Calibration**: a homography (8 unknowns) from at least 4 image ↔ pitch pairs, by least squares on the normal equations, image coordinates scaled to about [0, 1]. Its inverse draws the pitch lines and the players back onto the video, which is how you check it. Phase 5 will compute the same matrix automatically.
- **Manual views** use `calib.pairs` and absolute video time `calib.vt` plus earlier adjustments in `calib.views`. Without automatic tracking, matching landmarks interpolate in image space and incompatible sets use the nearest view.
- **Motion estimation** in `editor/camera-motion.js` uses distributed corners, pyramidal Lucas-Kanade flow, a reverse check and RANSAC to estimate translation, zoom and rotation. A projective fit requires stronger evidence. Periodic registration against an older frame reduces accumulated drift.
- **Camera tracking** in `editor/camera-tracking.js` reads a separate local video element in both directions from manual views. It retries failed steps at shorter intervals and stops at unreliable matches. The optional `editor.cameraTrack` stores source dimensions, time bounds, coverage status and segments of pitch landmarks with timestamped image coordinates. Only samples within a segment interpolate. Exact manual views take priority. Changes to markers invalidate tracking. Cancellation leaves the previous result intact.
- **Persistence** includes calibration and video offset in the JSON editor block. Undo, redo and file import also schedule a local save. A pending save is flushed on page hide. Media bytes are never embedded.
- **Regression tests** in `tests/roundtrip.cjs` exercise the editor's file inputs, exported JSON, dense and irregular timestamps, a projected point, page reload and a locally generated video pan.
