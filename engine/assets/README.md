# Player assets

`players.js` holds everything needed to draw and animate a player, in one compressed block: body, kit, boots, eyes, seven haircuts, 35 head shapes, skin textures and seven motion-capture cycles and one captured strike. `engine/src/assets.js` unpacks it when the page opens. You never need to rebuild it to use the engine.

## Sources and licences

| What | Source | Licence |
| --- | --- | --- |
| Body, face shapes, skeleton | [MakeHuman / MPFB2](https://static.makehumancommunity.org/) through the PyPI package `anny` 0.6.2 | CC0 |
| Skin, eyes, brows, hair, base clothes and shoes | MakeHuman community assets through the npm package `ara3d-data` 1.4.0 | CC0 |
| Walk, jog, run, sprint, back and side steps | [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu), HDF5 version by dm_control | Free to use in any project; the motion data itself may not be resold |
| Shots and long balls | CMU trial 11_01, in the [BVH version](https://github.com/meshula/cmu-mocap) by Bruce Hahne | Same as above |
| `../vendor/three.js` | three.js r188 | MIT |

CMU asks for this sentence: *The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.*

The heads of the France and Spain players are stylised. They come from the hand-written proportions in `engine/src/portrait.js`, not from photos or scans.

## How it is made

The scripts are in `src/`. In order:

| Script | What it does |
| --- | --- |
| `geo.py` | Shapes an athletic MakeHuman body, reduces its skeleton to 22 bones, extracts a T-shirt and leg surfaces. |
| `cloth.py shirt`, `cloth.py shorts` | Drops the fabric on the body with Blender's cloth simulation: this is where the folds come from. |
| `textures.py` | Crops and compresses the pictures. |
| `skel.py`, `retarget.py` | Copies captured motion onto our skeleton, and cuts one clean, looping cycle out of each recording. |
| `strike.py` | Copies the soccer kick onto our skeleton, with the ball at the origin at the moment of contact. |
| `export.py` | Unfolds the kit flat like sewing patterns, adds studs and socks, computes the 35 heads. |
| `pack.mjs` | Makes two lighter versions of each mesh for distant players, stores numbers on 8 or 16 bits, compresses. |

To rebuild (about two minutes), download the sources listed in `src/paths.py`, then from the repo root:

```sh
pip install bpy numpy scipy h5py mujoco pillow opencv-python-headless
npm install --no-save meshoptimizer
export FOOT3D_SOURCES=path/to/sources FOOT3D_WORK=path/to/temporary/folder
cd engine/assets/src
python geo.py && python cloth.py shirt && python cloth.py shorts && python textures.py
python skel.py && python retarget.py && python strike.py && python export.py
cd ../../.. && node engine/assets/src/pack.mjs
```

On Windows PowerShell, replace the `export` line with `$env:FOOT3D_SOURCES="..."; $env:FOOT3D_WORK="..."`. Rebuild after changing face proportions in `portrait.js`.
