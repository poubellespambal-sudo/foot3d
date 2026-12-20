const $ = id => document.getElementById(id);
const stage = $('stage');
const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// The renderer outputs sRGB (what screens expect). three.js r128 does its
// lighting maths in "linear" colour, so every CSS-style colour we type has to
// be converted to linear first. C() does that.
const C = hex => new THREE.Color(hex).convertSRGBToLinear();

// A tiny seeded random generator: the crowd, the grass noise and the skin
// tones come out the same every time the page loads.
function rng(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}


// Draw on a 2D canvas, then use it as a texture.
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.encoding = THREE.sRGBEncoding;
  t.anisotropy = ANISO;
  return t;
}

const flat = m => { m.rotation.x = -Math.PI / 2; return m; };
