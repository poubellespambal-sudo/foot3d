// The crowd: about 45,000 small pictures of the same 3D people as on the
// pitch. The pictures are taken once, at start-up, in several poses. Then each
// spectator is a single rectangle, so the whole stadium is one drawing order.
const FAN = {cols: 8, rows: 4, w: 128, h: 192};
const FAN_KIT = {shirt: '#ececec', trim: '#e2e2e2', shorts: '#2b3345', socks: '#2b3345', shortsTrim: '#2b3345'};
let fanAtlas = null;

// Four poses: arms down, clapping, one arm up, both arms up.
function poseFan(p, person, pose) {
  Object.values(p.bones).forEach(b => b.quaternion.identity()); p.bones.pelvis.position.copy(p.rest.pelvis);
  p.root.rotation.y = (person%4-1.5)*.16;
  for (const s of 'lr') {
    const x = s === 'l' ? 1 : -1, up = pose === 3 || (pose === 2 && x > 0);
    aim(p, 'upperarm_'+s, 'lowerarm_'+s, up ? [x*.5, 1, .25] : pose === 1 ? [x*.35, -.7, .55] : [x*.22, -1, .06], 1);
    aim(p, 'lowerarm_'+s, 'hand_'+s, up ? [x*.12, 1, .2] : pose === 1 ? [-x*.55, .35, .7] : [-x*.10, -1, .35], 1);
  }
  p.root.updateMatrixWorld(true);
}

function photographFans() {
  if (fanAtlas) return fanAtlas;
  const size = {w: FAN.cols*FAN.w, h: FAN.rows*FAN.h};
  const target = () => new THREE.WebGLRenderTarget(size.w, size.h, {generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4});
  const colour = target(), mask = target(), scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-.52, .52, 1.96, .40, .1, 10);
  cam.position.set(0, .35, 5); cam.lookAt(0, .35, 0);
  scene.add(new THREE.HemisphereLight('#dfe8ff', '#4a5a4a', 2.1));
  const sun = new THREE.DirectionalLight('#fff4e4', 2.6); sun.position.set(-2, 5, 3); scene.add(sun);
  const white = new THREE.MeshBasicMaterial({color: '#ffffff'}), black = new THREE.MeshBasicMaterial({color: '#000000'});
  const rand = rng(909), auto = renderer.autoClear, keep = renderer.getRenderTarget(), clear = renderer.getClearAlpha(), tone = renderer.toneMapping;
  const save = quality; quality = {...quality, kit: .125, samples: 0};
  renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = false; renderer.setClearColor('#6b6f78', 0);
  for (const t of [colour, mask]) { renderer.setRenderTarget(t); renderer.clear(); }
  for (let person = 0; person < FAN.rows*2; person++) {
    const p = makePlayer(FAN_KIT, rand, '', false);
    p.setDetail(1); p.root.scale.setScalar(1); p.blob.visible = false; scene.add(p.root);
    p.root.traverse(o => { o.castShadow = o.receiveShadow = false; });
    for (let pose = 0; pose < 4; pose++) {
      poseFan(p, person, pose);
      const col = (person%2)*4+pose, row = person >> 1;
      const shoot = t => { t.viewport.set(col*FAN.w, row*FAN.h, FAN.w, FAN.h); t.scissor.copy(t.viewport); t.scissorTest = true; renderer.setRenderTarget(t); renderer.render(scene, cam); };
      shoot(colour);
      const real = new Map();
      for (const m of Object.values(p.meshes)) { real.set(m, m.material); m.material = m === p.meshes.kit ? white : black; }
      shoot(mask);
      real.forEach((material, m) => { m.material = material; });
    }
    scene.remove(p.root); disposeTree(p.root);
  }
  quality = save; renderer.toneMapping = tone; renderer.autoClear = auto; renderer.setClearColor('#000000', clear); renderer.setRenderTarget(keep);
  return fanAtlas = {colour: colour.texture, mask: mask.texture};
}

