function cadence(speed) {
  return Math.min(ART.maxCadence, speed/(1.04 + .36*speed));
}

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
    nearest.actor.kicks.push({t:b.t, facing, side:scripted?.motion.touch.side || (diff>0?1:-1), reach:clamp(range-.275,.12,.53), height:b.z});
    last = b.t;
    finisher = nearest.id;
  }
  return finisher;
}

// Two-link inverse kinematics. The target is the ankle relative to the hip.
// Keeping a flat sole during stance also avoids the old tiptoe running pose.
function placeLeg(leg, forward, drop, spread, pitch) {
  const a = ART.thigh, b = ART.shin;
  const d = clamp(Math.hypot(drop,forward),Math.abs(a-b)+.001,a+b-.0001);
  const thigh = -Math.atan2(forward,drop)-Math.acos(clamp((a*a+d*d-b*b)/(2*a*d),-1,1));
  const knee = Math.acos(clamp((d*d-a*a-b*b)/(2*a*b),-1,1));
  leg.thigh.rotation.set(thigh,0,spread,'ZXY');
  leg.knee.rotation.x = knee;
  leg.foot.rotation.set(pitch-thigh-knee,0,-spread,'XYZ');
}

function posePlayer(p,t,ball) {
  const track = p.track;
  const at = dt => sampleAt(track,t+dt,['x','y'],['x','y']);
  const mid = sampleAt(track,t,['x','y','phase'],['x','y']);
  const prev = at(-.105), next = at(.105);
  const span = Math.max(.001,Math.min(t+.105,track[track.length-1].t)-Math.max(t-.105,track[0].t));
  const vx = (next.x-prev.x)/span, vz = (prev.y-next.y)/span;
  const speed = Math.hypot(vx,vz), moving = smooth(.03,.85,speed);
  const run = smooth(1.2,6.8,speed), sprint = smooth(5,9,speed);
  const keeper = p.keeper, dist = Math.hypot(ball.x-mid.x,ball.y-mid.y);
  const gaze = Math.atan2(ball.x-mid.x,mid.y-ball.y);
  const direction = Math.atan2(vx,vz);
  const stance = keeper ? 1-smooth(5,22,dist) : 0;
  const guard = p.guard;
  const reach = guard ? smooth(-.42,-.01,t-guard.t)*(1-smooth(.09,.6,t-guard.t)) : 0;
  let heading = keeper ? gaze : gaze + wrapAngle(direction-gaze)*moving;
  if (keeper) {
    // Stay square to the field as the ball passes the keeper.
    const front = track[0].x<L/2 ? Math.PI/2 : -Math.PI/2;
    heading = front+clamp(wrapAngle(gaze-front),-1.08,1.08)*(1-reach);
  }
  const event = p.kicks.find(e=> t>=e.t-ART.kickLead && t<=e.t+ART.kickFollow);
  const k = event ? t-event.t : 0;
  const kick = event ? smooth(-ART.kickLead,-.08,k)*(1-smooth(.095,ART.kickFollow,k)) : 0;
  if (event) heading += wrapAngle(event.facing-heading)*kick;
  p.root.position.set(mid.x-L/2,0,W/2-mid.y);
  p.root.rotation.y = heading;
  p.hips.rotation.set(0,0,0);
  const turn = moving*clamp((vx*(prev.y+next.y-2*mid.y)+vz*(prev.x+next.x-2*mid.x))*.36,-.19,.19);
  const cycle = (mid.phase+p.offset)%1, wave = Math.sin(cycle*2*Math.PI);
  const inhale = Math.sin(t*3.4+p.offset*6.28);
  const travel = speed / Math.max(.01,cadence(speed))/p.root.scale.x;
  const support = clamp(.58/Math.max(.5,travel),.13,.56);
  const bounce = .5-.5*Math.cos((cycle-support*.5)*Math.PI*4);
  const height = mix(.951+.004*inhale, .909-.042*run+bounce*(.025+.078*run),moving);
  const hipY = mix(height,.882,kick)-.108*stance;
  p.hips.position.y = hipY;
  p.hips.position.x = wave*.021*moving-(event ? event.side*.042*kick : 0);
  p.body.rotation.set(.055+.196*run+.08*stance-.095*kick+.006*inhale,
    -.23*wave*moving+(event ? event.side*kick*(.18-.54*smooth(-.1,.13,k)):0),turn+.024*wave*moving);
  if (guard) p.body.rotation.z -= guard.side*reach*.58;
  const glance = wrapAngle(gaze-heading);
  p.head.rotation.y = clamp(glance,-.88,.88)*.78*(1-smooth(2.42,Math.PI,Math.abs(glance)))-p.body.rotation.y*.65;
  p.head.rotation.x = -.78*p.body.rotation.x+clamp(Math.atan2(1.55-ball.z,dist),-.38,.28);

  p.legs.forEach((leg,i)=>{
    const s = i*2-1;
    const u = (cycle+i*.5)%1, swing = clamp((u-support)/(1-support),0,1);
    // Stance travels backwards at ground speed. During recovery the heel
    // rises first, then the knee drives forward before the foot extends.
    const half = .5*travel*support;
    let z = u<support ? half-travel*u :
      half*(2*smooth(.17,.91,swing)-1) - (.077+.23*run)*Math.sin(2*Math.PI*swing);
    let lift = Math.sin(Math.PI*swing)*(.099+(.285*run+.082*sprint)*(1.4-swing));
    let pitch = Math.sin(Math.PI*swing)*(.3+run*.86)*(1.32-1.6*swing);
    let spread = s*(.046+.17*stance);
    if (keeper) {
      const lateral = Math.sin(direction-heading);
      spread += z*lateral*.75;
      z *= Math.cos(direction-heading)*.72;
      lift *= .54; pitch *= .46;
    }
    z = mix(.035*s,z,moving);
    lift *= moving; pitch *= moving;
    if (event) {
      const wind = smooth(-.16,0,k), through = smooth(0,.15,k);
      const striking = event.side===s;
      z = mix(z,striking ? mix(-.51,event.reach,wind)+.53*through : -.04-1.7*k,kick);
      lift = mix(lift,striking ? mix(.39,.038+event.height,wind)+.4*through : 0,kick);
      pitch = mix(pitch,striking ? .92-.78*wind-.46*through : 0,kick);
      spread = mix(spread,striking ? -.054*s : .082*s,kick);
    }
    const drop = (hipY-ART.ankleHeight-lift)/Math.cos(spread);
    placeLeg(leg,z,drop,spread,pitch);
    leg.contact.position.set(p.hips.position.x+s*.103+Math.sin(spread)*drop,.017,z+.062);
    leg.contact.material.opacity = .94*(1-smooth(.015,.22,lift));
    leg.contact.visible = leg.contact.material.opacity>.02;
    const arm = p.arms[i], stride = Math.cos((u-.04)*2*Math.PI);
    arm.upper.rotation.set(.2+.29*run+stride*moving*(.28+.5*run)-.47*stance,
      -.09*s,s*(.145+.11*run+.48*stance+.57*kick),'ZXY');
    arm.elbow.rotation.x = -.31-.46*moving-.63*run-.32*stance-.14*stride*moving;
    if (guard) {
      const leading = s===guard.side;
      arm.upper.rotation.z = mix(arm.upper.rotation.z,s*(leading?1.98:.78),reach);
      arm.upper.rotation.x = mix(arm.upper.rotation.x,leading?-.28:-.85,reach);
      arm.elbow.rotation.x = mix(arm.elbow.rotation.x,-.14,reach);
    }
  });
  if (p.motion) specialPose(p,t);
}

