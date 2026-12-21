// node tests/studio.cjs <offline studio> [folder for review screenshots]
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM,
    args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
  try {
    const page=await browser.newPage({viewport:{width:1250,height:840}});
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    page.on('console',e=>{if(e.type()==='error')errors.push(e.text())});
    const html=fs.readFileSync(process.argv[2],'utf8');
    await page.setContent(html.replace('resize();choose(',`
      window.checkModel=()=>{
        draw();
        const mesh=current.meshes.kit;
        const g=mesh.geometry;
        const finite=Object.values(g.attributes).every(a=>a.array.every(Number.isFinite));
        const close=g.drawRange.count;
        current.setDetail(false);
        const far=g.drawRange.count;
        const ranges=mesh.userData.lod.every(([start,n],i,all)=>n>0 && start+n<=g.index.count && (!i || n<all[i-1][1])) && far<close;
        current.setDetail(true);
        const valid=g.index.array.every(i=>i<g.attributes.position.count);
        return {finite,ranges,valid,profile:!!PORTRAITS[document.getElementById('name').textContent],
          keeper:current.keeper,triangles:Object.values(current.meshes).reduce((n,m)=>n+(m.userData.lod?.[0][1]||0)/3,0),
          calls:renderer.info.render.calls,memory:renderer.info.memory};
      };
      resize();choose(`));
    const snap=async name=>{if(process.argv[3]) await page.screenshot({path:path.join(process.argv[3],name+'.png')})};
    await page.waitForFunction(()=>window.checkModel,null,{timeout:20000});
    await snap('effectifs');
    await page.click('[data-view=head]');await snap('yamal');
    let n=0,max=0;
    for(const team of ['esp26','fra26']){
      await page.click('[data-team='+team+']');
      const ids=await page.locator('#list button').evaluateAll(nodes=>nodes.map(b=>b.dataset.num));
      for(const id of ids){
        await page.click('[data-num="'+id+'"]');
        const result=await page.evaluate(()=>checkModel());
        assert(result.finite);
        assert(result.profile && result.ranges && result.valid,team+' '+id);
        assert.equal(result.keeper,team==='fra26'?id==='16':id==='23');
        assert(result.calls>=1 && result.calls<=20);
        assert(result.memory.textures<=24 && result.memory.geometries<=12,'Previous players must be freed: '+JSON.stringify(result.memory));
        max=Math.max(result.triangles,max);n++;
        if(['24','10','5'].includes(id)) await snap(team+'-'+id);
      }
    }
    assert.equal(n,25);
    await page.click('[data-view=chest]');await page.click('#turn');
    await snap('back');await page.click('#run');await page.click('#spin');
    await page.setViewportSize({width:390,height:844});await page.click('[data-view=full]');
    await snap('phone');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    console.log(n,'models, max triangles',max);
  } finally {await browser.close()}
})().catch(e=>{console.error(e.message.slice(0,500));process.exitCode=1;});
