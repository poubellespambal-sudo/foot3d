// Low-frequency colour and wear stay fixed to the pitch. A second UV set
// repeats grass blades every 3 m, instead of magnifying one stadium-sized map.
function grassTexture() {
  return canvasTex(2048,1024,(g,w,h)=>{
    const rand = rng(123);
    const pixels = g.createImageData(w,h), data = pixels.data;
    const grids = [9,40,164].map(n=>{
      const values = Float32Array.from({length:(n+1)*(n+1)},()=>rand()-.5);
      return (x,y)=>{
        x*=n; y*=n;
        const i=Math.floor(x), j=Math.floor(y), k=j*(n+1)+i;
        const a=smooth(0,1,x-i), b=smooth(0,1,y-j);
        return mix(mix(values[k],values[k+1],a),mix(values[k+n+1],values[k+n+2],a),b);
      };
    });
    const pass = Float32Array.from({length:w},()=>rand()-.5);
    for(let y=0;y<h;y++) for(let x=0;x<w;x++){
      const u=x/w, v=y/h, i=(y*w+x)*4;
      const patch=grids[0](u,v)*11+grids[1](u,v)*12+grids[2](u,v)*14;
      const stripe=(Math.floor(u*18)%2)*10+(Math.floor(v*10)%2)*3;
      const edge=12*Math.pow(2*Math.abs(.5-v),4)+6*Math.pow(2*Math.abs(.5-u),4);
      const n=patch+(rand()-.5)*24+pass[x]*4+stripe-edge;
      const xGoal = Math.min(u,1-u)*L, dy=(v-.5)*W;
      const worn=Math.max(0,1-((xGoal-1.6)**2/20+dy*dy/32))*(.36+rand()*.64)
        +Math.max(0,1-((xGoal-11)**2+dy*dy)/3)*rand()*.6;
      data[i]=34+n*.79+worn*91; data[i+1]=99+n+worn*22; data[i+2]=48+n*.52-worn*21;data[i+3]=255;
    }
    g.putImageData(pixels,0,0);
    // Blade scars and boot divots around the areas of heavy use.
    for(let j=0;j<3900;j++) {
      const x = rand()*w, y=rand()*h;
      g.fillStyle=rand()<.52?'#081e183d':'#d7e88731';
      g.fillRect(x,y,rand()*3+.6,rand()*1.8+.4);
    }
  });
}
function fibres() {
  const tex=canvasTex(512,512,(g,w,h)=>{
    const rand=rng(311);
    g.fillStyle='#bcbcbc';g.fillRect(0,0,w,h);
    for(let j=0;j<32000;j++){
      const x=rand()*w,y=rand()*h;
      g.strokeStyle=rand()<.56?'#ffffffb0':'#30303080';
      g.lineWidth=.5+rand()*1.4;
      g.beginPath();g.moveTo(x,y);g.lineTo(x+rand()*6-2,y-rand()*7);g.stroke();
    }
  },false);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  return tex;
}

