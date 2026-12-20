// Run with Node + Playwright, against an offline build of the editor:
//   python editor/build.py --offline node_modules/three -o Foot3D-Editor.html
//   node tests/editor.cjs Foot3D-Editor.html
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
    await page.goto('file://' + require('node:path').resolve(process.argv[2]));
    const E = fn => page.evaluate(fn);
    assert.equal(await E(() => foot3dEditor.S.players.length), 22, 'France–Spain preset has 22 players');

    // Drag Olmo at t = 0.5 s: creates a key there and keeps the first one.
    await page.keyboard.press('ArrowRight');
    const centre = sel => page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
    const uidOf = name => page.evaluate(n => foot3dEditor.S.players.find(p => p.name === n).uid, name);
    const olmo = await uidOf('Olmo');
    let a = await centre(`[data-uid="${olmo}"]`);
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.mouse.move(a.x + 30, a.y - 20, { steps: 5 }); await page.mouse.up();
    const keys = await page.evaluate(u => foot3dEditor.S.keys[u], olmo);
    assert.deepEqual(keys.map(k => k.t), [0, 0.5]);
    assert(keys[1].x > keys[0].x, 'dragged right = further up the pitch');

    // Drop the ball on Rodri at t = 1 s: he gets it, and it flies there from Laporte.
    await page.keyboard.press('ArrowRight');
    const rodri = await uidOf('Rodri');
    a = await centre('[data-uid="ball"] circle:last-of-type');
    const b = await centre(`[data-uid="${rodri}"]`);
    await page.mouse.move(a.x, a.y); await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up();
    assert.equal(await E(() => foot3dEditor.S.ball.at(-1).owner), rodri);
    assert(await E(() => foot3dEditor.ballAt(0.5).flying), 'ball flies between two owners');
    await page.keyboard.press('Control+z');
    assert.equal(await E(() => foot3dEditor.S.ball.length), 1, 'undo');
    await page.keyboard.press('Control+y');
    assert.equal(await E(() => foot3dEditor.S.ball.length), 2, 'redo');

    // Calibration: 5 image points made with a known homography must give it back.
    const truth = [[0.08, 0.01, -30], [0.002, -0.12, 90], [0.00001, 0.0004, 1]];
    await page.evaluate(M => {
      const ap = ([u, v]) => { const w = M[2][0] * u + M[2][1] * v + M[2][2]; return [(M[0][0] * u + M[0][1] * v + M[0][2]) / w, (M[1][0] * u + M[1][1] * v + M[1][2]) / w]; };
      foot3dEditor.S.calib.pairs = [[300, 200], [900, 220], [1000, 600], [200, 650], [640, 400]].map(img => ({ img, pitch: ap(img) }));
    }, truth);
    const png = await page.screenshot();
    await page.setInputFiles('#vidFile', { name: 'frame.png', mimeType: 'image/png', buffer: png });
    await page.waitForFunction(() => !document.getElementById('vidwrap').hidden);
    const got = await E(() => { foot3dEditor.computeH(); return foot3dEditor.applyH([500, 500]); });
    assert(Math.abs(got[0] - 12.448) < 1e-3 && Math.abs(got[1] - 25.726) < 1e-3, `homography ${got}`);

    // Point mode: clicking the image places the selected player.
    const porro = await uidOf('Porro');
    await page.evaluate(u => foot3dEditor.select(u), porro);
    await page.click('#pointBtn');
    a = await centre('#vov');
    await page.mouse.click(a.x, a.y);
    assert.equal(await page.evaluate(u => foot3dEditor.S.keys[u].length, porro), 2);
    assert.notEqual(await E(() => foot3dEditor.sel), porro, 'selects the next player');

    // Export: dense frames, engine ids, initial score, editor data to reopen.
    await page.click('#exportBtn');
    const rep = JSON.parse(await page.inputValue('#jsonOut'));
    assert.equal(rep.frames[1].t, 0.1);
    assert.equal(rep.frames[0].players.length, 22);
    assert(rep.frames[0].players.some(p => p.id === 'A12' && p.team === 'away'), 'Porro is A12');
    assert.deepEqual(rep.meta.score, [0, 1]);
    assert(rep.editor && rep.editor.keys, 'editor block for reopening');
    await page.click('#exportClose');

    // The 3D preview runs the real engine on the export.
    await page.click('#previewBtn');
    const frame = await (await page.waitForSelector('#previewFrame')).contentFrame();
    await frame.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 20000 });
    assert.equal(await frame.evaluate(() => document.getElementById('sc').textContent), '0 – 1');
    assert.equal(await frame.evaluate(() => document.getElementById('hname').textContent), 'France');
    assert.deepEqual(errors, []);
    console.log('editor tests passed');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
