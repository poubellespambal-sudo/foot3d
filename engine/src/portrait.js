// Art direction in millimetres. Shared landmarks drive both the surface
// and its diffuse map, so a change of proportions also moves the details.
// [temples, jaw, chin drop, cheek volume], [eye spacing/2, level, opening,
// cant, brow thickness], [nose half-width, tip level, projection],
// [lip half-width, fullness, corners], hairline, beard, iris.
const PORTRAITS = {
  'Maignan':   [[1.02,1.08, 3, 2],[33,129,.84, 1, 7],[21,90,22],[27,1.3,-1],181,'anchor'],
  'Koundé':    [[.96,.89,  4,-1],[31,128,.87, 2, 5],[18,87,23],[25,1.1,-1],179,'fine'],
  'Upamecano': [[1.06,1.13,0, 5],[34,125,.86, 2, 6],[23,90,20],[28,1.45,0],184,'strap'],
  'Saliba':    [[.99,1.02, 5, 0],[32,131,.91, 0, 7],[20,88,23],[27,1.34,1],187,'anchor'],
  'Lacroix':   [[.97,.94,  2, 1],[33,128,.89, 3, 5],[18,89,21],[25,1.2, 1],182,'fine','#746044'],
  'Digne':     [[.95,1.03, 3,-2],[31,126,.81, 0, 5],[16,85,29],[25,.82,-1],183,'shadow','#607575'],
  'Tchouaméni':[[1.01,1.04,3, 1],[33,129,.92, 3, 6],[21,89,22],[28,1.35,1],180,'fine'],
  'Rabiot':    [[.96,.98,  7,-2],[31,128,.89,-1, 7],[17,84,31],[26,1.03,0],189,'full','#615339'],
  'Koné':      [[1.04,.99,-1, 4],[34,125,1.03,2, 5],[21,91,21],[26,1.43,0],180,'fine'],
  'Dembélé':   [[.95,.86,  5,-1],[33,129,1.04,1, 5],[20,88,24],[29,1.31,2],187,'strap'],
  'Olise':     [[.97,.91,  4, 1],[32,126,.78, 2, 7],[18,87,22],[27,1.35,-1],178,'fine'],
  'Barcola':   [[.94,.87,  6, 0],[31,129,.98, 2, 5],[19,87,23],[26,1.26,0],184,'fine'],
  'Doué':      [[1.02,.97,-3, 4],[33,126,.95, 4, 6],[19,91,20],[28,1.36,2],179,'clean'],
  'Mbappé':    [[1.06,1.04,-4,7],[34,125,.81, 3, 5],[22,92,19],[30,1.44,3],180,'clean'],
  'Simón':     [[1.02,1.07,6,-1],[32,129,.83, 1, 8],[18,85,28],[26,.96,-1],186,'full'],
  'Porro':     [[.99,1.08,-1,0],[31,126,.78, 3, 8],[17,87,27],[27,1.04,1],178,'shadow'],
  'Cubarsí':   [[1,.94,   -2, 3],[32,125,.98, 0, 7],[17,88,24],[26,.97, 1],176,'clean'],
  'Laporte':   [[1.04,1.1, 4, 0],[32,128,.84, 1, 6],[18,86,28],[27,1,  0],184,'strap','#657574'],
  'Cucurella': [[.94,.88,  5,-2],[30,128,1.01,-1,8],[17,84,30],[28,1.01,2],182,'full'],
  'Rodri':     [[1.04,1.07,3, 2],[33,126,.85, 0, 7],[18,87,26],[28,.92, 1],183,'shadow'],
  'Fabián':    [[.94,.92,  8,-2],[30,130,.86, 1, 6],[16,83,30],[25,.89, 0],192,'strap','#695839'],
  'Yamal':     [[.99,.88, -3, 4],[32,126,.93, 3, 7],[20,91,21],[27,1.56,0],177,'clean'],
  'Olmo':      [[.97,.93,  2, 0],[31,127,.91,-1, 5],[16,87,25],[26,.95, 1],185,'clean','#57716f'],
  'Baena':     [[1.01,1.02,0, 2],[32,126,.9,  2, 8],[17,87,24],[27,1.1, 0],178,'strap'],
  'Oyarzabal': [[.95,.89,  6,-2],[30,129,.93, 0, 7],[16,84,29],[26,.93, 0],197,'shadow'],
};

