// One skinned draw per player. All shapes are built in the bind pose, in
// metres. Local +Z points forward. The jersey is the only printed surface.
function shirtPrint(kit, number) {
  return canvasTex(512, 256, (g, w, h) => {
    const ink = C(kit.shirt).getHSL({}).l > .5 ? '#121d38' : '#f7fbff';
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.fillStyle = kit.shirt; g.fillRect(0, 0, w, 242);
    for (let x = 0; x < w; x += 16) {
      g.fillStyle = 'rgba(0,0,0,.065)'; g.fillRect(x, 0, 8, 242);
      g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x, 0, 1, 242);
    }
    for (const x of [0, 256, 512]) {
      g.fillStyle = 'rgba(0,0,0,.26)'; g.fillRect(x-18, 0, 36, 242);
      g.fillStyle = ink; g.fillRect(x-2, 0, 4, 242);
    }
    const shade = g.createLinearGradient(0, 0, 0, 242);
    shade.addColorStop(0,'#0004'); shade.addColorStop(.24,'#0000');
    shade.addColorStop(.76,'#0000'); shade.addColorStop(1,'#0004');
    g.fillStyle = shade; g.fillRect(0, 0, w, 242);
    g.fillStyle = ink;
    g.textBaseline = 'middle'; g.textAlign = 'center';
    g.font = 'bold 19px sans-serif'; g.fillText('F O O T 3 D', 384, 49, 102);
    g.font = '900 124px sans-serif'; g.fillText(number, 384, 127, 124);
    g.font = 'bold 30px sans-serif'; g.fillText(number, 128, 111, 58);
    // Shield, chest piping and two shoulder stripes.
    g.beginPath(); g.moveTo(153,63); g.lineTo(174,63); g.lineTo(172,80);
    g.lineTo(164,86); g.lineTo(155,80); g.closePath(); g.fill();
    g.fillStyle = kit.shirt; g.fillRect(161,66,5,14);
    g.fillStyle = ink; g.fillRect(84,69,18,4);
    for (const x of [52,204,308,460]) g.fillRect(x, 0, 5, 48);
  });
}

