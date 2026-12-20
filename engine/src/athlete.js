// One skinned draw per player. All shapes are built in the bind pose, in
// metres. Local +Z points forward. Share an atlas between face and jersey.
function shirtPrint(kit, number, face) {
  return canvasTex(1024, 512, g => {
    paintFace(g,face);
    const w=512,h=256;
    g.save();
    g.beginPath(); g.rect(0,0,w,512); g.clip(); g.scale(1,2);
    const ink = kit.trim || (C(kit.shirt).getHSL({}).l > .5 ? '#121d38' : '#f7fbff');
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.fillStyle = kit.shirt; g.fillRect(0, 0, w, 242);
    const france=kit.squad==='fra26' && kit.trim;
    // Alternating jacquard panels and stitch ridges follow the jersey UVs.
    for(let i=0;i<16;i++) {
      const x=i*32;
      for(let y=0;y<242;y+=52) {
        g.save();g.beginPath();g.rect(x,y,32,52);g.clip();
        g.strokeStyle=france?'#82aaff38':'#39201112'; g.lineWidth=.65;
        for(let j=-54;j<90;j+=4){
          g.beginPath();g.moveTo(x+j,y);g.lineTo(x+j+(france?((i+y/52)%2?40:-40):2),y+52);g.stroke();
        }
        g.restore();
      }
    }
    for(let y=0;y<242;y+=2) {
      g.fillStyle='rgba(0,0,0,.042)';g.fillRect(0,y,512,.5);
    }
    for (const x of [0,256,512]) {
      const side=g.createLinearGradient(x-58,0,x+58,0);
      side.addColorStop(0,'#0000');side.addColorStop(.5,'#05081373');side.addColorStop(1,'#0000');
      g.fillStyle=side; g.fillRect(x-58,0,116,242);
      g.fillStyle=kit.trim||ink;g.fillRect(x-1,36,2,206);
    }
    for (let i=0;i<7;i++) {
      const y=176+i*9;
      for(const x of [0,256,512]) for(const s of [-1,1]) {
        g.save(); g.translate(x,y); g.scale(s,1);
        const fold=g.createLinearGradient(0,-5,0,6);
        fold.addColorStop(0,'#0000'); fold.addColorStop(.45,'#0b0c1a32'); fold.addColorStop(.6,'#ffffff28'); fold.addColorStop(1,'#fff0');
        g.fillStyle=fold;g.rotate(.26*Math.sin(i*12.7+x*.07));
        g.beginPath();g.moveTo(0,-6);g.lineTo(82+20*Math.sin(i),0);g.lineTo(0,6);g.fill();g.restore();
      }
    }
    const shade = g.createLinearGradient(0, 0, 0, 242);
    shade.addColorStop(0,'#0004'); shade.addColorStop(.24,'#0000');
    shade.addColorStop(.76,'#0000'); shade.addColorStop(1,'#0004');
    g.fillStyle = shade; g.fillRect(0, 0, w, 242);
    g.fillStyle = ink;
    g.textBaseline = 'middle'; g.textAlign = 'center';
    g.font = 'bold 17px Arial'; g.fillText(kit.profile?.print.toUpperCase() || 'F O O T 3 D', 384, 49, 112);
    g.font = 'bold 122px Arial Narrow, Arial'; g.fillText(number, 384, 127, 104);
    g.font = 'bold 41px Arial Narrow, Arial'; g.fillText(number, 128, 103, 45);
    // An original stitched crest with country colours.
    if(france) g.fillStyle='#ffbe7b';
    g.beginPath(); g.moveTo(153,63); g.lineTo(174,63); g.lineTo(172,80);
    g.lineTo(164,86); g.lineTo(155,80); g.closePath(); g.fill();
    g.fillStyle = kit.shirt; g.fillRect(161,66,5,14);
    g.fillStyle = ink; g.fillRect(84,69,18,4);
    for (const x of france?[]:[52,204,308,460]) {
      g.fillRect(x, 0, 5, 48);
      if (kit.trim) {
        g.fillRect(x+8, 0, 2, 45);
        g.fillRect(x-5, 0, 2, 45);
      }
    }
    if (kit.trim) {
      const flag = kit.squad==='fra26' ? ['#194490','#fff','#ee294a'] : ['#a51e37','#ffca4c','#a51e37'];
      flag.forEach((c,i) => {
        g.fillStyle=c;
        if(kit.squad==='fra26') g.fillRect(156+i*5,66,5,12);
        else g.fillRect(156,66+i*4,15,4);
      });
      g.fillStyle='#ffcb53';
      for(const x of (france?[158,169]:[164])){
        g.beginPath();
        for(let i=0;i<10;i++) {
          const a=Math.PI*i/5,r=i%2?2:4.5;
          g.lineTo(x+Math.sin(a)*r,57-Math.cos(a)*r);
        }
        g.fill();
      }
    }
    g.restore();
    // Fine-grained hair swatch, separated from the white vertex-colour texel.
    const fibres=g.createImageData(192,24), random=rng(face.seed);
    for(let i=0;i<fibres.data.length;i+=4) {
      const k=115+140*random();
      fibres.data.set([k,k,k,255],i);
    }
    g.putImageData(fibres,0,488);
    for(let x=306;x<500;x++){
      const k=125+Math.floor(random()*130);
      g.fillStyle="rgb("+[k,k,k]+")";g.fillRect(x,488,1,24);
    }
  });
}

