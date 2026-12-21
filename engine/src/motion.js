// A kick is a low ball leaving a nearby player at speed after a change of
// velocity. This is purely visual: it never changes the recorded trajectories.
function detectKicks(actors, ball) {
  let last = -Infinity, finisher;
  const touches = [...actors.values()].filter(p=>p.motion?.touch);
  for (let i=1; i<ball.length-1; i++) {
    const b = ball[i], a = ball[i-1], c = ball[i+1];
    if (b.z>.32 || b.t-last<.38 || c.t<=b.t || a.t>=b.t) continue;
    const dx = (c.x-b.x)/(c.t-b.t), dz = (b.y-c.y)/(c.t-b.t);
    const change = Math.hypot(dx-(b.x-a.x)/(b.t-a.t), dz-(a.y-b.y)/(b.t-a.t));
    // An authored one-touch pass can redirect a fast ball even when the
    // short return falls below the usual automatic detection threshold.
    const scripted = touches.find(p=>Math.abs(p.motion.touch.t-b.t)<.001);
    if (!scripted && (Math.hypot(dx,dz)<8 || change<5)) continue;
    let nearest, range = ART.kickRange;
    actors.forEach((actor,id) => {
      const track = actor.track;
      if (track[0].t>b.t || track[track.length-1].t<b.t) return;
      const p = sampleAt(track,b.t,['x','y'],['x','y']);
      const d = Math.hypot(b.x-p.x,b.y-p.y);
      if (d>=range || (scripted && scripted!==actor)) return;
      range = d;
      nearest = {actor,id,angle:Math.atan2(b.x-p.x,p.y-b.y)};
    });
    if (!nearest) continue;
    const aim = Math.atan2(dx,dz);
    const diff = wrapAngle(nearest.angle-aim);
    // A fast receiver can keep the ball close. Require separation, and
    // skip ambiguous back-heels instead of twisting the body through 180°.
    const dest = sampleAt(nearest.actor.track,c.t,['x','y'],['x','y']);
    const separation = (Math.hypot(c.x-dest.x,c.y-dest.y)-range)/(c.t-b.t);
    if (separation<3 || (!scripted && Math.abs(diff)>1.65)) continue;
    const facing = aim + .72*diff;
    nearest.actor.kicks.push({t:b.t, facing, side:scripted?.motion.touch.side || (diff>0?1:-1), power:Math.hypot(dx,dz), aim, ball:{x:b.x,y:b.y,z:b.z}});
    last = b.t;
    finisher = nearest.id;
  }
  return finisher;
}

// Player animation. Everything is a function of the replay time, so dragging
// the slider back always gives the same pose. Three layers:
//   1. a timeline per player, computed once: smoothed speed, heading, lean, stride phase;
//   2. motion-capture cycles (walk, jog, run, sprint, back, side) mixed by speed and direction;
//   3. a captured strike for shots and long balls;
//   4. poses for what the captures don't contain: short passes, dives, falls, looking at the ball.
const GRID = 1 / 60;
// Stride length (metres for two steps) by speed, in line with real runners.
const STRIDE = [[0, .8], [1, 1.2], [2.6, 2.05], [3.8, 2.65], [5, 3.2], [7, 3.95], [9.5, 4.6]];
const GAITS = [['idle', 0], ['walk', 1.25], ['jog', 2.9], ['run', 4.7], ['sprint', 7]];
function table(rows, x) {
  for (let i = 1; i < rows.length; i++) if (x <= rows[i][0]) return mix(rows[i-1][1], rows[i][1], (x-rows[i-1][0])/(rows[i][0]-rows[i-1][0]));
  return rows[rows.length-1][1];
}
function gaussian(values, sigma) {
  const r = Math.ceil(sigma*2.5), k = [], out = new Float32Array(values.length), last = values.length-1;
  let sum = 0;
  for (let i = -r; i <= r; i++) { const w = Math.exp(-.5*(i/sigma)**2); k.push(w); sum += w; }
  for (let i = 0; i <= last; i++) { let v = 0; for (let j = -r; j <= r; j++) v += values[clamp(i+j, 0, last)]*k[j+r]; out[i] = v/sum; }
  return out;
}

