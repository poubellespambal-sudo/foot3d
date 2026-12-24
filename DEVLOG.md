# Dev log

## 2026-12-19 — Phase 0

- Created the GitHub repo and the README with the roadmap.
- Pushed the first 3D replay engine prototype (engine/) and an example action (data/).
- Next: Python virtual environment, then Phase 1.

## 2026-12-19 — Phase 1: a better-looking engine

- Night stadium: tone mapping (ACES), soft shadows from one key light, striped and textured grass, stands with a crowd, LED boards, floodlights, sky.
- Players are now small athletes with hips, knees, shoulders and elbows. The running animation is driven by the distance run, so the legs match the speed. They face where they run, or the ball when standing.
- The ball has a real ball texture, rolls on the grass, and leaves a glowing trail when it flies.
- New camera: follow-the-ball. New "9:16" button to preview the vertical TikTok framing.
- New annotations: highlight, zone, passing lane, caption, freeze-frame, slow motion (see the README table).
- The engine page is now built from `engine/template.html` with `python engine/build.py data/<file>.json`. A button also opens any replay.json from the computer.
- Next: export the replay as a 1080×1920 video.

## 2026-12-20 — Phase 1: animation and rendering

- Articulated players: shirts with printed numbers, studs, goalkeeper gloves.
- Feet placed on the grass with inverse kinematics; wind-up and follow-through on kicks; the goalkeeper's arm reaches toward the shot.
- Two-tier stadium with boxes and floodlights, multi-scale grass, worn goalmouths.
- New field-level camera that follows a chosen player; tighter broadcast framing.
- Poses and ball spin are the same after seeking (no drift when scrubbing).
- Engine split into modules in `engine/src/`, optional offline build, Chromium tests in `tests/`. The example JSON is unchanged.
- Bug found: a first kick detector mistook H11's first touch at 3.6 s for a strike. Also checking that the ball moves away after the contact fixed it. The test now checks the three strikes kept, at 2.2 s, 5.8 s and 6.4 s.

## 2026-12-20 — Phase 1: video export

- `engine/export_video.py` opens the engine in a hidden Chromium (Playwright), stops its real-time loop, steps the replay by exactly 1/30 s, screenshots the 9:16 stage and pipes each PNG to ffmpeg. Output: 1080×1920 H.264 MP4.
- Why frame by frame: a screen recording drops frames when the computer is slow. Here every frame is rendered, however long it takes.
- The page's frame code moved into a `step(dt)` function, shared by the live loop and the exporter.
- Next: Phase 2, the manual editor, and the first real action.

## 2026-12-20 — Phase 2: manual editor

- New `editor/`: a top-view pitch next to the match clip. Drag players and the ball to place keys every 0.5 s; the editor interpolates between them and exports a replay.json sampled every 0.1 s.
- 4-point calibration (homography) between the video and the pitch: click a player's feet in the video to place him. The projected pitch lines show whether the calibration is right.
- Ball rules: carried by a player, or flying between two keys, optionally lofted.
- "Voir en 3D" previews the action in the real engine. Starts on France – Spain at 58' (players and kit colours to check).
- Engine: `meta.score` sets the score before the action (France 0 – 1 Spain before the 2-0).
- Next: rebuild the 2-0 from the footage, then record the first voice-over.

## 2026-12-20 — Replay import and calibration

The original import kept 16 of 46 ball positions on the counter-attack, moving the ball by up to 4.066 m. Retaining source positions and timestamps reduced the maximum error to zero. The viewer again detected H8 at 2.2 s, H11 at 5.8 s and H9 at 6.4 s. The JSON now includes calibration points, their video timestamps and the video offset. Matching landmarks interpolate between manual camera adjustments.

## 2026-12-20 - Camera tracking in the editor

The editor can now propagate a manual calibration through a moving shot. The browser analyses the local video and stores only landmark coordinates and timing. A second calibration can recover another shot after a cut. The synthetic browser test measures projected positions on the pitch while players move independently of the camera. Real match validation remains open.

## 2026-12-21 — A new graphics engine

