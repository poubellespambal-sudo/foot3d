// One user action analyses the replay interval, keeping the visible player
// and its playhead untouched. Results are published as one undoable edit.
let cameraJob = null;
const trackButton = $('trackCamera'), trackStatus = $('trackStatus');

function trackedView(track, time) {
  for (const {samples,pitch} of track.segments) {
    if (time < samples[0].t-1e-5 || time > samples.at(-1).t+1e-5) continue;
    const i = Math.min(lowerBound(samples,time), samples.length-1);
    const a = samples[Math.max(0,i-1)], b = samples[i];
    const u = a===b ? 0 : clamp((time-a.t)/(b.t-a.t),0,1);
    return {
      vt: time, tracked: true,
      pairs: pitch.map((p,j) => ({
        pitch:p, img:a.img[j].map((x,k) => x + (b.img[j][k]-x)*u)
      }))
    };
  }
  // Never extrapolate the last good camera across a cut.
  return {vt:time, pairs:[], lost:true};
}

function waitForVideo(video, event, signal) {
  return new Promise((resolve,reject) => {
    function done(error) {
      clearTimeout(timer);
      video.removeEventListener(event,ok);
      video.removeEventListener('error',failed);
      signal.removeEventListener('abort',cancel);
      if (error) reject(error); else resolve();
    }
    const ok = () => done();
    const cancel = () => done(new DOMException('Annulé','AbortError'));
    const failed = () => done(new Error('Lecture impossible. Vérifie le format et la durée de la vidéo.'));
    const timer = setTimeout(failed,12000);
    video.addEventListener(event,ok);
    video.addEventListener('error',failed);
    signal.addEventListener('abort',cancel);
    if (signal.aborted) cancel();
  });
}

function frameReader(video, signal) {
  const {videoWidth:width, videoHeight:height} = video;
  const scale = Math.min(1,CameraMotion.settings.width / Math.max(width,height));
  const canvas = document.createElement('canvas');
  const w = canvas.width = Math.round(width*scale), h = canvas.height = Math.round(height*scale);
  const ctx = canvas.getContext('2d',{willReadFrequently:true});
  return async time => {
    signal.throwIfAborted();
    if (Math.abs(video.currentTime-time)>1e-6 || video.seeking) {
      const ready = waitForVideo(video,'seeked',signal);
      video.currentTime = time;
      await ready;
    }
    signal.throwIfAborted();
    ctx.drawImage(video,0,0,w,h);
    return CameraMotion.pyramid(ctx.getImageData(0,0,w,h).data,w,h);
  };
}

async function analyseViews(read, anchors, start, end, w, h, progress) {
  const {step,minStep} = CameraMotion.settings;
  const segments = [];
  let processed = 0;
  async function trace(anchor, target) {
    const direction = Math.sign(target-anchor.vt);
    let time = anchor.vt, img = anchor.pairs.map(p=>p.img);
    const samples = [{t:time,img}];
    let reference = await read(time), referenceImg = img, referenceTime = time;
    let prev = reference, prior;
    while (Math.abs(target-time)>1e-5) {
      let dt = Math.min(step,Math.abs(target-time)), next, model, at;
      // Retry a fast motion at shorter intervals. Stop on sparse or
      // inconsistent matches rather than inventing a camera displacement.
      for (;;) {
        at = time + direction*dt;
        next = await read(at);
        model = CameraMotion.register(prev,next,prior);
        if (!model && prior) model = CameraMotion.register(prev,next);
        if (model || dt<=minStep+1e-6) break;
        dt /= 2;
        prior = undefined;
      }
      if (!model) break;
      prior = model;
      // Re-register against an older image to bound drift from repeated
      // subpixel updates. Fall back to the adjacent frame during fast pans.
      const direct = reference!==prev && CameraMotion.register(reference,next,model);
      const predicted = img.map(p=>CameraMotion.transform(model,p,w,h));
      const aligned = direct && referenceImg.map(p=>CameraMotion.transform(direct,p,w,h));
      // Repeated pitch markings can produce a plausible but displaced match.
      const trusted = aligned && aligned.every(([x,y],i)=>
        Math.hypot(x-predicted[i][0],y-predicted[i][1]) < Math.max(w,h)*.012);
      img = trusted ? aligned : predicted;
      if (img.some(p=>p.some(v=>!Number.isFinite(v)))) break;
      if ((!trusted && reference!==prev) || Math.abs(at-referenceTime)>=.49) {
        reference=next; referenceImg=img; referenceTime=at;
      }
      time=at; prev=next;
      samples.push({t:time,img});
      processed+=dt; progress(processed);
    }
    if (samples.length>1) segments.push({
      pitch:anchor.pairs.map(p=>p.pitch),
      samples:direction<0 ? samples.reverse() : samples
    });
    return time;
  }
  // Work backwards from the first manual calibration, then forwards.
  // A later reference can recover a different shot after a failed match.
  if (anchors[0].vt>start) await trace(anchors[0],start);
  for (let i=0;i<anchors.length;i++) {
    const a=anchors[i], b=anchors[i+1], target=b?.vt ?? end;
    if (target<=a.vt) continue;
    const reached=await trace(a,target);
    if (b && reached<target-1e-5) await trace(b,reached);
  }
  segments.sort((a,b)=>a.samples[0].t-b.samples[0].t);
  return {w,h,start,end,segments,partial:processed<end-start-1e-4};
}