function prepareMotion(p, ball) {
  const track = p.track, t0 = track[0].t, n = Math.max(2, Math.ceil((track[track.length-1].t-t0)/GRID)+1);
  const X = new Float32Array(n), Z = new Float32Array(n), gaze = new Float32Array(n);
  const s = {}, b = {};
  for (let i = 0; i < n; i++) {
    const t = t0+i*GRID;
    sampleAt(track, t, ['x','y'], ['x','y'], s); sampleAt(ball, t, ['x','y'], [], b);
    X[i] = s.x-L/2; Z[i] = W/2-s.y; gaze[i] = Math.atan2(b.x-s.x, s.y-b.y);
  }
  const diff = a => a.map((_, i) => (a[Math.min(n-1,i+1)]-a[Math.max(0,i-1)])/(GRID*(Math.min(n-1,i+1)-Math.max(0,i-1))));
  const vx = gaussian(diff(X), 6), vz = gaussian(diff(Z), 6), ax = gaussian(diff(vx), 7), az = gaussian(diff(vz), 7);
  const speed = vx.map((v, i) => Math.hypot(v, vz[i]));
  // Heading: face the ball when slow (so defenders shuffle and backpedal), face
  // the run when fast. Unwrapped, then smoothed in both directions: the turn
  // starts slightly before the change of direction, as in real life.
  const front = track[0].x < L/2 ? Math.PI/2 : -Math.PI/2, face = new Float32Array(n);
  let previous = gaze[0];
  for (let i = 0; i < n; i++) {
    const go = Math.atan2(vx[i], vz[i]);
    const free = p.keeper ? smooth(4.2, 6, speed[i]) : smooth(1.7, 3.6, speed[i]);
    const look = p.keeper ? front+clamp(wrapAngle(gaze[i]-front), -1.08, 1.08) : gaze[i];
    let want = look+wrapAngle(go-look)*free;
    want = previous+wrapAngle(want-previous);
    face[i] = previous = want;
  }
  const heading = gaussian(face, 9), phase = new Float32Array(n);
  // Stride phase: distance divided by stride length. Backwards and sideways
  // steps are shorter.
  for (let i = 1; i < n; i++) {
    const d = Math.atan2(vx[i], vz[i])-heading[i], forward = Math.max(0, Math.cos(d));
    const stride = mix(Math.min(1.45, .78+.2*speed[i]), table(STRIDE, speed[i]), forward*forward);
    phase[i] = phase[i-1]+Math.min(ART.maxCadence, speed[i]/stride)*GRID;
  }
  // Arrive at a strike on the right foot: shift the stride a little over the
  // two seconds before it, so the run blends into the captured run-up.
  for (const e of p.kicks) if (isStrike(e)) {
    const at = clamp(Math.round((e.t-.55-t0)/GRID), 0, n-1), want = e.side > 0 ? 0 : .5;
    let gap = want-(phase[at]+p.offset); gap -= Math.round(gap);
    for (let i = 0; i < n; i++) phase[i] += gap*smooth(e.t-2.5, e.t-.6, t0+i*GRID);
  }
  for (const e of p.kicks) if (isStrike(e)) meetBall(e, {t0, n, X, Z, vx, vz});
  p.line = {t0, n, X, Z, vx, vz, ax, az, speed, heading, phase, gaze};
}
function lineAt(line, t, out) {
  const f = clamp((t-line.t0)/GRID, 0, line.n-1), i = Math.min(line.n-2, Math.floor(f)), u = f-i;
  for (const k of ['X','Z','vx','vz','ax','az','speed','heading','phase']) out[k] = mix(line[k][i], line[k][i+1], u);
  return out;
}

