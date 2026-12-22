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
| `--keep` | Keep the intermediate files (`<output>.frames/`, 4 MB per picture). |

If the computation stops half-way, run the same command again: it continues where it was.

Not there yet: captions, arrows, zones and the score. They have to be drawn over the pictures afterwards.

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

Per picture, and there are 25 pictures in a second of video: 3 seconds of close-up in `balanced` take about 15 minutes. All pictures are enlarged to 1080×1920 at the end. Freeze-frames cost nothing, since one picture is shown again. Everything uses less than 8 GB of memory.

Where the time went at first (40 s per picture), and what was done:

- **The crowd.** Blender updates every object at every picture, and there were 14,000 spectators. They are now grouped in rows of six, repeated around the stadium (`crowd.py`).
- **Rays per pixel.** 20 at first. A denoiser removes the grain, so 8 are enough. With 4, faces get softer and change slightly from one picture to the next: fine from afar, visible in a close-up.
- **Rounder shapes.** Subdividing the close-up player cost 3 s per picture and cannot be seen at this size. Only `high` does it.

## How it works

1. `export_scene.py` opens the engine page in a hidden browser and adds `page_export.js` to it. This script reads the scene from the inside: shapes and textures once, then the position of every vertex of every player at each picture. So a player runs and kicks exactly like in the engine.
2. `blender/main.py` builds the scene in Blender and computes the pictures. `materials.py` describes the surfaces, `players.py` places the players, `hair.py` grows real hair on those close to the camera, `crowd.py`, `pitch.py` and `arena.py` make the rest. This part only uses what comes with Blender (no Pillow, no SciPy).
3. `finish.py` enlarges the pictures to 1080×1920, adds the halo of the floodlights and encodes the video.

Three things worth knowing:

- **Axes.** three.js has *y* up, Blender has *z* up: `(x, y, z)` becomes `(x, −z, y)`.
- **Motion blur.** The players close to the camera are exported at three instants per picture, a little before, during and after. Blender draws what happens in between.
- **Hair** is grown once on the standing pose, then follows the head as one rigid piece: that is much cheaper than growing it again at each picture.
