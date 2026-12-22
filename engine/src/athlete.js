// One player = one skeleton of 22 bones shared by several skinned meshes:
// skin, kit, boots, eyes, brows and lashes, hair, and gloves for keepers.
// Body meshes are shared; only the head shape, the colours and the prints
// are individual.
const BEARDS = {clean: [0, 0], fine: [.12, .42], shadow: [.42, .5], strap: [.75, .8], anchor: [.3, .95], full: [.95, 1]};
const HAIRCUT = {crop: 'buzz', fade: 'short01', coils: 'afro', locks: 'afro', braids: 'slick', sweep: 'sweep', waves: 'short02', mane: 'long', bun: 'bun', band: 'afro', bleach: 'short01'};
const SKIN_REF = {light: [.62, .345, .222], dark: [.0978, .042, .021]};
const worldTime = {value: 0};

// Added to three.js' standard shader: skin tone, stubble, shaved scalp and a
// little light bleeding through the skin (what separates skin from plastic).
function skinMaterial(o) {
  const m = new THREE.MeshStandardMaterial({map: o.map, roughness: .56, bumpMap: o.map, bumpScale: 1.1});
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, {tint: {value: o.tint}, hairTint: {value: o.hair}, beardAmount: {value: o.beard}, scalpAmount: {value: o.scalp}});
    s.vertexShader = 'attribute vec4 extra; varying vec4 vExtra; varying vec3 vRest;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvExtra = extra; vRest = position;');
    s.fragmentShader = `uniform vec3 tint, hairTint; uniform vec2 beardAmount; uniform float scalpAmount; varying vec4 vExtra; varying vec3 vRest;
      float hash13(vec3 p){ p = fract(p*.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
      ` + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float palm = vExtra.w*smoothstep(.35,.6,diffuseColor.r)*step(tint.g,1.);
      diffuseColor.rgb *= mix(tint, vec3(1.), palm*.6);
      float grain = hash13(floor(vRest*1400.))*.6 + hash13(floor(vRest*620.))*.4;
      float beard = clamp(max(vExtra.x*beardAmount.x, vExtra.y*beardAmount.y), 0., 1.);
      float hairy = clamp(beard*(.45+.75*grain), 0., .93);
      hairy = max(hairy, clamp(vExtra.z*scalpAmount*(.62+.5*grain), 0., .95));
      diffuseColor.rgb = mix(diffuseColor.rgb, hairTint*(.5+.7*grain), hairy);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .92, hairy);')
      .replace('#include <opaque_fragment>', `
      float rim = pow(1.-saturate(dot(normal, normalize(vViewPosition))), 3.);
      outgoingLight += diffuseColor.rgb*vec3(.55,.16,.08)*(.10+.5*rim)*(1.-hairy)*directLightLevel();
      #include <opaque_fragment>`)
      .replace('void main() {', `float directLightLevel(){
        #if NUM_DIR_LIGHTS > 0
          return directionalLights[0].color.g*.5;
        #else
          return 1.;
        #endif
      }
      void main() {`);
  };
  m.customProgramCacheKey = () => 'foot3d-skin';
  return m;
}

