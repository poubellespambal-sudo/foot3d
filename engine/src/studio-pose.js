// Neutral stance at the centre spot, on the very same rig used in play.
function studioPose(a, angle, t = 0) {
  if (!a.legLength) a.legLength = [a.rest.thigh_l.distanceTo(a.rest.calf_l), a.rest.calf_l.distanceTo(a.rest.foot_l)];
  a.root.position.set(0, 0, 0); a.root.rotation.set(0, angle, 0);
  POSE.q = POSE.q || new Float32Array(BODY.bones.length * 4);
  POSE.q.fill(0); POSE.h[0] = POSE.h[1] = POSE.h[2] = POSE.w = 0;
  addClip('idle', .2 + t * .19, 1);
  BODY.bones.forEach(([name], i) => a.bones[name].quaternion.fromArray(POSE.q, 4 * i).normalize());
  a.bones.pelvis.position.set(...POSE.h);
  // Chest up, head level.
  for (const b of ['neck_01', 'head']) a.bones[b].quaternion.slerp(new THREE.Quaternion(), .85);
  const breath = Math.sin(t * 2.2) * .01;
  turn(a.bones.spine_01, -.05); turn(a.bones.spine_03, breath); turn(a.bones.neck_01, -breath);
  a.bones.pelvis.position.y -= lowestSole(a);
  a.wind.x = .05; a.blob.material.opacity = .5; a.blob.position.set(0, .017, 0);
}
