'use strict';
// Canvas fallback for devices which decline a WebGL 2 context. Water and
// route simulation are shared. Cache only optical highlights here.
const compat = gl ? null : glc.getContext('2d', { alpha: false });
const sheen = mk(),
  clearLayer = mk(),
  cg = clearLayer.getContext('2d');
function makeSheen() {
  sheen.width = sheen.height = 96;
  const g = sheen.getContext('2d');
  g.translate(48, 48);
  g.beginPath();
  g.arc(0, 0, 44, 0, Math.PI * 2);
  const rim = g.createRadialGradient(0, 0, 22, 0, 0, 44);
  rim.addColorStop(0, '#0d151700');
  rim.addColorStop(0.8, '#02071455');
  rim.addColorStop(0.97, '#0b0f19ad');
  rim.addColorStop(1, '#17212e26');
  g.fillStyle = rim;
  g.fill();
  const glint = (x, y, s, h, a) => {
    g.save();
    g.translate(x, y);
    g.scale(s, h);
    const v = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    v.addColorStop(0, 'rgba(252,254,255,' + a + ')');
    v.addColorStop(1, 'rgba(205,236,255,0)');
    g.fillStyle = v;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  };
  glint(-14, -24, 13, 9, 0.94);
  glint(3, 30, 29, 10, 0.82);
  glint(-22, -18, 5, 4, 0.78);
}
function renderCompat(dt) {
  drawWorld();
  drawSpill();
  fogWork(dt);
  const g = compat,
    w = glc.width,
    h = glc.height,
    k = w / S.W;
  if (clearLayer.width !== w || clearLayer.height !== h) {
    clearLayer.width = w;
    clearLayer.height = h;
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const blur = (save.focusPlane === 'world' ? 0 : save.focusPlane === 'balanced' ? 0.0019 : 0.0049) * h;
  g.filter = blur ? 'blur(' + blur + 'px)' : 'none';
  g.drawImage(sceneC, -4, -4, w + 8, h + 8);
  g.filter = 'none';
  g.fillStyle = 'rgba(171,190,201,' + S.fog * 0.23 + ')';
  g.fillRect(0, 0, w, h);
  cg.globalCompositeOperation = 'copy';
  cg.drawImage(fogC, 0, 0, w, h);
  cg.globalCompositeOperation = 'source-in';
  cg.drawImage(sceneC, 0, 0, w, h);
  g.drawImage(clearLayer, 0, 0);
  g.globalCompositeOperation = 'screen';
  g.globalAlpha = 0.19;
  g.drawImage(images.cabin, 0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  g.setTransform(k, 0, 0, h / H, 0, 0);
  function lens(d, rx, ry, angle) {
    const x = d.x,
      y = d.y;
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.scale(rx, ry);
    if (rx > 4) {
      g.save();
      g.beginPath();
      g.arc(0, 0, 0.9, 0, Math.PI * 2);
      g.clip();
      g.scale(-1, -1);
      g.globalAlpha = 0.72;
      g.drawImage(sceneC, -1.6 - (x / S.W) * 3, -1.3 - (y / H) * 3, 6, 5.5);
      g.restore();
    }
    g.drawImage(sheen, -1, -1, 2, 2);
    g.restore();
  }
  for (const b of S.beads) if (b.g > 0) lens(b, b.r * b.g * b.sq, b.r * b.g * 1.07, 0);
  for (const d of [...S.runs, ...S.racers]) {
    if (d.done || d.gone) continue;
    const r = radius(d),
      tilt = Math.atan2(d.x - d.tx, d.y - d.ty);
    streak(g, d.x, d.y, d.tx, d.ty, r * 0.58, '#cee4ff45');
    lens(d, r, r + d.L * 0.4, -tilt);
    if (d === S.mine) {
      g.beginPath();
      g.arc(d.x, d.y, 1.83 * r, 0, 7);
      g.strokeStyle = '#ffda99dd';
      g.lineWidth = 1.5 / k;
      g.stroke();
    }
  }
  if (breath.active) {
    cg.globalCompositeOperation = 'copy';
    cg.drawImage(breath.mask, 0, 0, w, h);
    cg.globalCompositeOperation = 'source-in';
    cg.fillStyle = 'rgba(204,220,227,.77)';
    cg.fillRect(0, 0, w, h);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(clearLayer, 0, 0);
  }
  layoutTags();
}
