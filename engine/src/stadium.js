// Sweep the same rounded rectangle through each level. Shared corners prevent
// gaps between the end stands and touchline stands at low viewing angles.
function stadiumRing(offset, height) {
  const x = L/2-9, z = W/2-9, radius = offset+9;
  const pts = [];
  for (let q=0; q<4; q++) {
    const cx = q===0 || q===3 ? x : -x, cz = q<2 ? z : -z;
    for (let i=0; i<=14; i++) {
      const a = (q+i/14)*Math.PI/2;
      pts.push(new THREE.Vector3(cx+radius*Math.cos(a),height,cz+radius*Math.sin(a)));
    }
  }
  pts.push(pts[0].clone());
  return pts;
}

function supporters(teams) {
  return canvasTex(2048,512,(g,w,h)=>{
    const rand = rng(301);
    g.fillStyle = '#091221'; g.fillRect(0,0,w,h);
    const shirts = ['#d9e3ea','#8696ae','#27364c','#33415e','#101a30','#50566b','#61859b','#bac8d0'];
    const heads = ['#cea487','#af785d','#865941','#e3b792','#694738'];
    const pick = arr=>arr[Math.floor(rand()*arr.length)];
    for(let row=0; row<22; row++) {
      const y = row*24;
      g.fillStyle = '#27374a'; g.fillRect(0,y+18,w,2);
      for(let col=0; col<92; col++) {
        const x = (col+.5)*w/92 + rand()*4-2;
        if (col%46<3) {
          g.fillStyle = '#444d58'; g.fillRect(x-13,y,26,24);
          g.fillStyle = '#9b9d92'; g.fillRect(x-13,y+8,26,2); g.fillRect(x-13,y+20,26,2);
          continue;
        }
        if (rand()<.058) continue;
        const cy = y+rand()*11;
        const team = col>46 ? teams.away.color : teams.home.color;
        const shirt = rand()<.39 ? team : pick(shirts);
        g.globalAlpha = .42+rand()*.58;
        g.fillStyle = shirt;
        roundRect(g,x-9,cy+6,18,22,6); g.fill();
        g.fillStyle = '#080f223d'; g.fillRect(x-9,cy+14,18,15);
        const tone = pick(heads);
        g.fillStyle = tone;
        g.beginPath(); g.ellipse(x,cy+2,5,6,0,0,7); g.fill();
        g.fillStyle = rand()<.86?'#231e23':'#aa8968';
        g.beginPath(); g.ellipse(x,cy-1,5,3.8,0,0,7); g.fill();
        if (rand()<.14) {
          g.lineWidth = 3; g.strokeStyle = tone;
          g.beginPath(); g.moveTo(x-7,cy+10); g.lineTo(x-12,cy-7);
          g.moveTo(x+7,cy+10); g.lineTo(x+11,cy-7); g.stroke();
          if(rand()<.38) {
            g.fillStyle = rand()<.45 ? '#eaf2ff' : team; g.fillRect(x-13,cy-10,25,5);
          }
        }
        if(rand()<.009) {
          g.fillStyle = '#efffff'; g.fillRect(x+5,cy+5,3,3);
        }
        g.globalAlpha = 1;
      }
    }
    for (const x of [214,1238]) {
      g.fillStyle = '#080e17'; g.fillRect(x,h-124,124,124);
      g.fillStyle = '#405064'; g.fillRect(x-6,h-132,136,9);
      g.fillStyle = '#7ce4bc'; g.fillRect(x+47,h-117,32,9);
    }
    const shade = g.createLinearGradient(0,0,0,h);
    shade.addColorStop(0,'#00091beb'); shade.addColorStop(.64,'#05122836');
    shade.addColorStop(1,'#02102588'); g.fillStyle = shade; g.fillRect(0,0,w,h);
  });
}

