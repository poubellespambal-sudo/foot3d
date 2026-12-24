// Hands the engine's scene over to Blender. render/export_scene.py inserts this
// file into an in-memory copy of the engine page, inside the engine's own scope,
// so it can read R (the loaded replay), the camera and the poses directly.
//
// Three steps, called in this order from Python:
//   plan(options)  where the camera is at every picture, and who is close to it
//   scene()        everything that does not move: shapes, textures, stadium
//   poses(i)       where every vertex of every player is at picture i
window.sceneExport = (() => {
  // Same thresholds as the engine (camera.js), on "distance x zoom": which
  // players deserve all their triangles. "hero" adds real hair and motion blur.
  const NEAR = {hero: 2.6, full: 4.2, third: 24}, MAX_HEROES = 3;
  let frames = [], cast = [];

  // ---- binary data: one big buffer, and [type, offset, length] to find a piece in it
  function packer() {
    const chunks = []; let size = 0;
    return {
      add(a) {
        const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), at = size, pad = (4 - bytes.length % 4) % 4;
        chunks.push(bytes, new Uint8Array(pad)); size += bytes.length + pad;
        return [a.constructor.name, at, a.length];
      },
      async base64() {
        const url = await new Promise(done => { const f = new FileReader(); f.onload = () => done(f.result); f.readAsDataURL(new Blob(chunks)); });
        return url.slice(url.indexOf(',') + 1);
      },
    };
  }

  // ---- 1. camera and timing
  const lens = () => ({pos: camera.position.toArray(), look: camLook.toArray(), fov: camera.fov});
  const headDepth = (id, f) => {
    const head = new THREE.Vector3(), way = new THREE.Vector3(...f.look).sub(new THREE.Vector3(...f.pos)).normalize();
    R.actors.get(id).bones.head.getWorldPosition(head); head.y += .08;
    return head.sub(new THREE.Vector3(...f.pos)).dot(way);
  };

  // The engine's own cameras and clock: freezes and slow motion included.
  function replayShot({camera: mode, subject, from, to, fps}) {
    if (subject) $('subject').value = subject;
    setCam(mode); seek(from); setPlaying(true);
    const out = [];
    let last = t;
    for (let i = 0; i < 20000 && playing && (to == null || t < to); i++) {
      step(1 / fps);
      const f = {t, dt: t - last, ...lens(), ball: R.ball.scale.x}, still = out.at(-1);
      last = t;
      f.focus = mode === 'field' && subject ? headDepth(subject, f) : camera.position.distanceTo(R.ballPos);
      // Nothing moved since the last picture (freeze-frame): show that one again.
      const same = still && f.dt === 0 && Math.hypot(...f.pos.map((v, k) => v - still.pos[k])) < .004 && Math.hypot(...f.look.map((v, k) => v - still.look[k])) < .004;
      out.push(same ? {...still, repeat: true} : f);
    }
    return out;
  }

  // One shot of an edited video: the shot decides the clock, not the replay.
  // stops: [{at: replay seconds, hold: seconds}], freeze-frames.
  // camera: one of the engine's, or
  // - a list of places [{time, pos, look, fov}] in metres on the pitch (x, y,
  //   height): one place = a fixed camera, several = the camera glides from one
  //   to the next. "time" is in seconds of the clip.
  // - {follow, offset, fov, smooth}: it stays at the same distance (offset, in
  //   metres) from the ball, a player, or the middle of several.
  function clipShot({camera: view, subject, from, to, speed = 1, stops = [], fps}) {
    const places = Array.isArray(view) ? view : null, chase = view?.follow ? view : null, own = places || chase, out = [], last = Math.max(from, to ?? R.duration);
    const waiting = [...stops].sort((a, b) => a.at - b.at);
    if (subject) $('subject').value = subject;
    if (places) PRESETS.montage = () => {
      const time = out.length / fps, i = Math.max(0, places.findLastIndex(p => (p.time || 0) <= time)), a = places[i], b = places[i + 1] || a;
      const u = a === b ? 0 : smooth(a.time || 0, b.time, time), between = k => toWorld(...a[k]).lerp(toWorld(...b[k]), u);
      firstFrame = true;                                       // be there at once, no glide of the engine's own
      return {pos: between('pos'), look: between('look'), fov: mix(a.fov, b.fov, u)};
    };
    if (chase) PRESETS.montage = () => {
      const target = steadyPlace([].concat(chase.follow), t, (chase.smooth ?? .8) * speed), [dx, dy, dz] = chase.offset;
      firstFrame = true;
      return {pos: toWorld(target.x + dx, target.y + dy, dz), look: toWorld(target.x, target.y, .9), fov: chase.fov ?? 40};
    };
    setCam(own ? 'montage' : view); seek(from);
    const shoot = dt => {
      updateScene(t); updateCamera(dt ? 1 / fps : 0);
      const f = {t, dt, ...lens(), ball: R.ball.scale.x};
      f.focus = subject && (own || view === 'field') ? headDepth(subject, f) : camera.position.distanceTo(R.ballPos);
      out.push(f);
    };
    for (let now = from; now <= last + 1e-6 && out.length < 20000; now += speed / fps) {
      t = Math.min(now, R.duration);
      shoot(speed / fps);
      while (waiting.length && waiting[0].at <= now + speed / fps / 2) {
        for (let n = Math.round(waiting.shift().hold * fps); n > 0; n--) {
          shoot(0);                                            // the camera may still be gliding
          const [a, b] = out.slice(-2), same = ['pos', 'look'].every(k => a[k].every((v, i) => Math.abs(v - b[k][i]) < 1e-6)) && a.fov === b.fov;
          if (same) out[out.length - 1] = {...a, repeat: true};
        }
      }
    }
    return out;
  }

  // Where the ball ("ball") or the middle of some players is, averaged over the
  // seconds around t: a camera operator does not follow every jolt.
  function steadyPlace(who, t, seconds) {
    const sum = {x: 0, y: 0}; let total = 0;
    for (let k = -12; k <= 12; k++) {
      const w = Math.exp(-.5 * (k / 5) ** 2);
      for (const id of who) {
        const p = sampleAt(id === 'ball' ? R.tracks.ball : R.tracks.players.get(id).samples, clamp(t + k / 5 * seconds, 0, R.duration), ['x', 'y'], ['x', 'y']);
        sum.x += w * p.x; sum.y += w * p.y; total += w;
      }
    }
    return {x: sum.x / total, y: sum.y / total};
  }

  // A low camera beside the ball, in slow motion around the contact: 3 s, or
  // only a part of it (part: [start, end], in seconds of the clip).
  function strikeShot({subject, from, fps, part}) {
    const [id, a, e] = strongestStrike(subject, from), N = 3 * fps;
    const pace = k => 1 - .66 * smooth(-.36, -.16, k) * (1 - .62 * smooth(.34, .55, k));
    const out = [], hips = [], others = [];
    let k = -.74;                                              // seconds from the contact
    for (let i = 0; i < N; i++) {
      out.push({t: e.t + k, k, dt: pace(k) / fps, ball: 1});
      updateScene(e.t + k); R.scene.updateMatrixWorld(true);
      hips.push(a.bones.pelvis.getWorldPosition(new THREE.Vector3()));
      others.push([...R.actors].filter(([other]) => other !== id).map(([, o]) => o.root.position.clone()));
      for (let q = 0; q < 8; q++) k += pace(k) / fps / 8;
    }
    // The camera operator does not follow every jolt.
    const path = hips.map((_, i) => {
      const hip = new THREE.Vector3(); let total = 0;
      for (let j = -14; j <= 14; j++) { const w = Math.exp(-.5 * (j / 6) ** 2); total += w; hip.addScaledVector(hips[clamp(i + j, 0, N - 1)], w); }
      return hip.divideScalar(total);
    });

    const ball = toWorld(e.ball.x, e.ball.y), cos = Math.cos(e.aim), sin = Math.sin(e.aim);
    const film = side => out.map((f, i) => {
      // x: to the side, y: up, z: towards the target, from the ball at contact
      const at = (x, y, z) => [ball.x + side * x * cos + z * sin, y, ball.z - side * x * sin + z * cos];
      const u = smooth(0, 1, i / (N - 1)), hip = path[i], b = at(.05, 0, 0);
      const onBall = .62 * (1 - smooth(.02, .34, f.k));        // ball in the picture until it has gone
      return {...f, fov: 37, pos: at(mix(2.45, 1.75, u), mix(.40, .66, u), mix(4.2, 4.45, u)),
        look: [mix(hip.x, b[0], onBall), mix(.90, 1.02, u), mix(hip.z, b[2], onBall)]};
    });
    // Free space between the camera and the kicker, in metres: nobody should run through the shot.
    const room = shot => Math.min(...shot.flatMap((f, i) => others[i].map(o => {
      const dx = path[i].x - f.pos[0], dz = path[i].z - f.pos[2], u = clamp(((o.x - f.pos[0]) * dx + (o.z - f.pos[2]) * dz) / (dx * dx + dz * dz), 0, .8);
      return Math.hypot(f.pos[0] + u * dx - o.x, f.pos[2] + u * dz - o.z);
    })));
    const open = e.side > 0 ? -1 : 1, best = film(open), mirror = film(-open);   // the open side of the kicker, if it is free
    const shot = room(best) > .8 || room(best) >= room(mirror) ? best : mirror;
    for (const f of shot) {
      updateScene(f.t); R.scene.updateMatrixWorld(true);
      f.focus = headDepth(id, f);
      delete f.k;
    }
    return part ? shot.slice(Math.round(part[0] * fps), Math.round(part[1] * fps)) : shot;
  }
  function strongestStrike(subject, from) {
    let best = null;
    R.actors.forEach((a, id) => {
      if (subject && id !== subject) return;
      for (const k of a.kicks) if (k.t >= from && (!best || k.power > best[2].power)) best = [id, a, k];
    });
    if (!best) throw new Error('Aucune frappe trouvée' + (subject ? ` pour ${subject}` : ''));
    return best;
  }

  function plan(options) {
    manualClock = true;
    Object.assign(stage.style, {width: '180px', height: '320px', maxWidth: 'none'}); resize(); camera.aspect = 9 / 16;
    showAnno = showNumbers = false;
    if (options.subject && !R.actors.has(options.subject)) throw new Error(`Joueur inconnu : ${options.subject}. Choix : ${[...R.actors.keys()].join(', ')}`);
    frames = options.camera === 'strike' ? strikeShot(options) : options.montage ? clipShot(options) : replayShot(options);
    if (!frames.length) throw new Error('Plan vide : vérifie --from et --to');

    // How close does each player get to the camera?
    const near = new Map([...R.actors.keys()].map(id => [id, Infinity])), p = new THREE.Vector3(), eye = new THREE.Vector3(), way = new THREE.Vector3();
    frames.forEach((f, i) => {
      if (f.repeat || i % 4) return;
      updateScene(f.t); eye.set(...f.pos); way.set(...f.look).sub(eye).normalize();
      R.actors.forEach((a, id) => {
        p.copy(a.root.position).setY(1).sub(eye);
        const d = p.length(), inFront = p.dot(way) > d * Math.cos((f.fov * .75 + 6) * DEG);
        if (inFront) near.set(id, Math.min(near.get(id), d * Math.tan(f.fov * DEG / 2)));
      });
    });
    const heroes = [...near].filter(([, d]) => d < NEAR.hero).sort((a, b) => a[1] - b[1]).slice(0, MAX_HEROES).map(([id]) => id);
    if (options.subject && near.get(options.subject) < NEAR.full && !heroes.includes(options.subject)) heroes.push(options.subject);

    // Only the vertices that are really used travel to Blender.
    cast = [];
    R.actors.forEach((a, id) => {
      const d = near.get(id), hero = heroes.includes(id), level = hero || d < NEAR.full ? 0 : d < NEAR.third ? 1 : 2;
      for (const [part, m] of Object.entries(a.meshes)) {
        if (level === 2 && (part === 'eyes' || part === 'cards')) continue;
        const g = m.geometry, [start, count] = m.userData.lod?.[level] || [0, g.index.count];
        cast.push({id, a, part, m, hero, ...compact(g.index.array.subarray(start, start + count), g.attributes.position.count)});
      }
    });
    // Where everybody stands, for the annotations.
    frames.forEach((f, i) => {
      if (f.repeat) { f.people = frames[i - 1].people; return; }
      updateScene(f.t);
      f.people = Object.fromEntries([...R.actors].map(([id, a]) => [id, a.root.position.toArray()]));
    });
    return {frames, heroes, pictures: frames.filter(f => !f.repeat).length};
  }
  function compact(index, count) {
    const to = new Int32Array(count).fill(-1), used = [], idx = new Uint32Array(index.length);
    index.forEach((v, i) => { if (to[v] < 0) { to[v] = used.length; used.push(v); } idx[i] = to[v]; });
    return {used, idx};
  }
  const gather = (attribute, used, Type = Float32Array) => {
    const n = attribute.itemSize, out = new Type(used.length * n);
    used.forEach((v, i) => { for (let k = 0; k < n; k++) out[i * n + k] = attribute.array[v * n + k]; });
    return out;
  };

  // ---- 2. everything that keeps its shape
  async function scene() {
    const {add, base64} = packer(), textures = {}, names = new Map();
    const image = map => {
      if (!map?.image) return null;
      if (!names.has(map)) {
        const c = document.createElement('canvas'), name = 't' + names.size;
        c.width = map.image.width; c.height = map.image.height; c.getContext('2d').drawImage(map.image, 0, 0);
        names.set(map, name); textures[name] = c.toDataURL('image/png').split(',')[1];
      }
      return names.get(map);
    };
    updateScene(frames[0].t); R.scene.updateMatrixWorld(true);

    const players = cast.map(({id, a, part, m, hero, used, idx}) => {
      const g = m.geometry, rest = gather(g.attributes.position, used), s = a.root.scale.toArray();
      for (let i = 0; i < rest.length; i++) rest[i] *= s[i % 3];  // neutral standing pose, in this player's size
      return {id, part, hero, looks: a.looks, map: image(m.material.map), color: m.material.color.toArray(),
        rest: add(rest), uv: add(gather(g.attributes.uv, used)), idx: add(idx),
        extra: g.attributes.extra ? add(gather(g.attributes.extra, used, Uint8Array)) : null};
    });

    const mine = new Set([...R.actors.values()].map(a => a.root)), skip = new Set([R.crowd.mesh, R.blades.mesh, R.ball, R.ballShadow, R.carrier, R.ctx.group]);
    const arena = [];
    (function visit(o) {
      if (mine.has(o) || skip.has(o) || !o.visible || o.isSprite) return;
      o.children.forEach(visit);
      if (!o.isMesh) return;
      const g = o.geometry, m = o.material, index = g.index?.array || Uint32Array.from({length: g.attributes.position.count}, (_, i) => i);
      g.computeBoundingSphere();
      if (g.boundingSphere.radius > 600 || (index.length === 6 && !m.map && g.boundingSphere.radius > 45)) return;  // sky, lawn: made again in Blender
      if (m.transparent && !m.map) return;
      arena.push({glows: m.type === 'MeshBasicMaterial', cutout: m.transparent, color: m.color.toArray(), map: image(m.map), rough: m.roughness, metal: m.metalness,
        repeat: m.map ? [m.map.repeat.x, m.map.repeat.y, m.map.offset.x, m.map.offset.y] : null, matrix: o.matrixWorld.toArray(),
        pos: add(new Float32Array(g.attributes.position.array)), uv: add(new Float32Array(g.attributes.uv.array)), idx: add(new Uint32Array(index)),
        copies: o.isInstancedMesh ? add(new Float32Array(o.instanceMatrix.array)) : null});
    })(R.scene);

    const seats = R.crowd.mesh.geometry.attributes;
    const meta = {players, arena, fans: fans(add), seats: add(new Float32Array(seats.seat.array)), shirts: add(new Float32Array(seats.shirt.array)),
      ball: image(R.ball.material.map), pitch: [L, W]};
    return {meta, textures, data: await base64()};
  }

  // Spectators: light versions of the players, standing, with a colour per vertex.
  // A negative red means "shirt": Blender puts the colour of the seat's owner there.
  function fans(add) {
    const rand = rng(909), out = [], v = new THREE.Vector3(), dark = [.02, .025, .035];
    for (let person = 0; person < 8; person++) {
      const p = makePlayer(FAN_KIT, rand, '', false);
      for (const pose of person % 4 === 3 ? [0, 1, 3] : [0, 0, 1]) {
        poseFan(p, person, pose);
        const pos = [], col = [], idx = [];
        for (const [part, m] of Object.entries(p.meshes)) {
          if (part === 'eyes' || part === 'cards') continue;
          const g = m.geometry, [start, count] = m.userData.lod[2], c = compact(g.index.array.subarray(start, start + count), g.attributes.position.count), base = pos.length / 3;
          m.updateMatrixWorld(true);
          c.used.forEach(i => {
            m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld); pos.push(v.x, v.y, v.z);
            const shirt = part === 'kit' && g.attributes.extra.getX(i) < .2, scalp = part === 'skin' && g.attributes.extra.getZ(i) > .5;
            col.push(...(shirt ? [-1, 0, 0] : part === 'skin' && !scalp ? p.looks.skin : part.startsWith('hair') || scalp ? p.looks.hair : dark));
          });
          c.idx.forEach(i => idx.push(base + i));
        }
        out.push({pos: add(Float32Array.from(pos)), color: add(Float32Array.from(col)), idx: add(Uint32Array.from(idx))});
      }
      disposeTree(p.root);
    }
    return out;
  }

  // ---- 3. one picture: every player, and three instants for what gets motion blur
  async function poses(i) {
    const f = frames[i], {add, base64} = packer(), v = new THREE.Vector3(), blocks = [], ball = [];
    let visible;
    for (const instant of [0, -1, 1]) {
      updateScene(f.t + instant * f.dt * .25); R.scene.updateMatrixWorld(true);
      ball.push([...R.ballPos.toArray(), ...R.ball.quaternion.toArray()]);
      if (!instant) visible = Object.fromEntries([...R.actors].map(([id, a]) => [id, Math.hypot(a.root.position.x - f.pos[0], a.root.position.z - f.pos[2]) > .5]));
      cast.forEach(({m, hero, used}, n) => {
        if (instant && !hero) return;
        const out = new Float32Array(used.length * 3), P = m.geometry.attributes.position;
        used.forEach((j, k) => {
          if (m.isSkinnedMesh) m.getVertexPosition(j, v); else v.fromBufferAttribute(P, j);
          v.applyMatrix4(m.matrixWorld).toArray(out, 3 * k);
        });
        blocks.push([instant, n, ...add(out)]);
      });
    }
    return {info: {blocks, ball, visible}, data: await base64()};
  }
  return {plan, scene, poses};
})();
