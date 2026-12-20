// Browser integration test. Generates a seekable 25 fps match-like sequence
// with a known camera, moving foreground, a fixed scoreboard and a hard cut.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

function camera(t) {
  const u=t-.8;
  return {x:116*u+18*Math.sin(4*u), y:38*Math.sin(3*u),
    scale:1+.16*Math.sin(2.5*u), angle:.043*Math.sin(3.2*u)};
}
function move([x,y],t) {
  const m=camera(t), c=m.scale*Math.cos(m.angle), s=m.scale*Math.sin(m.angle);
  return [480+m.x+c*(x-480)-s*(y-270),270+m.y+s*(x-480)+c*(y-270)];
}

async function clip(page) {
  const ff=spawn(process.env.FFMPEG || 'ffmpeg', ['-loglevel','error','-f','image2pipe','-framerate','25',
    '-i','pipe:0','-c:v','libvpx','-b:v','3M','-g','10','-deadline','realtime','-pix_fmt','yuv420p',
    '-f','webm','pipe:1'], {windowsHide:true,stdio:['pipe','pipe','inherit']});
  const chunks=[];
  ff.stdout.on('data',data=>chunks.push(data));
  const finished=once(ff,'close');
  for (let i=0;i<96;i++) {
    const url=await page.evaluate(({i,m})=>{
      const canvas=document.createElement('canvas');
      canvas.width=960; canvas.height=540;
      const g=canvas.getContext('2d');
      g.fillStyle='#132038'; g.fillRect(0,0,960,540);
      if (i>=55 && i<65) return canvas.toDataURL(); // cut at 2.2 s
      g.save();
      g.translate(480+m.x,270+m.y); g.rotate(m.angle); g.scale(m.scale,m.scale); g.translate(-480,-270);
      let seed=711;
      const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
      for (let j=-6;j<18;j++) {
        g.fillStyle=j%2?'#347733':'#38863e'; g.fillRect(j*90,-300,91,1200);
      }
      for (let j=0;j<8000;j++) {
        g.fillStyle=rand()<.5?'#22552680':'#90b87077';
        g.fillRect(rand()*1540-300,rand()*800-120,2+rand()*5,2+rand()*4);
      }
      g.lineWidth=3; g.strokeStyle='#f1f5ee'; g.strokeRect(70,50,820,440);
      g.beginPath(); g.moveTo(480,50); g.lineTo(480,490); g.stroke();
      for (const x of [70,890]) {
        const d=x===70 ? 1 : -1;
        g.strokeRect(x,120,136*d,300); g.strokeRect(x,198,49*d,144);
      }
      g.beginPath(); g.arc(480,270,77,0,Math.PI*2); g.stroke();
      for (let j=0;j<18;j++) {
        g.fillStyle=j%2?'#c33031':'#2a4299';
        g.fillRect(110+rand()*720+Math.sin(j+i*.08)*58,90+rand()*340+Math.cos(j+i*.12)*28,10,23);
      }
      g.restore();
      g.fillStyle='#0b1528'; g.fillRect(16,12,164,34);
      g.fillStyle='#fff'; g.font='bold 20px sans-serif'; g.fillText('A   0 – 1   B',32,36);
      return canvas.toDataURL();
    }, {i,m:camera(i/25-(i>=65?2:0))});
    if (!ff.stdin.write(Buffer.from(url.split(',')[1],'base64'))) await once(ff.stdin,'drain');
  }
  ff.stdin.end();
  assert.equal((await finished)[0],0);
  return Buffer.concat(chunks);
}

