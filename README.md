# foot3d

**Turn football match clips into 3D tactical replays — then explain them.**

foot3d takes a short broadcast clip of a football action, works out where every player and the ball are on the pitch, and replays the action in 3D from any angle, with tactical annotations (runs, passing lanes, pressing zones, defensive shape). The replays power a short-form video series breaking down great goals, counter-attacks and defensive recoveries from well-known matches.

> 🚧 Work in progress. The roadmap below shows where the project stands.

---

## Lancer le replay

Ouvrir `engine/index.html` dans Chrome, Edge ou Firefox avec WebGL activé. La page du dépôt charge Three.js r128 sur Internet. Aucun serveur ni environnement Python ne sont nécessaires pour regarder l’action.

- **Espace** lance la lecture ou la met en pause. Le curseur permet de revoir une action.
- **1 à 5** sélectionnent les vues télé, ballon, dessus, gardien et terrain.
- **Terrain** permet de choisir le joueur dans la liste. Sur l’exemple, suivre H11 vers 5,8 s puis H9 vers 6,4 s. La vitesse 0,25× facilite l’inspection de la frappe.
- **A** masque les annotations et les aides visuelles. **V** passe au format 9:16. Les dossards restent imprimés quand les numéros flottants sont masqués.
- **Ouvrir un replay.json** charge une autre séquence locale au format décrit ci-dessous.

Le moteur restitue des positions enregistrées. Les courses, les appuis et les gestes de frappe sont des estimations visuelles. Le joueur suivi reste piloté par les données du replay.

### Développement

Depuis la racine, reconstruire la page après une modification de `engine/template.html` ou de `engine/src/` avec Python 3.9 ou plus récent.

```sh
python engine/build.py
python engine/build.py data/example_counter_attack.json -o demo.html
```

Pour produire un fichier autonome et exécuter les tests Chromium, utiliser Node.js et npm. L’option `--offline` incorpore Three.js et sa licence et utilise les polices système.

```sh
npm install --no-save --package-lock=false three@0.128.0 playwright
npx playwright install chromium
python engine/build.py --offline node_modules/three -o Foot3D-Replay.html
node tests/viewer.cjs Foot3D-Replay.html
```

La variable d’environnement `CHROMIUM` peut aussi pointer vers un exécutable local. Les tests utilisent la contre-attaque fournie par défaut.

Voir [l’architecture](ARCHITECTURE.md), [les étapes](ROADMAP.md), [le journal des versions](CHANGELOG.md) et [les tâches restantes](TODO.md).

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
- [ ] Export as a vertical 1080×1920 video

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
- **Video:** ffmpeg

## Resources

- [roboflow/sports](https://github.com/roboflow/sports): open-source football detection, pitch keypoints and datasets
- [Camera calibration with keypoints (Roboflow)](https://blog.roboflow.com/camera-calibration-sports-computer-vision/)
- [StatsBomb open data](https://github.com/statsbomb/open-data): free event data and 360 freeze frames
- [SkillCorner open data](https://github.com/SkillCorner/opendata): free broadcast tracking data
- [kloppy](https://github.com/PySport/kloppy): loads tracking and event data from many providers
- [FORMA 3D](https://github.com/hassan-hfk/Football_3D_Tactics_Tool): a similar broadcast-to-3D project

## Note on footage

This repository does not include or redistribute match footage. Clips are processed locally, and published videos show only the 3D reconstruction.