function buildPitch(group) {
  const detail=fibres();
  const runoff = flat(new THREE.Mesh(new THREE.PlaneGeometry(L+16,W+12),
    new THREE.MeshStandardMaterial({color:C('#204d31'),roughness:1})));
  runoff.position.y=-.02;runoff.receiveShadow=true;
  const plane=new THREE.PlaneGeometry(L,W);
  plane.setAttribute('uv2',new THREE.Float32BufferAttribute([0,W/3,L/3,W/3,0,0,L/3,0],2));
  const grass=flat(new THREE.Mesh(plane,new THREE.MeshStandardMaterial({
    map:grassTexture(),aoMap:detail,aoMapIntensity:.91,roughness:.96
  })));
  grass.receiveShadow=true;
  group.add(runoff,grass);

  const white = new THREE.MeshLambertMaterial({ color: C('#ceddc9') });
  const LW = 0.12;                              // line width, 12 cm
  const Y = 0.012;                              // just above the grass
  const add = (geo, x, y) => { const m = flat(new THREE.Mesh(geo, white)); m.position.copy(toWorld(x, y, Y)); m.receiveShadow = true; group.add(m); return m; };
  // A straight line from (x1,y1) to (x2,y2), drawn as a thin flat rectangle.
  const line = (x1, y1, x2, y2) => {
    const m = add(new THREE.PlaneGeometry(Math.hypot(x2 - x1, y2 - y1) + LW, LW), (x1 + x2) / 2, (y1 + y2) / 2);
    m.rotation.z = Math.atan2(y2 - y1, x2 - x1);
  };
  const rect = (x0, y0, x1, y1) => { line(x0, y0, x1, y0); line(x1, y0, x1, y1); line(x1, y1, x0, y1); line(x0, y1, x0, y0); };
  const arc = (cx, cy, r, a0, a1) => add(new THREE.RingGeometry(r - LW / 2, r + LW / 2, 96, 1, a0, a1 - a0), cx, cy);
  const spot = (x, y) => add(new THREE.CircleGeometry(0.18, 24), x, y);

  const cy = W / 2;
  rect(0, 0, L, W);                                   // touchlines + goal lines
  line(L / 2, 0, L / 2, W);                           // halfway line
  arc(L / 2, cy, 9.15, 0, 2 * Math.PI);               // centre circle
  spot(L / 2, cy);
  for (const side of [0, 1]) {
    const gx = side ? L : 0, dir = side ? -1 : 1;     // goal line and direction into the pitch
    rect(gx, cy - 20.16, gx + dir * 16.5, cy + 20.16); // penalty area
    rect(gx, cy - 9.16, gx + dir * 5.5, cy + 9.16);    // goal area
    spot(gx + dir * 11, cy);                           // penalty spot
    const a = Math.acos(5.5 / 9.15);                   // where the arc meets the box
    if (side) arc(L - 11, cy, 9.15, Math.PI - a, Math.PI + a);
    else arc(11, cy, 9.15, -a, a);
  }
  arc(0, 0, 1, 0, 90 * DEG); arc(L, 0, 1, 90 * DEG, 180 * DEG);   // corner arcs
  arc(L, W, 1, 180 * DEG, 270 * DEG); arc(0, W, 1, 270 * DEG, 360 * DEG);
  // Corner flags.
  for (const [x, y] of [[0, 0], [L, 0], [L, W], [0, W]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 6), new THREE.MeshStandardMaterial({ color: C('#f5f5f5') }));
    pole.position.copy(toWorld(x, y, 0.75)); pole.castShadow = true;
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.32), new THREE.MeshStandardMaterial({ color: C('#ffd60a'), side: THREE.DoubleSide }));
    flag.position.copy(toWorld(x, y, 1.33)); flag.position.x += 0.23;
    group.add(pole, flag);
  }
  group.add(buildGoal(0), buildGoal(L));
}

// A small, world-anchored patch of blades for the low cameras. Each triangle
// wraps as a unit beyond the fade radius. No CPU vertex uploads during play.
function buildBlades() {
  const rand = rng(20), positions=[], anchors=[], colours=[];
  for(let i=0;i<68000;i++) {
    const x=rand()*14, z=rand()*14, yaw=rand()*Math.PI;
    const dx=Math.cos(yaw)*.006, dz=Math.sin(yaw)*.006;
    positions.push(-dx,-.002,-dz, dx,-.002,dz, rand()*.025-.008,.012+rand()*.023,rand()*.022-.011);
    const c=C(rand()<.48?'#3c7438':'#215730');
    for(let j=0;j<3;j++) {
      anchors.push(x,z);
      const f = j===2 ? 1.45+rand()*.78 : .8;
      colours.push(c.r*f,c.g*f,c.b*f);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('anchor',new THREE.Float32BufferAttribute(anchors,2));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  // Bias the blade normals upwards to blend with the ground lighting.
  const normals = new Float32Array(positions.length);
  for (let i=1;i<normals.length;i+=3) normals[i]=1;
  geo.setAttribute('normal',new THREE.BufferAttribute(normals,3));
  const mat = new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  mat.onBeforeCompile = shader=>{
    shader.uniforms.eye = {value:camera.position};
    shader.vertexShader = 'uniform vec3 eye; attribute vec2 anchor;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      vec2 relative = mod(anchor-eye.xz+7.,14.)-7.;
      vec3 transformed = position;
      transformed.xz += relative+eye.xz;
      transformed.y -= .04*smoothstep(4.5,6.9,length(relative));
    `).replace('#include <lights_lambert_vertex>', `
      #include <lights_lambert_vertex>
      vLightBack = vLightFront;
      vIndirectBack = vIndirectFront;
    `);
  };
  const mesh = new THREE.Mesh(geo,mat);
  mesh.frustumCulled=false; mesh.receiveShadow=true;
  return mesh;
}
