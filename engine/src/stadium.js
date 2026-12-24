// Sweep the same rounded rectangle through each level. Shared corners prevent
// gaps between the end stands and touchline stands at low viewing angles.
const CORNER = 14;
function stadiumRing(offset, height) {
  const x = L/2-9, z = W/2-9, radius = offset+9;
  const pts = [];
  for (let q=0; q<4; q++) {
    const cx = q===0 || q===3 ? x : -x, cz = q<2 ? z : -z;
    for (let i=0; i<=CORNER; i++) {
      const a = (q+i/CORNER)*Math.PI/2;
      pts.push(new THREE.Vector3(cx+radius*Math.cos(a),height,cz+radius*Math.sin(a)));
    }
  }
  pts.push(pts[0].clone());
  return pts;
}
// Extrude a cross-section, given as [offset, height] points, all around the
// pitch. u runs along the ring in metres, v along the section in metres.
function sweep(section) {
  const rings = section.map(([o,h])=>stadiumRing(o,h)), pos=[], uv=[], idx=[];
  let v = 0;
  for (let s=1; s<rings.length; s++) {
    const low=rings[s-1], high=rings[s], base=pos.length/3, step=Math.hypot(section[s][0]-section[s-1][0],section[s][1]-section[s-1][1]);
    let u=0;
    low.forEach((p,i)=>{
      if (i) u += p.distanceTo(low[i-1]);
      pos.push(p.x,p.y,p.z,high[i].x,high[i].y,high[i].z); uv.push(u,v,u,v+step);
      const k=base+2*i;
      if (i) idx.push(k-2,k-1,k,k,k-1,k+1);
    });
    v += step;
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// Real steps: every row of seats has its own height. Row = [offset, height] of the feet.
const TIERS = [
  {rows: 24, from: [9.2, 1.5], step: [.78, .43]},
  {rows: 28, from: [24, 15.2], step: [.80, .60]},
];
const rowAt = (tier,i) => [tier.from[0]+i*tier.step[0], tier.from[1]+i*tier.step[1]];

const lampLight = new THREE.Color(5.2,5.8,6.6);              // brighter than white: the bloom pass makes it glow
function buildStadium(group, teams) {
  const matte = (o={}) => new THREE.MeshStandardMaterial({roughness:.85,side:THREE.DoubleSide,envMapIntensity:.8,...o});
  const add = (section, material) => { const m=new THREE.Mesh(sweep(section),material); group.add(m); return m; };
  // Seats, seen between the spectators: 50 cm wide, in the colours of the home side.
  const seats = canvasTex(256,64,(g,w,h)=>{
    g.fillStyle='#50565f'; g.fillRect(0,0,w,h);
    for (let i=0;i<4;i++) { g.fillStyle=['#27406f','#2c4779','#24395f','#2b4677'][i]; roundRect(g,i*64+5,6,54,46,9); g.fill(); g.fillStyle='rgba(255,255,255,.10)'; g.fillRect(i*64+9,9,46,5); }
  });
  seats.wrapS=seats.wrapT=THREE.RepeatWrapping; seats.repeat.set(.5,1);
  for (const tier of TIERS) {
    const section=[];
    for (let i=0;i<tier.rows;i++) { const [o,h]=rowAt(tier,i), [,next]=rowAt(tier,i+1); section.push([o-.38,h],[o+.40,h],[o+.40,next]); }
    const mesh = add(section,matte({map:seats,color:'#8d97a8'}));
    // Each step is drawn with the same strip of the picture: tread below, seats on the riser.
    const uv=mesh.geometry.attributes.uv; let k=0;
    for (let s=1;s<section.length;s++) for (let i=0;i<=4*(CORNER+1);i++) { const riser=s%3===2; uv.setY(k++,riser?.05:.96); uv.setY(k++,riser?.95:.99); }
  }

  // Advertising boards: a scrolling LED ring around the pitch.
  const led = (names,back) => canvasTex(4096,64,(g,w,h)=>{
    g.textAlign='center'; g.textBaseline='middle';
    names.forEach((s,i)=>{
      const cell=w/names.length; g.fillStyle=back[i%back.length]; g.fillRect(cell*i,0,cell,h);
      g.fillStyle=luminance(back[i%back.length])>.55?'#0a1430':'#ffffff'; g.font='800 italic 46px "Barlow Condensed", Arial, sans-serif';
      g.fillText(s,cell*(i+.5),35,cell*.86);
    });
    g.fillStyle='rgba(0,0,0,.16)'; for (let y=0;y<h;y+=4) g.fillRect(0,y,w,1);
  });
  const adTex = led(['FOOT3D','ANALYSE TACTIQUE',teams.home.name.toUpperCase(),'FOOT3D','REPLAY 3D',teams.away.name.toUpperCase(),'FOOT3D','90 + 3'],['#0d2fb0','#e9edf2','#0a1430','#0fae9b','#0a1430','#e9edf2','#c81e3c','#0a1430']);
  adTex.wrapS=THREE.RepeatWrapping;
  const board = (bottom,top,power) => {
    const m=add([bottom,top],new THREE.MeshBasicMaterial({map:adTex.clone(),color:new THREE.Color(power,power,power),side:THREE.DoubleSide}));
    const uv=m.geometry.attributes.uv; for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)/64,i%2);
    m.material.map.needsUpdate=true; return m.material.map;
  };
  const boards=[board([5.2,.03],[5.32,.95],.85), board([23.2,13.6],[23.2,14.5],.6)];
  const dark=matte({color:'#1a212c'}), concrete=matte({color:'#59616c'}), rail=matte({color:'#aeb8c4',roughness:.35,metalness:.7});
  add([[5.32,.95],[5.5,.95],[5.5,0]],dark);
  add([[8.55,0],[8.55,2.25],[8.7,2.25],[8.7,1.5]],concrete);
  add([[8.58,2.25],[8.58,2.32]],rail);
  // Between the tiers: walkway, lit boxes, upper balcony.
  const boxes=canvasTex(1024,64,(g,w,h)=>{
    const rand=rng(12); g.fillStyle='#0b111b'; g.fillRect(0,0,w,h);
    for (let x=0;x<w;x+=64) {
      const on=rand()<.72, l=g.createLinearGradient(0,4,0,60);
      l.addColorStop(0,on?'#ffdca6':'#39455a'); l.addColorStop(1,on?'#7a5c3a':'#1a2230'); g.fillStyle=l; g.fillRect(x+3,5,58,54);
      g.fillStyle='rgba(10,12,18,.85)'; for (let i=0;i<5;i++) if (rand()<.7) { const X=x+9+i*11; g.beginPath(); g.arc(X,33+rand()*4,3.6,0,7); g.fill(); g.fillRect(X-5,38,10,22); }
    }
  });
  boxes.wrapS=THREE.RepeatWrapping;
  add([[27.6,11.82],[29.6,11.82],[29.6,11.2]],concrete);
  const glass=add([[27.9,11.0],[27.9,13.5]],new THREE.MeshBasicMaterial({map:boxes,color:new THREE.Color(.45,.45,.45),side:THREE.DoubleSide}));
  const guv=glass.geometry.attributes.uv; for (let i=0;i<guv.count;i++) guv.setXY(i,guv.getX(i)/48,i%2);
  add([[23.3,13.5],[28.2,13.5]],dark); add([[23.2,14.5],[23.2,16.25],[23.35,16.25],[23.35,15.2]],concrete); add([[23.24,16.25],[23.24,16.33]],rail);
  // Back wall and roof, with trusses below and a translucent front edge.
  add([[46.2,31.4],[46.2,41]],dark);
  add([[47,41],[12,36.6]],matte({color:'#2b3442'}));
  add([[12,36.6],[12,35.5]],matte({color:'#c3cedd',roughness:.4}));
  add([[13.2,35.3],[13.2,35.0]],rail); add([[24,36.4],[24,36.1]],rail); add([[36,37.6],[36,37.3]],rail);
  const beam=new THREE.BoxGeometry(1,1,1), inner=stadiumRing(12.4,35.6), outer=stadiumRing(46,40.2), beams=[], lamps=[];
  for (let i=1;i<inner.length;i++) {
    const n=Math.max(1,Math.round(inner[i].distanceTo(inner[i-1])/7.5));
    for (let j=0;j<n;j++) {
      const a=new THREE.Vector3().lerpVectors(inner[i-1],inner[i],j/n), b=new THREE.Vector3().lerpVectors(outer[i-1],outer[i],j/n);
      beams.push([a,b,.34],[a.clone().setY(a.y-1.2).lerp(b,.12),b.clone().setY(b.y-2.6),.2]);
    }
    const count=Math.max(1,Math.round(inner[i].distanceTo(inner[i-1])/1.5));
    for (let j=0;j<count;j++) if (i%(CORNER+1)===0 || j%2===0) lamps.push(new THREE.Vector3().lerpVectors(inner[i-1],inner[i],(j+.5)/count));
  }
  const o=new THREE.Object3D(), beamMesh=new THREE.InstancedMesh(beam,matte({color:'#8793a4',roughness:.45,metalness:.4}),beams.length);
  beams.forEach(([a,b,w],i)=>{ o.position.addVectors(a,b).multiplyScalar(.5); o.lookAt(b); o.scale.set(w,w,a.distanceTo(b)); o.updateMatrix(); beamMesh.setMatrixAt(i,o.matrix); });
  const lampMesh=new THREE.InstancedMesh(new THREE.BoxGeometry(.95,.62,.12),new THREE.MeshBasicMaterial({color:lampLight}),lamps.length*2);
  lamps.forEach((p,i)=>{ for (let k=0;k<2;k++) { o.position.set(p.x,p.y-.75-k*.78,p.z); o.lookAt(p.x*.25,0,p.z*.25); o.scale.set(1,1,1); o.updateMatrix(); lampMesh.setMatrixAt(2*i+k,o.matrix); } });
  beamMesh.frustumCulled=lampMesh.frustumCulled=false;
  group.add(beamMesh,lampMesh);

  // Two giant screens under the roof, behind the goals.
  const screenCanvas=document.createElement('canvas'); screenCanvas.width=512; screenCanvas.height=256;
  const screenTex=new THREE.CanvasTexture(screenCanvas); screenTex.colorSpace=THREE.SRGBColorSpace;
  let shown='';
  const setScreen=score=>{
    if (score===shown) return; shown=score;
    const g=screenCanvas.getContext('2d'); g.fillStyle='#081228'; g.fillRect(0,0,512,256);
    g.fillStyle=teams.home.color; g.fillRect(0,0,14,256); g.fillStyle=teams.away.color; g.fillRect(498,0,14,256);
    g.textAlign='center'; g.textBaseline='middle'; g.fillStyle='#fff';
    g.font='800 118px "Barlow Condensed", Arial, sans-serif'; g.fillText(score,256,150);
    g.font='800 36px "Barlow Condensed", Arial, sans-serif'; g.fillText(teams.home.name.toUpperCase(),136,56,220); g.fillText(teams.away.name.toUpperCase(),376,56,220);
    screenTex.needsUpdate=true;
  };
  for (const s of [-1,1]) {
    const m=new THREE.Mesh(new THREE.PlaneGeometry(13,6.5),new THREE.MeshBasicMaterial({map:screenTex,color:new THREE.Color(.8,.8,.8)}));
    m.position.set(s*(L/2+21),31.6,0); m.lookAt(0,14,0);
    const back=new THREE.Mesh(new THREE.BoxGeometry(13.6,7.1,.5),dark); back.position.copy(m.position); back.quaternion.copy(m.quaternion); back.translateZ(-.3);
    group.add(m,back);
  }
  const ground=flat(new THREE.Mesh(new THREE.PlaneGeometry(L+130,W+130),matte({color:'#2a323d'}))); ground.position.y=-.03; ground.receiveShadow=true;
  const sky=new THREE.Mesh(new THREE.SphereGeometry(700,32,16),new THREE.MeshBasicMaterial({side:THREE.BackSide,fog:false,depthWrite:false,map:canvasTex(4,256,(g,w,h)=>{
    const l=g.createLinearGradient(0,0,0,h); l.addColorStop(0,'#050a18'); l.addColorStop(.35,'#0d1b38'); l.addColorStop(.5,'#31486e'); g.fillStyle=l; g.fillRect(0,0,w,h);
  })}));
  group.add(ground,sky);
  return {setScreen, scroll:t=>{ boards[0].offset.x=-t*.055; boards[1].offset.x=t*.03; }};
}