- Goal: get close to a football video game. Looked at Unreal Engine first, and stayed with three.js: Unreal needs a powerful graphics card, a multi-gigabyte install, and would have cut the link with the editor and the web page. Most of what makes a game look real is the models, the animation and the light, and those work in a browser.
- Characters from MakeHuman, clothes draped with Blender's cloth simulation, running from the CMU motion-capture database (see `engine/assets/README.md`).
- The dm_control copy of the CMU database contains no football kick, so the first strike was posed by hand. The original database does have some: trial 11_01 now drives shots and long balls. Storing it relative to the ball was the key: the foot meets the ball by construction, and the planted foot stays still.
- Bug found: captured runners limped slightly after being cut into loops. Averaging each step with its mirror image fixed it.
- Bug found: ambient occlusion drew dark bands on the pitch, because it read the depth between two pixels. Reading exactly one pixel, and using that pixel's position, fixed it.
- Not measured yet: speed on a real graphics card. Everything was checked with software rendering.
- Next: watch the three France–Spain actions in the new engine, then record the first video.

## 2026-12-22 — A film-quality render with Blender

- The live engine still looked less good than an old football game. Real-time tricks were not enough, so the final pictures are now computed by Blender, which follows the light. The engine keeps its role: preview, editor, and source of every pose.
- First version: 40 s per picture. Measuring where the time went was the useful step: a third was spent telling Blender about 14,000 spectators, one by one. Grouping them in rows, with fewer rays and no needless subdivision, gives 7 to 12 s for a close-up and 5 to 9 s for the broadcast camera, on 4 processor cores.
- Four rays per pixel are too few for a face: the denoiser invents slightly different details on each picture, and the face trembles. Eight are enough.
- Bug found: the limit between real blades and flat ground showed as a staircase on the pitch. Flat ground reflected the floodlights at low angles, which grass does not do. Removing the reflection and matching the two greens hid it.
- Then the tactical annotations: arrows, lines, zones, rings, distances. They are drawn after Blender, not in it. During a freeze-frame, one picture is computed and the arrow still grows; and moving an arrow takes seconds instead of a new computation. The price is to redo the perspective by hand, which is a few lines of geometry: a point, minus the camera, projected on its three axes and divided by the depth.
- To put a shape behind the players, no depth is needed. What is painted on the ground is behind whatever stands on it, so cutting out their outline is always right.
- The distances are measured in the replay, not written by hand: the video cannot say something that the reconstruction does not show.
- Next: place the 20 s before the switch of play, then compute the remaining shots of the Porro video.

## 2026-12-23 — The whole goal, and the first edited video

- The highlights show the goal in a single shot of 49 s. The camera was solved picture by picture on the lines of the pitch, the players were detected, and each identity was checked by eye on about 60 pictures. This was done with throw-away scripts: a clean version is Phase 3 to 5.
- Measuring changed the story. The hand-placed version suggested a team that had stopped running. In fact five French players ran 253 m in 19 s without winning the ball, one pass put them all behind it, and only then did they walk. The script now says that.
- It also corrected three details: Porro shoots with his right foot, the ball goes in low in the middle of the goal, and Koné does follow him at first.
- New camera: behind the team that attacks. In a portrait picture the length of the pitch goes up the screen, so players are twice as large as with the broadcast camera and passes forward go up.
- `montage.py` edits the video from a list of clips. Each clip has its own clock, starting at zero: lengthening one moves the rest, and nothing gets out of step. The subtitles look for the pauses in the voice and match them with the punctuation, so another recording can replace the first one.
- Next: record the real voice, publish, then start the next action.

## 2026-12-24 — A man's voice, and an ending that loops

- The temporary voice is now Supertonic 3 (voice M3). It reads spelling, not phonetics, so a few names are written the way they sound. A speech recogniser checked the words, line by line.
- The subtitles compared the pauses with the length of the text over the whole recording. A voice that starts fast broke that. They now count only the time spent speaking, and never make a phrase twice as fast as the others.
- The video ends on the picture it starts with, just before the strike. When it plays again, the shot simply continues.
- The voice still sounded chopped. Three causes: very short sentences, each followed by a pause of 0.4 to 0.5 s; one sentence recorded in two halves; an uneven pace. The text now links its sentences, a recording covers a whole idea even when the picture changes, and each one was made six times to keep the steadiest.
- Next: publish, then start the next action.
