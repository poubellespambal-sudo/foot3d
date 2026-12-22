# Final render with Blender

The engine (`engine/`) draws a replay live. This folder computes the same replay as a film would: Blender follows rays of light through the scene, which gives real shadows, skin, hair, grass and lens blur. It is slow (seconds per picture instead of pictures per second), so it is only for the final video. The replay files, the editor and the engine do not change.

## Run it

```sh
python render/render.py data/example_counter_attack.json --camera strike --pictures 30 --quality draft
```

computes one test picture (`videos/render-30.jpg`). Without `--pictures`, the whole shot is computed and written as a 1080×1920 MP4 (`-o` chooses where).

| Option | Meaning |
| --- | --- |
| `--camera strike` | Low, slow-motion shot around the strongest kick. `--subject A12` picks the kicker, `--from 6` ignores the kicks before 6 s. |
| `--camera tv`, `follow`, `field`, `gk`, `top` | The engine's cameras, with the freezes and slow motion of the replay. `--from` and `--to` cut a part of it. |
| `--quality draft`, `fast`, `balanced`, `high` | See the table below. |
| `--pictures 0,30,60` | Only these pictures, as JPG files. Always look at a few before computing a whole shot. |
| `--keep` | Keep the computed pictures (`<output>.frames/`). |

If the computation stops half-way, run the same command again: it continues where it was.

## A whole video, shot by shot

An edited video is a list of shots, each with its camera, its freeze-frames and its arrows. `render/videos/porro.json` is a real one.

```sh
python render/video.py render/videos/porro.json --shots 10 --at 3.5 --quality draft   # one still, 3.5 s after the start of shot 10
python render/video.py render/videos/porro.json --shots 10 13                          # two shots
python render/video.py render/videos/porro.json                                        # all of them
```

Each shot becomes its own MP4 in `videos/porro/`, ready to be put together with the voice and the texts in an editing program. The computed pictures are kept beside it (`.frames` folders, about 1 MB per picture): **changing an annotation takes a few seconds, not a new computation.** Changing the camera, the times or the replay does compute the shot again.

```json
{
  "replay": "../../data/france-espagne-porro.json",
  "offset": 0,
  "shots": [{
    "name": "13-course-de-porro",
    "camera": "tv", "quality": "fast",
    "from": 5.2, "to": 7.7,
    "stops": [{"at": 7.7, "hold": 5.5}],
    "annotations": [{"draw": "measure", "from": "A12", "to": "H6", "color": "red", "start": 0.4}]
  }]
}
```

There are two clocks. `from`, `to`, `at` and `between` are seconds **of the replay**: when it happened. `start` and `end` are seconds **of the shot**: when the viewer sees it, so they can be matched to the voice. If a run-up is added at the beginning of the replay, only `offset` has to change.

| Shot | Meaning |
| --- | --- |
| `camera` | `tv`, `field`, `follow`, `gk`, `top` or `strike` (which has its own slow motion), or a list of places `[{"time": 0, "pos": [90, -27, 31], "look": [91, 26, 0], "fov": 47}]`, in metres on the pitch (*x*, *y*, height). One place: a fixed camera. Several: it glides from one to the next. |
| `subject` | The player filmed by `field` or `strike`. |
| `speed` | `0.5` is half speed. |
| `stops` | Freeze-frames. They cost nothing: one picture is shown again. |
| `aperture` | Blur of the background, as an f-number (small = more blur). |

| `draw` | What it needs |
| --- | --- |
| `arrow` | `from` and `to`: a player (`"A12"`), `"ball"` or a point `[x, y]`. Or `path`: `{"of": "ball", "between": [0.5, 2.4]}` follows the real path. Options: `dashed`, `curve` (0.2 bends it), `height` (3 lifts it into the air). |
| `line` | `players`: a line through them, to show how well they are aligned. |
| `measure` | `from` and `to`: players, points, a group `["H8", "H6"]` (its middle) or `"goal"`. The number is measured in the replay and follows the players. Groups and the goal line are measured along the length of the pitch; `y` says where across it the line is drawn. |
| `zone` | `players` (a band around them), `points`, or `center` and `radius`. |
| `ring` | `player`: a circle at their feet. |