async function run() {
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
  try {
    const page=await browser.newPage({viewport:{width:1600,height:900}});
    page.setDefaultTimeout(20000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(pathToFileURL(process.argv[2]).href);
    const bytes=await clip(page);
    await page.setInputFiles('#vidFile',{name:'football.webm',mimeType:'video/webm',buffer:bytes});
    await page.waitForFunction(()=>document.querySelector('#vid').readyState>=2);
    assert(await page.isDisabled('#trackCamera'));
    await page.evaluate(()=>{
      const S=foot3dEditor.S;
      S.duration=3.6;
      S.calib={vt:.8,pairs:[[70,50],[890,50],[890,490],[70,490]].map(([x,y])=>({
        img:[x,y], pitch:[(x-70)*105/820,(490-y)*68/440]
      }))};
      foot3dEditor.S=S;
    });
    const seek=async time=>page.evaluate(t=>new Promise(resolve=>{
      const video=document.querySelector('#vid');
      video.addEventListener('seeked',()=>resolve(),{once:true});
      video.currentTime=t;
    }),time);
    const state=()=>page.evaluate(()=>foot3dEditor.S.cameraTrack);
    await seek(.8);
    await page.evaluate(()=>{ const b=document.querySelector('#trackCamera'); b.click(); b.click(); });
    await page.waitForFunction(()=>document.querySelector('#trackCamera').textContent!=='Annuler le suivi');
    assert.equal(await state(),undefined);
    await page.click('#trackCamera');
    await page.waitForFunction(()=>document.querySelector('#trackCamera').textContent!=='Annuler le suivi');
    const track=await state();
    console.log('Tracking:',await page.textContent('#toast'),track?.segments.map(s=>[s.samples[0].t,s.samples.at(-1).t]));
    assert(track && track.partial);
    assert.equal(await page.evaluate(()=>document.querySelector('#vid').currentTime),.8);
    const points=[[225,280],[475,330],[670,182]];
    const measure=async time=>{
      await seek(time);
      const pixels=points.map(p=>move(p,time));
      const result=await page.evaluate(pts=>pts.map(p=>foot3dEditor.applyH(p)),pixels);
      assert(result.every(Boolean),'No tracking at '+time);
      return Math.max(...points.map(([x,y],i)=>Math.hypot(result[i][0]-(x-70)*105/820,result[i][1]-(490-y)*68/440)));
    };
    const times=[0,.24,.4,.6,.8,1,1.2,1.44,1.6,1.8,2,2.08];
    const distances=[];
    for (const t of times) distances.push(await measure(t));
    console.log('Max error in metres at each sample:',distances.map(d=>+d.toFixed(3)));
    assert(Math.max(...distances)<1.5);
    await seek(2.48);
    assert(await page.evaluate(()=>!foot3dEditor.H));
    assert.match(await page.textContent('#trackStatus'),/perdu/);
    await page.click('#undoBtn');
    assert.equal(await state(),undefined);
    await page.click('#redoBtn');
    assert.deepEqual(await state(),track);
    await page.click('#exportBtn');
    const json=await page.inputValue('#jsonOut');
    await page.click('#exportClose');
    await page.click('#clearTrack');
    assert.equal(await state(),undefined);
    await page.setInputFiles('#openFile',{name:'replay.json',mimeType:'application/json',buffer:Buffer.from(json)});
    await page.waitForFunction(()=>!!foot3dEditor.S.cameraTrack);
    assert.deepEqual(await state(),track);
    assert(await measure(1.6)<1.5);
    // A second manual anchor after the cut should recover that shot while
    // leaving the blank transition uncalibrated. Use real UI clicks.
    await page.click('#trackGap');
    await page.waitForFunction(()=>!document.querySelector('#vid').seeking);
    assert(await page.evaluate(()=>!foot3dEditor.H));
    await seek(2.8);
    const clickPoint = async (id,x,y) => {
      const [px,py]=await page.evaluate(([id,x,y])=>{
        const svg=document.getElementById(id);
        const p=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());
        return [p.x,p.y];
      },[id,x,y]);
      await page.mouse.click(px,py);
    };
    for (const [x,y] of [[70,50],[890,50],[890,490],[70,490]]) {
      await clickPoint('vov',x,y);
      await clickPoint('pitch',(x-70)*105/820,(y-50)*68/440);
    }
    assert(await page.evaluate(()=>!!foot3dEditor.H));
    await page.click('#trackCamera');
    await page.waitForFunction(()=>!!foot3dEditor.S.cameraTrack);
    await seek(3.2);
    const [x,y]=await page.evaluate(p=>foot3dEditor.applyH(p),move([480,270],1.2));
    assert(Math.hypot(x-52.5,y-34)<1,'Second shot not recovered');
    await seek(2.4);
    assert(await page.evaluate(()=>!foot3dEditor.H));
    assert(await measure(.4)<1.5);
    console.log('Second calibration after a cut and gap detection OK');
    await page.evaluate(()=>{
      const S=foot3dEditor.S;
      S.duration=2;
      S.video.offset=.12;
      foot3dEditor.S=S;
    });
    await page.click('#trackCamera');
    await page.waitForFunction(()=>foot3dEditor.S.cameraTrack?.start===.12);
    const continuous=await state();
    assert(!continuous.partial);
    assert.equal(continuous.end,2.12);
    assert(await page.isHidden('#trackGap'));
    assert(await measure(.4)<1.5);
    assert(await measure(1.6)<1.5);
    await seek(.8);
    await clickPoint('vov',70,50);
    assert.deepEqual(await state(),continuous,'A simple click must preserve tracking');
    console.log('Continuous tracking with a video offset OK');
    assert.deepEqual(errors,[]);
    console.log('Automatic tracking, pan, zoom, rotation, cut, cancel, undo and JSON OK');
  } finally {await browser.close();}
}
run().catch(e=>{ console.error(e); process.exitCode=1; });
