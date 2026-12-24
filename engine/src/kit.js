// The printed kit: shirt, shorts and socks are painted on one canvas, laid out
// like sewing patterns. BODY.kit says where each panel sits, in pixels per metre.
const KIT_W = 2048, KIT_H = 1280;

function kitTexture(kit, number, scale) {
  const K = BODY.kit;
  return canvasTex(KIT_W * scale, KIT_H * scale, g => {
    g.scale(scale, scale);
    const light = kit.trim ? null : luminance(kit.shirt) > .42;
    const trim = kit.trim || (light ? '#121d38' : '#f7fbff');
    const ink = kit.ink || trim;
    // A panel's own frame: metres from the spine line, metres above the pitch.
    const panel = (name, draw) => {
      const p = K[name];
      g.save();
      g.beginPath();
      const half = name.startsWith('shorts') ? 325 : 510;
      g.rect(p.cx - half, p.y0 - 4, half * 2, p.bottom - p.y0 + 14); g.clip();
      draw((x, y) => [p.cx + x * p.px, p.y0 + (p.top - y) * p.px], p.px, p);
      g.restore();
    };
    const fillPanel = (p, c) => { g.fillStyle = c; g.fillRect(p.cx - 512, p.y0 - 4, 1024, p.bottom - p.y0 + 16); };
    const text = (s, x, y, size, width, font = 'Barlow Condensed') => {
      g.font = `800 ${size}px "${font}", "Arial Narrow", Arial, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(s, x, y, width);
    };
    for (const name of ['front', 'back']) panel(name, (at, px, p) => {
      fillPanel(p, kit.shirt);
      // Tone-on-tone jacquard: visible in close-ups, gone at broadcast distance.
      g.globalAlpha = .075; g.strokeStyle = light ? '#000' : '#fff'; g.lineWidth = 3;
      for (let i = -14; i < 15; i++) for (let j = 0; j < 12; j++) {
        const [x, y] = at(i * .036, 1.6 - j * .055);
        g.beginPath();
        if (kit.squad === 'fra26') { g.moveTo(x - 18, y); g.lineTo(x, y + 27); g.lineTo(x + 18, y); }
        else { g.moveTo(x - 9, y); g.lineTo(x - 9, y + 38); g.moveTo(x + 6, y + 14); g.lineTo(x + 6, y + 52); }
        g.stroke();
      }
      g.globalAlpha = 1;
      // Side panels that narrow towards the armpit.
      g.fillStyle = trim; g.globalAlpha = kit.trim ? .95 : .85;
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(...at(s * .30, .95)); g.lineTo(...at(s * .148, .95)); g.quadraticCurveTo(...at(s * .163, 1.15), ...at(s * .19, 1.30)); g.lineTo(...at(s * .30, 1.24));
        g.fill();
      }
      g.globalAlpha = 1;
    });
    panel('back', (at, px) => {
      g.fillStyle = ink;
      text((kit.profile?.print || 'FOOT3D').toUpperCase(), ...at(0, 1.435), 62, .30 * px);
      text(number, ...at(0, 1.262), 285, .30 * px);
    });
    panel('front', (at, px) => {
      g.fillStyle = ink;
      text(number, ...at(0, 1.265), 118, .13 * px);
      // An invented crest on the heart side.
      const [x, y] = at(.088, 1.375), w = 27, h = 34;
      const crest = grow => {
        g.beginPath(); g.moveTo(x - w - grow, y - h - grow); g.lineTo(x + w + grow, y - h - grow);
        g.bezierCurveTo(x + w + grow, y + h * .5, x + w * .5, y + h, x, y + h * 1.25 + grow);
        g.bezierCurveTo(x - w * .5, y + h, x - w - grow, y + h * .5, x - w - grow, y - h - grow); g.closePath();
      };
      crest(4); g.fillStyle = kit.squad === 'fra26' ? '#d9b166' : ink; g.fill();
      crest(0); g.save(); g.clip();
      const flag = {fra26: ['#17357f', '#f4f4f4', '#dd2a42'], esp26: ['#a51e37', '#ffca4c', '#a51e37']}[kit.squad] || [kit.shirt, trim, kit.shirt];
      flag.forEach((c, i) => {
        g.fillStyle = c;
        if (kit.squad === 'esp26') g.fillRect(x - 40, y - h + i * 26, 80, 27);
        else g.fillRect(x - w + i * 18, y - 50, 19, 120);
      });
      g.restore();
      g.fillStyle = ink; g.beginPath();                // small maker's mark, invented too
      const [mx, my] = at(-.088, 1.385); g.moveTo(mx - 26, my + 10); g.lineTo(mx + 4, my - 14); g.lineTo(mx + 26, my - 14); g.lineTo(mx - 2, my + 10); g.fill();
    });
    for (const name of ['shortsFront', 'shortsBack']) panel(name, (at, px, p) => {
      g.fillStyle = kit.shorts; g.fillRect(p.cx - 328, p.y0 - 6, 656, p.bottom - p.y0 + 20);
      const st = kit.shortsTrim || (luminance(kit.shorts) > .42 ? kit.trimDark || kit.shirt : trim);
      g.fillStyle = luminance(kit.shorts) > .42 && luminance(st) > .42 ? '#1a2338' : st;
      for (const s of [-1, 1]) {
        g.beginPath(); g.moveTo(...at(s * .185, 1.08)); g.lineTo(...at(s * .262, .64)); g.lineTo(...at(s * .32, .64)); g.lineTo(...at(s * .32, 1.08)); g.fill();
      }
      if (name === 'shortsFront') text(number, ...at(-.125, .775), 82, 90);
    });
    // Socks: height runs along the canvas y axis.
    const S = K.socks, sy = m => S.y0 + (1 - m / S.h) * (S.y1 - S.y0);
    g.fillStyle = kit.socks; g.fillRect(S.x0 - 12, S.y0 - 20, S.x1 - S.x0 + 24, S.y1 - S.y0 + 40);
    g.fillStyle = 'rgba(0,0,0,.05)';
    for (let x = S.x0; x < S.x1; x += 9) g.fillRect(x, S.y0, 4, S.y1 - S.y0);
    const band = luminance(kit.socks) > .42 ? (kit.trimDark || '#1a2338') : '#f7fbff';
    g.fillStyle = kit.trim && Math.abs(luminance(kit.trim) - luminance(kit.socks)) > .2 ? kit.trim : band;
    g.fillRect(S.x0 - 12, sy(.462), 740, 11); g.fillRect(S.x0 - 12, sy(.442), 740, 11);
  });
}
function luminance(hex) { const c = C(hex); return Math.sqrt(.2126 * c.r + .7152 * c.g + .0722 * c.b); }

// A side view of a football boot, projected on both sides of the shoe.
function bootTexture(colour, seed) {
  const r = rng(seed), dark = luminance(colour) > .5;
  return canvasTex(512, 256, (g, w, h) => {
    const y = v => h * (1 - v), base = C(colour), accent = dark ? '#12161f' : '#f4f7f8';
    g.fillStyle = colour; g.fillRect(0, 0, w, h);
    const shade = g.createLinearGradient(0, 0, w, 0);
    shade.addColorStop(0, 'rgba(0,0,0,.28)'); shade.addColorStop(.3, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(255,255,255,.12)');
    g.fillStyle = shade; g.fillRect(0, 0, w, h);
    g.globalAlpha = .13; g.fillStyle = dark ? '#000' : '#fff';
    for (let i = 0; i < 60; i++) for (let j = 0; j < 28; j++) if ((i + j) % 2) g.fillRect(i * 9, j * 9, 5, 5);
    g.globalAlpha = 1;
    g.fillStyle = accent;                              // one bold diagonal flash
    g.beginPath(); g.moveTo(w * .36, y(.12)); g.lineTo(w * .47, y(.12)); g.lineTo(w * .60, y(.66)); g.lineTo(w * .54, y(.66)); g.fill();
    g.strokeStyle = accent; g.lineWidth = 6;           // laces, seen at the top of the foot
    for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(w * (.55 + i * .035), y(.60 - i * .035)); g.lineTo(w * (.57 + i * .035), y(.98)); g.stroke(); }
    g.fillStyle = accent; g.fillRect(0, y(.17), w, h * .05);
    g.fillStyle = '#0d0f14'; g.fillRect(0, y(.13), w, h);
    g.fillStyle = '#1a1e27'; g.fillRect(0, y(2), w * .02, h);
  });
}

// Knit: a small tiling normal map, so the fabric catches light like jersey.
let knitTex = null;
function knitNormal() {
  if (knitTex) return knitTex;
  knitTex = canvasTex(128, 128, (g, w, h) => {
    const img = g.createImageData(w, h), d = img.data;
    const height = (x, y) => { const c = 8, u = (x % c) / c - .5, v = ((y + Math.abs(u) * c * .9) % c) / c - .5; return Math.cos(u * Math.PI) * .7 + Math.cos(v * 2 * Math.PI) * .3; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = height((x + 1) % w, y) - height((x + w - 1) % w, y), dy = height(x, (y + 1) % h) - height(x, (y + h - 1) % h), i = (y * w + x) * 4;
      d[i] = 128 - dx * 70; d[i + 1] = 128 + dy * 70; d[i + 2] = 235; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, false);
  knitTex.wrapS = knitTex.wrapT = THREE.RepeatWrapping; knitTex.repeat.set(72, 45);
  return knitTex;
}