const M = {q: new THREE.Quaternion(), r: new THREE.Quaternion(), a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), d: new THREE.Vector3(), e: new THREE.Euler(), m: new THREE.Matrix4()};
const POSE = {q: null, h: [0,0,0], w: 0};
// Add a motion-capture cycle to the pose being mixed. "mirror" swaps left and right.
let MIRROR = null;
function addClip(name, phase, weight, mirror) {
  if (weight < .002) return;
  const clip = BODY.clips[name], n = BODY.bones.length, f = (phase-Math.floor(phase))*32, i = Math.floor(f)%32, j = (i+1)%32, u = f-Math.floor(f);
  for (let b = 0; b < n; b++) {
    const s = mirror ? MIRROR[b] : b, o = 4*b, A = (i*n+s)*4, B = (j*n+s)*4;
    let dot = 0;
    for (let k = 0; k < 4; k++) dot += clip.q[A+k]*clip.q[B+k];
    const g = dot < 0 ? -1 : 1, v = [0,0,0,0];
    for (let k = 0; k < 4; k++) v[k] = mix(clip.q[A+k], g*clip.q[B+k], u);
    if (mirror) { v[1] = -v[1]; v[2] = -v[2]; }
    dot = POSE.q[o]*v[0]+POSE.q[o+1]*v[1]+POSE.q[o+2]*v[2]+POSE.q[o+3]*v[3];
    const w = dot < 0 ? -weight : weight;
    for (let k = 0; k < 4; k++) POSE.q[o+k] += w*v[k];
  }
  for (let k = 0; k < 3; k++) POSE.h[k] += weight*mix(clip.h[3*i+k], clip.h[3*j+k], u)*(mirror && k === 0 ? -1 : 1);
  POSE.w += weight;
}

const rotX = a => M.r.setFromAxisAngle(M.a.set(1,0,0), a);
const turn = (bone, x, y = 0, z = 0) => bone.quaternion.multiply(M.r.setFromEuler(M.e.set(x,y,z,'YXZ')));
// Blend a bone towards an absolute local rotation.
const towards = (bone, w, x, y = 0, z = 0) => bone.quaternion.slerp(M.r.setFromEuler(M.e.set(x,y,z,'YXZ')), w);
// Point a limb: rotate the bone so that its resting direction becomes "dir",
// expressed in the space of the trunk. Used for the arms of keepers and kickers.
function aim(p, name, child, dir, w) {
  if (w <= 0) return;
  const bone = p.bones[name], parent = bone.parent;
  M.a.subVectors(p.rest[child], p.rest[name]).normalize();
  // direction in the parent's space, knowing the trunk's own rotation
  M.b.set(...dir).normalize();
  M.q.identity();
  for (let b = parent; b && b.name !== 'spine_03'; b = b.parent) M.q.premultiply(b.quaternion);
  M.b.applyQuaternion(M.q.invert());
  M.r.setFromUnitVectors(M.a, M.b);
  bone.quaternion.slerp(M.r, w);
}
// Two-bone inverse kinematics: put the ankle of leg s at a target (in the
// player's own frame), bending the knee forwards.
function reachLeg(p, s, target, w) {
  if (w <= 0) return;
  const {pelvis} = p.bones, thigh = p.bones['thigh_'+s], calf = p.bones['calf_'+s];
  const inv = M.q.copy(pelvis.quaternion).invert();
  const hip = M.a.subVectors(p.rest['thigh_'+s], p.rest.pelvis);
  const goal = M.b.copy(target).sub(pelvis.position).applyQuaternion(inv).sub(hip);
  const la = p.legLength[0], lb = p.legLength[1], d = clamp(goal.length(), .25, la+lb-.002);
  const knee = Math.PI-Math.acos(clamp((la*la+lb*lb-d*d)/(2*la*lb), -1, 1));
  const lead = Math.acos(clamp((la*la+d*d-lb*lb)/(2*la*d), -1, 1));
  goal.normalize();
  const rest = M.c.subVectors(p.rest['calf_'+s], p.rest['thigh_'+s]).normalize();
  const shin = M.d.subVectors(p.rest['foot_'+s], p.rest['calf_'+s]).normalize();
  const swing = new THREE.Quaternion().setFromUnitVectors(rest, goal);
  const hinge = new THREE.Vector3(-1,0,0);
  swing.premultiply(new THREE.Quaternion().setFromAxisAngle(hinge, lead));
  thigh.quaternion.slerp(swing, w);
  const straight = new THREE.Quaternion().setFromUnitVectors(shin, rest);
  calf.quaternion.slerp(new THREE.Quaternion().setFromAxisAngle(M.a.set(1,0,0), knee).multiply(straight), w);
}
// Hold the sole level (or tilted by "pitch") whatever the leg is doing.
function levelFoot(p, s, pitch, yaw, w) {
  if (w <= 0) return;
  const foot = p.bones['foot_'+s];
  M.q.copy(p.bones.pelvis.quaternion).multiply(p.bones['thigh_'+s].quaternion).multiply(p.bones['calf_'+s].quaternion).invert();
  M.q.multiply(M.r.setFromEuler(M.e.set(pitch, yaw, 0, 'YXZ')));
  foot.quaternion.slerp(M.q, w);
}
// Lowest point of both soles, in the player's frame.
const SOLE = [[0,-.05],[0,.02]], TOE = [[0,0],[0,.075]];
function lowestSole(p, side) {
  let low = Infinity;
  for (const s of side || 'lr') {
    M.q.copy(p.bones.pelvis.quaternion); M.b.copy(p.bones.pelvis.position);
    for (const n of ['thigh_','calf_','foot_','ball_']) {
      const b = p.bones[n+s];
      M.b.add(M.a.copy(b.position).applyQuaternion(M.q)); M.q.multiply(b.quaternion);
      if (n === 'foot_' || n === 'ball_') for (const [,z] of n === 'foot_' ? SOLE : TOE) {
        const y = M.a.set(0, -p.rest[n+s].y, z).applyQuaternion(M.q).y+M.b.y;
        if (y < low) low = y;
      }
    }
  }
  return low;
}