function makePlayer(kit, rand, number, keeper) {
  const skins = ['#eab791','#b77950','#915839','#663e2b','#d79b73','#804c34'];
  const hairs = ['#231912','#30231d','#171315','#684731','#161419'];
  const boots = ['#f5f8ee','#ff6036','#101628','#d7fe54','#2bd7eb'];
  const pick = arr => arr[Math.floor(rand()*arr.length)];
  const model = kit.profile;
  const skin = model?.skin || pick(skins), hair = model?.hair || pick(hairs), boot = model?.boot || pick(boots);
  const face=facialFeatures(model,skin,hair,Number(number)*113+(kit.squad==='fra26'?27:13));
  const dark = '#111726', white = '#edf4f6';
  const trim = kit.trim || (C(kit.shirt).getHSL({}).l > .5 ? dark : white);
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
  const distant = [];
  const pos = [], normal = [], uv = [], colours = [], indices = [], slots = [], weights = [];
  // Each cross section is [height, half width, half depth, forward offset,
  // lateral offset, parent influence]. Average normals across the UV seam.
  function loft(b, colour, rings, segments = 14, sculpt) {
    const c = colour?.isColor ? colour : C(colour || white);
    const start = pos.length/3, n = segments+1;
    rings.forEach(([y,rx,rz=rx,z=0,x=0,parent=0], j) => {
      for (let i=0; i<=segments; i++) {
        const u = i/segments, a = 2*Math.PI*(u-.25);
        const v={x:x+rx*Math.sin(a),y,z:z+rz*Math.cos(a),
          shade:1, u:colour ? .25 : u*.5, v:colour ? .014 : .068+.93*(y-.055)/.548};
        if(sculpt) sculpt(v,a,j);
        pos.push(b.origin.x+v.x,b.origin.y+v.y,b.origin.z+v.z);
        slots.push(b.slot, parent ? b.parent.slot : 0, 0, 0);
        weights.push(1-parent,parent,0,0);
        const tint=v.tint||c;
        if (colour) colours.push(tint.r*v.shade,tint.g*v.shade,tint.b*v.shade);
        else colours.push(v.shade,v.shade,v.shade);
        uv.push(v.u,v.v);
        if (j && i) {
          const k = start + j*n+i;
          indices.push(k-n-1,k-n,k, k-n-1,k,k-1);
        }
      }
    });
    // The distant pass shares positions, skinning, UVs and full normals.
    // Thin secondary fibres disappear, the cap and main locks remain.
    if(b!==head || segments>3) {
      const dx=b===head && segments>=40 ? 2 : 1;
      const dy=b===head ? (rings.length>35?3:rings.length>=9?2:1) : 1;
      for(let j=0;j<rings.length-1;j+=dy) {
        const lower=start+j*n, upper=start+Math.min(j+dy,rings.length-1)*n;
        for(let i=0;i<segments;i+=dx) {
          const k=Math.min(i+dx,segments);
          distant.push(lower+i,lower+k,upper+k,lower+i,upper+k,upper+i);
        }
      }
    }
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
  loft(hips,kit.shorts,[[-.106,.02,.032],[-.082,.139,.075],[-.046,.18,.107,-.008],
    [.012,.182,.12,-.005],[.088,.162,.109],[.095,0]],24,(v,a)=>{
      v.shade=.55+.4*smooth(-.1,.02,v.y)-.1*Math.cos(a*4);
    });
  // A relaxed athletic cut. Wrinkles concentrate where fabric bunches at
  // the waistband. The upper seams blend into each moving deltoid.
  loft(body,null,[[.055,.175,.123],[.063,.181,.126],[.074,.177,.125],[.083,.18,.124],
    [.104,.174,.123],[.122,.178,.124],[.139,.171,.12],[.157,.173,.119],
    [.19,.164,.114],[.24,.165,.113],[.31,.178,.118],[.366,.197,.125],
    [.408,.207,.129,.007],[.449,.214,.127,.005],[.495,.228,.119],
    [.525,.241,.109],[.551,.225,.095],[.57,.172,.084],[.588,.108,.078]],40,(v,a)=>{
    const y=v.y,side=Math.abs(Math.sin(a)), waist=1-smooth(.11,.35,y);
    const fold=Math.sin(11*a+y*14)*.002+waist*(.004*Math.cos(7*a+y*65)+.002*Math.sin(a*16-y*112));
    v.x+=fold*Math.sin(a);v.z+=fold*Math.cos(a);
    v.u=.002+.496*(a/(2*Math.PI)+.25);
    v.shade=.97+fold*19-.17*side**6-.17*waist*Math.sin(116*y+4*a)-.13*smooth(.52,.61,y);
    if(y>.54)v.y-=.036*smooth(.55,.588,y)*Math.max(0,Math.cos(a))**4;
    if(y===.588){v.x=.108*Math.sin(a);v.z=.078*Math.cos(a);}
  });
  const collar=(v,a)=>{v.y-=.036*Math.max(0,Math.cos(a))**4;};
  loft(body,trim,[[.588,.108,.078],[.592,.102,.079],[.602,.091,.078],[.608,.061,.065]],40,collar);
  if(kit.trim && kit.squad==='fra26') {
    for(const s of [-1,1]) loft(body,trim,[[.524,.002,.002,.114,s*.054],[.564,.035,.01,.088,s*.057],
      [.593,.018,.009,.054,s*.076]],10);
  }
  loft(body,skin,[[.542,.061,.061],[.605,.064,.064,.004],[.638,.056,.061,.004],
    [.661,.056,.059,.006],[.687,.057,.063,.003],[.72,.057,.065,.002],[.733,.04,.05]],20,(v,a)=>{
    v.shade=.66+.093*Math.cos(4*a)-.33*smooth(.627,.685,v.y);
  });
  sculptHead(face,head,loft,oval);
  styleHead(face,head,oval,loft);
  if(!model) rand(); // Preserve the phase sequence of existing replays.
  const legs = [], arms = [];
  const contactMat = new THREE.MeshBasicMaterial({map:blobTex,transparent:true,opacity:.91,depthWrite:false});
  const contactGeo = new THREE.PlaneGeometry(.31,.52);
  for (const s of [-1,1]) {
    const thigh = bone(hips,s*.103,0), knee = bone(thigh,0,-ART.thigh);
    const foot = bone(knee,0,-ART.shin);
    const contact = flat(new THREE.Mesh(contactGeo,contactMat.clone()));
    root.add(contact);
    legs.push({thigh,knee,foot,contact});
    loft(thigh,kit.shorts,[[-.207,.09,.092],[-.201,.094,.1],[-.179,.092,.102],
      [-.143,.096,.11],[-.09,.1,.118,-.004],[-.042,.103,.125,-.006,-.007*s,.27],[.011,.104,.125,0,-.013*s,.61],
      [.046,.092,.113,0,-.016*s,.86],[.068,.08,.095,0,-.024*s,1]],
      24,(v,a)=>{
        const fold=.004*Math.cos(a*8+v.y*12)+.003*Math.cos(13*a-v.y*7);
        const outside=s*Math.sin(a);
        v.shade=.87+fold*20+.15*outside-.29*smooth(.005,.069,v.y);
        v.z+=fold*Math.cos(a); v.x+=fold*Math.sin(a);
      });
    loft(thigh,trim,[[-.204,0],[-.206,.095,.102],[-.199,.096,.103]],20);
    // One skin surface crosses the joint. The rings above the kneecap
    // are weighted to the thigh, those below it follow the shin.
    loft(knee,skin,[[-.103,.046,.048],[-.053,.052,.054,-.002],[-.012,.052,.059,.003,0,.28],
      [.01,.054,.061,.003,0,.55],[.039,.056,.058,0,0,.88],[.068,.058,.061,0,0,1],
      [.111,.067,.067,0,0,1],[.169,.076,.078,.003,0,1],[.215,.079,.084,.002,0,1],
      [.281,.081,.088,0,0,1]],18,(v,a)=>{
        const muscle=Math.cos(a*3+v.y*9);
        v.z+=.003*muscle;v.shade=.93+.062*muscle-.45*smooth(.195,.28,v.y);
      });
    loft(knee,kit.socks,[[-.446,.035,.043],[-.411,.038,.045],[-.398,.037,.042],[-.379,.039,.045],
      [-.362,.037,.043],[-.314,.038,.046],[-.256,.046,.054,-.007],[-.207,.054,.062,-.011],
      [-.168,.057,.065,-.009],[-.124,.054,.063,-.004],[-.095,.055,.061],[-.094,0]],18,(v,a)=>{
        v.shade=.94+.055*Math.sin(a*7)+.035*Math.cos(v.y*189);
      });
    loft(knee,trim,[[-.122,.055,.064,-.004],[-.114,.056,.063,-.002]],18);
    loft(knee,trim,[[-.107,.055,.062],[-.103,.056,.063]],18);
    loft(foot,boot,[[-.073,.049,.137,.063],[-.055,.055,.14,.065],
      [-.039,.053,.14,.065],[-.028,.051,.131,.058],[-.016,.047,.103,.034],
      [.006,.044,.069,.009],[.025,.04,.05,-.005],[.026,0]],18,(v,a)=>{
        v.x-=s*.008*smooth(.11,.19,v.z);
        v.shade=.79+.2*Math.cos(a)+.11*Math.cos(9*a);
      });
    for(const side of [-1,1]) {
      loft(foot,white,[[-.059,.002,.018,.001,.05*side],[-.049,.003,.055,.049,.053*side],
        [-.038,.002,.029,.103,.047*side]],7);
    }
    loft(foot,dark,[[-.081,0,0,.064],[-.077,.052,.132,.066],[-.064,.056,.137,.067]]);
    for (const z of [-.024,.127]) for (const x of [-.033,.033])
      loft(foot,dark,[[-.088,.009,.01,z,x],[-.074,.012,.014,z,x]],6);
    for (let i=0;i<5;i++) oval(foot,boot==='#f5f8ee'?dark:white,0,.009-i*.007,.061+i*.019,.029-i*.001,.003,.004,7);
    const upper = bone(body,s*.208,.492), elbow = bone(upper,0,-.309);
    arms.push({upper,elbow});
    loft(upper,kit.shirt,[[-.174,.058,.066],[-.132,.063,.072],[-.092,.069,.073],
      [-.044,.074,.081,0,-s*.005,.11],[-.009,.078,.087,0,-s*.009,.27],
      [.021,.071,.084,0,-s*.015,.49],[.046,.059,.075,0,-s*.023,.66],
      [.061,.046,.06,0,-s*.034,.77],[.069,.015,.033,0,-s*.061,.94],[.071,0,0,0,-s*.066,1]],20,(v,a)=>{
        v.shade=.87+.13*s*Math.sin(a)+.05*Math.cos(7*a+v.y*23);
      });
    loft(upper,trim,[[-.179,0],[-.18,.06,.066],[-.169,.061,.068]],18);
    loft(upper,kit.shirt,[[-.171,.061,.068],[-.165,.061,.069]],18);
    loft(elbow,skin,[[-.258,.027,.033],[-.218,.029,.034],[-.162,.034,.041],
      [-.106,.043,.049],[-.058,.046,.051],[-.023,.043,.044,0,0,.16],
      [.003,.041,.046,-.002,0,.57],[.031,.042,.045,0,0,.97],[.062,.046,.054,.005,0,1],
      [.095,.051,.059,.006,0,1],[.122,.052,.057,.004,0,1],[.15,.053,.056,0,0,1]],16,(v,a)=>{
        v.shade=.96-.43*smooth(.097,.15,v.y)+.07*Math.cos(3*a);
      });
    if(keeper || model?.style==='band') loft(elbow,white,[[-.263,.032,.04],[-.218,.034,.04]]);
    const hand=keeper?white:skin,k=keeper?1.26:1;
    loft(elbow,hand,[[-.326,.017*k,.034*k,.007],[-.305,.022*k,.043*k,.006],
      [-.271,.024*k,.039*k,.003],[-.244,.027,.032]],12);
    for(let i=0;i<4;i++){
      const z=(1.5-i)*.019*k+.005, len=[.058,.068,.063,.049][i]*k;
      loft(elbow,hand,[[-.317-len,0,0,z+.003,-s*.024],[-.313-len,.008*k,.008*k,z,-s*.023],
        [-.316-len*.55,.009*k,.009*k,z,-s*.006],[-.31,.01*k,.01*k,z]],8);
    }
    loft(elbow,hand,[[-.328,0,0,.052*k,-s*.023],[-.314,.011,.012,.05*k,-s*.02],
      [-.288,.014,.017,.04*k,-s*.017],[-.265,.011,.012,.022*k]],10);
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
  // Compute normals before appending the second index range.
  const closeCount=indices.length, farCount=distant.length;
  geo.setIndex(indices.concat(distant));
  function setDetail(close) {
    geo.setDrawRange(close?0:closeCount,close?closeCount:farCount);
  }
  setDetail(true);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,.92,0),1.6);
  const material = new THREE.MeshStandardMaterial({map:shirtPrint(kit,number,face),vertexColors:true,skinning:true,roughness:.73});
  const mesh = new THREE.SkinnedMesh(geo,material);
  mesh.add(hips);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.castShadow = true;
  root.add(mesh);
  const shadow = flat(new THREE.Mesh(new THREE.PlaneGeometry(1.05,1.42),
    new THREE.MeshBasicMaterial({map:blobTex,transparent:true,opacity:.76,depthWrite:false})));
  shadow.position.y = .016; root.add(shadow);
  if (model) root.scale.set(model.width,model.height/182,model.width);
  else root.scale.setScalar(keeper ? 1.04 : .965+rand()*.067);
  return {root,hips,body,head,setDetail,legs,arms,keeper,offset:rand(),kicks:[]};
}
