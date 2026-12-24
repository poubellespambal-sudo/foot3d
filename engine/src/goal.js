// A goal: round posts, rear stanchions and a hanging net. The net is one cloth:
// roof, back and two sides. It sags under its weight, and bulges where the ball hits.
function buildGoal(gx) {
  const group = new THREE.Group(), H = 2.44, HALF = 3.66, R0 = .06;
  const post = new THREE.MeshStandardMaterial({color: '#f4f6f4', roughness: .28}), steel = new THREE.MeshStandardMaterial({color: '#c9ced2', roughness: .4, metalness: .5});
  group.position.set(gx - L / 2, 0, 0);
  group.rotation.y = gx === 0 ? Math.PI / 2 : -Math.PI / 2;  // local -Z = behind the goal line
  const tube = (a, b, r, m) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 14), m);
    o.position.addVectors(A, B).multiplyScalar(.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
    o.castShadow = true; group.add(o);
  };
  for (const s of [-1, 1]) {
    tube([s * (HALF + R0), 0, 0], [s * (HALF + R0), H + 2 * R0, 0], R0, post);
    tube([s * (HALF + .5), 0, -2.6], [s * (HALF + .5), 2.75, -2.6], .035, steel);
    tube([s * (HALF + .5), 2.7, -2.6], [s * (HALF - .1), H + .02, -1.9], .006, steel);
  }
  tube([-HALF - R0, H + R0, 0], [HALF + R0, H + R0, 0], R0, post);

  const pos = [], uv = [], out = [], idx = [], X = HALF + .02, top = H + .06, D = 2;
  const sheet = (nu, nv, at, normal, wu, wv) => {
    const base = pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, p = at(u, v); pos.push(...p); uv.push(u * wu / .12, v * wv / .12); out.push(...normal);
      if (i && j) { const k = base + j * (nu + 1) + i; idx.push(k, k - 1, k - nu - 2, k, k - nu - 2, k - nu - 1); }
    }
  };
  const bell = u => 4 * u * (1 - u);
  const roof = (x, v) => top - .13 * bell(v) * (1 - .3 * Math.abs(x) / X);
  sheet(40, 10, (u, v) => { const x = (2 * u - 1) * X; return [x, roof(x, v), -D * v]; }, [0, .7, -.5], 2 * X, D);
  sheet(40, 16, (u, v) => [(2 * u - 1) * X, top * (1 - v), -D - .10 * v - .10 * Math.sin(v * 2.6) * bell(u) ** .4], [0, .1, -1], 2 * X, top);
  for (const s of [-1, 1]) sheet(12, 16, (u, v) => { const y = roof(X, u) * (1 - v); return [s * (X + .05 * bell(u) * v), y, -u * (D + .10 * v)]; }, [s, 0, 0], D, top);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('outward', new THREE.Float32BufferAttribute(out, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const hit = {value: new THREE.Vector4(0, 1, -2, 0)};       // where the net is pushed (goal space), and how far
  const m = new THREE.MeshStandardMaterial({map: netTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: .8, color: '#ffffff'});
  m.onBeforeCompile = s => {
    s.uniforms.hit = hit;
    s.vertexShader = 'uniform vec4 hit; attribute vec3 outward;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float away = distance(position, hit.xyz);
      transformed += outward*hit.w*exp(-away*away/.75);`);
  };
  const net = new THREE.Mesh(g, m); net.frustumCulled = false; net.renderOrder = 2;
  group.add(net);
  return {group, hit: hit.value, side: gx === 0 ? 'left' : 'right'};
}
// One mesh of the net, 12 cm wide. The mipmaps keep it visible from far away.
const netTex = (() => {
  const t = canvasTex(128, 128, g => {
    g.clearRect(0, 0, 128, 128); g.strokeStyle = 'rgba(250,252,255,1)'; g.lineWidth = 12;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(128, 0); g.moveTo(0, 0); g.lineTo(0, 128); g.moveTo(0, 128); g.lineTo(128, 128); g.moveTo(128, 0); g.lineTo(128, 128); g.stroke();
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
})();
// The net moves from the instant the ball reaches it, then swings back.
function updateNets(t) {
  for (const n of R.nets) {
    let push = 0;
    for (const e of n.hits) {
      const k = t - e.t; if (k < -.03 || k > 2.5) continue;
      n.hit.set(e.at[0], e.at[1], e.at[2], 0);
      push = e.power * (smooth(-.03, .10, k) * Math.exp(-k * 1.7) * (.62 + .38 * Math.cos(k * 9)));
    }
    n.hit.w = push;
  }
}

// When and where the ball reaches the back of the net, in the goal's own space.
function netHits(nets, ball) {
  for (const n of nets) {
    n.hits = [];
    let inside = false;
    for (const b of ball) {
      const depth = n.side === 'left' ? -b.x : b.x-L, across = (b.y-W/2)*(n.side === 'left' ? 1 : -1);
      const now = depth > 1.1 && depth < 3 && Math.abs(across) < 3.9 && b.z < 2.6;
      if (now && !inside) n.hits.push({t: b.t, at: [across, Math.max(.15, b.z+.11), -2.1], power: .55});
      inside = now;
    }
  }
}