const now = {};
function posePlayer(p, t, ball) {
  if (!p.line) prepareMotion(p, R.tracks.ball);
  if (!MIRROR) { const names = BODY.bones.map(b=>b[0]); MIRROR = names.map(n=>names.indexOf(n.endsWith('_l') ? n.slice(0,-1)+'r' : n.endsWith('_r') ? n.slice(0,-1)+'l' : n)); }
  if (!p.legLength) p.legLength = [p.rest.thigh_l.distanceTo(p.rest.calf_l), p.rest.calf_l.distanceTo(p.rest.foot_l)];
  lineAt(p.line, t, now);
  const {speed} = now, B = p.bones, scale = p.root.scale.y;
  let event, kick = 0;                                      // the kick that matters most right now
  for (const e of p.kicks) { const w = kickWeight(e, t-e.t); if (w > kick) { kick = w; event = e; } }
  const k = event ? t-event.t : 0, strike = event && isStrike(event);
  let heading = now.heading;
  if (event && !strike) heading += wrapAngle(event.facing-heading)*kick;
  strikePath(p, t);
  p.root.position.set(now.X, 0, now.Z);
  p.root.rotation.set(0, heading, 0);

  // 1. Mix the captured cycles.
  const phase = now.phase+p.offset, way = Math.atan2(now.vx, now.vz)-now.heading;
  const c = Math.cos(way), sn = Math.sin(way), moving = smooth(.12, 1, speed);
  const fw = Math.max(0,c)**2, bw = Math.max(0,-c)**2, sw = sn*sn;
  POSE.q = POSE.q || new Float32Array(BODY.bones.length*4);
  POSE.q.fill(0); POSE.h[0] = POSE.h[1] = POSE.h[2] = POSE.w = 0;
  const calm = 1-smooth(.1, 1.15, speed);
  addClip('idle', t*.19+p.offset, calm+1e-3);
  const forward = (1-calm)*mix(fw, 1, smooth(3.4, 5, speed)), rest = (1-calm)-forward;
  for (let i = 1; i < GAITS.length; i++) {
    const [name, v] = GAITS[i], lo = i > 1 ? GAITS[i-1][1] : -1, hi = GAITS[i+1]?.[1] ?? 99;
    const w = speed <= v ? (i === 1 ? 1 : clamp((speed-lo)/(v-lo),0,1)) : clamp((hi-speed)/(hi-v),0,1);
    addClip(name, phase, forward*(i === GAITS.length-1 && speed > v ? 1 : w));
  }
  addClip('back', phase, rest*bw/(bw+sw+1e-6));
  // The captured side step goes to the player's right (-X).
  addClip('side', phase, rest*sw/(bw+sw+1e-6), sn > 0);
  BODY.bones.forEach(([name], i) => B[name].quaternion.fromArray(POSE.q, 4*i).normalize());
  const hips = B.pelvis;
  hips.position.set(POSE.h[0]/POSE.w, POSE.h[1]/POSE.w, POSE.h[2]/POSE.w);

  // 2. Longer strides than the captured runner at full speed, lean in turns.
  const stretch = 1+.22*smooth(4.5, 8.5, speed);
  if (stretch > 1.001) for (const s of 'lr') {
    const q = B['thigh_'+s].quaternion, half = Math.acos(clamp(Math.abs(q.w),0,1)), g = Math.sin(half*stretch)/Math.max(1e-5, Math.sin(half)), sign = q.w < 0 ? -1 : 1;
    q.set(q.x*g*sign, q.y*g*sign, q.z*g*sign, Math.cos(half*stretch));
  }
  const ch = Math.cos(heading), sh = Math.sin(heading);
  const along = now.ax*sh+now.az*ch, across = now.ax*ch-now.az*sh;     // acceleration in the player's frame
  const roll = clamp(across*.045, -.30, .30)*smooth(1, 4, speed), pitch = clamp(along*.028, -.14, .16)*moving;
  hips.quaternion.premultiply(M.r.setFromEuler(M.e.set(pitch, 0, -roll)));
  const breath = Math.sin(t*2.6+p.offset*20);
  turn(B.spine_02, .012*breath); turn(B.spine_03, .010*breath);

  // 3. Keeper's ready stance: knees bent, hands in front.
  const near = p.keeper ? 1-smooth(9, 38, Math.hypot(ball.x-now.X-L/2, W/2-now.Z-ball.y)) : 0;
  const ready = near*(1-smooth(2, 5, speed));
  if (ready > .01) {
    hips.position.y -= .17*ready*calm+.05*ready;
    turn(B.pelvis, .22*ready); turn(B.neck_01, -.12*ready);
    for (const s of 'lr') {
      const x = s === 'l' ? 1 : -1, still = ready*calm;
      reachLeg(p, s, new THREE.Vector3(x*.23, p.rest.foot_l.y, -.02), still); levelFoot(p, s, 0, x*.25, still);
      aim(p, 'upperarm_'+s, 'lowerarm_'+s, [x*.55, -.85, .28], ready*.9);
      aim(p, 'lowerarm_'+s, 'hand_'+s, [x*.12, -.12, 1], ready*.9);
    }
  }
  if (strike) strikePose(p, event, k, kick);
  else if (event) kickPose(p, event, k, kick, ball);
  if (p.guard) {
    const g = p.guard, u = smooth(-.42, -.02, t-g.t)*(1-smooth(.12, .7, t-g.t));
    if (u > 0) {
      hips.quaternion.premultiply(M.r.setFromEuler(M.e.set(0,0,-g.side*.42*u))); hips.position.x += g.side*.22*u; hips.position.y -= .06*u;
      for (const s of 'lr') { const own = (s === 'l') === (g.side > 0); aim(p,'upperarm_'+s,'lowerarm_'+s,[g.side*(own?1:.8), own?.55:.5, .35],u); aim(p,'lowerarm_'+s,'hand_'+s,[g.side, .6, .3],u); }
    }
  }

  // 4. Plant the feet: never through the pitch, never floating when walking.
  const low = lowestSole(p), flight = .05*smooth(2, 4.5, speed);
  hips.position.y -= low < 0 ? low : Math.max(0, low-flight)*(strike ? 1-kick : 1);
  if (p.motion) specialPose(p, t);

  // 5. Eyes on the ball, within what a neck can do.
  const gx = ball.x-L/2-now.X, gz = W/2-ball.y-now.Z, dist = Math.max(.6, Math.hypot(gx, gz));
  const yaw = wrapAngle(Math.atan2(gx, gz)-heading), attention = (1-smooth(1.9, 2.7, Math.abs(yaw)))*(1-(p.down || 0));
  const ly = clamp(yaw, -1.15, 1.15)*attention, lp = clamp(Math.atan2(1.6-(ball.z||0), dist), -.45, .62)*attention;
  // cancel the trunk's own forward lean, then look
  M.q.copy(B.pelvis.quaternion).multiply(B.spine_01.quaternion).multiply(B.spine_02.quaternion).multiply(B.spine_03.quaternion);
  M.a.set(0,0,1).applyQuaternion(M.q); const trunkYaw = Math.atan2(M.a.x, M.a.z);
  const level = M.q.clone().invert();
  const want = new THREE.Quaternion().setFromEuler(new THREE.Euler(lp*.8+.06, mix(trunkYaw, ly, attention), -roll*.3, 'YXZ'));
  want.premultiply(level);                                   // target for neck+head together
  const half = new THREE.Quaternion().slerp(want, .45), w = .92*(1-(p.down || 0));
  B.neck_01.quaternion.slerp(half, w);
  B.head.quaternion.slerp(half.clone().invert().multiply(want), w);

  p.wind.x = smooth(.5, 7, speed)*(p.down ? .4 : 1)+.06;
  p.blob.material.opacity = .5*(1-smooth(.1, .5, lowestSole(p)));
  p.blob.position.set(hips.position.x, .017, hips.position.z);
}

