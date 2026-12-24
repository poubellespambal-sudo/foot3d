// Distances in metres, times in replay seconds.
const ART = Object.freeze({
  maxCadence: 2.35,                                  // complete strides / second
  strikePower: 15, kickLead: 0.46, kickFollow: 0.52, kickRange: 1.18,
  ballRadius: 0.11,
});

// Graphics presets. "auto" (see quality.js) starts high and steps down when
// frames take too long. The video export always uses "ultra".
const QUALITY = {
  low:    {shadow: 1024, samples: 2, ao: false, dof: false, bloom: false, blades: 0,      kit: .5, ratio: 1,    crowd: .6, extraLights: false},
  medium: {shadow: 2048, samples: 4, ao: false, dof: true,  bloom: true,  blades: 60000,  kit: .5, ratio: 1.25, crowd: .85, extraLights: true},
  high:   {shadow: 4096, samples: 4, ao: true,  dof: true,  bloom: true,  blades: 120000, kit: .5, ratio: 1.5,  crowd: 1,  extraLights: true},
  ultra:  {shadow: 4096, samples: 4, ao: true,  dof: true,  bloom: true,  blades: 200000, kit: 1,  ratio: 2,    crowd: 1,  extraLights: true},
};
let quality = QUALITY.high;

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const u = clamp((x - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