function makePlayer(kit, rand, number, keeper) {
  const skins = ['#eab791','#b77950','#915839','#663e2b','#d79b73','#804c34'];
  const hairs = ['#231912','#30231d','#171315','#684731','#161419'];
  const boots = ['#f5f8ee','#ff6036','#101628','#d7fe54','#2bd7eb'];
  const pick = arr => arr[Math.floor(rand()*arr.length)];
  const skin = pick(skins), hair = pick(hairs), boot = pick(boots);
  const dark = '#111726', white = '#edf4f6';
  const trim = C(kit.shirt).getHSL({}).l > .5 ? dark : white;
  const root = new THREE.Group(), bones = [];
  function bone(parent, x, y, z = 0) {
    const b = new THREE.Bone();
    b.position.set(x,y,z);
    if (parent) parent.add(b);
    b.slot = bones.length;
    bones.push(b);
    b.updateWorldMatrix(true,false);
    b.origin = b.getWorldPosition(new THREE.Vector3());
    return b;
  }
  const pos = [], normal = [], uv = [], colours = [], indices = [], slots = [], weights = [];
  // Each cross section is [height, half width, half depth, forward offset,
  // lateral offset, parent influence]. Average normals across the UV seam.
  function loft(b, colour, rings, segments = 12) {
    const c = C(colour || white);
    const start = pos.length/3, n = segments+1;
    rings.forEach(([y,rx,rz=rx,z=0,x=0,parent=0], j) => {
      for (let i=0; i<=segments; i++) {
        const u = i/segments, a = 2*Math.PI*(u-.25);
        const fold = colour ? 1 : 1 + .014*Math.cos(a*11+y*15) + .008*Math.sin(a*19-y*12);
        pos.push(b.origin.x+x+rx*Math.sin(a)*fold, b.origin.y+y, b.origin.z+z+rz*Math.cos(a)*fold);
        slots.push(b.slot, parent ? b.parent.slot : 0, 0, 0);
        weights.push(1-parent,parent,0,0);
        if (colour) { colours.push(c.r,c.g,c.b); uv.push(.5,.018); }
        else { colours.push(1,1,1); uv.push(u,.068+.93*(y-.055)/.548); }
        if (j && i) {
          const k = start + j*n+i;
          indices.push(k-n-1,k-n,k, k-n-1,k,k-1);
        }
      }
    });
    for (let j=0; j<rings.length; j++) normal.push([start+j*n,start+j*n+segments]);
  }
  function oval(b, c, x, y, z, rx, ry, rz, n=10) {
    loft(b,c,[-1,-.72,0,.72,1].map(t=>{
      const r = Math.sqrt(1-t*t);
      return [y+ry*t,rx*r,rz*r,z,x];
    }),n);
  }
  const hips = bone(null,0,.94);
  const body = bone(hips,0,0);
  const head = bone(body,0,.625,.018);
  loft(hips,kit.shorts,[[-.105,0],[-.095,.177,.118],[-.034,.201,.147,-.008],[.088,.177,.12],[.095,0]],18);
  loft(body,null,[[.055,.173,.125],[.075,.193,.139],[.113,.18,.13],[.141,.186,.13],
    [.19,.172,.12],[.30,.185,.127],[.408,.214,.146,.008],[.486,.223,.139],
    [.523,.238,.115],[.56,.214,.088],[.603,.078,.078]],32);
  loft(body,trim,[[.58,.133,.085],[.603,.093,.083],[.606,.061,.061]],18);
  loft(body,skin,[[.576,.068],[.65,.061,.062,.015],[.71,.075,.069,.024]]);
  loft(head,skin,[[.019,0,0,.058],[.03,.053,.065,.045],[.07,.082,.095,.023],
    [.122,.092,.102,.016],[.175,.09,.109,.006],[.222,.073,.087],[.244,0]],18);
  const cut = rand();
  loft(head,hair,[[.082,.071,.052,-.053],[.103,.084,.071,-.033],[.135,.098,.092,-.015],[.177,.098,.116,.003],
    [.207,.091,.11,.008],[.236+cut*.024,.074,.081,.008],[.25+cut*.028,0]],18);
  oval(head,skin,0,.103,.119,.015,.025,.016);
  oval(head,'#884e3f',0,.068,.116,.024,.004,.004);
  for(const s of [-1,1]) {
    oval(head,skin,s*.09,.109,.004,.015,.03,.019);
    oval(head,hair,s*.037,.144,.111,.023,.005,.006);
    oval(head,'#302018',s*.036,.13,.112,.009,.005,.005);
  }
  const legs = [], arms = [];
  const contactMat = new THREE.MeshBasicMaterial({map:blobTex,transparent:true,opacity:.91,depthWrite:false});
  const contactGeo = new THREE.PlaneGeometry(.31,.52);
  for (const s of [-1,1]) {
    const thigh = bone(hips,s*.103,0), knee = bone(thigh,0,-ART.thigh);
    const foot = bone(knee,0,-ART.shin);
    const contact = flat(new THREE.Mesh(contactGeo,contactMat.clone()));
    root.add(contact);
    legs.push({thigh,knee,foot,contact});
    loft(thigh,kit.shorts,[[-.221,.084,.093],[-.212,.101,.112],[-.12,.102,.125,-.005],
      [-.024,.097,.135,-.012],[.035,.085,.104],[.075,0]]);
    loft(thigh,trim,[[-.216,.1,.111],[-.203,.103,.115]]);
    loft(thigh,skin,[[-.438,.061,.064],[-.39,.065,.068],[-.30,.078,.084,.006],[-.19,.084,.091]]);
    loft(knee,skin,[[-.087,.052,.056],[-.018,.06,.062,.005,0,.28],[.014,.063,.065,.005,0,.68],[.022,.061,.064,0,0,1]]);
    loft(knee,kit.socks,[[-.44,.037,.044],[-.365,.04,.045],[-.295,.045,.052],
      [-.175,.061,.072,-.008],[-.118,.064,.071,-.004],[-.073,.056,.063],[-.072,0]]);
    loft(knee,trim,[[-.108,.064,.071,-.003],[-.09,.062,.069,-.002]]);
    loft(foot,boot,[[-.073,.052,.133,.066],[-.048,.057,.139,.067],
      [-.026,.055,.128,.059],[.006,.05,.077,.014],[.027,.044,.052],[.029,0]]);
    loft(foot,dark,[[-.081,0,0,.064],[-.077,.052,.132,.066],[-.064,.056,.137,.067]]);
    for (const z of [-.024,.127]) for (const x of [-.033,.033])
      loft(foot,dark,[[-.088,.009,.01,z,x],[-.074,.012,.014,z,x]],6);
    for (let i=0;i<3;i++) oval(foot,boot==='#f5f8ee'?dark:white,0,.001-i*.005,.074+i*.019,.035,.005,.005,6);
    const upper = bone(body,s*.23,.49), elbow = bone(upper,0,-.309);
    arms.push({upper,elbow});
    loft(upper,kit.shirt,[[-.179,.065,.071],[-.11,.072,.077],[-.019,.078,.084],
      [.027,.068,.076],[.056,.042,.054,0,-s*.018],[.071,0,0,0,-s*.039]]);
    loft(upper,trim,[[-.179,.067,.073],[-.163,.069,.075]]);
    loft(upper,skin,[[-.301,.042,.044],[-.222,.053,.059],[-.169,.059,.063]]);
    loft(elbow,skin,[[-.27,.029,.031],[-.20,.033,.039],[-.079,.048,.052],
      [-.016,.043,.045,0,0,.24],[.013,.042,.044,0,0,1]]);
    if(keeper) loft(elbow,dark,[[-.28,.042],[-.23,.041]]);
    const hand = keeper ? white : skin;
    oval(elbow,hand,0,-.303,.009,keeper?.049:.035,keeper?.092:.07,keeper?.066:.044);
    oval(elbow,hand,-s*.027,-.297,.043,.017,.041,.018);
  }

  const geo = new THREE.BufferGeometry();
  for (const [name,arr,size] of [['position',pos,3],['color',colours,3],['uv',uv,2],['skinWeight',weights,4]])
    geo.setAttribute(name,new THREE.Float32BufferAttribute(arr,size));
  geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(slots,4));
  geo.setIndex(indices); geo.computeVertexNormals();
  const normals = geo.attributes.normal, v = new THREE.Vector3(), w = new THREE.Vector3();
  for (const [a,b] of normal) {
    v.fromBufferAttribute(normals,a).add(w.fromBufferAttribute(normals,b)).normalize();
    normals.setXYZ(a,v.x,v.y,v.z); normals.setXYZ(b,v.x,v.y,v.z);
  }
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,.92,0),1.6);
  const material = new THREE.MeshStandardMaterial({map:shirtPrint(kit,number),vertexColors:true,skinning:true,roughness:.8});
  const mesh = new THREE.SkinnedMesh(geo,material);
  mesh.add(hips);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.castShadow = true;
  root.add(mesh);
  const shadow = flat(new THREE.Mesh(new THREE.PlaneGeometry(1.05,1.42),
    new THREE.MeshBasicMaterial({map:blobTex,transparent:true,opacity:.76,depthWrite:false})));
  shadow.position.y = .016; root.add(shadow);
  root.scale.setScalar(keeper ? 1.04 : .965+rand()*.067);
  return {root,hips,body,head,legs,arms,keeper,offset:rand(),kicks:[]};
}
