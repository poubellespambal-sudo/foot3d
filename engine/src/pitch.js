// The pitch. Colour, mowing stripes, wear and painted lines are computed by the
// graphics card for each pixel, instead of being painted on a big picture: they
// stay sharp from any distance. The same code colours the 3D blades, so they
// always match the ground below them, white lines included.
const GROUND_GLSL = `
uniform sampler2D noiseMap; uniform vec2 pitchSize;
float segment(vec2 p, vec2 a, vec2 b){ vec2 d = b-a; return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.)); }
float box(vec2 p, vec2 c, vec2 h){ vec2 q = abs(p-c)-h; return abs(length(max(q,0.))+min(max(q.x,q.y),0.)); }
// Distance (m) to the middle of the nearest painted line. q: metres from the centre spot.
float lineDistance(vec2 q){
  vec2 h = pitchSize*.5, p = abs(q);                       // the pitch is symmetrical
  float d = box(p, vec2(0.), h);
  d = min(d, p.y < h.y ? p.x : 9.);
  float r = length(p);
  d = min(d, abs(r-9.15)); d = min(d, max(r-.12, 0.));
  d = min(d, box(p, vec2(h.x, 0.), vec2(16.5, 20.16)));
  d = min(d, box(p, vec2(h.x, 0.), vec2(5.5, 9.16)));
  float s = length(p-vec2(h.x-11., 0.));
  d = min(d, max(s-.12, 0.));
  if (p.x < h.x-16.5) d = min(d, abs(s-9.15));
  if (p.x < h.x && p.y < h.y) d = min(d, abs(length(p-h)-1.));
  if (p.x > h.x+.06 || p.y > h.y+.06) d = 9.;
  return d;
}
// Mowing direction of the band under q: +1 or -1.
float mowing(vec2 q){ return sin((q.x+pitchSize.x*.5)/pitchSize.x*18.*3.14159265) > 0. ? 1. : -1.; }
vec3 groundColour(vec2 q, vec3 eyeDir, float soft){
  vec4 a = texture2D(noiseMap, q/41.), b = texture2D(noiseMap, q/9.3+.37);
  float edge = (q.x+pitchSize.x*.5)/pitchSize.x*18.;
  float cut = min(fract(edge), 1.-fract(edge))*pitchSize.x/18.;
  // Grass leaning away from you shines, grass leaning towards you looks dark.
  float lean = mowing(q)*smoothstep(0., .05+soft, cut);
  float shine = lean*(.055+.16*eyeDir.z*(.35+.65*(1.-abs(eyeDir.y))));
  vec3 c = mix(vec3(.041,.108,.018), vec3(.071,.150,.026), a.r*.55+b.g*.45);
  c = mix(c, vec3(.094,.150,.036), smoothstep(.52,.86,a.b)*.35);
  c *= 1.+shine;
  vec2 h = pitchSize*.5, p = abs(q);
  float worn = exp(-dot((p-vec2(h.x-1.2,0.))/vec2(2.,3.4),(p-vec2(h.x-1.2,0.))/vec2(2.,3.4)));
  worn += .7*exp(-dot(p-vec2(h.x-11.,0.),p-vec2(h.x-11.,0.))/.9)+.45*exp(-dot(p,p)/3.);
  c = mix(c, vec3(.135,.128,.052), clamp(worn*(b.r*1.5-.22),0.,.72));
  if (p.x > h.x+.5 || p.y > h.y+.5) c *= .88;
  return c;
}
// Paint covers most of a blade, never all of it.
// px: half a pixel, in metres. Far away a line is thinner than a pixel: it fades instead of flickering.
float paintAt(float d, float px){ return (1.-smoothstep(.058-px, .058+px, d))*min(1., .1/px); }
const vec3 PAINT = vec3(.72,.76,.70);
`;

// Four different cloudy patterns in one tiling picture.
const noiseTex = (() => {
  const n = 256, data = new Uint8Array(n * n * 4), rand = rng(77);
  for (let c = 0; c < 4; c++) {
    const sum = new Float32Array(n * n); let total = 0;
    for (const [cells, weight] of [[4, 1], [8, .7], [16, .5], [32, .35], [64, .25]]) {
      const g = Float32Array.from({length: cells * cells}, rand); total += weight;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = x / n * cells, v = y / n * cells, i = Math.floor(u), j = Math.floor(v), a = smooth(0, 1, u - i), b = smooth(0, 1, v - j);
        const at = (p, q) => g[(q % cells) * cells + p % cells];
        sum[y * n + x] += weight * mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b);
      }
    }
    for (let i = 0; i < n * n; i++) data[i * 4 + c] = clamp((sum[i] / total - .5) * 2.1 + .5, 0, 1) * 255;
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = ANISO; t.needsUpdate = true;
  return t;
})();