// Shots and long balls replay a real strike. The clip is stored around the ball
// (see engine/assets/src/strike.py), so the whole body follows the capture, feet
// included: the planted foot does not slide. The recorded shot is right-footed;
// the left foot mirrors it.
const isStrike = e => e.power >= ART.strikePower;
const kickWeight = (e, k) => isStrike(e)
  ? smooth(-.86, -.50, k)*(1-smooth(.45, .95, k))
  : smooth(-ART.kickLead, -.16, k)*(1-smooth(.2, ART.kickFollow, k));
const STRIKE = {a: new THREE.Quaternion(), b: new THREE.Quaternion(), up: new THREE.Vector3(0,1,0), from: -.55, to: .36};
const strikeFrame = k => { const c = BODY.clips.strike, f = clamp((k-c.t0)*c.fps, 0, c.n-1.001); return [c, Math.floor(f), f-Math.floor(f)]; };

// Where the captured hips stand on the pitch, k seconds from the contact.
function strikeHips(e, k) {
  const [c, i, u] = strikeFrame(k), h = j => mix(c.h[3*i+j], c.h[3*i+3+j], u);
  const x = h(0)*(e.side > 0 ? -1 : 1), z = h(2), cs = Math.cos(e.aim), sn = Math.sin(e.aim);
  // A sprinter arrives faster than the recorded player: lengthen the last
  // stride, up to the moment the foot is planted (-0.16 s).
  const before = Math.max(0, -.16-k), run = before*before/(before+.05);
  return {x: e.ball.x-L/2+x*cs+z*sn-(e.push?.x || 0)*run, z: W/2-e.ball.y+z*cs-x*sn-(e.push?.z || 0)*run};
}
// Prepare the link between the recorded path and the strike.
function meetBall(e, line) {
  const at = k => { const f = clamp((e.t+k-line.t0)/GRID, 0, line.n-1), i = Math.min(line.n-2, Math.floor(f)); return n => mix(line[n][i], line[n][i+1], f-i); };
  const a = at(STRIKE.from), b = at(STRIKE.to), p = strikeHips(e, STRIKE.from-.05), q = strikeHips(e, STRIKE.from+.05);
  let x = a('vx')-(q.x-p.x)/.1, z = a('vz')-(q.z-p.z)/.1; const extra = Math.hypot(x, z), most = Math.min(1, 5.5/Math.max(extra, .01));
  e.push = {x: x*most, z: z*most};
  const start = strikeHips(e, STRIKE.from), end = strikeHips(e, STRIKE.to);
  e.gapIn = {x: start.x-a('X'), z: start.z-a('Z')}; e.gapOut = {x: end.x-b('X'), z: end.z-b('Z')};
  const go = Math.min(1, 4/Math.max(.01, Math.hypot(b('vx'), b('vz')))); e.leave = {x: b('vx')*go, z: b('vz')*go};
}
// The recorded path passes near the ball, the strike exactly at it. Spread the
// difference over the seconds before and after, so nobody slides into place.
function strikePath(p, t) {
  let near = null;
  for (const e of p.kicks) if (isStrike(e) && (!near || Math.abs(t-e.t) < Math.abs(t-near.t))) near = e;
  if (!near) return;
  const e = near, k = t-e.t;
  if (k >= STRIKE.from && k <= STRIKE.to) { const h = strikeHips(e, k); now.X = h.x; now.Z = h.z; return; }
  const others = p.kicks.filter(o => o !== e && isStrike(o)).map(o => Math.abs(o.t-e.t)/2), room = Math.min(2.4, ...others);
  const w = k < 0 ? smooth(-room, STRIKE.from, k) : 1-smooth(STRIKE.to, room, k), gap = k < 0 ? e.gapIn : e.gapOut;
  now.X += gap.x*w; now.Z += gap.z*w;
  // After the shot, speed picks up again instead of jumping back.
  const since = k-STRIKE.to, lag = k > 0 ? since*(1-smooth(0, .7, since)) : 0;
  now.X -= e.leave.x*lag; now.Z -= e.leave.z*lag;
}
function strikePose(p, e, k, w) {
  const [c, i, u] = strikeFrame(k), n = BODY.bones.length, B = p.bones, mirror = e.side > 0, {a, b} = STRIKE, hips = B.pelvis.position;
  hips.x *= 1-w; hips.z *= 1-w; hips.y = mix(hips.y, mix(c.h[3*i+1], c.h[3*i+4], u), w);
  BODY.bones.forEach(([name], j) => {
    if (name === 'neck_01' || name === 'head') return;     // the eyes stay on the ball
    const s = mirror ? MIRROR[j] : j;
    a.fromArray(c.q, 4*(i*n+s)).slerp(b.fromArray(c.q, 4*((i+1)*n+s)), u).normalize();
    if (mirror) { a.y = -a.y; a.z = -a.z; }
    if (name === 'pelvis') a.premultiply(b.setFromAxisAngle(STRIKE.up, e.aim-p.root.rotation.y));
    B[name].quaternion.slerp(a, w);
  });
}

