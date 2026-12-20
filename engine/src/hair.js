// All hair is baked once in bind space. Units here are millimetres.
// A lock uses a transported local frame so it can also run horizontally
// or downwards. Rotating a world-aligned stack produces broken normals.
function hairLock(head,loft,colour,points,radius,sides=5,flat=1) {
  let right=new THREE.Vector3(1,0,0);
  const frames=points.map((point,i)=>{
    const tangent=points[Math.min(points.length-1,i+1)].clone()
      .sub(points[Math.max(0,i-1)]).normalize();
    if(Math.abs(right.dot(tangent))>.97) right.set(0,0,1);
    const out=right.clone().cross(tangent).normalize();
    right=tangent.clone().cross(out).normalize();
    return {right,out};
  });
  loft(head,colour,points.map(()=>[0,1]),sides,(v,a,j)=>{
    const t=j/(points.length-1),{right,out}=frames[j];
    const w=radius(t),r=w*Math.sin(a),z=w*flat*Math.cos(a);
    const p=points[j];
    v.x=(p.x+r*right.x+z*out.x)/1000;
    v.y=(p.y+r*right.y+z*out.y)/1000;
    v.z=(p.z+r*right.z+z*out.z)/1000;
    v.u=.305+.172*(.25+a/(Math.PI*2));v.v=.006+.034*t;
    v.shade=.84+.55*Math.sin(t*Math.PI)+.24*Math.cos(a*2+3*t);
  });
}

