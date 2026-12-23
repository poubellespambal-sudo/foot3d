# foot3d

**Turn football match clips into 3D tactical replays — then explain them.**

foot3d takes a short broadcast clip of a football action, works out where every player and the ball are on the pitch, and replays the action in 3D from any angle, with tactical annotations (runs, passing lanes, pressing zones, defensive shape). The replays power a short-form video series breaking down great goals, counter-attacks and defensive recoveries from well-known matches.

> 🚧 Work in progress. The roadmap below shows where the project stands.

---

## Run the replay

Open `engine/index.html` in Chrome, Edge or Firefox (WebGL on). Keep the whole folder: the page loads `engine/vendor/three.js` and `engine/assets/players.js`. No server, no Python and no Internet are needed to watch an action.

- **Space** plays or pauses. Drag the slider to replay a moment.
- **1 to 5** switch between the broadcast, ball, top, goalkeeper and field-level cameras.
- **Terrain** (field camera) follows the player picked in the list. On the example, follow H11 around 5.8 s, then H9 around 6.4 s. Speed 0.25× helps to inspect a strike.
- **A** hides annotations and visual aids. **V** switches to the 9:16 framing. Shirt numbers stay printed when the floating labels are hidden.
- **Qualité** sets the graphics level. *Auto* starts from what the graphics card can probably do, and steps down if the replay is not smooth. Use *Ultra* for screenshots on a good card.
- **Ouvrir un replay.json** loads another local action in the format below.

The engine replays recorded positions. Running comes from motion capture, kicks and dives are posed by hand; both are visual estimates and the data still drives where each player is.

## Build an action by hand: the editor

Open `editor/index.html` in Chrome, Edge or Firefox. The original formation remains available. Under **Nouveau**, choose **19′** for Cucurella’s cross and the Digne–Yamal duel, **21′** for Oyarzabal’s penalty, or **57′** for Porro’s goal, from Laporte’s first pass to the net (49 s). The menu shows the running match clock. Press **Voir en 3D**, then **Lecture**. Open **Modèles 3D** to inspect an actor. JSON exports retain the editable keys.

The first two are manually staged excerpts, with estimated positions, ball heights and movements outside the broadcast frame. For the third, the camera was solved on the lines of the pitch and the players measured five times per second: 0.3 to 0.6 m of error, except for players outside the frame, who are estimated (listed at the top of `editor/porro.js`). The video offsets (74, 134, 343 seconds) refer to the supplied highlights only. Load the same file locally to compare. Neither the footage nor tracking data from a provider ships with the project. Verify distances against calibrated frames before quoting them.

### Player studio

Open `engine/studio.html` for the gallery. In the replay, select **Modèles 3D → Visage**, then pick a player and viewing angle. **Vue télé** returns to the match.

After editing `engine/src/`, regenerate all three pages with `python engine/build.py`, `python engine/build.py --studio` and `python editor/build.py`. Commit the rebuilt pages with the sources.

Build the standalone gallery and an editor that starts with the Porro action on first launch. A saved project takes priority.

```sh
python engine/build.py --studio --offline -o Foot3D-Effectifs.html
python editor/build.py --offline --action porro -o Foot3D-Editeur.html
node tests/studio.cjs Foot3D-Effectifs.html
node tests/france-espagne.cjs Foot3D-Editeur.html
```

Open the gallery in Chrome or Edge. Select **France** or **Espagne**, pick a name and drag the model to rotate. **Maillot** and **Visage** change framing. **Course** runs the replay animation. The 25 stylised profiles cover the players in these excerpts across both halves.

### Editing a clip

