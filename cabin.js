'use strict';
/* ========== 車門內側:窗框、膠條、皮面、門鎖、搖窗把手 ==========
   只在大小或時段改變時重畫一次；窗外的光照進來的部分由 spill 每一格更新 */
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const shade = (c, k, a = 1) => {
  const t = k < 0 ? 0 : 255,
    q = Math.abs(k);
  return `rgba(${c.map((v) => Math.round(v + (t - v) * q)).join(',')},${a})`;
};

/* 皮革紋:一格一格不規則的小突起，邊緣暗、中間亮，可以無縫接起來 */
let hide = null,
  cloth = null;
function textures() {
  if (hide) return;
  const n = 256,
    cell = 8,
    m = n / cell,
    R = rngFrom(12),
    px = [],
    py = [],
    lift = [];
  for (let i = 0; i < m * m; i++) {
    px.push(R());
    py.push(R());
    lift.push(R());
  }
  const make = (fn) => {
    const c = mk();
    c.width = c.height = n;
    const g = c.getContext('2d'),
      im = g.createImageData(n, n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const v = fn(x, y),
          k = (y * n + x) * 4;
        im.data[k] = im.data[k + 1] = im.data[k + 2] = v > 0 ? 255 : 0;
        im.data[k + 3] = Math.min(255, Math.abs(v) * 255);
      }
    g.putImageData(im, 0, 0);
    return c;
  };
  hide = make((x, y) => {
    const cx = Math.floor(x / cell),
      cy = Math.floor(y / cell);
    let a = 9,
      b = 9,
      dx = 0,
      dy = 0,
      id = 0;
    for (let j = -1; j < 2; j++)
      for (let i = -1; i < 2; i++) {
        const k = ((cy + j + m) % m) * m + ((cx + i + m) % m),
          ux = cx + i + px[k] - x / cell,
          uy = cy + j + py[k] - y / cell,
          d = Math.hypot(ux, uy);
        if (d < a) {
          b = a;
          a = d;
          dx = ux;
          dy = uy;
          id = k;
        } else if (d < b) b = d;
      }
    const crease = clamp(1 - (b - a) * 4.5, 0, 1);
    return (dx * 0.5 + dy * 0.9) * 0.13 - crease * 0.17 + (lift[id] - 0.5) * 0.04;
  });
  cloth = make((x, y) => ((x + y * 2) % 6 < 2 ? 0.05 : -0.03) + (R() - 0.5) * 0.09);
}