function facialFeatures(model,skin,hair,seed) {
  const rand=rng(seed), name=model?.print;
  const [[width,jaw,chin,cheek],[eye,level,gaze,cant,brow],[nose,tip,projection],
    [mouth,lip,smile],line,beard,iris='#503426']=PORTRAITS[name] || [
      [.95+rand()*.1,.9+rand()*.18,rand()*6-3,rand()*4],[30+rand()*3,127,.9,1,6],
      [17+rand()*3,88,24],[26,1.1,0],183,'clean'];
  return {name,width,jaw,chin,cheek,eye,level,gaze,cant,brow,nose,tip,projection,
    mouth,lip,smile,line,beard,iris,skin,hair,seed,style:model?.style||'crop',
    lips:62-chin*.32+(tip-87)*.24,arch:1.4+rand()*2.2,asym:rand()*2-1};
}

function paintFace(g,f) {
  const random=rng(f.seed);
  g.save();
  g.translate(768,512);g.scale(2.56,-2);
  g.beginPath();g.rect(-100,0,200,256);g.clip();
  g.fillStyle=f.skin;g.fillRect(-100,0,200,256);
  const stroke=(path,c,w)=>{g.strokeStyle=c;g.lineWidth=w;g.stroke(new Path2D(path));};
  const fill=(path,c)=>{g.fillStyle=c;g.fill(new Path2D(path));};
  function glow(x,y,w,h,c) {
    g.save();g.translate(x,y);g.scale(w,h);
    const grad=g.createRadialGradient(0,0,0,0,0,1);
    grad.addColorStop(0,c);grad.addColorStop(1,c.slice(0,7)+'00');
    g.fillStyle=grad;g.fillRect(-1,-1,2,2);g.restore();
  }
  g.lineCap='round';
  glow(0,f.line+4,85,16,'#391e185a');
  glow(0,157,63,46,'#ffeaca26');
  glow(0,f.tip-4,24,8,'#3b110e66');
  glow(0,f.tip+5,10,7,'#ffd7bc41');
  glow(0,111,6,25,'#ffcfa92d');
  glow(0,f.lips-10*f.lip,20,6,'#4e211a86');
  glow(0,39,19,10,'#ffeac535');
  for(let i=0;i<180;i++) {
    const x=140*random()-70,y=48+random()*133;
    glow(x,y,1+random()*5,1+random()*4,random()<.5?'#b84c3010':'#69412a10');
  }
  for(const s of [-1,1]) {
    g.save();g.scale(s,1);
    glow(71,131,19,52,'#40171465');
    glow(49,97,28,26,'#ba473539');
    glow(43,106,24,11,'#ffecce22');
    glow(52,77,18,23,'#51221b33');
    glow(13,111,11,22,'#4415106a');
    glow(5,f.lips+12,3,7,'#ffd6b357');
    g.save();g.translate(0,f.tip);g.scale(f.nose/19,1);
    glow(12,2,7,4,'#51251cb0');glow(14,6,6,3,'#ffdfbf4d');
    fill('M6 0 Q11 5.2 15 2 Q15 -1 6 0','#240e0bde');
    stroke('M17 8 Q22 1 15 -1','#46171458',.92);
    stroke('M19 1 Q29 -8 33 -21','#481e1635',1);
    g.restore();
    g.translate(f.eye,f.level+s*f.asym*.65);
    glow(0,5,30,18,'#331612aa');
    glow(-1,-5,21,9,'#5223227b');
    glow(1,-10,17,5,'#feb59052');
    g.transform(1,f.cant/29,0,1,0,0);
    g.scale(1,f.gaze+s*.04);
    stroke('M-13 -4 Q1 -14 15 -4','#36131150',.7);
    stroke('M-14 3 Q-4 14 15 3','#311612ad',1.25);
    stroke('M-11 3 Q-1 11 13 3','#ffd0a953',1);
    const lid='M-14 -1 Q-5 9 10 3.7 L15 1 Q3 -7.5 -11 -2 Z';
    g.save();g.clip(new Path2D(lid));
    const white=g.createRadialGradient(0,-2,2,0,0,15);
    white.addColorStop(0,'#e6dcd0');white.addColorStop(1,'#996357');
    g.fillStyle=white;g.fillRect(-16,-9,32,20);
    g.scale(1,1/f.gaze);
    g.translate(-.85,.78);
    const disc=(x,y,r,c)=>{g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=c;g.fill();};
    disc(0,0,6,'#241918');disc(0,0,5.25,f.iris);
    for(let i=0;i<36;i++) {
      const a=i*Math.PI/18;disc(4*Math.sin(a),4*Math.cos(a),.3+random()*.38,'#f3c88539');
    }
    disc(0,0,3.2,'#0e0a0a');glow(0,4,16,6,'#190d0cdc');
    disc(-2*s,1.25,.95,'#fff8ea');disc(2.5*s,.52,.45,'#f9eddbb6');
    g.restore();
    stroke('M-14 -1 Q-5 9 10 3.7 L16 1','#201413',1.55);
    stroke('M-11 -2 Q3 -7.5 15 1','#421916ad',.88);
    stroke('M-8 -3.8 Q0 -6 8 -3','#ffdfc79c',.76);
    g.scale(1,1/(f.gaze+s*.04));g.translate(0,12.4+s*f.asym);
    const brow=f.style==='bleach'||f.name==='Digne'?'#57392b':'#201615';
    for(let i=0;i<290;i++) {
      const x=random()*39-20, u=(x+20)/39;
      const y=f.arch*(1-((x-4)/18)**2)-3.4*u**4+(random()-.58)*f.brow*(1-u**4);
      g.beginPath();g.moveTo(x,y);g.lineTo(x+2.8+3*u,y+2.7-5*u);
      g.lineWidth=.38+random()*.49;g.strokeStyle=brow+'88';g.stroke();
    }
    g.restore();
  }
  g.save();g.translate(0,f.lips);g.scale(f.mouth/25,f.lip);
  const corner=f.smile/f.lip;
  const seam='M-25 '+corner+' Q-14 -1 -5 .3 Q0 -1.5 5 .3 Q14 -1 25 '+corner;
  fill(seam+' Q9 4.1 5 5.1 L0 4 L-5 5.1 Q-9 4.1 -25 '+corner,'#64211ea5');
  fill(seam+' Q3 -15 -25 '+corner,'#a940415c');
  stroke(seam,'#321215df',1.25);
  glow(0,-3.6,15,2,'#ffcfb879');
  for(const x of [-25,25]) glow(x,corner,3.5,4,'#341816ad');
  g.restore();
  if(f.beard!=='clean') paintBeard(g,f,random);
  g.restore();
  const data=g.getImageData(512,0,512,512);
  for(let i=0;i<data.data.length;i+=4) {
    const n=(random()+random()-1)*13;
    for(let k=0;k<3;k++) data.data[i+k]+=n;
  }
  g.putImageData(data,512,0);
}