function buildCrowd(teams) {
  const atlas = photographFans(), rand = rng(301), seat = [], shirt = [], mood = [];
  const casual = ['#c9ced6','#6f7886','#20283a','#2c3850','#14181f','#4d3b3a','#7d8fa3','#9b8f7c','#3b4a3c','#d8d4c8'].map(C);
  const own = {home: [teams.home.color, teams.home.color, teams.home.shirt || teams.home.color].map(C), away: [teams.away.color, teams.away.shirt || teams.away.color].map(C)};
  const pick = a => a[Math.floor(rand()*a.length)];
  for (const [level, tier] of TIERS.entries()) for (let i = 0; i < tier.rows; i++) {
    const [offset, height] = rowAt(tier, i), ring = stadiumRing(offset, height);
    if (i === tier.rows-1) continue;                          // the top row is a walkway
    let run = rand()*.5;
    for (let k = 1; k < ring.length; k++) {
      const a = ring[k-1], b = ring[k], len = a.distanceTo(b), long = len > 20;
      for (; run < len; run += .52) {
        const u = run/len, x = mix(a.x, b.x, u), z = mix(a.z, b.z, u);
        if (long && Math.abs(((run/len*Math.round(len/14))%1)-.5) < .042) continue;   // stairs
        if (rand() < .05) continue;
        const away = x > L/2-6 && z < 10 && level === 0 || (level === 1 && x > L/2+4 && z < -8);
        const fan = rand() < (away ? .62 : .34), c = fan ? pick(own[away ? 'away' : 'home']) : pick(casual);
        const g = .45+rand()*.5, grey = fan ? .28 : .1, l = c.r*.21+c.g*.72+c.b*.07;
        seat.push(x+(rand()-.5)*.08, height, z+(rand()-.5)*.08, .93+rand()*.14);
        shirt.push(mix(c.r, l, grey)*g, mix(c.g, l, grey)*g, mix(c.b, l, grey)*g);
        mood.push(Math.floor(rand()*8), rand(), away ? 1 : 0, rand());   // which person, rhythm, side, energy
      }
      run -= len;
    }
  }
  const total = seat.length/4;
  // Shuffle, so that a lower quality can simply draw fewer people.
  for (let i = total-1; i > 0; i--) {
    const j = Math.floor(rand()*(i+1));
    for (const [a, n] of [[seat, 4], [shirt, 3], [mood, 4]]) for (let k = 0; k < n; k++) { const s = a[i*n+k]; a[i*n+k] = a[j*n+k]; a[j*n+k] = s; }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-.52,-.02,0, .52,-.02,0, .52,1.54,0, -.52,1.54,0], 3)); g.setIndex([0,1,2, 0,2,3]);
  g.setAttribute('seat', new THREE.InstancedBufferAttribute(new Float32Array(seat), 4));
  g.setAttribute('shirt', new THREE.InstancedBufferAttribute(new Float32Array(shirt), 3));
  g.setAttribute('mood', new THREE.InstancedBufferAttribute(new Float32Array(mood), 4));
  const uniforms = {people: {value: atlas.colour}, mask: {value: atlas.mask}, time: {value: 0}, joy: {value: new THREE.Vector2()}, fogColour: {value: C('#2a3d5e')}};
  const m = new THREE.ShaderMaterial({uniforms, alphaToCoverage: true,
    vertexShader: `uniform float time; uniform vec2 joy; attribute vec4 seat, mood; attribute vec3 shirt; varying vec2 vUv; varying vec3 vShirt; varying float vLight, vFar;
      void main(){
        float happy = mood.z > .5 ? joy.y : joy.x, beat = time*(1.1+mood.y*.9)+mood.y*40.;
        // Change pose from time to time; everyone stands up after a goal.
        float turn = fract(sin(floor(beat*.45)*12.99+mood.y*78.2)*437.5), pose = turn < .16 ? 1. : turn < .19 ? 2. : 0.;
        if (happy > .05+mood.w*.45) pose = mood.w < .75 ? 3. : 2.;
        float jump = happy*abs(sin(time*8.+mood.y*6.))*.24*step(mood.w,.8);
        vec3 at = seat.xyz; vec2 d = normalize(cameraPosition.xz-at.xz);
        float sway = sin(beat*2.1)*.018;
        vec3 p = at+vec3(d.y,0.,-d.x)*(position.x*seat.w+sway*position.y)+vec3(0.,position.y*seat.w-.12+jump-(1.-min(1.,happy*2.))*.17*step(.12,mood.w),0.);
        float cell = mood.x, col = mod(cell,2.)*4.+pose, row = floor(cell/2.);
        vUv = (vec2(col,row)+vec2(position.x/1.04+.5,(position.y+.02)/1.56))/vec2(${FAN.cols}.,${FAN.rows}.);
        vShirt = shirt; vLight = mix(.62,1.,smoothstep(0.,30.,40.-at.y))*(.8+.4*mood.y);
        vec4 v = viewMatrix*vec4(p,1.); vFar = -v.z; gl_Position = projectionMatrix*v;
      }`,
    fragmentShader: `uniform sampler2D people, mask; uniform vec3 fogColour; varying vec2 vUv; varying vec3 vShirt; varying float vLight, vFar;
      void main(){
        vec4 c = texture2D(people, vUv, -.6); if (c.a < .35) discard;
        float m = texture2D(mask, vUv, -.6).r/max(c.a,.01);
        vec3 k = c.rgb/c.a*mix(vec3(1.), vShirt*1.25, clamp(m,0.,1.));
        k *= vLight*.42*mix(.55,1.,smoothstep(0.,.55,fract(vUv.y*${FAN.rows}.)));
        gl_FragColor = vec4(mix(k, fogColour, smoothstep(60.,420.,vFar)), clamp((c.a-.35)*3.,0.,1.));
      }`});
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false;
  return {mesh, total, update(t) {
    uniforms.time.value = t;
    const joy = team => R.goals.reduce((v, e) => e.team === team ? Math.max(v, smooth(.15, .7, t-e.t)*(1-smooth(5, 9, t-e.t))) : v, 0);
    uniforms.joy.value.set(joy('home'), joy('away'));
  }};
}