// Blend from the running skeleton, keeping the player track at ground
// level. Timed from the source keys, so a backwards seek restores the pose.
function specialPose(p,t) {
  const {type,side=1} = p.motion;
  const dt=t-p.motion.t;
  if (!(dt>0) || (type!=='dive' && type!=='fall')) return;
  const dive=type==='dive';
  const u=smooth(0,dive?.62:.54,dt);
  const tilt=u*1.52;
  if (dive) {
    const front=p.track[0].x<L/2 ? Math.PI/2 : -Math.PI/2;
    p.root.rotation.y+=wrapAngle(front-p.root.rotation.y)*smooth(0,.15,dt);
  }
  p.hips.position.y=mix(p.hips.position.y,dive?.24:.2,u)+(dive?.25:.12)*Math.sin(Math.PI*u);
  p.hips.rotation.set(dive?0:tilt,0,dive?-side*tilt:.24*u);
  p.body.rotation.x=mix(p.body.rotation.x,dive?0:-.14,u);
  p.body.rotation.z*=1-u;
  p.head.rotation.x=mix(p.head.rotation.x,-.34,u);
  p.legs.forEach((leg,i)=>{
    const s=i*2-1;
    leg.contact.visible=false;
    leg.thigh.rotation.x=mix(leg.thigh.rotation.x,-.21-.15*s,u);
    leg.thigh.rotation.z=mix(leg.thigh.rotation.z,.06*s,u);
    leg.knee.rotation.x=mix(leg.knee.rotation.x,.55+.26*s,u);
    leg.foot.rotation.x=mix(leg.foot.rotation.x,.34,u);
    const arm=p.arms[i], v=smooth(0,.36,dt);
    arm.upper.rotation.z=mix(arm.upper.rotation.z,s*(dive?2.78:1.75),v);
    arm.upper.rotation.x=mix(arm.upper.rotation.x,dive?-.17:-.35,v);
    arm.elbow.rotation.x=mix(arm.elbow.rotation.x,dive?-.17:-.61,v);
  });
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
