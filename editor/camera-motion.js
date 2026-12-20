// Browser-only registration of video frames. All coordinates here are pixels
// on a downscaled canvas. No player or replay coordinates enter the estimator.
const CameraMotion = (() => {
  const settings = { width: 640, step: 0.1, minStep: 0.025, radius: 5,
    minMatches: 7, inlierPx: 2.3, reversePx: 1.6, maxResidual: 24 };

  function pyramid(rgba, w, h) {
    let data = new Float32Array(w*h);
    for (let i=0; i<data.length; i++) {
      const j = 4*i;
      data[i] = (rgba[j]*3 + rgba[j+1]*6 + rgba[j+2]) / 10;
    }
    const levels = [{data,w,h}];
    while (levels.length<4 && Math.min(w,h)>=64) {
      const nw=w>>1, nh=h>>1, next=new Float32Array(nw*nh);
      for (let y=0; y<nh; y++) for (let x=0; x<nw; x++) {
        const k=2*(y*w+x);
        next[y*nw+x]=(data[k]+data[k+1]+data[k+w]+data[k+w+1])*.25;
      }
      data=next; w=nw; h=nh;
      levels.push({data,w,h});
    }
    return levels;
  }

  // Minimum eigenvalue of a local gradient matrix (Shi–Tomasi). Keep the
  // strongest corner per cell so the crowd or one player cannot own the fit.
  function corners({data,w,h}) {
    const points=[];
    const cell=Math.max(16,Math.floor(w/19));
    for (let y0=10; y0<h-10; y0+=cell) for (let x0=10; x0<w-10; x0+=cell) {
      let best=0, point=null;
      for (let y=y0; y<Math.min(y0+cell,h-10); y+=2) {
        for (let x=x0; x<Math.min(x0+cell,w-10); x+=2) {
          if (y<h*.14 && (x<w*.35 || x>w*.8)) continue; // score bug and logos
          let xx=0,xy=0,yy=0;
          for (let j=-2; j<=2; j++) for (let i=-2; i<=2; i++) {
            const k=(y+j)*w+x+i, gx=data[k+1]-data[k-1], gy=data[k+w]-data[k-w];
            xx+=gx*gx; xy+=gx*gy; yy+=gy*gy;
          }
          const score=xx+yy-Math.sqrt((xx-yy)**2+4*xy*xy);
          if (score>best) { best=score; point=[x,y]; }
        }
      }
      if (best>650) points.push(point);
    }
    return points;
  }

  function pixel(data,w,x,y) {
    const i=x|0, j=y|0, k=j*w+i, a=x-i, b=y-j;
    return (1-b)*((1-a)*data[k]+a*data[k+1]) + b*((1-a)*data[k+w]+a*data[k+w+1]);
  }

  // Pyramidal Lucas–Kanade with a fixed reference patch. Reuse scratch space
  // for every corner. The reverse pass rejects occlusions and ambiguous flow.
  const r=settings.radius, size=(2*r+1)**2;
  const patch=new Float32Array(size), gx=new Float32Array(size), gy=new Float32Array(size);
  function follow(A,B,x,y,dx,dy) {
    for (let level=A.length-1; level>=0; level--) {
      const scale=1<<level, {w,h,data:a}=A[level], b=B[level].data;
      const u=(x+.5)/scale-.5, v=(y+.5)/scale-.5;
      if (u<r+1 || v<r+1 || u>=w-r-2 || v>=h-r-2) continue;
      let xx=0,xy=0,yy=0,k=0;
      for (let j=-r;j<=r;j++) for (let i=-r;i<=r;i++,k++) {
        const px=u+i, py=v+j;
        patch[k]=pixel(a,w,px,py);
        gx[k]=(pixel(a,w,px+1,py)-pixel(a,w,px-1,py))*.5;
        gy[k]=(pixel(a,w,px,py+1)-pixel(a,w,px,py-1))*.5;
        xx+=gx[k]*gx[k]; xy+=gx[k]*gy[k]; yy+=gy[k]*gy[k];
      }
      const det=xx*yy-xy*xy;
      if (det<10*(xx+yy)+1) {
        if (!level) return null;
        continue;
      }
      let px=u+dx/scale, py=v+dy/scale, error=0;
      for (let it=0; it<10; it++) {
        if (px<r || py<r || px>=w-r-1 || py>=h-r-1) return null;
        let bx=0,by=0;
        k=0; error=0;
        for (let j=-r;j<=r;j++) for (let i=-r;i<=r;i++,k++) {
          const d=patch[k]-pixel(b,w,px+i,py+j);
          bx+=d*gx[k]; by+=d*gy[k]; error+=Math.abs(d);
        }
        const sx=(yy*bx-xy*by)/det, sy=(xx*by-xy*bx)/det;
        px+=sx; py+=sy;
        if (sx*sx+sy*sy<.0009) break;
      }
      if (!level && error/size>settings.maxResidual) return null;
      dx=(px-u)*scale; dy=(py-v)*scale;
    }
    return [x+dx,y+dy];
  }

  // Models use centred coordinates, in units of one image width.
  const identity=[1,0,0,0,1,0,0,0];
  function project(m,x,y) {
    const z=1+m[6]*x+m[7]*y;
    return [(m[0]*x+m[1]*y+m[2])/z,(m[3]*x+m[4]*y+m[5])/z];
  }
  function transform(m,[x,y],w,h) {
    const [u,v]=project(m,x/w-.5,(y-h/2)/w);
    return [(u+.5)*w,v*w+h/2];
  }
  function fit(points,n) {
    const M=Array.from({length:n},()=>Array(n).fill(0)), rhs=Array(n).fill(0);
    function add(row,target) {
      for (let i=0;i<n;i++) {
        rhs[i]+=row[i]*target;
        for (let j=0;j<n;j++) M[i][j]+=row[i]*row[j];
      }
    }
    for (const [x,y,u,v] of points) {
      if (n===4) {
        add([x,-y,1,0],u); add([y,x,0,1],v);
      } else {
        add([x,y,1,0,0,0,-u*x,-u*y],u);
        add([0,0,0,x,y,1,-v*x,-v*y],v);
      }
    }
    const m=solve(M,rhs); // same pivoted solver as the pitch calibration
    if (!m) return null;
    return n===4 ? [m[0],-m[1],m[2],m[1],m[0],m[3],0,0] : m;
  }

  function residual(m,[x,y,u,v]) {
    const [a,b]=project(m,x,y);
    return (a-u)**2+(b-v)**2;
  }
  function estimate(points,w,h) {
    const n=points.length;
    if (n<settings.minMatches) return null;
    const tolerance=(settings.inlierPx/w)**2;
    let best=[], seed=349;
    const pick=()=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return points[Math.floor(seed/4294967296*n)];
    };
    // Two-point RANSAC tolerates independently moving players. Deterministic
    // sampling makes a repeated analysis of the same clip reproducible.
    for (let i=0;i<180;i++) {
      const [x,y,u,v]=pick(), [X,Y,U,V]=pick();
      const a=X-x,b=Y-y,d=a*a+b*b;
      if (d<.01) continue;
      const c=((U-u)*a+(V-v)*b)/d, s=((V-v)*a-(U-u)*b)/d;
      const m=[c,-s,u-c*x+s*y,s,c,v-s*x-c*y,0,0];
      const inliers=points.filter(p=>residual(m,p)<tolerance);
      if (inliers.length>best.length) best=inliers;
    }
    if (best.length<Math.max(settings.minMatches,.42*n)) return null;
    let model=fit(best,4);
    if (!model) return null;
    best=points.filter(p=>residual(model,p)<tolerance);
    const spread=k=>Math.max(...best.map(p=>p[k]))-Math.min(...best.map(p=>p[k]));
    if (best.length<settings.minMatches || spread(0)<.24 || spread(1)<.15*h/w) return null;
    model=fit(best,4);
    if (!model) return null;
    // Prefer a stable rotation/zoom/translation. Only introduce perspective
    // if many well-spread matches actually support the additional parameters.
    if (best.length>=24 && spread(0)>.55 && spread(1)>.38*h/w) {
      const warp=fit(best,8);
      const loss=m=>best.reduce((sum,p)=>sum+residual(m,p),0);
      if (warp && Math.hypot(warp[6],warp[7])<.08 && loss(warp)<loss(model)*.6) model=warp;
    }
    const zoom=Math.sqrt(model[0]*model[4]-model[1]*model[3]);
    if (!(zoom>.80 && zoom<1.24) || Math.abs(model[3])>.14 ||
        Math.hypot(model[2],model[5])>.2) return null;
    return model;
  }

  function register(A,B,prior=identity) {
    const {w,h}=A[0], matches=[];
    A.points ??= corners(A[0]);
    for (const p of A.points) {
      const [x,y]=p, [px,py]=transform(prior,p,w,h);
      const q=follow(A,B,x,y,px-x,py-y);
      if (!q || q[0]<8 || q[1]<8 || q[0]>=w-8 || q[1]>=h-8) continue;
      const back=follow(B,A,...q,x-q[0],y-q[1]);
      if (back && Math.hypot(back[0]-x,back[1]-y)<settings.reversePx)
        matches.push([x/w-.5,(y-h/2)/w,q[0]/w-.5,(q[1]-h/2)/w]);
    }
    if (matches.length<A.points.length*.16) return null;
    return estimate(matches,w,h);
  }

  return {settings,pyramid,register,transform};
})();