// Close-up detail: thousands of blades seen from above. RGB = normal, A = light and dark.
const bladeTex = (() => {
  const n = 1024, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), rand = rng(311);
  g.fillStyle = '#4a4a4a'; g.fillRect(0, 0, n, n); g.lineCap = 'round';
  for (let j = 0; j < 26000; j++) {
    const x = rand() * n, y = rand() * n, a = rand() * 7, l = 9 + rand() * 20, v = Math.round(60 + 170 * (j / 26000) * (.55 + .45 * rand()));
    g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 1.2 + rand() * 1.8;
    const dx = Math.cos(a) * l, dy = Math.sin(a) * l;
    for (const ox of x < 30 ? [0, n] : x > n - 30 ? [0, -n] : [0]) for (const oy of y < 30 ? [0, n] : y > n - 30 ? [0, -n] : [0]) {
      g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + dx * .6 + dy * .15, y + oy + dy * .6 - dx * .15, x + ox + dx, y + oy + dy); g.stroke();
    }
  }
  const src = g.getImageData(0, 0, n, n).data, out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const h = (a, b) => src[((b + n) % n * n + (a + n) % n) * 4], i = (y * n + x) * 4;
    out[i] = clamp(128 + (h(x - 1, y) - h(x + 1, y)) * .8, 0, 255); out[i + 1] = clamp(128 + (h(x, y - 1) - h(x, y + 1)) * .8, 0, 255); out[i + 2] = 255; out[i + 3] = h(x, y);
  }
  const t = new THREE.DataTexture(out, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = ANISO; t.needsUpdate = true;
  return t;
})();

const RUNOFF = 9;                                          // grass outside the lines, metres
function buildPitch(group) {
  const m = new THREE.MeshStandardMaterial({color: '#ffffff', roughness: .86, envMapIntensity: .55});
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, {noiseMap: {value: noiseTex}, bladeMap: {value: bladeTex}, pitchSize: {value: new THREE.Vector2(L, W)}});
    s.vertexShader = 'varying vec3 vGround;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = 'varying vec3 vGround; uniform sampler2D bladeMap;\n' + GROUND_GLSL + s.fragmentShader
      .replace('#include <map_fragment>', `
        vec2 q = vGround.xz; vec3 toEye = cameraPosition-vGround; float eyeDistance = length(toEye); toEye /= eyeDistance;
        float px = max(fwidth(q.x), fwidth(q.y))*.6+.002;
        vec4 near = texture2D(bladeMap, q/.95), mid = texture2D(bladeMap, q.yx/3.7+.31);
        float closeness = 1.-smoothstep(6., 34., eyeDistance);
        diffuseColor.rgb = groundColour(q, toEye, px)*mix(1., .50+1.05*near.a, .35+.65*closeness)*(.72+.6*mid.a);
        float d = lineDistance(q), dx = clamp(fwidth(d)*.75, .002, .3);
        float paint = paintAt(d+(near.a-.45)*.035*closeness, dx)*(.80+.16*texture2D(noiseMap,q/2.3).r);
        diffuseColor.rgb = mix(diffuseColor.rgb, PAINT*(.72+.5*near.a), clamp(paint,0.,1.));`)
      .replace('#include <normal_fragment_maps>', `
        vec2 tilt = (near.rg-.5)*1.5*(.25+.75*closeness)+(mid.rg-.5)*.6;
        normal = normalize((viewMatrix*vec4(normalize(vec3(tilt.x, 1., tilt.y+mowing(q)*.10)), 0.)).xyz);`);
  };
  const grass = flat(new THREE.Mesh(new THREE.PlaneGeometry(L + 2 * RUNOFF, W + 2 * RUNOFF), m));
  grass.receiveShadow = true;
  group.add(grass);
  // Corner flags.
  for (const [x, y] of [[0, 0], [L, 0], [L, W], [0, W]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.018, .022, 1.55, 10), new THREE.MeshStandardMaterial({color: '#f3f3ea', roughness: .5}));
    pole.position.copy(toWorld(x, y, .775)); pole.castShadow = true;
    const cloth = new THREE.PlaneGeometry(.44, .32, 12, 4).translate(.22, 0, 0), p = cloth.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 15 + p.getY(i) * 3) * .035 * Math.min(1, p.getX(i) * 6));
    cloth.computeVertexNormals();
    const flag = new THREE.Mesh(cloth, new THREE.MeshStandardMaterial({color: C('#ffd60a'), side: THREE.DoubleSide, roughness: .8}));
    flag.position.copy(toWorld(x, y, 1.37)); flag.rotation.y = .5; flag.castShadow = true;
    group.add(pole, flag);
  }
  const goals = [buildGoal(0), buildGoal(L)];
  group.add(...goals.map(g => g.group));
  return goals;
}

