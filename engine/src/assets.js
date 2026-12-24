// Player assets: real human meshes (MakeHuman, CC0), cloth-simulated kits and
// motion-capture cycles (CMU). engine/assets/players.js holds one compressed
// binary block; this file unpacks it into typed arrays and textures.
const BODY = {parts: {}, heads: {}, clips: {}, textures: {}, bones: [], ready: false};

async function loadPlayerAssets() {
  const src = window.FOOT3D_PLAYERS;
  if (!src) throw new Error('engine/assets/players.js est introuvable : garde le dossier « assets » à côté de la page.');
  const zipped = Uint8Array.from(atob(src.data), c => c.charCodeAt(0));
  const stream = new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'));
  const buffer = await new Response(stream).arrayBuffer();
  const TYPES = {f4: Float32Array, i2: Int16Array, i1: Int8Array, u1: Uint8Array, u2: Uint16Array, u4: Uint32Array};
  const meta = src.meta;
  const get = name => {
    const [type, offset, length] = meta.arrays[name];
    return new TYPES[type](buffer, offset, length);
  };
  // Positions and UVs are stored on 16 bits, relative to their bounding box.
  const unpack = (name, box, size) => {
    const q = get(name), out = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) out[i] = box.lo[i % size] + q[i] / 65535 * box.size[i % size];
    return out;
  };
  for (const [name, p] of Object.entries(meta.parts)) {
    BODY.parts[name] = {
      count: p.verts, lod: p.lod,
      position: unpack(name + '.pos', p.pos, 3), uv: unpack(name + '.uv', p.uv, 2),
      normal: Float32Array.from(get(name + '.nor'), v => v / 127),
      skinIndex: get(name + '.si'), skinWeight: get(name + '.sw'), index: get(name + '.idx'),
      extra: meta.arrays[name + '.ex'] ? get(name + '.ex') : null,
    };
  }
  BODY.headIndex = get('headIndex');
  for (const [name, h] of Object.entries(meta.heads))
    BODY.heads[name] = {...h, delta: get(`head.${name}.d`), normal: get(`head.${name}.n`)};
  for (const [name, c] of Object.entries(meta.clips))
    BODY.clips[name] = {...c, q: Float32Array.from(get(`clip.${name}.q`), v => v / 32767), h: get(`clip.${name}.h`)};
  BODY.bones = meta.bones; BODY.kit = meta.kit;
  await Promise.all(Object.entries(src.textures).map(async ([name, uri]) => {
    const image = new Image(); image.src = uri; await image.decode();
    const t = new THREE.Texture(image);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; t.needsUpdate = true;
    BODY.textures[name] = t;
  }));
  window.FOOT3D_PLAYERS = null;                      // free the base64 text
  // Geometry data shared by all the players: one GPU buffer each.
  for (const p of Object.values(BODY.parts)) {
    p.shared = {
      uv: new THREE.BufferAttribute(p.uv, 2),
      skinIndex: new THREE.BufferAttribute(p.skinIndex, 4),
      skinWeight: new THREE.BufferAttribute(p.skinWeight, 4, true),
      ...(p.extra && {extra: new THREE.BufferAttribute(p.extra, p.extra.length / p.count, true)}),
    };
    p.indexAttr = new THREE.BufferAttribute(p.index, 1);
    p.shared.position = new THREE.BufferAttribute(p.position, 3);
    p.shared.normal = new THREE.BufferAttribute(p.normal, 3);
  }
  BODY.ready = true;
}
const sharedTexture = t => Object.values(BODY.textures).includes(t);