// A pass with foot "s": wind-up, plant, contact, follow-through. Angles in
// radians at key moments, relative to the contact (seconds).
const KICK = {
  t:       [-.46, -.20, -.07,   0,   .11,  .30,  .52],
  thigh:   [  .1,  .72,  .30, -.34, -1.32, -.95,  -.1],
  knee:    [  .5, 1.62, 1.55,  .42,   .16,  .62,   .3],
  foot:    [  .1,  .55,  .62,  .52,   .42,  .30,    0],
  pelvis:  [   0, -.42, -.20,  .12,   .46,  .30,    0],
  spine:   [   0,  .30,  .18, -.08,  -.34, -.22,    0],
  lean:    [   0,  .08,  .10,  .04,  -.16, -.06,    0],
};
function kickPose(p, e, k, w, ball) {
  const s = e.side > 0 ? 'l' : 'r', o = e.side > 0 ? 'r' : 'l', x = e.side > 0 ? 1 : -1, B = p.bones;
  const at = key => { const T = KICK.t; let i = 1; while (i < T.length-1 && k > T[i]) i++; const u = smooth(T[i-1], T[i], k); return mix(KICK[key][i-1], KICK[key][i], u); };
  const power = mix(.55, 1, smooth(8, 24, e.power));
  B.pelvis.quaternion.slerp(M.r.setFromEuler(M.e.set(at('lean')*power, x*-at('pelvis')*power, x*.10)), w);
  B.pelvis.position.x = mix(B.pelvis.position.x, -x*.07, w); B.pelvis.position.z = mix(B.pelvis.position.z, 0, w);
  B.pelvis.position.y = mix(B.pelvis.position.y, .93, w);
  towards(B.spine_01, w, .10, x*-at('spine')*.4*power, -x*.05); towards(B.spine_02, w, .08, x*-at('spine')*.4*power, -x*.05);
  towards(B.spine_03, w, .06, x*-at('spine')*.4*power, 0);
  towards(B['thigh_'+s], w, at('thigh')*power, 0, x*.10); towards(B['calf_'+s], w, at('knee')*mix(.8,1,power));
  towards(B['foot_'+s], w, at('foot')); towards(B['ball_'+s], w, 0);
  // Standing leg: planted beside the ball, the body passing over it.
  const travel = clamp(-k*.9, -.30, .34);
  reachLeg(p, o, new THREE.Vector3(-x*.10, p.rest.foot_l.y, travel), w); levelFoot(p, o, clamp(-k*.5,-.1,.5)*(k>.12?1:0)+(k>.12?(k-.12)*1.4:0), 0, w); towards(B['ball_'+o], w, 0);
  // At contact the instep meets the ball itself.
  const hit = w*(1-smooth(.0, .07, Math.abs(k)));
  if (hit > 0) {
    const g = p.root.scale.y, dx = e.ball.x-L/2-now.X, dz = W/2-e.ball.y-now.Z, a = p.root.rotation.y, c = Math.cos(a), n = Math.sin(a);
    const lx = (dx*c-dz*n)/g, lz = (dx*n+dz*c)/g, aimed = wrapAngle(e.aim-a);
    const target = new THREE.Vector3(lx-Math.sin(aimed)*.20, .115+(e.ball.z || 0)/g, lz-Math.cos(aimed)*.20);
    reachLeg(p, s, target, hit); levelFoot(p, s, .42, aimed*.6, hit);
  }
  // Arms open for balance: the opposite one swings across as the leg comes through.
  const swing = smooth(-.18, .14, k);
  aim(p, 'upperarm_'+o, 'lowerarm_'+o, [-x*1, .12-.35*swing, mix(-.35, .75, swing)], w*mix(.6,1,power));
  aim(p, 'lowerarm_'+o, 'hand_'+o, [-x*.8, .1, mix(.2, .9, swing)], w*.9);
  aim(p, 'upperarm_'+s, 'lowerarm_'+s, [x*.8, -.45, mix(.45, -.7, swing)], w*mix(.6,1,power));
  aim(p, 'lowerarm_'+s, 'hand_'+s, [x*.5, -.5, mix(.8, .0, swing)], w*.8);
}

