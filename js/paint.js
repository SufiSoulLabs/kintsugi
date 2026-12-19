// The vase's painting, done the way a painter would on the wheel: cobalt outlines
// with a lighter wash, bands at the foot, shoulder and neck, clouds, and swallows in
// flight around the belly. Drawn in physical units, then unrolled onto the texture.

export const TEX_W = 2048, TEX_H = 1024;
const INK = '#1c3a86', INK_DEEP = '#122a66', WASH = 'rgba(38, 74, 168, .55)', WASH_LIGHT = 'rgba(60, 100, 190, .3)';
const GLAZE = '#f6f8fb';

function rand(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export function paintVase(profile) {
  const cv = document.createElement('canvas');
  cv.width = TEX_W; cv.height = TEX_H;
  const g = cv.getContext('2d');
  const rnd = rand(7);

  // glaze: a cool white with the faintest pooling
  g.fillStyle = GLAZE; g.fillRect(0, 0, TEX_W, TEX_H);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(150, 170, 200, ${0.015 + rnd() * 0.03})`;
    g.beginPath(); g.arc(rnd() * TEX_W, rnd() * TEX_H, 6 + rnd() * 40, 0, 7); g.fill();
  }

  const yOfV = v => (1 - v) * TEX_H;

  // place a motif at (u, v) in metres, with y pointing up the vase; drawn three times across the wrap
  function at(u, v, draw, ctx = g) {
    const s = profile.sample(v), r = Math.max(s.r, 0.12);
    for (const off of [-1, 0, 1]) {
      ctx.save();
      ctx.translate((u + off) * TEX_W, yOfV(v));
      ctx.scale(TEX_W / (2 * Math.PI * r), -TEX_H / profile.L);
      draw(ctx);
      ctx.restore();
    }
  }
  function ring(y, w, colour) {
    const v = profile.vAtY(y);
    g.fillStyle = colour || INK;
    g.fillRect(0, yOfV(v) - w / 2, TEX_W, w);
  }
  // repeat a motif evenly around the circumference at height y, sized so it closes seamlessly
  function band(y, width, draw) {
    const v = profile.vAtY(y), r = profile.sample(v).r;
    const n = Math.max(6, Math.round((2 * Math.PI * r) / width));
    for (let i = 0; i < n; i++) at((i + 0.5) / n, v, draw);
  }

  // ---- foot: lotus petal panels ----
  ring(0.07, 5); ring(0.10, 2);
  band(0.17, 0.16, c => {
    c.beginPath();
    c.moveTo(-0.07, -0.06); c.bezierCurveTo(-0.075, 0.03, -0.02, 0.07, 0, 0.09);
    c.bezierCurveTo(0.02, 0.07, 0.075, 0.03, 0.07, -0.06); c.closePath();
    c.fillStyle = WASH_LIGHT; c.fill();
    c.lineWidth = 0.009; c.strokeStyle = INK; c.stroke();
    c.beginPath(); c.moveTo(-0.045, -0.05); c.bezierCurveTo(-0.045, 0.015, -0.01, 0.045, 0, 0.055);
    c.bezierCurveTo(0.01, 0.045, 0.045, 0.015, 0.045, -0.05); c.lineWidth = 0.005; c.stroke();
    c.beginPath(); c.arc(0, 0.0, 0.012, 0, 7); c.fillStyle = INK; c.fill();
  });
  ring(0.27, 2); ring(0.29, 5);

  // ---- shoulder: hanging cloud-collar lappets ----
  ring(1.47, 5); ring(1.495, 2);
  band(1.60, 0.27, c => {
    c.beginPath();
    c.moveTo(-0.13, 0.11);
    c.bezierCurveTo(-0.13, 0.02, -0.09, -0.03, -0.05, -0.02);
    c.bezierCurveTo(-0.05, -0.07, -0.02, -0.1, 0, -0.12);
    c.bezierCurveTo(0.02, -0.1, 0.05, -0.07, 0.05, -0.02);
    c.bezierCurveTo(0.09, -0.03, 0.13, 0.02, 0.13, 0.11);
    c.closePath();
    c.fillStyle = WASH; c.fill(); c.lineWidth = 0.009; c.strokeStyle = INK; c.stroke();
    c.beginPath(); c.arc(0, -0.01, 0.035, 0, 7); c.lineWidth = 0.007; c.stroke();
    c.beginPath(); c.arc(0, -0.01, 0.014, 0, 7); c.fillStyle = INK; c.fill();
  });
  ring(1.735, 2); ring(1.76, 5);

  // ---- neck: rolling waves ----
  for (let row = 0; row < 4; row++) {
    const y = 1.84 + row * 0.055;
    band(y, 0.07, c => {
      c.beginPath(); c.arc(0, -0.018, 0.034, Math.PI * 0.05, Math.PI * 0.95);
      c.lineWidth = 0.008; c.strokeStyle = INK; c.stroke();
      c.beginPath(); c.arc(0, -0.018, 0.018, Math.PI * 0.1, Math.PI * 0.9); c.lineWidth = 0.005; c.stroke();
    });
  }
  ring(2.09, 4); ring(2.11, 2);

  // ---- lip: double line and fret ----
  ring(2.20, 2);
  band(2.235, 0.05, c => {
    c.beginPath(); c.moveTo(-0.02, -0.012); c.lineTo(-0.02, 0.012); c.lineTo(0.02, 0.012); c.lineTo(0.02, -0.004); c.lineTo(0, -0.004);
    c.lineWidth = 0.006; c.strokeStyle = INK; c.stroke();
  });
  ring(2.27, 5, INK_DEEP);

  // ---- belly: clouds, with swallows over them ----
  const fieldLo = 0.36, fieldHi = 1.40;
  for (let i = 0; i < 10; i++) {
    const y = fieldLo + 0.05 + rnd() * (fieldHi - fieldLo - 0.1);
    at(rnd(), profile.vAtY(y), c => { c.scale(0.9 + rnd() * 0.6, 0.9 + rnd() * 0.5); drawCloud(c, rnd); });
  }

  // a loose flock of swallows wheeling around the belly
  const birds = [];
  const flock = [
    [0.02, 1.10, 0.30, 0.35], [0.09, 0.92, 0.22, 0.15], [0.15, 1.20, 0.18, 0.5],
    [0.27, 0.66, 0.30, -0.2], [0.34, 0.80, 0.20, 0.1], [0.40, 0.55, 0.16, -0.35],
    [0.50, 1.08, 0.32, 0.3], [0.57, 1.24, 0.19, 0.55], [0.62, 0.95, 0.15, 0.2],
    [0.72, 0.62, 0.28, -0.1], [0.80, 0.78, 0.18, 0.25], [0.88, 1.16, 0.24, 0.4], [0.93, 0.50, 0.15, -0.3]
  ];
  for (const [u, y, size, tilt] of flock) birds.push({ u, v: profile.vAtY(y), y, size: size * 1.45, tilt });

  // the birds are drawn separately, so each can leave the glaze when it flies;
  // a bird that has gone leaves a faint ghost of itself behind
  function drawBird(ctx, i, alpha = 1) {
    const b = birds[i];
    ctx.save(); ctx.globalAlpha = alpha;
    at(b.u, b.v, c => { c.rotate(b.tilt); c.scale(b.size, b.size); drawSwallow(c); }, ctx);
    ctx.restore();
  }

  return { canvas: cv, birds, drawBird };
}

function drawCloud(c, rnd) {
  // a ruyi cloud: three curled heads and a trailing tail
  c.lineWidth = 0.008; c.strokeStyle = INK; c.fillStyle = WASH_LIGHT;
  const heads = [[-0.05, 0.0, 0.035], [0.0, 0.025, 0.045], [0.055, 0.0, 0.032]];
  c.beginPath();
  for (const [x, y, r] of heads) { c.moveTo(x + r, y); c.arc(x, y, r, 0, Math.PI * 2); }
  c.fill();
  for (const [x, y, r] of heads) {
    c.beginPath();
    for (let a = 0; a < Math.PI * 3.2; a += 0.12) {
      const rr = r * (1 - a / (Math.PI * 3.6));
      const px = x + Math.cos(a + 1.5) * rr, py = y + Math.sin(a + 1.5) * rr;
      a === 0 ? c.moveTo(px, py) : c.lineTo(px, py);
    }
    c.stroke();
  }
  c.beginPath(); c.moveTo(0.08, -0.02);
  c.bezierCurveTo(0.14, -0.05, 0.2, -0.01, 0.26 + rnd() * 0.06, -0.04);
  c.lineWidth = 0.006; c.stroke();
}

// a barn swallow in flight, facing left, about one unit from beak to tail tip:
// a solid cobalt silhouette with long swept wings and a deep forked tail,
// a pale throat and belly left as porcelain, the way the old painters did it
function drawSwallow(c) {
  c.lineJoin = 'round'; c.lineCap = 'round';
  // far wing, swept down and back, a shade lighter so the body reads in front of it
  c.beginPath();
  c.moveTo(-0.16, -0.02);
  c.bezierCurveTo(-0.06, -0.14, 0.12, -0.34, 0.38, -0.52);
  c.bezierCurveTo(0.22, -0.30, 0.10, -0.14, 0.04, -0.03);
  c.closePath();
  c.fillStyle = '#3b5fb4'; c.fill();

  // body, head and tail streamers in one stroke of the brush
  c.beginPath();
  c.moveTo(-0.50, 0.015);                                  // beak
  c.quadraticCurveTo(-0.45, 0.07, -0.37, 0.075);           // crown
  c.bezierCurveTo(-0.22, 0.08, -0.02, 0.06, 0.18, 0.03);   // back
  c.lineTo(0.62, 0.13);                                    // upper streamer
  c.lineTo(0.28, 0.0);
  c.lineTo(0.58, -0.07);                                   // lower streamer
  c.lineTo(0.16, -0.035);
  c.bezierCurveTo(-0.04, -0.06, -0.24, -0.06, -0.38, -0.03); // belly
  c.quadraticCurveTo(-0.46, -0.02, -0.50, 0.015);
  c.closePath();
  c.fillStyle = INK_DEEP; c.fill();

  // near wing, raised: a long blade that sweeps up and back to a fine point
  c.beginPath();
  c.moveTo(-0.20, 0.06);
  c.bezierCurveTo(-0.14, 0.24, 0.02, 0.48, 0.30, 0.66);
  c.bezierCurveTo(0.16, 0.44, 0.10, 0.24, 0.08, 0.05);
  c.closePath();
  c.fillStyle = INK; c.fill();
  // a few feather lines, left as porcelain
  c.strokeStyle = 'rgba(246, 248, 251, .55)'; c.lineWidth = 0.008;
  for (let i = 0; i < 3; i++) {
    c.beginPath(); c.moveTo(-0.08 + i * 0.05, 0.1); c.quadraticCurveTo(0.0 + i * 0.04, 0.32, 0.16 + i * 0.03, 0.5 - i * 0.06); c.stroke();
  }

  // pale throat and belly, and the eye
  c.beginPath();
  c.moveTo(-0.44, -0.005);
  c.quadraticCurveTo(-0.30, -0.04, -0.06, -0.035);
  c.quadraticCurveTo(-0.28, -0.005, -0.44, -0.005);
  c.fillStyle = '#f6f8fb'; c.fill();
  c.beginPath(); c.arc(-0.41, 0.04, 0.012, 0, 7); c.fillStyle = '#f6f8fb'; c.fill();
}
