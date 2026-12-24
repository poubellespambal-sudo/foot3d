const PRESETS = {
  model: () => {
    const scale=R.actors.get($('subject').value)?.root.scale.y || 1;
    const close=$('framing').value==='head';
    const target=(close?1.69:.98)*scale;
    const distance=(close?.95:3.8)*scale*Math.max(1,(close?.72:.51)/camera.aspect);
    return {pos:new THREE.Vector3(0,target+(close?.02:.1),distance),
      look:new THREE.Vector3(0,target,0),fov:close?26:34};
  },
  // Broadcast camera: high in the main stand at the halfway line, it pans to follow the ball.
  tv: () => ({ pos: new THREE.Vector3(R.ballPos.x * 0.4, 25, W / 2 + 27), look: new THREE.Vector3(R.ballPos.x * 0.98, 0, R.ballPos.z * 0.83 - 2), fov: camera.aspect < 1 ? 39 : 25 }),
  // Behind the ball, low, looking towards the goal being attacked.
  follow: () => {
    const d = R.attackDir, b = R.ballPos;
    const side = camera.aspect < 1 ? 2 : 6;            // on a vertical screen, stay right behind the ball
    return { pos: new THREE.Vector3(b.x - d * 12, 4.7, b.z + side), look: new THREE.Vector3(b.x + d * 5, 0.9, b.z - 1), fov: camera.aspect < 1 ? 62 : 45 };
  },
  // Offset touchline dolly. The side stays fixed when the player turns.
  field: () => {
    const id = $('subject').value, d = R.attackDir;
    const player = R.actors.get(id) || [...R.actors.values()][$('subject').selectedIndex];
    const p = player?.root.position || R.ballPos, portrait = camera.aspect<1;
    const pos = new THREE.Vector3(p.x-d*(portrait?4.7:3.55),1.25,p.z-(portrait?2.45:3.55));
    return {pos,look:new THREE.Vector3(p.x+d*(portrait?.38:.76),.94,p.z),fov:portrait?41:35};
  },
  // Straight above the centre spot, high enough for the whole pitch to fit.
  top: () => {
    const half = THREE.MathUtils.degToRad(40 / 2);
    const h = Math.max((W / 2 + 4) / Math.tan(half), (L / 2 + 4) / (Math.tan(half) * camera.aspect));
    return { pos: new THREE.Vector3(0, h, 0.01), look: new THREE.Vector3(0, 0, 0), fov: 40 };
  },
  // From the defending goalkeeper's eyes, looking at the ball.
  gk: () => {
    const k = R.actors.get(R.gkId)?.root.position || new THREE.Vector3(R.attackDir * L / 2, 0, 0);
    return { pos: new THREE.Vector3(k.x, 1.75, k.z), look: R.ballPos.clone(), fov: 65 };
  },
};

let camMode = 'tv', firstFrame = true, camFov = 30;
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
function updateCamera(dt) {
  const p = PRESETS[camMode]();
  // The tracking shot is rigidly attached to the trajectory once in place.
  const tracking = camMode==='field' && camPos.distanceToSquared(p.pos)<1.5;
  const k = firstFrame || tracking ? 1 : 1 - Math.exp(-dt * (camMode==='field' ? 13 : 4.5));
  firstFrame = false;
  camPos.lerp(p.pos, k); camLook.lerp(p.look, k);
  camFov += (p.fov - camFov) * k;
  camera.position.copy(camPos);
  camera.fov = camFov;
  camera.updateProjectionMatrix();
  camera.lookAt(camLook);
  // Keep the regulation size nearby, and a readable minimum in tactical views.
  const scale = clamp(camPos.distanceTo(R.ballPos)/30,1,2.1);
  R.ball.scale.setScalar(scale);
  R.ball.position.y = R.ballPos.y+R.BR*(scale-1);
  // The 3D grass follows the low cameras, a few metres in front of them.
  R.blades.mesh.visible = quality.blades > 0 && camPos.y < 3.2 && camMode !== 'model';
  const ahead = Math.min(CARPET*.36, Math.hypot(camLook.x-camPos.x, camLook.z-camPos.z)), way = Math.atan2(camLook.x-camPos.x, camLook.z-camPos.z);
  R.blades.centre.set(camPos.x+Math.sin(way)*ahead, camPos.z+Math.cos(way)*ahead);
  const zoom = Math.tan(camFov*DEG/2);
  R.actors.forEach(a => {
    const p=a.root.position;
    // Apparent size decides how many triangles are worth drawing.
    const far = Math.hypot(p.x-camPos.x, p.y+1-camPos.y, p.z-camPos.z)*zoom;
    a.setDetail(camMode==='model' || far<4.2 ? 0 : far<24 ? 1 : 2);
    if (!a.tag.visible) return;
    sizeLabel(a.tag,.61);
    a.tag.center.y = camMode==='top' ? -.3 : .5;
  });
  const gk = R.actors.get(R.gkId);
  if (gk && camMode!=='model') gk.root.visible = camMode !== 'gk';          // don't see the inside of his head
  return camPos.distanceToSquared(p.pos)>.00001 || camLook.distanceToSquared(p.look)>.00001 || Math.abs(camFov-p.fov)>.002;
}

// Focus and blur for each camera. The broadcast lens keeps nearly everything sharp.
function lensBlur() {
  const d = camPos.distanceTo(camLook), ball = camPos.distanceTo(R.ballPos);
  switch (camMode) {
    case 'field': return {focus: d, aperture: .021, max: .013};
    case 'model': return {focus: d, aperture: .02, max: .012};
    case 'follow': return {focus: ball, aperture: .007, max: .0045};
    case 'gk': return {focus: ball, aperture: .004, max: .0035};
    case 'tv': return {focus: ball, aperture: .0016, max: .001};
    default: return {focus: d, aperture: 0, max: 0};
  }
}