// Tufts of real 3D grass around the point the low cameras look at. The carpet
// moves with the camera, but each tuft keeps its place on the pitch (modulo).
const CARPET = 15;
function buildBlades() {
  const rand = rng(20), blade = [], tip = [];
  for (let i = 0; i < 6; i++) {                              // one tuft = 6 blades of 2 triangles + a tip
    const a = rand() * 6.28, r = rand() * .035, x = Math.cos(a) * r, z = Math.sin(a) * r, yaw = rand() * 6.28;
    const wx = Math.cos(yaw) * .0032, wz = Math.sin(yaw) * .0032, bend = .012 + rand() * .02, h = .024 + rand() * .018, bx = -Math.sin(yaw) * bend, bz = Math.cos(yaw) * bend;
    const p = [[x - wx, 0, z - wz, 0], [x + wx, 0, z + wz, 0], [x - wx * .8 + bx * .35, h * .6, z - wz * .8 + bz * .35, .6], [x + wx * .8 + bx * .35, h * .6, z + wz * .8 + bz * .35, .6], [x + bx, h, z + bz, 1]];
    for (const k of [0, 1, 2, 2, 1, 3, 2, 3, 4]) { blade.push(...p[k].slice(0, 3)); tip.push(p[k][3]); }
  }
  const geo = new THREE.InstancedBufferGeometry(), count = QUALITY.ultra.blades, seat = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) seat.set([rand() * CARPET, rand() * CARPET, rand() * 6.28, .7 + rand() * .6], i * 4);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(blade, 3));
  geo.setAttribute('tip', new THREE.Float32BufferAttribute(tip, 1));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(blade.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  geo.setAttribute('seat', new THREE.InstancedBufferAttribute(seat, 4));
  geo.instanceCount = quality.blades;
  const m = new THREE.MeshStandardMaterial({color: '#ffffff', roughness: .7, side: THREE.DoubleSide, envMapIntensity: .55}), centre = {value: new THREE.Vector2()};
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, {noiseMap: {value: noiseTex}, pitchSize: {value: new THREE.Vector2(L, W)}, centre});
    s.vertexShader = 'uniform vec2 centre; attribute vec4 seat; attribute float tip; varying vec3 vTone;\n' + GROUND_GLSL + s.vertexShader.replace('#include <begin_vertex>', `
      vec2 place = mod(seat.xy-centre+${(CARPET / 2).toFixed(1)}, ${CARPET.toFixed(1)})-${(CARPET / 2).toFixed(1)}+centre;
      float c = cos(seat.z), n = sin(seat.z), fade = 1.-smoothstep(${(CARPET * .2).toFixed(1)}, ${(CARPET * .49).toFixed(1)}, length(place-centre));
      vec3 transformed = vec3(position.x*c-position.z*n, position.y*seat.w*fade, position.x*n+position.z*c);
      transformed.z += mowing(place)*.012*tip*tip;
      transformed.xz += place; transformed.y -= (1.-fade)*.03;
      vec3 toEye = normalize(cameraPosition-vec3(place.x, 0., place.y));
      vTone = mix(groundColour(place, toEye, 0.), PAINT*.85, paintAt(lineDistance(place), .006)*.9)*mix(.55, 1.55, tip)*(.8+.4*fract(seat.z*7.));`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(sin(seat.z)*.35, 1., cos(seat.z)*.35));');
    s.fragmentShader = 'varying vec3 vTone;\n' + s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb *= vTone;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  const mesh = new THREE.Mesh(geo, m);
  mesh.frustumCulled = false; mesh.receiveShadow = true;
  return {mesh, centre: centre.value};
}
