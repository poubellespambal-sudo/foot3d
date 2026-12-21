// Run with Node + Playwright, against a local offline build of the viewer.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

async function run() {
  const html = fs.readFileSync(process.argv[2], 'utf8');
  assert(!html.includes('<script src='), 'Pass an HTML file built with --offline');
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM,
    args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
  try {
    const page = await browser.newPage({viewport:{width:720,height:540}});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', e => { if(e.type()==='error') errors.push(e.text()); });
    // Drive the real animation loop with explicit timestamps, keeping the
    // instrumentation out of the shipped HTML.
    await page.setContent(html.replace('let prev = performance.now();',`
      const pending=[];
      window.requestAnimationFrame = cb=>pending.push(cb);
      window.inspectScene = () => ({R, camera, renderer, updateScene, seek, setPlaying, t, hold});
      window.tick = () => pending.shift()(prev+100);
      let prev = performance.now();`));
    await page.waitForFunction(()=>window.inspectScene?.().R!==undefined && !document.getElementById('loading'),null,{polling:100});
    assert.deepEqual(errors,[]);
    const stats = await page.evaluate(()=>{
      const { R,updateScene }=inspectScene();
      const p=R.actors.get('H9');
      let minY=Infinity, distance=Infinity;
      const v=new THREE.Vector3();
      const snap=t=>{
        updateScene(t); R.scene.updateMatrixWorld(true);
        return JSON.stringify([R.ball.quaternion.toArray(),...Object.values(p.bones).map(b=>b.matrixWorld.elements)]);
      };
      const a=snap(6.4); snap(1.7);
      const same=a===snap(6.4);
      for(const s of 'lr') {                                // the instep, above the toe joint
        v.set(0,.03,.02).applyMatrix4(p.bones['ball_'+s].matrixWorld);
        distance=Math.min(distance,v.distanceTo(R.ball.position));
      }
      for(let i=0;i<=450;i++) {
        updateScene(i/50); R.scene.updateMatrixWorld(true);
        for(const actor of R.actors.values()) for(const s of 'lr') {
          for(const [bone,z] of [['foot_',-.05],['ball_',.06]]) {
            v.set(0,-actor.rest[bone+s].y,z).applyMatrix4(actor.bones[bone+s].matrixWorld);
            minY=Math.min(minY,v.y);
          }
        }
      }
      return {same,minY,distance,count:R.actors.size,subject:document.querySelector('#subject').value,
        strikes:[...R.actors].flatMap(([id,p])=>p.kicks.map(e=>[id,e.t]))};
    });
    console.log(stats);
    assert.equal(stats.count,22);
    assert.equal(stats.subject,'H9');
    assert(stats.same);
    assert(stats.distance>.09 && stats.distance<.18);
    assert.deepEqual(stats.strikes.sort((a,b)=>a[1]-b[1]),[['H8',2.2],['H11',5.8],['H9',6.4]]);
    assert(stats.minY>-.015,'Studs below grass');
    const cams=await page.evaluate(()=>{
      const counts=[];
      for(const mode of ['tv','follow','top','gk','field']) {
        document.querySelector('[data-cam="'+mode+'"]').click();
        const {seek,renderer}=inspectScene();
        seek(6.4); tick();
        counts.push([mode,renderer.info.render.calls]);
      }
      return counts;
    });
    console.log(cams);
    assert(cams.every(([,n])=>n>0));
    const checks=await page.evaluate(()=>{
      const {R,seek,setPlaying}=inspectScene();
      document.querySelector('#subject').value='A4';
      document.querySelector('#subject').dispatchEvent(new Event('change'));
      document.querySelector('#tAnn').click();
      seek(2.15);setPlaying(true);tick();
      const freeze=inspectScene().hold;
      seek(6);tick();
      const slow=inspectScene().t;
      seek(8.99);tick();
      return {freeze,slow,score:document.querySelector('#sc').textContent,carrier:R.carrier.visible};
    });
    assert(checks.freeze>1 && Math.abs(checks.slow-6.04)<.001);
    assert.equal(checks.score,'1 – 0');
    assert.equal(checks.carrier,false);
    await page.evaluate(()=>document.querySelector('#tVert').click());
    await page.waitForFunction(()=>Math.abs(inspectScene().camera.aspect-9/16)<.01,null,{polling:100});
    const memory=await page.evaluate(()=>({...inspectScene().renderer.info.memory}));
    await page.locator('#file').setInputFiles(path.join(__dirname,'../data/example_counter_attack.json'));
    await page.waitForFunction(()=>inspectScene().t===0 || document.querySelector('#err').textContent,null,{polling:100});
    assert.equal(await page.locator('#err').textContent(),'');
    await page.evaluate(()=>tick());
    const after=await page.evaluate(()=>({...inspectScene().renderer.info.memory}));
    console.log('GPU objects before and after reloading',memory,after);
    assert(after.textures<=memory.textures && after.geometries<=memory.geometries,'Reloading leaks graphics memory');
    assert.deepEqual(errors,[]);
    console.log('Replay, poses, controls, portrait, reload and WebGL OK');
  } finally { await browser.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