// Floodlights. Two of them cast shadows, as at night in a real stadium. Their
// shadow maps only cover what the camera sees: that is what makes them sharp.
const LAMPS = [
  {from:[-46,58,40], colour:'#fff6ea', power:1.75, shadow:1},
  {from:[52,50,34],  colour:'#eaf2ff', power:1.05, shadow:.5},
  {from:[-20,46,-64],colour:'#e4eeff', power:.95},
  {from:[40,40,-50], colour:'#fff2e0', power:.55},
];
function addLights(scene) {
  scene.fog=new THREE.Fog(C('#2a3d5e'),60,420);
  scene.environment=nightEnvironment(); scene.environmentIntensity=.62;
  return LAMPS.map(d=>{
    const l=new THREE.DirectionalLight(C(d.colour),d.power);
    l.userData=d; l.position.set(...d.from); l.shadow.bias=-.0004; l.shadow.normalBias=.012; l.shadow.radius=2.2;
    scene.add(l,l.target);
    return l;
  });
}
let nightEnv=null;
const nightEnvironment = () => nightEnv ||= makeEnvironment('night');
function applyLightQuality() {
  R.lights.forEach((l,i)=>{
    l.visible = i<2 || quality.extraLights;
    l.castShadow = !!l.userData.shadow && (i===0 || quality.extraLights);
    l.intensity = l.userData.power*(quality.extraLights?1:1.35);
    const size = l.userData.shadow ? quality.shadow*l.userData.shadow : 0;
    if (size && l.shadow.mapSize.x!==size) { l.shadow.mapSize.set(size,size); l.shadow.map?.dispose(); l.shadow.map=null; }
  });
}
// Centre the shadow maps on the action, moved by whole shadow pixels so that
// the edges of the shadows never shimmer.
const fit = {c:new THREE.Vector3(), d:new THREE.Vector3(), x:new THREE.Vector3(), y:new THREE.Vector3()};
function fitShadows() {
  const span = camPos.distanceTo(camLook)*Math.tan(camera.fov*DEG/2)*Math.max(1,camera.aspect);
  const radius = Math.ceil(clamp(Math.max(span*1.35, camPos.y<6?17:0), 7, 66)/3)*3;
  fit.c.set(clamp(camLook.x,-L/2,L/2),0,clamp(camLook.z,-W/2,W/2));
  for (const l of R.lights) {
    if (!l.castShadow) continue;
    fit.d.set(...l.userData.from).normalize();
    fit.x.set(0,1,0).cross(fit.d).normalize(); fit.y.crossVectors(fit.d,fit.x);
    const texel = 2*radius/l.shadow.mapSize.x, u=Math.round(fit.c.dot(fit.x)/texel)*texel, v=Math.round(fit.c.dot(fit.y)/texel)*texel, w=fit.c.dot(fit.d);
    l.target.position.set(0,0,0).addScaledVector(fit.x,u).addScaledVector(fit.y,v).addScaledVector(fit.d,w);
    l.position.copy(l.target.position).addScaledVector(fit.d,110);
    const s=l.shadow.camera;
    if (s.right!==radius) { Object.assign(s,{left:-radius,right:radius,top:radius,bottom:-radius,near:20,far:200}); s.updateProjectionMatrix(); }
    l.shadow.normalBias=.006+texel*.6;
  }
}
