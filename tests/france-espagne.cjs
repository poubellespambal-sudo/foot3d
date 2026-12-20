// node tests/france-espagne.cjs <offline editor> [output folder for JSONs]
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs');

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM,
    args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:910}});
    const errors = [], names = new Set();
    page.on('pageerror', e=>{console.error(e.message);errors.push(e.message)});
    await page.goto(pathToFileURL(path.resolve(process.argv[2])).href);
    for(const [action,offset,score] of [['centre',74,0],['penalty',134,1],['porro',381,2]]) {
      await page.selectOption('#newSel',action);
      const replay=await page.evaluate(()=>foot3dEditor.buildReplay());
      const P=replay.editor;
      assert.equal(P.video.offset,offset);
      assert.equal(P.players.length,22);
      assert.equal(P.teams.home.socks,'#d62239');
      assert.equal(P.teams.away.shorts,'#780f2d');
      assert.equal(P.players.find(p=>p.name==='Cubarsí').num,22);
      assert.equal(P.players.some(p=>p.name==='Lacroix'),action==='porro');
      P.players.forEach(p=>names.add(p.name));
      assert.equal(new Set(replay.frames[0].players.map(p=>p.id)).size,22);
      let speed=0;
      for(const [i,f] of replay.frames.entries()) {
        assert(f.ball.every(Number.isFinite) && f.ball[2]>=0);
        f.players.forEach((p,j)=>{
          assert(p.x>=0 && p.x<=105 && p.y>=0 && p.y<=68);
          if (!i) return;
          const prev=replay.frames[i-1],q=prev.players[j];
          speed=Math.max(speed,Math.hypot(p.x-q.x,p.y-q.y)/(f.t-prev.t));
        });
      }
      console.log(action,replay.frames.length,'frames, peak speed',speed.toFixed(2));
      assert(speed<11);
      const name=action+'.json', buffer=Buffer.from(JSON.stringify(replay));
      if(process.argv[3]) fs.writeFileSync(path.join(process.argv[3],name),buffer);
      await page.selectOption('#newSel','blank');
      await page.setInputFiles('#openFile',{name,mimeType:'application/json',buffer});
      await page.waitForFunction(title=>foot3dEditor.S.title===title,P.title);
      assert.deepEqual(await page.evaluate(()=>foot3dEditor.buildReplay()),replay);
      await page.click('#previewBtn');
      const frame=page.frameLocator('#previewFrame');
      await frame.locator('#loading').waitFor({state:'detached'});
      const win=await (await page.locator('#previewFrame').elementHandle()).contentFrame();
      await win.waitForFunction(()=>window.foot3d && !document.getElementById('loading'),null,{timeout:15000});
      assert.equal(await frame.locator('#subject option').count(),22);
      const keepers=await frame.locator('#subject option').evaluateAll(options=>
        options.filter(o=>o.textContent.endsWith('· Gardien')).map(o=>o.value).sort());
      assert.deepEqual(keepers,['A23','H16'],'explicit keeper beats a winger near goal');
      for(const f of replay.frames) {
        const [keeper,porro]=['H16','A12'].map(id=>f.players.find(p=>p.id===id));
        assert(Math.hypot(keeper.x-porro.x,keeper.y-porro.y)>.65);
      }
      const scores=await win.evaluate(duration=>{
        foot3d.startExport();
        const render=t=>{foot3d.seek(t);foot3d.step(0);return document.querySelector('#sc').textContent};
        return [render(duration),render(0)];
      },P.duration);
      assert.deepEqual(scores,['0 – '+score,'0 – '+P.score[1]]);
      await frame.locator('[data-cam=model]').click();
      await frame.locator('#framing').selectOption('head');
      await frame.locator('#subject').selectOption('A19');
      await frame.locator('#angle').selectOption('1.57');
      await win.evaluate(()=>foot3d.step(0));
      await frame.locator('#framing').selectOption('full');
      await frame.locator('#subject').selectOption('A24');
      await frame.locator('#angle').selectOption('3.14159');
      await win.evaluate(()=>foot3d.step(0));
      await frame.locator('[data-cam=tv]').click();
      assert(await frame.locator('#framing').isHidden());
      await win.evaluate(()=>foot3d.step(0));
      await page.click('#previewClose');
    }
    assert.equal(names.size,25);
    assert.deepEqual(errors,[]);
    console.log('France – Espagne OK');
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e.message.slice(0,600),e.stack.split('\n').slice(-2));process.exitCode=1; });
