'use strict';
// Metres, seconds, and 600 virtual units per window height. Z is distance
// out the passenger window, X follows the road. Projected X = f*(X-carX)/Z.
const routes = {
  street: [4.2, 14, 0.72, '#22242a', 1.27],
  field: [9, 460, 0.2, '#2a3033', 1.11],
  sea: [13, 700, 0.26, '#242d36', 1.14],
  viaduct: [18, 580, 0.96, '#181f29', 1.19],
  highway: [22, 320, 0.61, '#2b2529', 1.12],
  hill: [8.5, 370, 0.34, '#202b2e', 1.13],
  harbor: [8, 245, 0.91, '#1f242b', 1.13],
};
const images = {},
  pending = {};
const mod = (a, n) => ((a % n) + n) % n;
const focal = 663;
function loadAsset(id) {
  if (!pending[id])
    pending[id] = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        images[id] = img;
        resolve(img);
      };
      img.onerror = () => {
        delete pending[id];
        reject(new Error('素材未載入：' + id));
      };
      img.src = 'assets/' + id + '.webp';
    });
  return pending[id];
}
function newTrip(same = false, preview = false) {
  const available = Object.keys(PLACES).filter((p) => openRoute(p) && p !== scene?.place);
  const place =
    same && scene
      ? scene.place
      : save.route !== 'any' && PLACES[save.route] && openRoute(save.route)
        ? save.route
        : !scene
          ? 'street'
          : available[Math.floor(Math.random() * available.length)] || 'street';
  if (scene && scene.place !== place && sceneC.width) {
    oldC.width = sceneC.width;
    oldC.height = sceneC.height;
    og.drawImage(sceneC, 0, 0);
    S.fade = 1;
  }
  const [velocity, depth, dark, room, zoom] = routes[place];
  S.ev = null;
  const initial = !scene;
  if (scene?.place !== place) S.dist = initial ? 0 : rnd(0, 45);
  scene = {
    place,
    velocity,
    depth,
    tm: { dark, room },
    zoom,
    title: PLACES[place].road + ' · ' + PLACES[place].name,
    seed: initial ? 372 : Math.floor(Math.random() * 65535),
  };
  $('routeName').textContent = PLACES[place].road;
  if (!images[place]) loadAsset(place).catch(showError);
  if (!initial) drawFrame();
  if (preview && S.mode === 'home') homeMessage();
}
function tunnelAmount(e) {
  return e?.type === 'tunnel' ? smooth(0.005, 0.085, e.k) * (1 - smooth(0.9, 0.982, e.k)) : 0;
}
const spriteCache = new Map();
function sprite(id, x, y, w, h, tint = 0, clip = null) {
  if (!images[id]) return;
  const key = [id, x, y, w, h, tint].join('/');
  if (spriteCache.has(key)) return spriteCache.get(key);
  const c = mk();
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (clip) {
    g.beginPath();
    for (const p of clip) g.lineTo(...p);
    g.closePath();
    g.clip();
  }
  g.drawImage(images[id], x, y, w, h, 0, 0, w, h);
  if (tint) {
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = 'rgba(6,14,23,' + tint + ')';
    g.fillRect(0, 0, w, h);
  }
  spriteCache.set(key, c);
  return c;
}
function gleam(g, x, y, rx, ry, color, intensity = 1) {
  if (rx <= 0 || ry <= 0) return;
  g.save();
  g.translate(x, y);
  g.scale(rx, ry);
  g.globalCompositeOperation = 'screen';
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [t, a] of [
    [0, 1],
    [0.06, 0.8],
    [0.2, 0.38],
    [0.46, 0.13],
    [1, 0],
  ])
    grad.addColorStop(t, 'rgba(' + color + ',' + Math.min(1, a * intensity) + ')');
  g.fillStyle = grad;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}
