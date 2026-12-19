function buildTracks(data) {
  const players = new Map();          // id -> { team, samples: [{t, x, y, phase}] }
  const ball = [];                    // [{t, x, y, z}]
  for (const f of data.frames) {
    ball.push({ t: f.t, x: f.ball[0], y: f.ball[1], z: f.ball[2] || 0 });
    for (const p of f.players) {
      if (!players.has(p.id)) players.set(p.id, { team: p.team, samples: [] });
      players.get(p.id).samples.push({ t: f.t, x: p.x, y: p.y });
    }
  }
  const byT = (a, b) => a.t - b.t;
  ball.sort(byT);
  players.forEach(p => {
    p.samples.sort(byT);
    // Integrate cadence once. A seek or slow motion must give the same pose.
    let phase = 0;
    p.samples.forEach((s, i) => {
      if (i) {
        const a = p.samples[i-1], dt = s.t-a.t;
        if (dt > 0) phase += dt*cadence(Math.hypot(s.x-a.x,s.y-a.y)/dt);
      }
      s.phase = phase;
    });
  });
  const duration = data.frames.reduce((m, f) => Math.max(m, f.t), 0);
  return { players, ball, duration };
}

// Find the two samples around t (binary search).
function bracket(s, t) {
  let lo = 0, hi = s.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (s[mid].t <= t) lo = mid; else hi = mid;
  }
  return [lo, hi];
}
// Interpolation between samples. "linear" draws straight segments between
// samples; "smooth" uses a Catmull-Rom curve, which passes through every
// sample but bends smoothly, so players don't turn at sharp angles.
function sampleAt(s, t, keys, smooth = [], out = {}) {
  if (t <= s[0].t || s.length < 2) { for (const k of keys) out[k] = s[0][k]; return out; }
  const last = s[s.length - 1];
  if (t >= last.t) { for (const k of keys) out[k] = last[k]; return out; }
  const [i1, i2] = bracket(s, t);
  const a = s[i1], b = s[i2], p0 = s[i1 - 1] || a, p3 = s[i2 + 1] || b;
  const u = (t - a.t) / (b.t - a.t), u2 = u * u, u3 = u2 * u;
  for (const k of keys) {
    if (smooth.includes(k)) {
      out[k] = 0.5 * (2 * a[k] + (b[k] - p0[k]) * u + (2 * p0[k] - 5 * a[k] + 4 * b[k] - p3[k]) * u2
        + (3 * a[k] - p0[k] - 3 * b[k] + p3[k]) * u3);
    } else out[k] = a[k] + (b[k] - a[k]) * u;
  }
  return out;
}
