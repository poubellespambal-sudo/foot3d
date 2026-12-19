# foot3d

**Turn football match clips into 3D tactical replays — then explain them.**

foot3d takes a short broadcast clip of a football action, works out where every player and the ball are on the pitch, and replays the action in 3D from any angle, with tactical annotations (runs, passing lanes, pressing zones, defensive shape). The replays power a short-form video series breaking down great goals, counter-attacks and defensive recoveries from well-known matches.

> 🚧 Work in progress. The roadmap below shows where the project stands.

---

## Run the replay

Open `engine/index.html` in Chrome, Edge or Firefox (WebGL on). The page loads three.js r128 from the Internet. No server and no Python are needed to watch an action.

- **Space** plays or pauses. Drag the slider to replay a moment.
- **1 to 5** switch between the broadcast, ball, top, goalkeeper and field-level cameras.
- **Terrain** (field camera) follows the player picked in the list. On the example, follow H11 around 5.8 s, then H9 around 6.4 s. Speed 0.25× helps to inspect a strike.
- **A** hides annotations and visual aids. **V** switches to the 9:16 framing. Shirt numbers stay printed when the floating labels are hidden.
- **Ouvrir un replay.json** loads another local action in the format below.

The engine replays recorded positions. Running, footwork and kicking motions are visual estimates; the data still drives where each player is.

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

Options: `--camera tv|follow|top|gk|field`, `--subject` (player for the field camera), `--fps`, `--no-annotations`, `--no-numbers`. Expect a few minutes for a 15-second clip: each frame is rendered and captured one by one, so the result stays smooth on any computer.

### Development

From the repo root, rebuild the page after changing `engine/template.html` or `engine/src/` (Python 3.9+):

```sh
python engine/build.py
python engine/build.py data/example_counter_attack.json -o demo.html
```

To build a fully standalone file and run the Chromium tests, use Node.js and npm. `--offline` embeds three.js and its licence, and uses system fonts.

```sh
npm install --no-save --package-lock=false three@0.128.0 playwright
npx playwright install chromium
python engine/build.py --offline node_modules/three -o Foot3D-Replay.html
node tests/viewer.cjs Foot3D-Replay.html
```

The `CHROMIUM` environment variable can point to a local Chromium executable. The tests use the bundled counter-attack.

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
- [ ] Load a frame from a clip next to a 2D pitch
- [ ] Click to place the 22 players and the ball at a few key moments
- [ ] Export to `replay.json`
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

Optional team fields: `shorts`, `keeper` (goalkeeper shirt colour).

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