function linear(g, x, y, u, v, stops) {
  const grad = g.createLinearGradient(x, y, u, v);
  stops.forEach(([p, c]) => grad.addColorStop(p, c));
  g.fillStyle = grad;
}
function streak(g, x0, y0, x1, y1, w, color) {
  g.strokeStyle = color;
  g.lineWidth = w;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
}
function horizon(g, w, dist, t, s, tunnel = false) {
  const p = s.place,
    street = p === 'street' && !tunnel;
  const img = tunnel ? images.tunnel : images[p];
  if (!img) {
    g.fillStyle = '#1b2a37';
    g.fillRect(-20, -20, w + 40, 640);
    return;
  }
  const depth = tunnel ? 7.5 : s.depth;
  const h = H * (tunnel ? 1.13 : s.zoom) * Math.max(1, w / 2270);
  const tile = (h * img.width) / img.height;
  const y = street || tunnel ? H * 0.816 - h * 0.798 : H * 0.52 - h * 0.51;
  const shift = (dist * focal) / depth + tile * (street ? 0.4 : 0.5);
  const left = w * 0.5 - shift;
  const start = Math.floor((-left - 16) / tile);
  // Adjacent façades meet behind service pipes. Distant terrain alternates
  // direction at tile edges, keeping every skyline continuous.
  for (let j = start; j * tile + left < w + 16; j++) {
    const x = left + j * tile,
      odd = mod(j, 2);
    const tex = street ? images[['street', 'market', 'temple'][mod(j, 3)]] || img : img;
    g.save();
    g.translate(x, y);
    if (!street && odd) {
      g.translate(tile, 0);
      g.scale(-1, 1);
    }
    g.drawImage(tex, 0, 0, tile + 0.85, h + 0.5);
    g.restore();
    if (street) {
      linear(g, x - 10, 0, x + 11, 0, [
        [0, '#10151c00'],
        [0.3, '#161920'],
        [0.5, '#363b40'],
        [0.62, '#10151c'],
        [1, '#13192200'],
      ]);
      g.fillRect(x - 10, -8, 21, H * 0.83);
    }
  }
}
function repeatWorld(w, dist, z, spacing, offset, fn, margin = 5) {
  const k = focal / z,
    left = dist - (w * 0.5) / k,
    right = dist + (w * 0.5) / k;
  for (let i = Math.floor((left - margin - offset) / spacing); i * spacing + offset < right + margin; i++)
    fn(w * 0.5 + (i * spacing + offset - dist) * k, k, i);
}
function treeLayer(g, w, dist, s, z, spacing, base, type, jitter) {
  if (!images.trees) return;
  const cuts = [
    [
      0,
      0,
      390,
      1024,
      [
        [0, 0],
        [390, 0],
        [390, 185],
        [333, 237],
        [314, 384],
        [226, 456],
        [226, 1024],
        [0, 1024],
      ],
    ],
    [
      235,
      0,
      851,
      1024,
      [
        [154, 0],
        [851, 0],
        [851, 1024],
        [0, 1024],
        [0, 416],
        [99, 355],
        [112, 247],
        [155, 177],
      ],
    ],
    [1083, 0, 453, 1024, null],
  ];
  const [x, y, a, b, clip] = cuts[type];
  const tex = sprite('trees', x, y, a, b, Math.round(s.tm.dark * 4) * 0.15, clip);
  repeatWorld(
    w,
    dist,
    z,
    spacing,
    spacing * 0.3,
    (u, k, i) => {
      const r = rngFrom(1245 * i + s.seed);
      const h = k * (type === 0 ? 9 : type === 2 ? 11 : 6.3) * (0.68 + r() * 0.67);
      const width = ((h * a) / b) * (0.84 + r() * 0.26);
      u += (r() - 0.5) * jitter * k;
      if (u < -width || u > w + width) return;
      g.save();
      g.translate(u, base + r() * k * 0.55);
      if (r() > 0.5) g.scale(-1, 1);
      g.drawImage(tex, -width * 0.5, -h, width, h);
      g.restore();
    },
    13,
  );
}
function nature(g, w, d, s) {
  switch (s.place) {
    case 'field':
      treeLayer(g, w, d, s, 52, 23, 400, 0, 11);
      treeLayer(g, w, d, s, 29, 36, 445, 0, 14);
      break;
    case 'hill':
      treeLayer(g, w, d, s, 28, 6.5, 503, 2, 4);
      treeLayer(g, w, d, s, 15, 15, 564, 1, 8);
      treeLayer(g, w, d, s, 9.5, 22, 676, 2, 11);
      break;
    case 'sea':
      treeLayer(g, w, d, s, 12, 79, 615, 0, 12);
      break;
    case 'highway':
      treeLayer(g, w, d, s, 39, 33, 375, 1, 11);
      break;
    case 'street':
      treeLayer(g, w, d + 1.5, s, 12.3, 37, 479, 1, 6);
      break;
    case 'harbor':
      treeLayer(g, w, d, s, 18, 40, 452, 0, 16);
      break;
  }
}
// Profile of folded steel, drainage seam, bolt heads and retroreflectors.
function rail(g, w, d, s) {
  const night = s.tm.dark > 0.5,
    y = s.place === 'viaduct' ? 456 : s.place === 'hill' ? 488 : 510;
  const color = night
    ? ['#81828a', '#22272e', '#0d1219', '#434450']
    : ['#cad0cc', '#53616a', '#202a31', '#829099'];
  repeatWorld(w, d, 5, 3.8, 0.4, (x, k) => {
    linear(g, x - 10, 0, x + 11, 0, [
      [0, color[2]],
      [0.32, color[1]],
      [0.38, color[0]],
      [0.42, color[3]],
      [1, color[2]],
    ]);
    g.fillRect(x - 10, y - 4, 21, 155);
    g.fillStyle = color[2];
    g.fillRect(x - 12, y - 6, 25, 6);
  });
  linear(g, 0, y, 0, y + 47, [
    [0, color[0]],
    [0.06, color[3]],
    [0.3, color[1]],
    [0.44, color[2]],
    [0.55, color[3]],
    [0.6, color[0]],
    [0.76, color[1]],
    [0.96, color[2]],
    [1, '#0e151b'],
  ]);
  g.fillRect(-20, y, w + 40, 47);
  repeatWorld(w, d, 5, 3.8, 0.4, (x, k, i) => {
    g.fillStyle = '#14171ec0';
    g.fillRect(x + 28, y, 2, 47);
    for (const dy of [10, 34]) {
      g.fillStyle = color[2];
      g.beginPath();
      g.arc(x, y + dy, 3.7, 0, 7);
      g.fill();
      g.fillStyle = color[0];
      g.fillRect(x - 2, y + dy - 2, 4, 2);
    }
    if (i % 2 === 0) {
      g.fillStyle = '#30271d';
      g.fillRect(x - 14, y - 12, 28, 14);
      g.fillStyle = '#f8bc6a';
      g.fillRect(x - 11, y - 10, 22, 8);
      gleam(g, x, y - 6, 50, 17, '255,134,30', 0.65);
    }
  });
}
function utility(g, w, d, s) {
  const street = s.place === 'street',
    field = s.place === 'field',
    dark = s.tm.dark;
  const z = street ? 10.4 : field ? 14 : 17,
    span = street ? 24 : field ? 41 : 52;
  repeatWorld(
    w,
    d,
    z,
    span,
    street ? 10 : 13,
    (x, k, i) => {
      const y = street ? 500 : field ? 470 : 440,
        top = y - (street ? 6.35 : 8.9) * k;
      const width = k * 0.21;
      if (street || field) {
        for (let j = 0; j < 4; j++) {
          const yy = top + 14 + j * 7;
          g.strokeStyle = 'rgba(14,20,26,.78)';
          g.lineWidth = j === 0 ? 2.4 : 1;
          g.beginPath();
          g.moveTo(x, yy);
          g.quadraticCurveTo(x + span * k * 0.49, yy + (38 + j * 7), x + span * k, yy);
          g.stroke();
        }
      }
      if (x < -100 || x > w + 100) return;
      linear(g, x - width / 2, 0, x + width / 2, 0, [
        [0, '#15191c'],
        [0.22, '#2c3033'],
        [0.72, dark > 0.6 ? '#54555a' : '#82878b'],
        [1, '#151d24'],
      ]);
      g.fillRect(x - width * 0.5, top, width, y - top);
      for (let j = 0; j < 3; j++) {
        g.fillStyle = '#1b2023';
        g.fillRect(x - width * 0.68, top + 15 + j * 8, width * 1.36, 3);
      }
      if (field) return;
      const lx = x + k * 1.18,
        ly = top - 1;
      streak(g, x, top + 26, lx - 13, ly, 4, '#161d25');
      g.fillStyle = '#20242a';
      g.fillRect(lx - 18, ly - 4, 37, 7);
      const warm = i % 3 !== 0,
        light = warm ? '255,163,67' : '165,217,255';
      g.fillStyle = warm ? '#ffe7b6' : '#e3faff';
      g.fillRect(lx - 14, ly + 2, 28, 4);
      gleam(g, lx, ly + 4, 89, 76, light, 1);
      gleam(g, lx, ly + 4, 128, 4, light, 0.46);
      gleam(g, lx, y + 13, 99, 20, light, 0.48);
    },
    span + 2,
  );
}
function asphalt(g, w, d, s) {
  const y = s.place === 'street' ? 502 : s.place === 'highway' ? 398 : 535;
  if (!['street', 'highway'].includes(s.place)) {
    linear(g, 0, y, 0, 620, [
      [0, '#2a353e'],
      [0.08, '#111b22'],
      [0.13, '#44505b'],
      [1, '#121a23'],
    ]);
    g.fillRect(-20, y, w + 40, 620 - y);
  }
  const stripe = s.place === 'highway' ? 510 : 578;
  repeatWorld(
    w,
    d,
    3.2,
    8,
    0,
    (x, k) => {
      g.fillStyle = 'rgba(232,225,203,.38)';
      g.beginPath();
      g.moveTo(x, stripe);
      g.lineTo(x + k * 3, stripe);
      g.lineTo(x + k * 3 + (x + k * 3 - w / 2) * 0.035, stripe + 8);
      g.lineTo(x + (x - w / 2) * 0.035, stripe + 8);
      g.closePath();
      g.fill();
    },
    5,
  );
}
// A world-space mist plume behind each wet tire. Each sample follows
// a short ballistic arc and fades as it separates from the spray.
const plumes = new Map();
function spray(g, cx, cy, r, travel, dark) {
  if (S.rain < 0.09 || travel <= 0) return;
  const amount = Math.min(1.5, S.rain),
    shade = dark > 0.55 ? '200,214,224' : '225,238,242';
  const key = r + '/' + shade;
  if (!plumes.has(key)) {
    const mist = mk();
    mist.width = 420;
    mist.height = 120;
    const b = mist.getContext('2d'),
      random = rngFrom(47 + r);
    for (let i = 0; i < 420; i++) {
      const a = random(),
        dx = 390 * a,
        dy = (4 + random() * 86) * Math.sin(a * 2.45) ** 0.76;
      b.fillStyle = 'rgba(' + shade + ',' + (1 - a) * (0.04 + random() * 0.17) + ')';
      b.beginPath();
      b.ellipse(405 - dx, 111 - dy, 1 + random() * 6, 1 + random() * 2.3, -0.23, 0, 7);
      b.fill();
    }
    plumes.set(key, mist);
  }
  g.save();
  g.globalCompositeOperation = 'screen';
  g.globalAlpha = 0.44 * amount;
  g.drawImage(plumes.get(key), cx - 5.22 * r, cy - 0.54 * r, 5.2 * r, 1.55 * r);
  const random = rngFrom(992 + r);
  for (let i = 0; i < 25; i++) {
    const t = mod(travel * (0.8 + 0.4 * random()) + random(), 1);
    const vx = 1.9 + random() * 3,
      vy = 0.45 + random() * 1.45;
    const x = cx - r * (0.49 + vx * t),
      y = cy + r * (0.91 - vy * t + 1.57 * t * t);
    if (y > cy + r) continue;
    g.globalAlpha = 0.32 * amount * (1 - t);
    streak(g, x, y, x - r * 0.094, y + r * (3.14 * t - vy) * 0.027, 1.7, 'rgb(' + shade + ')');
  }
  g.restore();
}
function vehicle(g, x, baseline, k, kind, dark, direction, wheelTravel, braking = false) {
  const [left, top, sw, sh, L, wheels] = [
    [
      36,
      0,
      1190,
      400,
      4.65,
      [
        [275, 311, 77],
        [982, 311, 77],
      ],
    ],
    [
      55,
      401,
      1160,
      471,
      4.86,
      [
        [268, 369, 82],
        [948, 369, 82],
      ],
    ],
    [
      52,
      873,
      1178,
      381,
      8.25,
      [
        [291, 335, 50],
        [982, 334, 50],
      ],
    ],
  ][kind];
  const body = sprite('vehicles', left, top, sw, sh, Math.round(dark * 4) * 0.14);
  if (!body) return;
  const q = (L * k) / sw;
  g.save();
  g.translate(x, baseline);
  g.scale(direction * q, q);
  g.translate(-sw / 2, -sh);
  g.save();
  g.translate(sw / 2, sh - 4);
  g.scale(1, 0.069);
  const grad = g.createRadialGradient(0, 0, 5, 0, 0, sw * 0.54);
  grad.addColorStop(0, '#03070bee');
  grad.addColorStop(1, '#060a1000');
  g.fillStyle = grad;
  g.fillRect(-sw * 0.55, -sw * 0.55, sw * 1.1, sw * 1.1);
  g.restore();
  g.save();
  g.translate(0, sh * 2);
  g.scale(1, -1);
  g.globalAlpha = 0.24;
  g.drawImage(body, 0, 0);
  g.restore();
  g.drawImage(body, 0, 0);
  for (const [cx, cy, r] of wheels) {
    g.save();
    g.translate(cx, cy);
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.clip();
    g.rotate((wheelTravel * sw) / (L * r));
    g.drawImage(body, -cx, -cy);
    g.restore();
    if (!braking && save.quality !== 'eco') spray(g, cx, cy, r, wheelTravel, dark);
  }
  const hy = sh * (kind === 2 ? 0.73 : 0.52),
    ty = sh * (kind === 2 ? 0.74 : 0.4);
  const hx = sw * (kind === 2 ? 0.976 : 0.943),
    tx = sw * 0.055;
  gleam(g, hx + 145, hy + 28, 367, 83, '255,230,198', 0.19 * S.rain);
  gleam(g, hx, hy, 210, 100, '255,229,177', 0.86);
  gleam(g, hx, hy, 73, 22, '255,252,222', 1.6);
  gleam(g, hx + 34, sh + 25, 394, 66, '255,216,163', 0.55);
  gleam(g, tx, ty, braking ? 225 : 142, 98, '255,33,5', 0.97);
  gleam(g, tx, ty, 70, 23, '255,57,19', 1.45);
  gleam(g, tx - 14, sh + 44, 133, 179, '255,40,10', braking ? 0.82 : 0.49);
  g.restore();
}
function traffic(g, w, d, t, s, e) {
  if (e?.type === 'truck') {
    const k = focal / 5.6,
      span = w + 9 * k;
    vehicle(g, w + 4.5 * k - e.k * span, 553, k, 2, s.tm.dark, -1, t * 8);
    return;
  }
  const speed = s.velocity * 0.72 + 2.8,
    jam = e?.type === 'jam';
  const z = s.place === 'street' ? 8.2 : 7.3;
  const gap = jam ? 8 : 28 / PLACES[s.place].traffic;
  repeatWorld(
    w,
    d + (jam ? 0 : t * speed),
    z,
    gap,
    19,
    (x, k, i) => {
      const kind = mod(i, 7) === 5 ? 2 : mod(i, 2);
      vehicle(g, x, s.place === 'street' ? 527 : 553, k, kind, s.tm.dark, -1, jam ? 0 : t * speed, jam);
    },
    6,
  );
}
function crossing(g, w, t, e) {
  const isTrain = e.type === 'train',
    red = e.k < 0.83;
  if (isTrain && images.train) {
    const width = 920,
      count = 6;
    const lead = w + 80 - (w + 160 + count * width) * clamp((e.k - 0.12) / 0.64, 0, 1);
    for (let i = 0; i < count; i++) {
      const x = lead + i * width;
      if (x > w + 10 || x < -width - 10) continue;
      g.drawImage(images.train, x, 216, width + 6, (width + 6) / 3);
    }
  }
  const x = w * 0.76 + Math.exp(-e.k * 19) * w * 0.4 - Math.max(0, e.k - 0.84) ** 2 * w * 19;
  const y = 153,
    count = isTrain ? 2 : 3;
  g.save();
  g.translate(x, y);
  linear(g, -7, 0, 7, 0, [
    [0, '#171d23'],
    [0.6, '#595d5f'],
    [1, '#1d2226'],
  ]);
  g.fillRect(-7, 0, 14, 365);
  g.fillStyle = '#12171b';
  g.beginPath();
  g.roundRect(-24, -20, 48, count * 38 + 6, 8);
  g.fill();
  for (let j = 0; j < count; j++) {
    const active = isTrain ? Math.floor(t * 2.2) % 2 === j && red : j === (red ? 0 : 2);
    const color = j === 2 ? '29,255,160' : '255,44,12';
    g.fillStyle = active ? 'rgb(' + color + ')' : '#202529';
    g.beginPath();
    g.arc(0, j * 38 + 2, 14, 0, 7);
    g.fill();
    if (active) {
      gleam(g, 0, j * 38 + 2, 94, 94, color, 1.2);
      gleam(g, 0, 397, 65, 90, color, 0.69);
    }
  }
  g.restore();
}
function drawWorld() {
  const g = sg,
    s = scene,
    t = S.clock,
    d = S.dist,
    e = S.ev,
    w = S.W,
    tun = tunnelAmount(e);
  const vibration = S.speed * (0.65 * Math.sin(d * 1.19) + 0.34 * Math.sin(d * 4.5));
  g.setTransform(sceneC.width / w, 0, 0, sceneC.height / H, 0, 0);
  g.save();
  g.translate(w / 2, 300 + vibration + 1.4 * Math.sin(t * 1.4));
  g.rotate(0.0018 * Math.sin(d * 0.44) + 0.002 * S.speed * Math.sin(t * 1.2) + 0.003 * (S.brake || 0));
  g.translate(-w / 2, -300);
  if (tun < 1 || !images.tunnel) {
    horizon(g, w, d, t, s);
    nature(g, w, d, s);
    if (!['sea', 'hill'].includes(s.place)) utility(g, w, d, s);
    asphalt(g, w, d, s);
    if (e?.type === 'train' || e?.type === 'light') crossing(g, w, t, e);
    traffic(g, w, d, t, s, e);
    if (!['street', 'field'].includes(s.place)) rail(g, w, d, s);
    if (e?.type === 'truck' && e.hit) {
      const a = smooth(0.3, 0.345, e.k) * (1 - smooth(0.345, 0.64, e.k));
      gleam(g, w * (1.48 - e.k * 1.85), H * 1.04, w * 0.97, 445, '202,224,243', 0.58 * a);
    }
  }
  if (tun > 0 && images.tunnel) {
    g.globalAlpha = tun;
    horizon(g, w, d, t, s, true);
    g.globalAlpha = 1;
  }
  g.restore();
  if (S.fade > 0 && oldC.width) {
    g.globalAlpha = smooth(0.22, 1, S.fade);
    g.drawImage(oldC, 0, 0, w, H);
    g.globalAlpha = 1;
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
}