function paintBeard(g,f,rand) {
  const full=f.beard==='full', shadow=f.beard==='shadow', fine=f.beard==='fine';
  const narrow=fine||f.beard==='anchor';
  const shade=f.name==='Digne'?'#513526':'#1c1314';
  // Low-frequency beard density under individual hairs.
  for(let i=0;i<80;i++) {
    const a=rand()*Math.PI*2;
    const x=(narrow?14:56)*Math.sin(a),y=29+(narrow?4:26)*Math.sin(a)**2;
    g.beginPath();g.ellipse(x,y,10+rand()*8,8+rand()*6,0,0,Math.PI*2);
    g.fillStyle=shade+(full?'0e':fine?'01':shadow?'03':'07');g.fill();
  }
  g.strokeStyle=shade+(shadow?'44':fine?'28':full?'48':'58');
  g.lineWidth=shadow?.44:.64;
  g.beginPath();
  for(let i=0;i<(full?24000:15000);i++) {
    const x=rand()*180-90, a=Math.abs(x), y=14+rand()*106;
    const moustache=a<24+rand()*5 && y<f.tip-11+rand()*4-.014*a*a && y>f.lips+9-.009*a*a+rand()*2;
    const chin=a<(fine?12:19)+rand()*8 && y<f.lips-19+5*rand()+6*Math.exp(-a*a/45);
    const edge=(full?44:36)+(full?.011:.01)*a*a;
    if(!moustache&&!chin&&(narrow||y>edge+rand()*12||y>f.lips-13&&a<31)) continue;
    if(fine&&rand()<.48) continue;
    const length=(shadow?1.3:full?3.7:2.2)*(.4+rand());
    g.moveTo(x,y);g.lineTo(x+(moustache?x/25:-x/97)*length+rand()-.5,y-length);
    if(i%71===0){g.stroke();g.beginPath();}
  }
  g.stroke();
}

// Cross sections from chin to crown, in mm. The hair roots sample the
// very same sections. Interpolate the close-up features more densely.
const SKULL = [
  [17,0,64,64],[19,19,86,40],[24,32,96,12],[32,46,101,-8],[40,55,102,-25],
  [51,62,99,-41],[65,67,100,-56],[81,70,97,-73],[98,74,98,-86],
  [110,78,100,-91],[126,76,97,-96],[142,76,103,-99],[158,79,102,-98],
  [173,79,99,-95],[187,78,94,-91],[202,75,84,-84],[219,66,68,-68],
  [233,49,49,-49],[241,28,32,-32],[245,0,0,0]
];
function skullAt(f,y) {
  let i=1;
  while(i<SKULL.length-1 && y>SKULL[i][0]) i++;
  const [h,x,z,b]=SKULL[i-1],[H,X,Z,B]=SKULL[i], t=clamp((y-h)/(H-h),0,1);
  // Smooth section tangents eliminate horizontal bands in grazing light.
  const prev=SKULL[Math.max(0,i-2)],next=SKULL[Math.min(SKULL.length-1,i+1)];
  function cubic(a,b,k) {
    const m=(b-prev[k])*(H-h)/(H-prev[0]);
    const n=(next[k]-a)*(H-h)/(next[0]-h);
    return mix(a,b,t*t*(3-2*t))+t*(1-t)*((1-t)*m-t*n);
  }
  const width=mix(f.jaw,f.width,smooth(32,101,y));
  return [y,cubic(x,X,1)*width,cubic(z,Z,2),cubic(b,B,3)];
}

