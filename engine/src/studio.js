const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(32,1,.04,20);
const L=105,W=68;
scene.environment=makeEnvironment('studio');scene.environmentIntensity=.62;
function light(colour,intensity,x,y,z) {
  const lamp=new THREE.DirectionalLight(C(colour),intensity);
  lamp.position.set(x,y,z);scene.add(lamp);return lamp;
}
const key=light('#fff1e0',2.5,-3,4.2,4);
key.castShadow=true;key.shadow.mapSize.set(4096,4096);key.shadow.radius=3;
Object.assign(key.shadow.camera,{left:-1.1,right:1.1,top:1.1,bottom:-1.1,near:1,far:12});
key.target.position.set(0,1,0);scene.add(key.target);key.shadow.bias=-.0004;key.shadow.normalBias=.006;
light('#a8c8ff',2.2,3.5,2.4,-3.5);
light('#ffe2bd',1.1,-4,1.5,-3);

const positions={
  fra26:{'Gardien':[16],'Défenseur':[3,4,5,17,26],'Milieu':[6,8,14],'Attaquant':[7,10,11,12,20]},
  esp26:{'Gardien':[23],'Défenseur':[12,14,22,24],'Milieu':[8,10,16],'Attaquant':[15,19,21]},
};
let clock=0;
let current,team,angle=.32,spinning=false,running=false,view='full',phase=0,dirty=true;
const press=(el,on)=>el.setAttribute('aria-pressed',String(on));

function choose(squad,num) {
  const data=MATCH_SQUADS[squad], name=data.members[num][0];
  const profile=matchProfile(squad,num,name);
  const position=Object.keys(positions[squad]).find(k=>positions[squad][k].includes(num));
  const keeper=position==='Gardien';
  const next=makePlayer(playerKit({...data,squad},profile,keeper),rng(num),String(num),keeper);
  // Only the active player occupies graphics memory. Never dispose the
  // shared contact texture when switching between players.
  if(current) {
    scene.remove(current.root);
    const resources=new Set();
    current.root.traverse(o=>{
      if(!o.isMesh) return;
      resources.add(o.geometry); resources.add(o.material);
      for(const t of [o.material.map]) if(t && t!==blobTex && !sharedTexture(t)) resources.add(t);
      if(o.skeleton) resources.add(o.skeleton);
    });
    resources.forEach(o=>o.dispose());
  }
  current=next;scene.add(current.root);
  current.track=[-2,8].map(t=>({t,x:L/2,y:W/2-6*t}));
  prepareMotion(current,current.track.map(p=>({t:p.t,x:p.x,y:p.y-8,z:.5})));
  $('name').textContent=name;
  $('role').textContent=position+'  /  N° '+num;
  $('country').textContent=data.name;
  $('digit').textContent=num;
  stage.style.setProperty('--glow',squad==='fra26'?'#355886':'#67404a');
  if(team!==squad) {
    team=squad;
    $('list').replaceChildren();
    for(const n of Object.values(positions[squad]).flat()) {
      const btn=document.createElement('button'), badge=document.createElement('span');
      badge.textContent=String(n).padStart(2,'0');btn.dataset.num=n;
      btn.append(badge,data.members[n][0]);btn.onclick=()=>choose(squad,n);
      $('list').append(btn);
    }
    for(const btn of document.querySelectorAll('[data-team]')) press(btn,btn.dataset.team===team);
  }
  for(const btn of $('list').children) press(btn,+btn.dataset.num===num);
  dirty=true;
}
function setView(mode) {
  view=mode;dirty=true;
  for(const btn of $('views').children) press(btn,btn.dataset.view===mode);
}
for(const btn of $('views').children) btn.onclick=()=>setView(btn.dataset.view);
for(const btn of document.querySelectorAll('[data-team]'))
  btn.onclick=()=>choose(btn.dataset.team,btn.dataset.team==='fra26'?10:19);
$('spin').onclick=()=>press($('spin'),spinning=!spinning);
$('run').onclick=()=>{press($('run'),running=!running);dirty=true;};
$('turn').onclick=()=>{
  angle=Math.cos(angle)>=0?Math.PI:0;press($('spin'),spinning=false);dirty=true;
};
let pointer;
const canvas=renderer.domElement;
canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId);pointer=e.clientX;
  press($('spin'),spinning=false);
};
canvas.onpointermove=e=>{
  if(pointer==null) return;
  angle+=(e.clientX-pointer)*Math.PI*2/stage.clientWidth;
  pointer=e.clientX;dirty=true;
};
canvas.onlostpointercapture=()=>{pointer=null;};
function resize() {
  const w=stage.clientWidth,h=stage.clientHeight;
  camera.aspect=w/h;
  renderer.setSize(w,h,false);dirty=true;
}
new ResizeObserver(resize).observe(stage);
function draw() {
  studioPose(current,angle,clock);worldTime.value=clock;
  const scale=current.root.scale.y;
  if(running) {
    const t=1+phase%2;
    posePlayer(current,t,{x:L/2,y:W/2-6*t-8,z:.5});
    current.root.position.set(0,0,0);current.root.rotation.y=angle;
  }
  const [height,span]=view==='full'?[.95,2.43]:view==='chest'?[1.39,1.14]:[1.695,running?.62:.46];
  const target=scale*(height-(view==='full'&&stage.clientHeight<560?.047:0));
  const distance=span*scale/(2*Math.tan(camera.fov*DEG/2))*Math.max(1,(view==='head'?.7:.55)/camera.aspect);
  camera.position.set(0,target+.028,distance);
  camera.lookAt(0,target,0);camera.updateProjectionMatrix();renderer.render(scene,camera);
  dirty=false;
}
let prev=0;
function tick(now) {
  const dt=Math.min(.06,(now-prev)/1000);prev=now;
  if(spinning) angle+=dt*.78;
  if(running) phase+=dt;
  clock+=dt;
  if(dirty||running||spinning) draw();
  requestAnimationFrame(tick);
}
loadPlayerAssets().then(()=>{resize();choose('esp26',19);setView('full');tick(0);}).catch(e=>{$('name').textContent=e.message;});