1. **Load the clip** (or a screenshot) on the left. It stays on your computer. Go to the start of the action and press **Caler t = 0 ici**: the replay clock now follows the video.
2. **Calibrate**: click a clear point in the video (a corner of the box, the penalty spot…), then the same point on the pitch, where it snaps to the markings. Four points that are not on one line are enough. The pitch lines are then drawn over the video: if they sit on the real lines, the calibration is right.
3. **Follow the camera**. Set the replay duration and video offset, then click **Suivre la caméra**. The browser tracks the pitch in both directions from the calibrated frame. Check that the blue lines follow the pitch during pans and zooms. Green marks covered intervals. For orange intervals, use **Voir la coupure**, calibrate a clear frame in the missing shot and click **Relancer le suivi**. Fast cuts, blur or too few visible details can interrupt tracking or cause drift. Editing markers clears the automatic result. **Retirer le suivi** keeps your manual views and restores interpolation between matching landmarks.
4. **Point**. Select a player and click his feet in the video. The next player is selected automatically.
5. **Step** 0.5 s with the right arrow key and repeat. Players off camera: drag them on the pitch.
6. **Ball**: drop it on a player and he carries it. Between two different players it flies in a straight line; the *vol lobé* field lifts it into a lofted pass.
7. Draw arrows and zones, add highlights, lanes, captions, freezes and slow motion, then **Voir en 3D** and **Exporter replay.json**.

You only place *keys*. Players follow cubic Hermite splines between keys. New projects export on a 0.1 s grid plus the exact key times. When importing a replay without editor data, the editor keeps the source timestamps and positions of both the players and the ball. A 0.5 s keyboard step only changes the playhead.

The `editor` block includes the keys, video offset, calibration landmarks and automatic camera samples. Reopen the JSON and load the same source media at the same resolution to recover the overlay. Media stays local. Older JSON files that omitted the calibration still open, but missing points must be placed again.

Rebuild the page after changing `editor/template.html` or the engine: `python editor/build.py` (add `--offline` for a standalone file; test it with `node tests/editor.cjs <file>`).

Rebuild after editing the camera scripts as well. Run the tests with Node and Playwright. The camera test generates a synthetic video and needs FFmpeg with libvpx on the PATH or its executable path in the `FFMPEG` environment variable. Use a disposable output directory for the exported sample.

```sh
python editor/build.py --offline -o Foot3D-Editor.html
node tests/editor.cjs Foot3D-Editor.html
node tests/camera.cjs Foot3D-Editor.html
node tests/roundtrip.cjs Foot3D-Editor.html roundtrip.json
python engine/build.py roundtrip.json --offline -o roundtrip.html
node tests/viewer.cjs roundtrip.html
```

### Export a video

`engine/export_video.py` renders the action frame by frame and writes a vertical 1080×1920 MP4 (H.264, 30 fps), with the score, captions, freeze-frames and slow motion. Once, in the virtual environment:

```sh
pip install -r requirements.txt
playwright install chromium
```

Then, from the repo root:

```sh
python engine/export_video.py                                   # example action, broadcast camera
python engine/export_video.py data/my_action.json -o videos/my_action.mp4 --camera field --subject H9
```

Options: `--quality low|medium|high|ultra`, `--camera tv|follow|top|gk|field`, `--subject` (player for the field camera), `--fps`, `--no-annotations`, `--no-numbers`. The export uses the *Ultra* quality. With a graphics card, expect a few minutes for a 15-second clip; without one, expect most of an hour, or use `--quality low` for a draft. Each frame is rendered and captured one by one, so the result stays smooth on any computer.

### Film-quality render

`render/render.py` computes the same action with Blender (real shadows, skin, hair, grass and lens blur). It takes about ten seconds per picture on four processor cores and needs no graphics card. See [render/README.md](render/README.md).

```sh
python render/render.py data/example_counter_attack.json --camera strike -o videos/strike.mp4
python render/video.py render/videos/porro.json              # all the shots of a video, with arrows and distances
python render/montage.py render/videos/porro-montage.json    # the edited video: voice, subtitles, figures, sound
```

### Development

From the repo root, rebuild the page after changing `engine/template.html` or `engine/src/` (Python 3.9+):

```sh
python engine/build.py
python engine/build.py data/example_counter_attack.json -o demo.html
```