function sculptHead(f,head,loft,oval) {
  const heights=SKULL.map(r=>r[0]);
  for(let y=47;y<151;y+=2.5) if(heights.every(h=>Math.abs(h-y)>1)) heights.push(y);
  const rings=heights.sort((a,b)=>a-b).map(y=>{
    const [,w,z,b]=skullAt(f,y);
    return [y/1000,w/1000,(z-b)/2000,(z+b)/2000];
  });
  loft(head,'#ffffff',rings,88,(v,a,j)=>{
    // Concentrate two thirds of the samples on the visible front.
    const theta=a-.52*Math.sin(a),cos=Math.cos(theta),r=rings[j];
    v.x=r[1]*Math.sin(theta);v.z=r[3]+r[2]*cos;
    const x=Math.abs(v.x)*1000,y=v.y*1000,s=Math.sign(v.x);
    const bump=(cx,cy,w,h)=>Math.exp(-(((x-cx)/w)**2+((y-cy)/h)**2));
    const front=smooth(-.04,.61,cos);
    v.x*=1+(.011*f.cheek-.016)*bump(67,83,31,29)+.005*s*f.asym;
    const level=f.level+(x-f.eye)*f.cant/29+s*f.asym*.65;
    const socket=bump(f.eye,level,21,12);
    const lid=bump(f.eye,level,12,5);
    const bridge=f.projection*.58*bump(0,f.tip+19,f.nose*.57,26);
    const nose=bridge+f.projection*.68*bump(0,f.tip+5,f.nose*.62,8)
      +9*bump(f.nose*.68,f.tip+4,6,5)-3*bump(f.nose*.56,f.tip,4,2.4);
    const lip=f.lips+f.smile*(x/f.mouth)**2;
    const mouth=5*bump(0,lip,f.mouth,13)+f.lip*(3*bump(5,lip+3,14,2.8)
      +3.7*bump(0,lip-4,17,3.8))-2*bump(f.mouth,lip,4,5)-2*bump(0,lip-11,14,5);
    const bone=8*bump(46,118,31,52)+1.4*bump(42,104,20,19)
      +f.cheek*bump(42,82,27,23)-1.5*bump(56,81,14,18)
      +3*bump(f.eye,level+13,25,9)-3.6*socket+3.1*lid
      +(2+f.chin*.34)*bump(0,37,24,11)-2*bump(0,74,3,7);
    v.z+=front*(nose+mouth+bone)/1000;
    v.y-=f.chin*.001*(1-smooth(24,78,y));
    v.shade=.62+.37*smooth(22,79,y)+front*(.18*lid-.075*socket-.1*bump(0,f.tip,16,3));
    v.u=.75+s*.0025*mix(x,96,smooth(.6,0,cos));
    v.v=mix(.88,y/256,smooth(-.62,-.23,cos));
  });
  for(const s of [-1,1]) {
    // Continuous helix, recessed concha and soft lobe. The outer rim
    // flares away from the head as it rises above the ear canal.
    const ear=[
      [80,0,0,5],[82,5,7,5],[86,7,10,5],[91,8,12,4],[97,9,14,2],
      [104,10,15,0],[111,11,16,-2],[119,12,17,-4],[125,11,16,-5],
      [131,9,13,-5],[135,6,9,-4],[137,0,0,-3]
    ].map(([y,w,d,z])=>[y*.001,w*.001,d*.001,z*.001,s*(.076*f.width+(y-104)*.00014)]);
    loft(head,f.skin,ear,24,(v,a)=>{
      const h=v.y*1000,z=v.z*1000;
      const outer=smooth(-.1,.65,s*Math.sin(a));
      const cavity=Math.exp(-(((h-110)/17)**2+((z-2)/9)**2))*outer;
      const fold=Math.exp(-(((h-119)/13)**2+((z+4)/3.3)**2))*outer;
      v.x+=s*(.003*fold-.006*cavity+.002*Math.cos(a));
      v.shade=.92-.57*cavity+.13*fold;
    });
    oval(head,f.skin,s*.083*f.width,.103,.012,.004,.006,.004,9);
  }
}