function styleHead(f,head,oval,loft) {
  const rand=rng(f.seed+571), V=THREE.Vector3, tau=2*Math.PI;
  const {name,style,hair}=f;
  const short=style==='crop'||style==='fade', mane=style==='mane', band=style==='band';
  const plaits=style==='braids', twisted=style==='locks';
  const slick=style==='sweep'||style==='waves'||style==='bun'||style==='bleach';
  const fade=short||band||plaits||style==='bleach'||name==='Digne';
  const volume=short?(style==='fade'?10:name==='Upamecano'?2:5):mane?24:plaits?4:band?19:14;
  const base=C(hair), skin=C(f.skin);
  const roots=style==='bleach'?C('#927e62'):base;
  const buzz=skin.clone().lerp(roots,.27);
  const depth=style==='fade'||plaits||band||name==='Digne'?53:38;
  function hairline(a) {
    const c=Math.cos(a), recede=name==='Oyarzabal'||name==='Fabián'?14:4;
    return 74+55*smooth(-.86,-.04,c)+12*smooth(-.08,.16,c)
      +(f.line-141)*smooth(.26,.64,c)+recede*Math.exp(-(((c-.67)/.16)**2))
      +1.4*Math.cos(8*a)+.85*Math.sin(13*a)+.55*Math.cos(27*a);
  }
  function scalp(a,t) {
    const line=hairline(a),h=mix(line,245,Math.sin(t*Math.PI/2));
    const [,w,z,b]=skullAt(f,h);
    const c=Math.cos(a),side=Math.sin(a);
    const lift=smooth(0,.15,t), fuzz=.6*Math.sin(39*a+16*t)+.55*Math.cos(25*a-32*t);
    const bulk=1.6+lift*(volume*(fade?smooth(148,205,h):.85)+fuzz*(short?.82:2));
    const pad=bulk*Math.sqrt(Math.max(0,1-t*t));
    return new V((w+pad)*side,h+mix(bulk,volume+1.6,smooth(.8,1,t))*t,(z+b)/2+((z-b)/2+pad)*c);
  }
  // Fade from short roots over the ears up to the denser crown.
  loft(head,roots,Array.from({length:18},(_,j)=>[j/17,1]),88,(v,a)=>{
    const t=v.y,p=scalp(a,t),c=Math.cos(a);
    v.x=p.x/1000;v.y=p.y/1000;v.z=p.z/1000;
    const edge=mix(depth,3,smooth(.42,.79,c));
    if(band && p.y<165+16*c) {
      // Keep short hair below the elastic so its sides hug the skull.
      const [,w,z,b]=skullAt(f,p.y);
      v.x=(w+1.4)*Math.sin(a)/1000;
      v.z=((z+b)/2+((z-b)/2+1.4)*c)/1000;
    }
    if(fade) v.tint=buzz.clone().lerp(roots,smooth(-1,edge,p.y-hairline(a))**.61);
    v.shade=1.27+.23*Math.sin(a*42+t*7)+.21*Math.sin(a*21-t*12);
    // Repeat the noise as mirrored strips without interpolating across a seam.
    const wrap=x=>1-Math.abs(1-x%2);
    v.u=.005+.174*wrap((.25+a/tau)*4);v.v=.005+.034*wrap(t*6);
  });
  function lock(colour,steps,path,radius,n,flat) {
    const points=Array.from({length:steps+1},(_,i)=>path(i/steps));
    hairLock(head,loft,colour,points,radius,n,flat);
  }
  if(short) return;
  if(slick) {
    const bun=style==='bun', waves=style==='waves';
    const direction=['Digne','Fabián','Baena','Laporte'].includes(name)?-1:1;
    const count=bun?68:62;
    for(let i=0;i<count;i++) {
      const a=(i+rand())/count*(bun?tau:2.55)-(bun?Math.PI:1.275);
      const scale=3+rand()*5, bend=direction*(.28+rand()*.28);
      const colour=base.clone().multiplyScalar(.82+rand()*.88);
      const lift=(waves?13:name==='Digne'?3:name==='Oyarzabal'?4:9)*(.45+rand());
      const phase=rand()*tau;
      lock(colour,12,t=>{
        const u=Math.sin(t*Math.PI), wave=waves?Math.sin(10*t+phase):0;
        const p=scalp(a+(bun?Math.sin(a)*t:bend*u+.05*wave),t*.98);
        p.y+=lift*u+wave*3-1.6*(1-u);
        p.z+=Math.cos(a)*u*(6+wave*4)-t*t*49;
        if(waves) p.y-=Math.max(0,Math.cos(a))*14*Math.exp(-(((t-.12)/.12)**2));
        if(bun) {p.y-=40*t*t;p.z-=64*t*t;}
        return p;
      },t=>.12+scale*Math.pow(Math.sin(Math.PI*t),.55),6,.75);
    }
    if(bun) {
      oval(head,hair,0,.183,-.108,.049,.049,.047,16);
      for(let j=0;j<20;j++) {
        const a=tau*j/20;
        lock(base,12,t=>new V(48*Math.sin(a+2*t)*Math.sin(Math.PI*t),
          183+48*Math.cos(a+2*t)*Math.sin(Math.PI*t),-110+46*Math.cos(Math.PI*t)),t=>5*Math.sin(Math.PI*t));
      }
    }
    return;
  }
  if(plaits) {
    const kounde=name==='Koundé',count=kounde?9:14;
    for(let i=0;i<count;i++) {
      const a=((i+.5)/count-.5)*(kounde?2.65:2.88);
      const length=(name==='Koundé'?151:93)+rand()*38;
      const side=Math.sin(a), phase=rand()*tau;
      const start=scalp(a,.012),end=new V(86*side,149,-105+51*side*side);
      const colour=base.clone().multiplyScalar(1.1+rand()*.65);
      lock(colour,36,t=>{
        const u=(1-Math.cos(t*Math.PI))*.5;
        const p=start.clone().lerp(end,u);
        p.x+=(kounde?2*side:12*Math.sign(side)*Math.sin(t*5))*Math.sin(t*Math.PI)+.87*Math.sin(48*t);
        const crown=(kounde?249:246)-46*side*side;
        const centre=(start.y+end.y)/2;
        p.y+=(crown-centre)*Math.sin(Math.PI*t)+.88*Math.cos(48*t);
        p.z+=8*(1-2*u)*Math.sin(Math.PI*t);
        return p;
      },t=>Math.min(1,t*18)*((kounde?7:4.7)+.94*Math.cos(75*t)),6);
      lock(colour,32,t=>new V(end.x+side*15*t+3*Math.sin(11*t+phase),
        end.y+4-length*t,end.z-24*t+3*Math.cos(9*t+phase)),t=>(7.6-3*t+.85*Math.sin(58*t))*smooth(1,.92,t),6);
    }
    return;
  }
  // Short coils, highlighted tips and long corkscrews use different
  // pitch, spacing and taper. Roots overlap the cap, tips fan out.
  const count=mane?122:twisted?90:band?144:109;
  for(let i=0;i<count;i++) {
    const a=i*2.39996+.24*rand(),c=Math.cos(a),side=Math.sin(a);
    const level=(i+.5)/count;
    const root=scalp(a,.012+.92*level);
    if(band) root.y=Math.max(171+20*c,root.y);
    const long=(mane||twisted)&&c<.64;
    const fringe=twisted&&c>=.64&&level<.52;
    const length=long?(mane?151:name==='Barcola'?71:104)+rand()*64:12+rand()*19;
    const spread=long?(mane?21:13):5+rand()*9;
    const turns=(long?mane?3.7:1.1:1.03)+rand()*.91;
    const width=long?mane?6+rand()*6:3+rand()*3:2+rand()*3;
    const phase=rand()*tau, dir=rand()>.5?1:-1;
    const tone=band&&rand()<.13?C('#795133'):base.clone().multiplyScalar(.76+rand()*1.14);
    const drift=(rand()-.5)*25;
    const path=t=>{
      const b=phase+tau*turns*t*dir+.72*Math.sin(t*13+phase);
      const wave=width*Math.sin(b)+4*Math.cos(8*t+phase),curl=width*Math.cos(b);
      const lift=Math.sin(t*Math.PI), radial=spread*(long?Math.sqrt(t):lift*(1-level));
      return new V(root.x+side*radial+wave+drift*t,
        root.y+(long?0:lift*length*.49)-t*(long?length:fringe?38+drift:length*.29)+curl*.55,
        root.z+c*radial+curl+(fringe?22*t:0)-(long?11*t:0));
    };
    const steps=long?mane?34:18:11;
    lock(tone,steps,path,t=>(long?mane?9.5:6.7:7.7)*(1-.32*t)*smooth(1,.76,t),5);
    // Finer strands break up silhouettes and split the heavier ringlets.
    if(mane||band||i%3===0) {
      lock(tone.clone().multiplyScalar(1.6),steps,t=>{
        const p=path(t),b=phase+15*t;
        p.x+=7*Math.sin(b);p.z+=7*Math.cos(b);p.y+=3;
        return p;
      },t=>(mane?2.45:1.6)*(1-t*t),3);
    }
  }
  if(band) {
    loft(head,'#f8f2dd',[[0,1],[.12,1],[.86,1],[1,1]],72,(v,a)=>{
      const c=Math.cos(a),t=v.y, y=155+16*c+8*t;
      const [,w,z,b]=skullAt(f,y);
      const pad=2.3+2.7*(1-c)+Math.sin(t*Math.PI);
      v.x=(w+pad)*Math.sin(a)/1000;v.y=y/1000;
      v.z=((z+b)/2+((z-b)/2+pad)*c)/1000;v.shade=.68+.32*Math.sin(Math.PI*t);
    });
  }
}
