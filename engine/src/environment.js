// Reflections and ambient light. A small invisible scene (dark sky, bright
// floodlight panels, green floor) is turned into an environment map: skin,
// boots and the ball then reflect a stadium instead of nothing.
function makeEnvironment(kind = 'night') {
  const s = new THREE.Scene(), box = new THREE.BoxGeometry(1, 1, 1);
  const add = (colour, power, size, at) => {
    const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({color: C(colour).multiplyScalar(power), side: THREE.DoubleSide}));
    m.scale.set(...size); m.position.set(...at); m.lookAt(0, 0, 0); s.add(m);
  };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(60, 24, 16), new THREE.MeshBasicMaterial({side: THREE.BackSide, vertexColors: true}));
  const p = dome.geometry.attributes.position, c = new Float32Array(p.count * 3);
  const top = C(kind === 'studio' ? '#5d6b80' : '#141f33'), mid = C(kind === 'studio' ? '#9aa7b8' : '#5b6d8c'), low = C(kind === 'studio' ? '#3a3f49' : '#2f5a2c');
  for (let i = 0; i < p.count; i++) {
    const h = p.getY(i) / 60, k = h > 0 ? mid.clone().lerp(top, Math.min(1, h * 1.6)) : low;
    c.set([k.r, k.g, k.b], 3 * i);
  }
  dome.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3)); s.add(dome);
  if (kind === 'studio') {
    add('#fff4e4', 11, [16, 22, .5], [-26, 18, 28]); add('#cfe0ff', 6, [10, 26, .5], [34, 12, 8]); add('#ffffff', 9, [30, 8, .5], [0, 40, -14]);
  } else for (let i = 0; i < 12; i++) {
    const a = (i + .5) / 12 * Math.PI * 2;
    add('#eaf3ff', 15, [9, 3, .5], [Math.cos(a) * 46, 23, Math.sin(a) * 34]);
  }
  const pm = new THREE.PMREMGenerator(renderer), t = pm.fromScene(s, .03, .1, 200).texture;
  pm.dispose(); s.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  return t;
}