function drawFrame() {
  if (!scene) return;
  textures();
  const vw = view.innerWidth,
    vh = view.innerHeight,
    d = Math.min(view.devicePixelRatio || 1, 2),
    g = frame.getContext('2d');
  frame.width = vw * d;
  frame.height = vh * d;
  g.scale(d, d);
  const c = rgb(scene.tm.room),
    { x, y, w, h, r } = glass,
    by = y + h,
    s = clamp(x / 40, 0.34, 1),
    rim = 27 * s,
    sill = by + rim;
  const cut = Math.min(w * 0.058, 78);
  const hole = (o) => {
    const x0 = x - o,
      x1 = x + w + o,
      y0 = y - o,
      y1 = by + o,
      q = r + o * 0.7;
    g.beginPath();
    g.moveTo(x0 + q, y0);
    g.arcTo(x1 - cut, y0, x1 - cut * 0.4, y0 + h * 0.4, q);
    g.arcTo(x1, y1 - h * 0.2, x1, y1, q * 2);
    g.arcTo(x1, y1, x1 - q, y1, 24 + o * 0.6);
    g.arcTo(x0, y1, x0, y1 - q, 24 + o * 0.6);
    g.arcTo(x0, y0, x0 + q, y0, q);
    g.closePath();
  };
  const grain = (tile, a, scale) => {
    g.globalAlpha = a;
    const p = g.createPattern(tile, 'repeat');
    p.setTransform(new DOMMatrix([scale, 0, 0, scale, 0, 0]));
    g.fillStyle = p;
    g.fillRect(0, 0, vw, vh);
    g.globalAlpha = 1;
  };
  const lin = (x0, y0, x1, y1, ...st) => {
    const q = g.createLinearGradient(x0, y0, x1, y1);
    st.forEach(([o, col]) => q.addColorStop(o, col));
    return q;
  };

  // 車頂內襯和窗柱:布面
  g.fillStyle = lin(0, 0, 0, vh, [0, shade(c, -0.38)], [0.5, shade(c, -0.16)], [1, shade(c, -0.3)]);
  g.fillRect(0, 0, vw, vh);
  grain(cloth, 0.44, 0.42);

  // 車門皮面:上緣是圓的，往下慢慢暗
  g.save();
  g.beginPath();
  g.rect(0, sill - 4 * s, vw, vh);
  g.clip();
  g.fillStyle = shade(c, -0.1);
  g.fillRect(0, 0, vw, vh);
  grain(hide, 0.64, 0.47);
  g.fillStyle = lin(
    0,
    sill - 4 * s,
    0,
    vh,
    [0, 'rgba(255,240,218,.20)'],
    [0.1, 'rgba(255,240,218,.10)'],
    [0.3, 'rgba(0,0,0,.03)'],
    [0.75, 'rgba(0,0,0,.30)'],
    [1, 'rgba(0,0,0,.5)'],
  );
  g.fillRect(0, sill - 4 * s, vw, vh);
  g.fillStyle = lin(
    0,
    0,
    vw,
    0,
    [0, 'rgba(0,0,0,.34)'],
    [0.14, 'rgba(0,0,0,0)'],
    [0.86, 'rgba(0,0,0,0)'],
    [1, 'rgba(0,0,0,.4)'],
  );
  g.fillRect(0, sill - 4 * s, vw, vh);
  g.restore();
  // 車縫線:一條凹溝，線一針一針壓在上面
  const sy = sill + (vh - sill) * 0.68;
  g.fillStyle = lin(
    0,
    sy - 5,
    0,
    sy + 6,
    [0, 'rgba(0,0,0,0)'],
    [0.45, 'rgba(0,0,0,.42)'],
    [0.6, 'rgba(0,0,0,.3)'],
    [1, 'rgba(255,240,215,.08)'],
  );
  g.fillRect(0, sy - 5, vw, 11);
  g.lineCap = 'round';
  for (let i = 4; i < vw; i += 10) {
    g.strokeStyle = 'rgba(0,0,0,.45)';
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(i, sy + 1.4);
    g.lineTo(i + 7, sy + 0.6);
    g.stroke();
    g.strokeStyle = shade(c, 0.33, 0.64);
    g.lineWidth = 1.7;
    g.beginPath();
    g.moveTo(i, sy + 0.2);
    g.lineTo(i + 7, sy - 0.6);
    g.stroke();
  }

  // 窗框落在車門上的影子
  g.save();
  g.shadowColor = 'rgba(0,0,0,.6)';
  g.shadowBlur = 20 * s * d;
  g.shadowOffsetY = 7 * s * d;
  hole(rim);
  g.fillStyle = shade(c, -0.4);
  g.fill();
  g.restore();
  // 一圈一圈疊出來的塑膠飾條:外緣圓、中間平、靠玻璃往內收
  const prof = [
    [1, -0.62],
    [0.94, -0.05],
    [0.88, 0.17],
    [0.78, 0.07],
    [0.62, -0.06],
    [0.46, -0.14],
    [0.38, -0.02],
    [0.345, 0.1],
    [0.31, -0.5],
    [0.29, -0.86],
  ];
  for (let o = rim; o > rim * 0.29; o -= 0.5) {
    const k = o / rim;
    let i = 1;
    while (i < prof.length - 1 && prof[i][0] > k) i++;
    const [a, va] = prof[i - 1],
      [b, vb] = prof[i];
    hole(o);
    g.fillStyle = shade(c, va + (vb - va) * clamp((a - k) / (a - b), 0, 1));
    g.fill();
  }
  g.save();
  hole(rim);
  g.clip();
  g.globalCompositeOperation = 'overlay';
  grain(cloth, 0.5, 0.5);
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = lin(
    0,
    y - rim,
    0,
    sill,
    [0, 'rgba(0,0,0,.36)'],
    [0.4, 'rgba(0,0,0,.06)'],
    [0.9, 'rgba(255,236,208,0)'],
    [1, 'rgba(255,236,208,.1)'],
  );
  g.fillRect(0, 0, vw, vh);
  g.restore();
  // 黑色膠條:外面一道溝，裡面一條圓圓的唇
  for (let o = rim * 0.29; o > 0; o -= 0.5) {
    const k = o / (rim * 0.29),
      v = k > 0.62 ? 0.02 : 0.05 + 0.15 * Math.pow(Math.max(0, Math.sin((k / 0.62) * Math.PI)), 2.2);
    hole(o);
    g.fillStyle = shade([13, 13, 15], v);
    g.fill();
  }
  hole(0);
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = '#000';
  g.fill();
  g.globalCompositeOperation = 'source-over';

  // 玻璃嵌在框裡:邊緣有膠條的影子，上面有遮陽的深色漸層
  g.save();
  hole(0);
  g.clip();
  g.shadowColor = 'rgba(3,5,9,.85)';
  g.strokeStyle = 'rgba(8,9,12,.9)';
  g.lineWidth = 5 * s;
  for (const [b, oy] of [
    [30, 9],
    [9, 2],
  ]) {
    g.shadowBlur = b * s * d;
    g.shadowOffsetY = oy * s * d;
    hole(2 * s);
    g.stroke();
  }
  g.shadowColor = 'transparent';
  g.fillStyle = lin(
    0,
    y,
    0,
    y + h * 0.24,
    [0, 'rgba(12,20,30,.42)'],
    [0.5, 'rgba(12,20,30,.13)'],
    [1, 'rgba(12,20,30,0)'],
  );
  g.fillRect(x, y, w, h * 0.24);
  // 車內很淡的倒影:斜斜兩道
  g.globalCompositeOperation = 'screen';
  g.translate(x + w * 0.62, y);
  g.transform(1, 0, -0.42, 1, 0, 0);
  for (const [a, b, v] of [
    [0, w * 0.15, 0.05],
    [w * 0.175, w * 0.035, 0.04],
  ]) {
    g.fillStyle = lin(
      a,
      0,
      a + b,
      0,
      [0, 'rgba(210,225,240,0)'],
      [0.12, `rgba(210,225,240,${v})`],
      [0.85, `rgba(210,225,240,${v * 0.45})`],
      [1, 'rgba(210,225,240,0)'],
    );
    g.fillRect(a, 0, b, h);
  }
  g.restore();
  // 膠條最裡面被窗外光照到的細邊
  hole(0.6);
  g.strokeStyle = lin(
    0,
    y,
    0,
    by,
    [0, 'rgba(255,255,255,.05)'],
    [0.7, 'rgba(255,255,255,.12)'],
    [1, 'rgba(255,255,255,.3)'],
  );
  g.lineWidth = 1;
  g.stroke();

  // 門鎖:從窗框下緣的小孔伸出來
  {
    const lx = x + w * 0.918,
      ly = by + rim * 0.62,
      t = s * 1.05;
    g.save();
    g.translate(lx, ly);
    g.scale(t, t);
    g.fillStyle = 'rgba(0,0,0,.6)';
    g.beginPath();
    g.ellipse(0, 1, 13, 5, 0, 0, 7);
    g.fill();
    g.strokeStyle = shade(c, 0.28, 0.5);
    g.lineWidth = 1.2;
    g.beginPath();
    g.ellipse(0, 1.6, 13, 5, 0, 0.2, 2.9);
    g.stroke();
    const metal = lin(
      -6,
      0,
      6,
      0,
      [0, '#1c1b1d'],
      [0.2, '#6f6b69'],
      [0.36, '#e9e4dc'],
      [0.5, '#98928c'],
      [0.78, '#3c393a'],
      [1, '#6a6562'],
    );
    g.shadowColor = 'rgba(0,0,0,.5)';
    g.shadowBlur = 8 * d;
    g.shadowOffsetX = 3 * d;
    g.fillStyle = metal;
    g.beginPath();
    g.roundRect(-4.5, -40, 9, 42, [2, 2, 4, 4]);
    g.fill();
    g.fillStyle = lin(
      -9,
      0,
      9,
      0,
      [0, '#0e0e10'],
      [0.25, '#4a4747'],
      [0.38, '#a49f9a'],
      [0.55, '#3b3839'],
      [1, '#121214'],
    );
    g.beginPath();
    g.roundRect(-8.5, -56, 17, 19, [8, 8, 4, 4]);
    g.fill();
    g.shadowColor = 'transparent';
    g.strokeStyle = 'rgba(0,0,0,.4)';
    g.lineWidth = 1;
    for (const k of [-45, -42]) {
      g.beginPath();
      g.moveTo(-8, k);
      g.lineTo(8, k);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,.5)';
    g.beginPath();
    g.ellipse(-2.5, -52, 3, 1.6, -0.2, 0, 7);
    g.fill();
    g.restore();
  }
}
/* 路燈和招牌的光照進車裡，掃過窗框和皮面 */
const spill = $('spill'),
  pg = spill.getContext('2d');
let spillN = 0;
function drawSpill() {
  if (spillN++ % 2) return;
  const vw = view.innerWidth,
    vh = view.innerHeight,
    W = 96,
    h = Math.round((W * vh) / vw),
    k = W / vw;
  if (spill.height !== h || spill.width !== W) {
    spill.width = W;
    spill.height = h;
  }
  pg.globalCompositeOperation = 'source-over';
  pg.clearRect(0, 0, W, h);
  const e = 34;
  pg.drawImage(sceneC, (glass.x - e) * k, (glass.y - e) * k, (glass.w + e * 2) * k, (glass.h + e * 3.4) * k);
  pg.globalCompositeOperation = 'destination-out';
  pg.fillRect((glass.x + 4) * k, (glass.y + 4) * k, (glass.w - 8) * k, (glass.h - 6) * k);
}
