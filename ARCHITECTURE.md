# foot3d engine architecture

## Player assets and editable highlights

Each player is one skeleton of 22 bones shared by several skinned meshes: skin, kit, boots, eyes, brows, hair, and gloves for keepers. The body and the kit are the same data for everyone, stored once on the graphics card. What is individual: the head (a list of offsets from the average head), the skin, hair and beard colours, and the printed kit. `engine/assets/README.md` explains where the models come from and how they are prepared.

`engine/src/squads.js` supplies the squad identifiers, kits and appearance parameters. The editor embeds the same catalogue. A match requires a squad key, number and player name to avoid assigning an old appearance to a renamed player. Unmatched players get one of ten generic heads, chosen from a seed. The proportions in `portrait.js` are turned into head shapes when the assets are rebuilt, not when the page opens.

`engine/build.py --studio` assembles `studio-template.html`. The studio and the replay share the skeleton, materials, neutral pose and gait. The studio disposes of the previous model before rendering its replacement. `editor/france-espagne.js` generates ordinary project keys in metres and seconds. Timed entries in `players[].motion` describe optional falls, dives or a striking foot. They affect skeletal animation only. Camera calibration and media are independent of these authored keys.

## How the page is built

`engine/build.py` replaces each `/* include: file.js */` comment in `engine/template.html` with that file from `engine/src/`, then inserts the replay JSON (escaped). The result, `engine/index.html`, is committed. All scripts share one scope so the page works when opened straight from disk. The page also loads `engine/vendor/three.js` (r188) and `engine/assets/players.js`; the `--offline` option embeds both.

## Who does what

| File in `engine/src/` | Role |
| --- | --- |
| `config.js` | Quality levels, cadence limit, kick timing windows, ball radius. |
| `tracks.js` | Sorts samples, binary search, position interpolation. |
| `assets.js` | Unpacks the player models, textures and motion-capture cycles. |
| `athlete.js` | Builds a player: skeleton, meshes, skin, cloth and hair materials, level of detail. |
| `kit.js` | Paints the shirt, shorts, socks and boots on canvases laid out like sewing patterns. |
| `motion.js` | Pose at a given time, leg inverse kinematics, kick detection, ball spin. |
| `pitch.js` | Pitch colour, mowing stripes, lines and wear computed per pixel; 3D grass; corner flags. |
| `goal.js` | Posts and a net that sags, and bulges when the ball hits it. |
| `stadium.js` | Stepped stands, roof, LED boards, screens, floodlights, shadow framing. |
| `crowd.js` | Photographs the 3D players in four poses, then draws about 45,000 spectators with them. |
| `environment.js` | Reflections and ambient light, computed from a small model of the stadium. |
| `camera.js` | Five camera presets, transitions, focus distance, apparent ball size. |
| `post.js` | Camera effects: ambient occlusion, depth of field, bloom, tone mapping, grain. |
| `quality.js` | Applies a quality level, and lowers it when the replay is not smooth. |
| `annotations.js` | Tactical annotations and freeze / slow-motion windows. |

The template runs playback, controls, goals, loading and freeing resources. The camera follows positions without changing the tracks. Replay coordinates are in metres; the three.js world is `(x − length/2, z, width/2 − y)`. A player's front is its local +Z axis.

## Rendering and checks

Poses depend on replay time only; only camera transitions use real time. Near the camera the ball keeps its real 11 cm radius; far views enlarge it so its path stays readable. 3D grass blades are only used in low views. Rendering stops while paused once the camera has settled.

A player's pose has three layers. A timeline computed once per player gives a smoothed speed, heading and stride phase. Captured cycles (walk, jog, run, sprint, back, side) are mixed according to speed and direction, and advance with the distance run, so the feet do not slide. A kick faster than `ART.strikePower` (15 m/s) plays a captured strike instead. The clip is stored relative to the ball, so the engine places the body around the ball at the contact time, and the planted foot does not slide. The difference with the recorded path (about 1 m for Porro, up to 2.5 m for a sprinter) is spread over the two seconds before and after, so distances measured on the kicker at that moment are approximate. Short passes, dives, falls and the look towards the ball are added on top.

The picture goes through `post.js`: the scene is drawn with values brighter than white allowed, effects are applied, then tone mapping brings it back to what a screen can show. Labels are drawn last, on their own layer, to stay sharp. Two floodlights cast shadows; their shadow maps only cover what the camera sees and move by whole shadow pixels, so edges do not shimmer.

`tests/viewer.cjs` instruments an in-memory copy of the offline build. It checks the pose after seeking back, foot contact, the strikes, the five cameras, the score, playback effects, portrait mode and reloading. Software rendering catches WebGL errors; it does not tell how smooth it will be on a given GPU.

## The final render

`render/` turns a replay into a film with Blender. It does not have its own animation: `render/page_export.js` runs inside the engine page and hands over the camera and the position of every vertex, picture by picture. A change of pose or camera in the engine therefore shows in both. Tactical annotations are drawn afterwards by `render/annotate.py`, with the same camera, on the finished pictures: an arrow can move during a freeze-frame and be corrected without computing anything in Blender. `render/video.py` reads the list of shots of a video. Details in [render/README.md](render/README.md).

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
