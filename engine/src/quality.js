// Graphics quality. "auto" starts from what the graphics card seems able to do,
// then steps down if the replay is not smooth. The choice is remembered.
const LEVELS = ['low', 'medium', 'high', 'ultra'];
let qualityChoice = 'auto';
try { qualityChoice = localStorage.getItem('foot3d-quality') || 'auto'; } catch { /* private window, or a sandboxed page */ }
if (qualityChoice !== 'auto' && !QUALITY[qualityChoice]) qualityChoice = 'auto';

function firstGuess() {
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return 'low';
  return matchMedia('(pointer: coarse)').matches || /mali|adreno|powervr/i.test(name) ? 'medium' : 'high';
}
const pixelRatio = () => manualClock ? devicePixelRatio : Math.min(devicePixelRatio, quality.ratio);
function setQuality(choice, remember = true) {
  qualityChoice = choice;
  const kit = quality.kit;
  quality = QUALITY[choice === 'auto' ? firstGuess() : choice];
  if (remember) try { localStorage.setItem('foot3d-quality', choice); } catch { /* not saved, still applied */ }
  $('quality').value = choice;
  applyQuality();
  if (R && quality.kit > kit) load(R.data, t);                // sharper shirts need new pictures
}
function applyQuality() {
  if (!R) return;
  applyLightQuality();
  R.blades.mesh.geometry.instanceCount = quality.blades;
  R.crowd.mesh.geometry.instanceCount = Math.round(R.crowd.total*quality.crowd);
  resize();
}
// Called at each real-time frame: too many slow frames, one level less.
const pace = {slow: 0, n: 0};
function watchPace(dt) {
  if (qualityChoice !== 'auto' || !playing || document.hidden) return;
  pace.n++; if (dt > 1/27) pace.slow++;
  if (pace.n < 45) return;
  const level = LEVELS.indexOf(Object.keys(QUALITY).find(k => QUALITY[k] === quality));
  if (pace.slow > 30 && level > 0) { quality = QUALITY[LEVELS[level-1]]; applyQuality(); }
  pace.n = pace.slow = 0;
}