All of them take `color` (`orange`, `white`, `red`, `green`, `yellow` or `#rrggbb`), `start`, `end`, `appear` (how long it takes to be drawn), `label`, `below` (label under its point instead of above) and `shift` (moves the label, in pixels). In a label, `{speed}` is the measured speed of the player in km/h and `{distance}` the measured distance in metres.

## Install

- The packages of the repo: `pip install -r requirements.txt` then `playwright install chromium`.
- Blender 5 ([blender.org](https://www.blender.org/download/)). If the command `blender` is not found, give the path of the program: `--blender "C:\Program Files\Blender Foundation\Blender 5.0\blender.exe"`, or set the `BLENDER` environment variable.
- On a computer without a screen: `pip install bpy` in a separate environment (the version of Python must be exactly the one bpy asks for), then `--blender /path/to/that/python`. This is the way it has been tested, with bpy 5.3.1.

No graphics card is needed.

## Computing times

Measured on 2026-12-22 in a cloud machine with 4 processor cores and no graphics card, on the Porro action. Not measured on a personal computer yet.

| Quality | Picture size, rays per pixel | Close-up (`strike`) | Broadcast camera (`tv`) | For |
| --- | --- | --- | --- | --- |
| `draft` | 360×640, 4 | 3 s | | checking the framing |
| `fast` | 720×1280, 4 | 7 s | 5 s | wide shots |
| `balanced` | 720×1280, 8 | 12 s | 9 s | close-ups |
| `high` | 1080×1920, 20, rounder shapes | 65 to 95 s | | a thumbnail |

Per picture, and there are 25 pictures in a second of video: 3 seconds of close-up in `balanced` take about 15 minutes. All pictures are enlarged to 1080×1920 at the end. Freeze-frames cost nothing, since one picture is shown again. Blender uses about 2.5 GB of memory.

The same kind of cloud machine was twice as slow on another day (10 s instead of 5 for the broadcast camera, 21 s instead of 12 for a close-up in `balanced`): time a few pictures before planning a long computation.

Where the time went at first (40 s per picture), and what was done:

- **The crowd.** Blender updates every object at every picture, and there were 14,000 spectators. They are now grouped in rows of six, repeated around the stadium (`crowd.py`).
- **Rays per pixel.** 20 at first. A denoiser removes the grain, so 8 are enough. With 4, faces get softer and change slightly from one picture to the next: fine from afar, visible in a close-up.
- **Rounder shapes.** Subdividing the close-up player cost 3 s per picture and cannot be seen at this size. Only `high` does it.

## How it works

1. `export_scene.py` opens the engine page in a hidden browser and adds `page_export.js` to it. This script reads the scene from the inside: shapes and textures once, then the position of every vertex of every player at each picture. So a player runs and kicks exactly like in the engine.
2. `blender/main.py` builds the scene in Blender and computes the pictures. `materials.py` describes the surfaces, `players.py` places the players, `hair.py` grows real hair on those close to the camera, `crowd.py`, `pitch.py` and `arena.py` make the rest. This part only uses what comes with Blender (no Pillow, no SciPy).
3. `finish.py` enlarges the pictures to 1080×1920, adds the halo of the floodlights and encodes the video.
4. `annotate.py` draws the arrows in between, without Blender. It knows where the camera was, so it can compute where a point of the pitch lands in the picture: that is what makes a circle look flat on the ground. Then it cuts the outline of the players out of the shape, so that they stand in front of it.

Four things worth knowing:

- **Axes.** three.js has *y* up, Blender has *z* up: `(x, y, z)` becomes `(x, −z, y)`.
- **Motion blur.** The players close to the camera are exported at three instants per picture, a little before, during and after. Blender draws what happens in between.
- **Hair** is grown once on the standing pose, then follows the head as one rigid piece: that is much cheaper than growing it again at each picture.
- **Distances** come from the recorded positions, averaged over one second for speeds, not from the picture. When a player kicks, the animation moves them by a metre or two to meet the ball, and that should not change a measure.