// Dives and falls, timed from the replay's "motion" entries.
function specialPose(p, t) {
  const {type, side = 1} = p.motion, dt = t-p.motion.t, B = p.bones;
  p.down = 0;
  if (!(dt > 0) || (type !== 'dive' && type !== 'fall')) return;
  const dive = type === 'dive', u = smooth(0, dive ? .62 : .54, dt), v = smooth(0, .34, dt);
  p.down = u;
  if (dive) {
    const front = p.track[0].x < L/2 ? Math.PI/2 : -Math.PI/2;
    p.root.rotation.y += wrapAngle(front-p.root.rotation.y)*smooth(0, .15, dt);
  }
  const tilt = 1.5*u, spring = Math.sin(Math.PI*clamp(dt/.62, 0, 1));
  B.pelvis.quaternion.slerp(M.r.setFromEuler(M.e.set(dive ? .12 : tilt, 0, dive ? -side*tilt : .25*u, 'ZYX')), v);
  B.pelvis.position.y = mix(B.pelvis.position.y, dive ? .17 : .16, u)+(dive ? .34 : .10)*spring;
  for (const b of ['spine_01','spine_02','spine_03']) towards(B[b], u, dive ? -.04 : -.10, 0, dive ? side*.05 : 0);
  towards(B.neck_01, u, dive ? .05 : -.25); towards(B.head, u, dive ? 0 : -.25, dive ? 0 : .5);
  for (const s of 'lr') {
    const x = s === 'l' ? 1 : -1, lower = x === side;
    towards(B['thigh_'+s], u, dive ? (lower ? -.35 : -.85) : -.12-.2*x, 0, x*.12);
    towards(B['calf_'+s], u, dive ? (lower ? .55 : 1.25) : .5+.35*x); towards(B['foot_'+s], u, .55);
    if (dive) { aim(p,'upperarm_'+s,'lowerarm_'+s,[side*.35+x*.22, 1, .28],v); aim(p,'lowerarm_'+s,'hand_'+s,[side*.25+x*.05, 1, .30],v); }
    else { aim(p,'upperarm_'+s,'lowerarm_'+s,[x*.8, .55, .45],v); aim(p,'lowerarm_'+s,'hand_'+s,[-x*.2, .9, .3],v); }
  }
}

// Pre-integrate world rotations at sample boundaries for reversible scrubbing.
function prepareRoll(track) {
  const orientation = new THREE.Quaternion();
  track.forEach((a,i)=>{
    a.spin = orientation.clone();
    const b = track[i+1];
    if (!b) return;
    const dx = b.x-a.x, dz = a.y-b.y;
    a.axis = new THREE.Vector3(dz,0,-dx).normalize();
    a.angle = Math.hypot(dx,dz)/ART.ballRadius;
    if (a.z>.05 || b.z>.05) a.angle = Math.min(a.angle,24*(b.t-a.t));
    orientation.premultiply(new THREE.Quaternion().setFromAxisAngle(a.axis,a.angle));
  });
}
function rollAt(mesh,track,t) {
  const [i,j] = bracket(track,t), a=track[i], b=track[j];
  if (b.t<=a.t) return mesh.quaternion.copy(a.spin);
  const u = clamp((t-a.t)/(b.t-a.t),0,1);
  mesh.quaternion.setFromAxisAngle(a.axis,a.angle*u).multiply(a.spin);
}
