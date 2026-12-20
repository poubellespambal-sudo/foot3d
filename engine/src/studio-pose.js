// Neutral stance at the centre spot, on the very same rig used in play.
function studioPose(a,angle) {
  a.root.position.set(0,0,0);
  a.root.rotation.y=angle;
  a.hips.position.set(0,.946,0);
  for (const bone of [a.hips,a.body,a.head]) bone.rotation.set(0,0,0);
  a.legs.forEach((leg,i)=>{
    const s=i*2-1;
    placeLeg(leg,.045*s,.946-ART.ankleHeight,.095*s,0);
    leg.contact.position.set(.182*s,.017,.065+.045*s);
    leg.contact.visible=true;
    leg.contact.material.opacity=.92;
    a.arms[i].upper.rotation.set(.16,0,.24*s);
    a.arms[i].elbow.rotation.x=-.28;
  });
}
