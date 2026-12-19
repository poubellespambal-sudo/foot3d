const windowAlpha = (t, a) => t < a.start || t > a.end ? 0 : Math.min(1, (t - a.start) / 0.25, (a.end - t) / 0.3);

// A flat ribbon following a list of ground points. u (texture coordinate)
// is the distance along the ribbon, which makes the dashes keep a fixed
// length in metres. Triangles are in path order, so drawing only the first
// N of them "grows" the ribbon from its start.
function ribbon(pts, width, period = 2.2) {
  const pos = [], uv = [], idx = [];
  let len = 0;
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x, dz = b.z - a.z, n = Math.hypot(dx, dz) || 1;
    const nx = -dz / n * width / 2, nz = dx / n * width / 2;
    if (i) len += p.distanceTo(pts[i - 1]);
    pos.push(p.x + nx, p.y, p.z + nz, p.x - nx, p.y, p.z - nz);
    uv.push(len / period, 0, len / period, 1);
    if (i) { const k = 2 * i; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}
const annoMat = (color, opts = {}) => new THREE.MeshBasicMaterial({ color: C(color), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, ...opts });

const ANNOTATIONS = {
  // Arrow on the grass. style "pass": solid yellow; "run": dashed white.
  // curve bends it sideways (0 = straight, 0.2 = clearly curved).
  arrow(a, ctx) {
    const run = a.style === 'run';
    const color = a.color || (run ? '#ffffff' : '#ffd60a');
    const [x0, y0] = a.from, [x1, y1] = a.to;
    const len = Math.hypot(x1 - x0, y1 - y0), bend = (a.curve || 0) * len;
    const cx = (x0 + x1) / 2 - (y1 - y0) / len * bend, cy = (y0 + y1) / 2 + (x1 - x0) / len * bend;
    const pts = [];
    for (let i = 0; i <= 64; i++) {                       // quadratic Bezier curve
      const u = i / 64, v = 1 - u;
      pts.push(toWorld(v * v * x0 + 2 * u * v * cx + u * u * x1, v * v * y0 + 2 * u * v * cy + u * u * y1, 0.05));
    }
    const lens = [0]; for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const total = lens[lens.length - 1], HEAD = 2.2;
    const core = annoMat(color, run ? { map: dashTex, alphaTest: 0.5 } : {});
    const halo = annoMat(color);
    const coreMesh = new THREE.Mesh(ribbon(pts, run ? 0.42 : 0.5), core);
    const haloMesh = new THREE.Mesh(ribbon(pts, 1.5), halo);
    const tri = new THREE.Shape([new THREE.Vector2(0, 0.95), new THREE.Vector2(HEAD, 0), new THREE.Vector2(0, -0.95)]);
    const headMat = annoMat(color);
    const head = new THREE.Group(); head.add(flat(new THREE.Mesh(new THREE.ShapeGeometry(tri), headMat)));
    ctx.group.add(haloMesh, coreMesh, head);
    const grow = Math.min(0.6, (a.end - a.start) * 0.4);
    return t => {
      const al = windowAlpha(t, a) * ctx.show;
      const k = clamp((t - a.start) / grow, 0, 1);
      const reach = Math.max(0, k * total - HEAD);                       // ribbon stops where the head starts
      let n = 0; while (n < lens.length - 1 && lens[n + 1] <= reach) n++;
      coreMesh.geometry.setDrawRange(0, n * 6); haloMesh.geometry.setDrawRange(0, n * 6);
      const p = pts[n], q = pts[Math.min(n + 1, pts.length - 1)];
      head.position.copy(p);
      head.rotation.y = Math.atan2(-(q.z - p.z), q.x - p.x);
      core.opacity = 0.95 * al; headMat.opacity = 0.95 * al; halo.opacity = 0.22 * al;
      coreMesh.visible = haloMesh.visible = head.visible = al > 0;
    };
  },
  // Pulsing ring under a player, with an optional label above the head.
  highlight(a, ctx) {
    const actor = ctx.actors.get(a.player); if (!actor) return null;
    const color = a.color || '#ffd60a';
    const ringMat = annoMat(color), discMat = annoMat(color);
    const ring = flat(new THREE.Mesh(new THREE.RingGeometry(0.95, 1.2, 48), ringMat));
    const disc = flat(new THREE.Mesh(new THREE.CircleGeometry(0.95, 48), discMat));
    const tag = a.label ? textSprite(a.label, color, '#0b1016', true) : null;
    ctx.group.add(ring, disc); if (tag) ctx.group.add(tag);
    return (t, now) => {
      const al = windowAlpha(t, a) * ctx.show;
      const pos = actor.root.position;
      const pulse = 1 + 0.12 * Math.sin(now * 6);
      ring.position.set(pos.x, 0.04, pos.z); ring.scale.setScalar(pulse);
      disc.position.set(pos.x, 0.035, pos.z);
      ringMat.opacity = 0.95 * al; discMat.opacity = 0.18 * al;
      ring.visible = disc.visible = al > 0;
      if (tag) {
        tag.position.set(pos.x, 3.1, pos.z); tag.material.opacity = al; tag.visible = al > 0;
        sizeLabel(tag, 0.85);
      }
    };
  },
  // A highlighted area: { shape: "circle", center, radius } or { shape: "polygon", points }.
  zone(a, ctx) {
    const color = a.color || '#ffd60a';
    let fillGeo, outline, center;
    if (a.shape === 'polygon') {
      const shape = new THREE.Shape(a.points.map(([x, y]) => new THREE.Vector2(x - L / 2, y - W / 2)));
      fillGeo = new THREE.ShapeGeometry(shape);
      const pts = [...a.points, a.points[0]].map(([x, y]) => toWorld(x, y, 0.045));
      outline = ribbon(pts, 0.3);
      center = a.points.reduce((m, [x, y]) => [m[0] + x / a.points.length, m[1] + y / a.points.length], [0, 0]);
    } else {
      fillGeo = new THREE.CircleGeometry(a.radius, 64).translate(a.center[0] - L / 2, a.center[1] - W / 2, 0);
      const pts = []; for (let i = 0; i <= 96; i++) { const g = i / 96 * 2 * Math.PI; pts.push(toWorld(a.center[0] + a.radius * Math.cos(g), a.center[1] + a.radius * Math.sin(g), 0.045)); }
      outline = ribbon(pts, 0.3, 1.6);
      center = a.center;
    }
    const fillMat = annoMat(color), lineMat = annoMat(color, { map: dashTex, alphaTest: 0.5 });
    const fill = flat(new THREE.Mesh(fillGeo, fillMat)); fill.position.y = 0.03;
    const line = new THREE.Mesh(outline, lineMat);
    const tag = a.label ? textSprite(a.label, 'rgba(11,16,22,.85)', color) : null;
    if (tag) { tag.position.copy(toWorld(center[0], center[1], 1.2)); ctx.group.add(tag); }
    ctx.group.add(fill, line);
    return t => {
      const al = windowAlpha(t, a) * ctx.show;
      fillMat.opacity = 0.2 * al; lineMat.opacity = 0.9 * al;
      fill.visible = line.visible = al > 0;
      if (tag) { tag.material.opacity = al; tag.visible = al > 0; sizeLabel(tag, 0.8); }
    };
  },
  // Passing lane: a dashed line between two players that follows them.
  lane(a, ctx) {
    const pa = ctx.actors.get(a.from), pb = ctx.actors.get(a.to); if (!pa || !pb) return null;
    const tex = dashTex.clone(); tex.needsUpdate = true;
    const lmat = annoMat(a.color || '#ffd60a', { map: tex, alphaTest: 0.5 });
    const plane = flat(new THREE.Mesh(new THREE.PlaneGeometry(1, 0.35), lmat));
    const g = new THREE.Group(); g.add(plane); ctx.group.add(g);
    return t => {
      const al = windowAlpha(t, a) * ctx.show;
      const A = pa.root.position, B = pb.root.position;
      const len = Math.hypot(B.x - A.x, B.z - A.z);
      g.position.set((A.x + B.x) / 2, 0.05, (A.z + B.z) / 2);
      g.rotation.y = Math.atan2(-(B.z - A.z), B.x - A.x);
      plane.scale.x = Math.max(0.01, len - 2);
      tex.repeat.x = len / 1.6;
      lmat.opacity = al; g.visible = al > 0;
    };
  },
  // Caption at the bottom of the screen (HTML, so it stays sharp).
  text(a, ctx) { ctx.captions.push(a); return null; },
  // Freeze-frame: playback stops at t for `duration` real seconds.
  freeze(a, ctx) { ctx.freezes.push({ t: a.t, duration: a.duration || 1.5, done: false }); return null; },
  // Slow motion between start and end, at `rate` (0.4 = 40 % of normal speed).
  slowmo(a, ctx) { ctx.slowmos.push(a); return null; },
};