function manualAnchors(start,end) {
  return [S.calib,...(S.calib.views || [])]
    .filter(c=>c.pairs.length>=4 && Number.isFinite(c.vt) && c.vt>=start-.005 && c.vt<=end+.005)
    .map(c=>({pairs:c.pairs,vt:clamp(c.vt,start,end)}))
    .sort((a,b)=>a.vt-b.vt);
}

// Show gaps in replay time, although video calibration lives in clip time.
function renderCoverage() {
  const bar=$('coverage'), track=S.cameraTrack, jump=$('trackGap');
  bar.replaceChildren();
  jump.hidden=true;
  if (!track || media?.kind!=='video' || track.w!==media.w || track.h!==media.h) return;
  const offset=S.video.offset, D=duration();
  function stripe(from,to,valid) {
    const a=clamp(from-offset,0,D), b=clamp(to-offset,0,D);
    if (b-a<1e-4) return;
    const color=valid?'var(--ok)':'var(--warn)';
    bar.append(h('span',{style:'left:'+100*a/D+'%;width:'+100*(b-a)/D+'%;background:'+color}));
    if (!valid && jump.hidden) {
      jump.hidden=false;
      jump.onclick=()=>{
        pause();
        const time=a+Math.min(.25,(b-a)/2);
        setT(time,true);
        vid.currentTime=time+offset;
        if (vmode!=='calib') setVmode('calib');
      };
    }
  }
  let last=Math.max(0,offset);
  for (const {samples} of track.segments) {
    stripe(last,samples[0].t,false);
    last=samples.at(-1).t;
    stripe(samples[0].t,last,true);
  }
  stripe(last,Math.min(vid.duration,offset+D),false);
}

function updateTrackingUI() {
  if (cameraJob) return;
  const video = media?.kind==='video';
  $('trackingBar').hidden = !video;
  if (!video) return;
  const track = S.cameraTrack;
  trackButton.disabled = ![S.calib,...(S.calib.views || [])].some(c=>c.pairs.length>=4);
  trackButton.textContent = track ? 'Relancer le suivi' : 'Suivre la caméra';
  $('clearTrack').hidden = !track;
  trackStatus.className = 'note';
  if (!track) trackStatus.textContent = trackButton.disabled ? 'Calibre au moins 4 points.' : 'Analyse locale de toute l’action.';
  else if (track.w!==media.w || track.h!==media.h) {
    trackButton.disabled=true;
    trackStatus.classList.add('warn');
    trackStatus.textContent='Résolution différente. Recharge la vidéo d’origine ou efface les cadrages.';
  }
  else {
    const view = currentCalibration();
    trackStatus.classList.toggle('warn',!!view.lost);
    const outside = startOutsideTrack(track);
    trackStatus.textContent = outside ? 'Durée modifiée. Relance le suivi.'
      : view.lost ? 'Suivi perdu. Calibre ce plan puis relance le suivi.'
      : track.partial ? 'Suivi partiel · vérifie les zones orange.' : 'Suivi enregistré';
  }
}

function startOutsideTrack(track) {
  return Math.max(0,S.video.offset)<track.start-1e-5 ||
    Math.min(vid.duration,S.video.offset+duration())>track.end+1e-5;
}

async function startTracking() {
  if (cameraJob) { cameraJob.abort(); return; }
  if (media?.kind!=='video') return;
  pause();
  const start = Math.max(0,S.video.offset);
  const end = Math.min(vid.duration, S.video.offset+duration());
  const anchors = manualAnchors(start,end);
  if (!(end>start) || !anchors.length) return toast('Calibre une image dans la durée de l’action.');
  for (const anchor of anchors) {
    computeH(anchor);
    if (!Hinv) {
      drawVideoOverlay();
      return toast('Calibration impossible. Choisis au moins quatre points bien répartis.');
    }
  }
  drawVideoOverlay();
  const job = cameraJob = new AbortController();
  const video = document.createElement('video');
  video.muted = true; video.preload = 'auto';
  trackButton.textContent = 'Annuler le suivi';
  $('clearTrack').hidden = true;
  trackStatus.textContent = 'Préparation…';
  try {
    const ready = waitForVideo(video,'loadeddata',job.signal);
    video.src = vid.currentSrc || vid.src;
    await ready;
    const track = await analyseViews(frameReader(video,job.signal), anchors, start,end,media.w,media.h,
      done => { trackStatus.textContent = 'Analyse · '+Math.min(99,Math.round(done/(end-start)*100))+' %'; });
    job.signal.throwIfAborted();
    if (!track.segments.length) return toast('Trop peu de détails stables. Essaie une vue plus large.');
    snapshot();
    S.cameraTrack = track;
    commit();
    toast(track.partial ? 'Suivi partiel. Recalibre les plans manquants.' : 'Suivi terminé. Vérifie les lignes du terrain.');
  } catch (error) {
    toast(job.signal.aborted ? 'Suivi annulé.' : 'Suivi interrompu. '+error.message);
  } finally {
    video.removeAttribute('src'); video.load();
    cameraJob=null;
    updateTrackingUI();
  }
}

trackButton.onclick = startTracking;
$('clearTrack').onclick = () => { snapshot(); delete S.cameraTrack; commit(); };
