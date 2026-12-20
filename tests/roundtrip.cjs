// node tests/roundtrip.cjs Foot3D-Editor.html [optional path to the exported example]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const sample = require('../data/example_counter_attack.json');

// Generate a short seekable test clip locally, without match footage or a codec dependency.
async function movingCamera(page, open, save) {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1000; canvas.height = 700;
    const ctx = canvas.getContext('2d');
    const stream = canvas.captureStream(25);
    const rec = new MediaRecorder(stream, {mimeType:'video/webm;codecs=vp8'});
    const chunks = [];
    rec.ondataavailable = e => chunks.push(e.data);
    const done = new Promise(resolve => { rec.onstop = resolve; });
    rec.start();
    for (let i=0; i<30; i++) {
      ctx.fillStyle = i%2 ? '#0b4524' : '#0a4423';
      ctx.fillRect(0,0,1000,700);
      await new Promise(resolve => setTimeout(resolve, 40));
    }
    rec.stop(); await done;
    stream.getTracks().forEach(t => t.stop());
    return [...new Uint8Array(await new Blob(chunks).arrayBuffer())];
  });
  const seek = async time => {
    await page.evaluate(t => new Promise(resolve => {
      const video = document.querySelector('#vid');
      video.addEventListener('seeked', () => resolve(), {once:true});
      video.currentTime = t;
    }), time);
  };
  await page.setInputFiles('#vidFile', { name:'pan.webm', mimeType:'video/webm', buffer:Buffer.from(bytes) });
  await page.waitForFunction(() => document.getElementById('vid').readyState >= 2);
  await page.evaluate(() => {
    const S = foot3dEditor.S;
    S.calib = { vt:0, pairs:[[100,100],[900,100],[900,600],[100,600]]
      .map(([x,y])=>({img:[x,y], pitch:[x/10,68-y/10]})) };
    foot3dEditor.S = S;
  });
  await page.click('#calibBtn');
  await seek(.8);
  const rect = await page.locator('#vov').boundingBox();
  for (let i=0; i<4; i++) {
    const marker = await page.locator('[data-pair="'+i+'"]').boundingBox();
    const x = marker.x+marker.width/2, y = marker.y+marker.height/2;
    await page.mouse.move(x,y); await page.mouse.down();
    await page.mouse.move(x+rect.width*.04,y,{steps:4});
    await page.mouse.up();
  }
  const project = await save();
  assert.equal(project.editor.calib.views.length, 1);
  await page.click('#calibClear');
  await open(project);
  for (const [time,dx] of [[.8,40],[.4,20],[0,0]]) {
    await seek(time);
    const [x,y] = await page.evaluate(d => foot3dEditor.applyH([500+d,350]), dx);
    assert(Math.abs(x-50)<.4 && Math.abs(y-33)<.4, 'Camera at '+time+' s: '+[x,y]);
  }
  console.log('Calibration across video frames and midpoint OK');
}

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(pathToFileURL(process.argv[2]).href);
    async function open(data) {
      await page.evaluate(() => { window.previousProject = foot3dEditor.S; });
      await page.setInputFiles('#openFile', {
        name: 'replay.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data))
      });
      await page.waitForFunction(() => foot3dEditor.S !== window.previousProject);
    }
    async function save() {
      await page.click('#exportBtn');
      const data = JSON.parse(await page.inputValue('#jsonOut'));
      await page.click('#exportClose');
      return data;
    }
    await open(sample);
    const exported = await save();
    const maxError = Math.max(...sample.frames.map(f => {
      const out = exported.frames.find(q => f.t === q.t);
      return out ? Math.hypot(...f.ball.map((n,i) => n-out.ball[i])) : Infinity;
    }));
    console.log('Ball keys:', exported.editor.ball.length, 'Max error (m):', maxError);

    // Five landmarks, including fractional pixels. Check the actual projection
    // after a portable save, not just localStorage or an in-memory object.
    const image = { name:'pitch.png', mimeType:'image/png', buffer:await page.screenshot() };
    const calib = { vt: 12.345, pairs: [[100,100],[900,100],[900,600],[100,600],[500.5,250.5]]
      .map(([x,y]) => ({img:[x,y], pitch:[x/10, 68-y/10]})) };
    await page.setInputFiles('#vidFile', image);
    await page.waitForSelector('#vidwrap');
    await page.evaluate(c => {
      foot3dEditor.S.calib = c;
      foot3dEditor.S.video.offset = 3.25;
      foot3dEditor.computeH();
    }, calib);
    const mapped = () => page.evaluate(() => foot3dEditor.applyH([620,330])?.slice(0,2));
    const point = await mapped();
    assert(Math.abs(point[0]-62)<1e-6 && Math.abs(point[1]-35)<1e-6);
    const calibrated = await save();
    await page.click('#calibClear');
    await open(calibrated);
    const restored = await page.evaluate(() => foot3dEditor.S.calib);
    console.log('Landmarks restored:', restored.pairs.length);
    assert.equal(maxError, 0);
    assert.deepEqual(exported.frames, sample.frames);
    if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(exported));
    assert.deepEqual(restored, calib);
    assert.deepEqual(await mapped(), point);
    await page.reload();
    await page.setInputFiles('#vidFile', image);
    await page.waitForSelector('#vidwrap');
    assert.deepEqual(await mapped(), point);
    assert.equal(await page.evaluate(() => foot3dEditor.S.video.offset), 3.25);
    assert.deepEqual((await save()).frames, sample.frames);

    // Older files have no calibration. Never carry the previous one over.
    delete calibrated.editor.calib;
    await open(calibrated);
    assert.equal(await mapped(), undefined);
    assert.deepEqual(await page.evaluate(() => foot3dEditor.S.calib.pairs), []);
    await page.click('#undoBtn');
    assert.deepEqual(await mapped(), point);
    await page.click('#redoBtn');
    assert.equal(await mapped(), undefined);

    // Irregular time steps, sub-centimetre values and closely spaced contacts.
    const times = [0, 0.017, 0.033, 0.04125, 0.615, 1.047];
    const frames = times.map((t,i) => ({t, ball:[7.123456+i, 33.9999-i, i*.013],
      players:[{id:'H9', team:'home', x:7+i, y:34}]}));
    await open({frames});
    const irregular = await save();
    assert.deepEqual(irregular.frames, frames);
    await open(irregular);
    assert.deepEqual((await save()).frames, frames);
    await movingCamera(page, open, save);
    assert.deepEqual(errors, []);
    console.log('Round trips, calibration, reload, undo/redo and irregular timestamps OK');
  } finally { await browser.close(); }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
