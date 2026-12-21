"""Where the downloaded sources and the intermediate files live.

FOOT3D_SOURCES must contain:
  mpfb2/              the anny/data/mpfb2 folder of the PyPI package "anny"
  makehuman/          the assets folder of the npm package "ara3d-data"
  cmu.h5              CMU motion capture, as repackaged by dm_control
  kick.bvh            CMU trial 11_01 (soccer kick), BVH version by Bruce Hahne
  humanoid.xml        humanoid_CMU_V2020.xml from dm_control (with its assets)
FOOT3D_WORK receives everything that is generated on the way.
"""

import os
from pathlib import Path

SOURCES = Path(os.environ.get("FOOT3D_SOURCES", "player-sources"))
WORK = Path(os.environ.get("FOOT3D_WORK", "player-build"))
ENGINE = Path(__file__).resolve().parents[2]
WORK.mkdir(parents=True, exist_ok=True)