function buildStadium(group,teams) {
  // One strip per architectural element, including the wraparound LED boards.
  function band(bottom,top,colour,map=null,period=1,shift=0) {
    const low = stadiumRing(...bottom), high = stadiumRing(...top);
    const pos = [], uv = [], idx = [], lengths=[0];
    for (let i=1;i<low.length;i++) lengths.push(lengths[i-1]+low[i].distanceTo(low[i-1]));
    const total = lengths[lengths.length-1], repeats = Math.max(1,Math.round(total/period));
    low.forEach((v,i)=>{
      const u = lengths[i]*repeats/total+shift;
      pos.push(...v.toArray(),...high[i].toArray());
      uv.push(u,0,u,1);
      const k = 2*i;
      if (i) idx.push(k-2,k-1,k,k,k-1,k+1);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setIndex(idx);
    if (map) map.wrapS = THREE.RepeatWrapping;
    const material = new THREE.MeshBasicMaterial({map,color:C(colour),side:THREE.DoubleSide,toneMapped:false});
    group.add(new THREE.Mesh(geo,material));
  }
  const ad = canvasTex(2048,64,(g,w,h)=>{
    g.textAlign='center'; g.textBaseline='middle';
    g.font='900 41px sans-serif';
    for (let i=0;i<4;i++) {
      g.fillStyle=['#11389b','#0b172b','#12b6ad','#0b172b'][i]; g.fillRect(512*i,0,512,h);
      g.fillStyle=i===2?'#081831':'#f3fcff';
      g.fillText(['F O O T 3 D','//   REPLAY   //','F O O T 3 D','///   90  +  3   ///'][i],512*i+256,34);
    }
    g.fillStyle='#06142355'; for(let y=0;y<h;y+=3) g.fillRect(0,y,w,1);
  });
  const crowd = supporters(teams);
  const boxes = canvasTex(512,64,(g,w,h)=>{
    g.fillStyle='#101929'; g.fillRect(0,0,w,h);
    const rand=rng(12);
    for(let x=0;x<w;x+=32) {
      g.fillStyle=rand()<.22?'#202737':'#465468'; g.fillRect(x,10,30,44);
      g.fillStyle=rand()<.72?'#d9d3bb':'#899fb0'; g.fillRect(x,12,30,3);
      g.fillStyle='#0c1523'; g.fillRect(x,44,30,9);
    }
  });
  const lamps = canvasTex(512,64,(g,w,h)=>{
    g.fillStyle='#121c2c';g.fillRect(0,0,w,h);
    g.shadowColor='#9edfff';g.shadowBlur=15;
    g.fillStyle='#effaff';
    for(let x=30;x<390;x+=24) for(let y=11;y<52;y+=23) g.fillRect(x,y,18,17);
  });
  const roof = canvasTex(256,256,(g,w,h)=>{
    g.fillStyle='#10192b';g.fillRect(0,0,w,h);
    g.strokeStyle='#26344a';g.lineWidth=7;
    g.beginPath();g.moveTo(0,0);g.lineTo(w,h);g.lineTo(w,0);g.lineTo(0,h);g.closePath();g.stroke();
    g.fillStyle='#394760';g.fillRect(0,0,7,h);
  });
  band([5,.015],[5.16,.94],'#f6fcff',ad,32);
  band([5.16,.94],[5.48,.94],'#272f3a');
  band([5.48,.94],[5.48,0],'#151d29');
  band([8,0],[8,1.66],'#172338');
  band([8,1.66],[8,1.8],'#8493a3');
  band([8,1.8],[22,10.6],'#dddce4',crowd,49);
  band([22,10.6],[21,11],'#080f20');
  band([21,11],[21,12.05],'#94baff',ad,47,.125);
  band([21,12.05],[21,12.16],'#9de2ff');
  band([21,12.16],[21,14.4],'#deeeff',boxes,22);
  band([21,14.4],[20,14.7],'#0b1528');
  band([20,14.7],[20,15.2],'#445167');
  band([20,15.2],[37,27.3],'#b4bfd2',crowd,50,.39);
  band([37,27.3],[37,31],'#0b1222');
  band([37,31],[10,27],'#ffffff',roof,12);
  band([10,27],[10,26.8],'#a2bad3');
  band([10,26.8],[11,25.9],'#ffffff',lamps,11);
  const ground = flat(new THREE.Mesh(new THREE.PlaneGeometry(L+100,W+100),
    new THREE.MeshLambertMaterial({color:C('#172333')})));
  ground.position.y = -.05; group.add(ground);
  // A soft halo around each bank of floodlights, without extra shadow maps.
  for(const [a,b] of stadiumRingSegments(10,26.3)) {
    const count=Math.max(1,Math.round(a.distanceTo(b)/11));
    for(let j=0;j<count;j++) {
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color:C('#a7d6ff'),
        blending:THREE.AdditiveBlending,opacity:.22,transparent:true,depthWrite:false}));
      glow.position.lerpVectors(a,b,(j+.5)/count);
      glow.scale.set(18,9,1);group.add(glow);
    }
  }
  const skyTex = canvasTex(16,256,(g,w,h)=>{
    const grad=g.createLinearGradient(0,0,0,h);
    grad.addColorStop(0,'#030612');grad.addColorStop(.3,'#0e1c38');grad.addColorStop(.5,'#2d4263');
    g.fillStyle=grad;g.fillRect(0,0,w,h);
  });
  group.add(new THREE.Mesh(new THREE.SphereGeometry(700,32,16),
    new THREE.MeshBasicMaterial({map:skyTex,side:THREE.BackSide,fog:false,depthWrite:false})));
}

function* stadiumRingSegments(offset,height) {
  const ring=stadiumRing(offset,height);
  for(let i=1;i<ring.length;i++) yield [ring[i-1],ring[i]];
}

function addLights(scene) {
  scene.fog = new THREE.Fog(C('#16243c'),48,182);
  scene.add(new THREE.HemisphereLight(C('#d8e6ff'),C('#75876a'),.56));
  const key = new THREE.DirectionalLight(C('#fff3df'),1.42);
  key.position.set(-68,84,48); key.castShadow=true;
  key.shadow.mapSize.set(ART.shadowSize,ART.shadowSize);
  const half = Math.max(65, Math.hypot(L,W)/2+4);
  Object.assign(key.shadow.camera,{left:-half,right:half,top:half,bottom:-half,near:12,far:265});
  key.shadow.bias=-.0002; key.shadow.normalBias=.012;
  const rim = new THREE.DirectionalLight(C('#c4ddff'),1.25);
  rim.position.set(44,23,-75);
  scene.add(key,rim);
}