function clothMaterial(o) {
  const m = new THREE.MeshStandardMaterial({map: o.map, roughness: .84, side: THREE.DoubleSide, normalMap: knitNormal(), normalScale: new THREE.Vector2(.5, .5)});
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, {trim: {value: o.trim}, cloth: {value: o.wind}, worldTime});
    s.vertexShader = 'attribute vec4 extra; varying vec4 vEdge; uniform vec3 cloth; uniform float worldTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vEdge = extra;
      // Loose fabric ripples with speed: most at the hem, none at the collar.
      float loose = extra.x < .2 ? smoothstep(1.42, 1.02, position.y) : extra.x < .6 ? smoothstep(1.0, .68, position.y) : 0.;
      float w1 = sin(position.y*31. - worldTime*17. + position.x*19. + cloth.y), w2 = sin(position.x*43. + position.z*37. + worldTime*23. + cloth.y*3.);
      transformed += objectNormal*loose*cloth.x*(w1*.0065+w2*.0035);
      transformed.z -= loose*cloth.x*.012;`);
    s.fragmentShader = 'uniform vec3 trim; varying vec4 vEdge;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float px = fwidth(vEdge.y)+1e-4;
      float ribs = 1.-smoothstep(.30-px,.30+px,vEdge.y);
      ribs = max(ribs, 1.-smoothstep(.26-px,.26+px,vEdge.z));
      diffuseColor.rgb = mix(diffuseColor.rgb, trim, ribs*step(vEdge.x,.2));
      float stitch = smoothstep(.02,.0,abs(vEdge.w-.3))+smoothstep(.02,0.,abs(vEdge.z-.4));
      diffuseColor.rgb *= 1.-.22*stitch*step(vEdge.x,.2);
      if(!gl_FrontFacing) diffuseColor.rgb *= .42;`)
      .replace('#include <opaque_fragment>', `
      float fuzz = pow(1.-saturate(dot(normal, normalize(vViewPosition))), 4.);
      outgoingLight += diffuseColor.rgb*fuzz*.35;
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'foot3d-cloth';
  return m;
}

function hairMaterial(map, colour, cards) {
  const m = new THREE.MeshStandardMaterial({map, color: colour, roughness: cards ? .8 : .6, side: THREE.DoubleSide, metalness: 0});
  // Brows and lashes are blended (soft and thin); hair is cut out, with the
  // edge softened by the multisampling when there is some.
  if (cards) { m.transparent = true; m.opacity = .95; m.depthWrite = false; }
  else { m.alphaTest = .4; m.alphaToCoverage = quality.samples > 0; }
  m.shadowSide = THREE.DoubleSide;
  return m;
}

function headFor(profile, kit, number) {
  if (profile && BODY.heads[profile.print]) return profile.print;
  const n = Object.keys(BODY.heads).filter(k => k.startsWith('generic'));
  return n[Math.abs(Math.imul(Number(number) || 7, 2654435) ^ hashText(kit.shirt)) % n.length];
}
function hashText(s) { let h = 7; for (const c of String(s)) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return h; }

function makePlayer(kit, rand, number, keeper) {
  const model = kit.profile, headName = headFor(model, kit, number), head = BODY.heads[headName];
  const pick = arr => arr[Math.floor(rand() * arr.length)];
  const skin = model?.skin || head.skin;
  const hairColour = C(model?.hair || pick(['#1a1411', '#241a14', '#171315', '#4a3323', '#161419', '#6b4c31']));
  const boot = model?.boot || pick(['#f5f8ee', '#ff6036', '#101628', '#d7fe54', '#2bd7eb', '#ff4f8b']);
  let cut = model ? HAIRCUT[model.style] : pick(head.dark ? ['buzz', 'buzz', 'afro', 'short01', 'slick'] : ['short01', 'short02', 'sweep', 'short01', 'buzz']);
  if (cut !== 'buzz' && !head.hair.includes(cut)) cut = 'buzz';

  // Skeleton. Every bone rests with no rotation, in the pose of the 3D scan.
  const root = new THREE.Group(), bones = {}, list = [], rest = {};
  for (const [name, parent, p] of BODY.bones) {
    const b = new THREE.Bone(); b.name = name;
    rest[name] = new THREE.Vector3(...p);
    b.position.copy(rest[name]); if (parent) { b.position.sub(rest[parent]); bones[parent].add(b); }
    bones[name] = b; list.push(b);
  }
  root.add(bones.pelvis);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(list), meshes = {};

  function mesh(part, material, own) {
    const p = BODY.parts[part], g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(p.shared)) g.setAttribute(k, a);
    if (own) { g.setAttribute('position', new THREE.BufferAttribute(own.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(own.normal, 3)); }
    g.setIndex(p.indexAttr);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .92, 0), 1.7);
    const m = new THREE.SkinnedMesh(g, material);
    m.bind(skeleton, new THREE.Matrix4());
    m.boundingSphere = g.boundingSphere;
    m.castShadow = m.receiveShadow = true;
    m.userData.lod = p.lod;
    root.add(m); meshes[part] = m;
    return m;
  }
  // This player's head: a set of offsets from the average one.
  let at = 0;
  const shaped = (part, index) => {
    const p = BODY.parts[part], n = index ? index.length : p.count;
    const position = p.position.slice(), normal = p.normal.slice();
    for (let i = 0; i < n; i++) {
      const v = index ? index[i] : i;
      for (let k = 0; k < 3; k++) {
        position[3 * v + k] += head.delta[3 * (at + i) + k] / 32767 * head.scale;
        normal[3 * v + k] = head.normal[3 * (at + i) + k] / 127;
      }
    }
    at += n;
    return {position, normal};
  };
  const T = BODY.textures, tone = head.dark ? 'dark' : 'light', target = C(skin), ref = SKIN_REF[tone];
  const tint = new THREE.Color(target.r / ref[0], target.g / ref[1], target.b / ref[2]);
  const beard = BEARDS[PORTRAIT_BEARDS[headName] || pick(['clean', 'fine', 'shadow', 'strap', 'full'])];
  const scalp = cut === 'buzz' ? .97 : cut === 'long' || cut === 'bun' ? .8 : .72;
  mesh('skin', skinMaterial({map: T['skin_' + tone], tint, hair: hairColour, beard: new THREE.Vector2(...beard), scalp}), shaped('skin', BODY.headIndex));
  const iris = PORTRAIT_EYES[headName];
  mesh('eyes', new THREE.MeshStandardMaterial({map: T[iris || (head.dark ? 'eye_brown' : 'eye_hazel')], roughness: .12, envMapIntensity: 1.3}), shaped('eyes'));
  const brow = hairColour.clone().lerp(C('#3a2a20'), .5);
  mesh('cards', hairMaterial(T.cards, brow, true), shaped('cards'));
  for (const h of head.hair) {
    const own = shaped('hair_' + h);
    if (h !== cut) continue;
    if (model?.style === 'coils' || model?.style === 'band') squeeze(own.position, .55);
    if (model?.style === 'mane') wave(own.position);
    // The hair pictures are light grey, the colour multiplies them.
    mesh('hair_' + h, hairMaterial(T['hair_' + h], hairColour.clone().multiplyScalar(h === 'afro' ? 1.5 : 1.9)), own);
  }
  // Loose curls: push the long cut outwards and wave it more and more towards the tips.
  function wave(p) {
    for (let i = 0; i < p.length; i += 3) {
      const down = clamp((rest.head.y + .14 - p[i + 1]) / .30, 0, 1), a = Math.atan2(p[i], p[i + 2] - rest.head.z);
      const curl = Math.sin(p[i + 1] * 48 + a * 5) * .006 * down + Math.sin(p[i + 1] * 27 - a * 8) * .005 * down, out = .004 + .014 * Math.sin(down * Math.PI) + curl;
      p[i] += Math.sin(a) * out; p[i + 2] += Math.cos(a) * out * .7; p[i + 1] += down * .03;
    }
  }
  // Bring a voluminous cut closer to the skull.
  function squeeze(p, k) {
    const c = [0, rest.head.y + .075, rest.head.z + .02];
    for (let i = 0; i < p.length; i += 3) {
      const d = Math.hypot(p[i] - c[0], (p[i + 1] - c[1]) * .9, p[i + 2] - c[2]), r = .098, s = d > r ? (r + (d - r) * k) / d : 1;
      for (let j = 0; j < 3; j++) p[i + j] = c[j] + (p[i + j] - c[j]) * s;
    }
  }
  const trim = C(kit.trim || (luminance(kit.shirt) > .42 ? '#121d38' : '#f7fbff'));
  const wind = new THREE.Vector3(0, rand() * 20, 0);
  mesh('kit', clothMaterial({map: kitTexture(kit, number, quality.kit), trim, wind}));
  mesh('boots', new THREE.MeshStandardMaterial({map: bootTexture(boot, 3), roughness: .38}));
  if (keeper) mesh('gloves', new THREE.MeshStandardMaterial({color: C('#f2f5f4'), roughness: .7, normalMap: knitNormal()}));
  if (model?.style === 'band') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(.088, .011, 8, 40), new THREE.MeshStandardMaterial({color: '#f4f4f2', roughness: .9}));
    band.scale.set(.93, 1.17, 1.1); band.rotation.x = Math.PI / 2 - .2; band.position.set(0, .118, .012);
    band.castShadow = true; bones.head.add(band); meshes.band = band;
  }
  const shadow = flat(new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1),
    new THREE.MeshBasicMaterial({map: blobTex, transparent: true, opacity: .55, depthWrite: false})));
  shadow.position.y = .017; root.add(shadow);

  // 0 = every triangle, 1 = about a third, 2 = about a tenth.
  let level = -1;
  function setDetail(next) {
    if (next === true) next = 0;
    if (next === false) next = 2;
    if (next === level) return;
    level = next;
    for (const [name, m] of Object.entries(meshes)) {
      if (m.userData.lod) m.geometry.setDrawRange(...m.userData.lod[next]);
      if (name === 'eyes' || name === 'cards') { m.visible = next < 2; m.castShadow = false; }
    }
  }
  setDetail(0);
  if (model) root.scale.set(model.width * .5 + model.height / 364, model.height / 182, model.width * .5 + model.height / 364);
  else root.scale.setScalar(keeper ? 1.035 : .965 + rand() * .06);
  // The colours, for the final render in Blender (render/).
  const looks = {skin: target.toArray(), dark: !!head.dark, hair: hairColour.toArray(), cut, beard, scalp, trim: trim.toArray()};
  return {root, bones, rest, meshes, looks, setDetail, keeper, wind, blob: shadow, offset: rand(), kicks: [], look: {yaw: 0, pitch: 0}};
}

// Match the squads' portraits (portrait.js) with the simplified looks above.
const PORTRAIT_BEARDS = {}, PORTRAIT_EYES = {};
for (const [name, p] of Object.entries(PORTRAITS)) {
  PORTRAIT_BEARDS[name] = p[5];
  if (p[6]) { const c = C(p[6]); PORTRAIT_EYES[name] = c.b > c.r * .9 ? 'eye_blue' : 'eye_hazel'; }
}