To build a fully standalone file and run the Chromium tests, use Node.js and npm. `--offline` embeds three.js and the player models (about 9 MB), and uses system fonts.

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
python engine/build.py --offline -o Foot3D-Replay.html
node tests/viewer.cjs Foot3D-Replay.html
```

The `CHROMIUM` environment variable can point to a local Chromium executable. The tests use the bundled counter-attack.

Characters come from MakeHuman (CC0) and running from the CMU motion-capture database: see [engine/assets/README.md](engine/assets/README.md) for the sources and licences.

See also [ARCHITECTURE.md](ARCHITECTURE.md) (how the engine is organised) and [TODO.md](TODO.md) (known issues).

## How it works

```
broadcast clip
   │
   ├─ 1. detect players, goalkeepers, referees and the ball in each frame
   ├─ 2. track each player across frames (stable IDs)
   ├─ 3. split players into the two teams (jersey colours)
   ├─ 4. find the pitch lines and compute the camera → pitch homography
   ├─ 5. project every player onto real pitch coordinates (metres)
   ├─ 6. clean up: smoothing, missing players, ball gaps
   │
   ▼
replay.json  ──►  3D replay engine (three.js)  ──►  annotated vertical video (1080×1920)
```

Steps 1–6 are the automatic pipeline. Until it works, `replay.json` can be written by hand with the manual editor, so the 3D engine and the videos don't have to wait for the computer vision.

---

## Roadmap

Each phase ends with a concrete result you can see.

### Phase 0 — Setup
- [x] Create the GitHub repo and this README
- [x] Learn the Git basics: `clone`, `add`, `commit`, `push`
- [x] Set up a Python virtual environment and a `requirements.txt`
- [x] Start a `DEVLOG.md`: what worked, what broke, screenshots

**Done when:** the repo is online and the first commit is pushed.

### Phase 1 — 3D replay engine (manual input)
- [x] Pitch to scale (105 × 68 m) in three.js, in a night stadium (shadows, stands, floodlights)
- [x] Players and ball loaded from a `replay.json` file (format below), with running animation
- [x] Smooth movement between keyframes (Catmull-Rom interpolation)
- [x] Camera presets: broadcast view, top view, goalkeeper view, follow-the-ball, player-level tracking
- [x] Annotations: arrows, highlighted zones, passing lanes, freeze-frame, slow motion
- [x] Articulated players with footwork (inverse kinematics) and kicking motions
- [x] Export as a vertical 1080×1920 video, in sync with the annotations
- [ ] Check receptions, dribbles and dives on more than one action

**Done when:** a hand-written 10-second action plays in 3D and exports as a video.

### Phase 2 — Manual editor + first videos
- [x] Load a frame from a clip next to a 2D pitch
- [x] Click to place the 22 players and the ball at a few key moments (with a 4-point calibration to click players' feet on the video)
- [x] Export to `replay.json`, with a 3D preview in the editor
- [x] Rebuild Porro’s final combination with Olmo and the finish
- [x] Reconstruct and verify the preceding possession separately
- [ ] Produce and publish the first 3 videos

**Done when:** a real action goes from clip to published video in under 2 hours.

### Phase 3 — Detection and tracking
- [ ] Run a pretrained football detection model on a clip (players, goalkeepers, referees, ball)
- [ ] Track players across frames with ByteTrack
- [ ] Draw boxes and IDs on the video to check the result

**Done when:** a clip comes out with a stable ID box on every visible player.

### Phase 4 — Team classification
- [ ] Cut out each player and cluster them by jersey colour (k-means to start)
- [ ] Handle goalkeepers and referees separately
- [ ] Try image embeddings if colours aren't enough

**Done when:** every tracked player is coloured by team, with few errors.

### Phase 5 — Pitch calibration
- [ ] Detect the pitch keypoints (corners, penalty boxes, centre circle…)
- [ ] Compute the homography for each frame
- [ ] Project each player's feet onto pitch coordinates
- [ ] Show a 2D "radar" view synced with the video

**Done when:** the radar view moves in step with the broadcast clip.

### Phase 6 — The ball
- [ ] Detect the ball (small, fast, often hidden)
- [ ] Fill the gaps by interpolation
- [ ] Simple possession rule: closest player to the ball

**Done when:** the ball's path on the radar looks right on a full action.

### Phase 7 — Clean-up and connection to the 3D engine
- [ ] Smooth positions (Savitzky–Golay or Kalman filter)
- [ ] Handle players the camera doesn't show (estimate or fill in by hand)
- [ ] Tool to fix ID switches
- [ ] Export to the same `replay.json` as Phase 1

**Done when:** clip in → 3D replay out, with only light manual fixes.

### Phase 8 — Extras
- [x] Procedural body poses, printed kits and goalkeeper reactions
- [ ] Poses tracked from real footage
- [ ] Automatic camera direction
- [ ] Side-by-side: broadcast clip vs 3D replay

---

## Replay format

Coordinates are in metres. The origin is the bottom-left corner of the pitch: `x` runs along the length (0–105), `y` along the width (0–68), and `z` is the ball's height.

```json
{
  "meta": { "title": "Example action", "fps": 25, "pitch": { "length": 105, "width": 68 } },
  "teams": {
    "home": { "name": "Team A", "color": "#1f4ed8" },
    "away": { "name": "Team B", "color": "#dc2626" }
  },
  "frames": [
    {
      "t": 0.0,
      "ball": [52.5, 34.0, 0.0],
      "players": [
        { "id": "H9", "team": "home", "x": 60.1, "y": 30.2 },
        { "id": "A4", "team": "away", "x": 62.8, "y": 31.0 }
      ]
    }
  ],
  "annotations": [
    { "type": "arrow", "from": [60.1, 30.2], "to": [78.0, 22.5], "start": 1.2, "end": 2.5 }
  ]
}
```

### Annotation types

Every annotation has a `type`. Times (`start`, `end`, `t`) are in replay seconds; positions are pitch metres.

| type | fields | what it shows |
|---|---|---|
| `arrow` | `from`, `to`, `start`, `end`, optional `style` (`"pass"` solid yellow, `"run"` dashed white), `curve` (0 = straight, ±0.2 = bent), `color` | an arrow that grows on the grass |
| `highlight` | `player`, `start`, `end`, optional `label`, `color` | a pulsing ring under a player, with a label above the head |
| `zone` | `shape: "circle"` + `center`, `radius`, or `shape: "polygon"` + `points`; `start`, `end`, optional `label`, `color` | a highlighted area |
| `lane` | `from` and `to` (player ids), `start`, `end` | a dashed passing lane that follows both players |
| `text` | `text`, `start`, `end` | a caption at the bottom of the screen |
| `freeze` | `t`, `duration` (real seconds) | playback stops at `t` (freeze-frame) |
| `slowmo` | `start`, `end`, `rate` (0.4 = 40 % speed) | slow motion |

Optional team fields: `shorts`, `keeper` (goalkeeper shirt colour), `players` (`[{ "id": "A12", "name": "Porro" }]`, used by the editor). Optional `meta.score`: the score before the action, as `[home, away]`.

---

## Planned repo structure

```
foot3d/
├── engine/     # 3D replay engine (three.js)
├── editor/     # manual placement tool
├── vision/     # Python pipeline: detection, tracking, teams, homography
├── data/       # sample replay files (no match footage)
├── docs/       # notes and specs
└── DEVLOG.md
```

## Tech stack

- **Vision:** Python, OpenCV, a YOLO-family detector, ByteTrack, NumPy
- **3D:** JavaScript, three.js
- **Video:** Playwright (headless Chromium) + ffmpeg

## Resources

- [roboflow/sports](https://github.com/roboflow/sports): open-source football detection, pitch keypoints and datasets
- [Camera calibration with keypoints (Roboflow)](https://blog.roboflow.com/camera-calibration-sports-computer-vision/)
- [StatsBomb open data](https://github.com/statsbomb/open-data): free event data and 360 freeze frames
- [SkillCorner open data](https://github.com/SkillCorner/opendata): free broadcast tracking data
- [kloppy](https://github.com/PySport/kloppy): loads tracking and event data from many providers
- [FORMA 3D](https://github.com/hassan-hfk/Football_3D_Tactics_Tool): a similar broadcast-to-3D project

## Note on footage

This repository does not include or redistribute match footage. Clips are processed locally, and published videos show only the 3D reconstruction.
