'use strict';
/* ========== 水滴的形狀:紅綠存彎曲方向，透明度存厚度，靠近的水滴會黏在一起 ========== */
function dropSprite(seed) {
  const n = 144,
    c = mk();
  c.width = c.height = n;
  const g = c.getContext('2d'),
    im = g.createImageData(n, n),
    R = rngFrom(seed);
  const p = [R() * 6, R() * 6],
    a = R() * 0.075,
    b = R() * 0.065;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n) * 2 - 1,
        v = ((j + 0.5) / n) * 2 - 1,
        an = Math.atan2(v, u);
      const wob = 1 + a * Math.sin(an * 2 + p[0]) + b * Math.sin(an * 3 + p[1]);
      const x = u / (1 - 0.16 * clamp(-v, -1, 1)),
        d = Math.hypot(x, v) * wob,
        k = (j * n + i) * 4;
      im.data[k] = clamp(128 + x * 185, 0, 255);
      im.data[k + 1] = clamp(128 + v * 185, 0, 255);
      im.data[k + 2] = 0;
      const s = clamp((1 - d) / 0.66, 0, 1);
      im.data[k + 3] = 255 * s * s * (3 - 2 * s);
    }
  g.putImageData(im, 0, 0);
  return c;
}
const BEADS = [1, 2, 3, 4, 5].map((s) => dropSprite(s * 77)),
  EDGE = 0.67;
const put = (g, spr, x, y, rx, ry) =>
  g.drawImage(spr, (x - rx / EDGE) * DS, (y - ry / EDGE) * DS, (rx / EDGE) * 2 * DS, (ry / EDGE) * 2 * DS);

function newBead(x, y, r) {
  return {
    x,
    y,
    r: r || 2.35 + Math.pow(Math.random(), 2.55) * 6.55,
    k: Math.floor(Math.random() * 5),
    g: 0,
    sq: rnd(0.94, 1.1),
    pop: 0,
  };
}
const cube = (v) => v * v * v,
  root = Math.cbrt;
/* 水珠落在玻璃上:碰到別顆就合成一顆，體積相加 */
function addBead(x, y, rad) {
  const n = newBead(x, y, rad);
  for (let i = S.beads.length - 1; i >= 0; i--) {
    const b = S.beads[i],
      m = (b.r + n.r) * 0.96,
      dx = b.x - n.x,
      dy = b.y - n.y;
    if (dx * dx + dy * dy < m * m) {
      const v = cube(b.r) + cube(n.r),
        k = cube(b.r) / v;
      n.x += dx * k;
      n.y += dy * k;
      n.r = root(v);
      n.g = Math.max(n.g, b.g);
      n.pop = 0.22;
      S.beads.splice(i, 1);
    }
  }
  if (n.r > 10.6) n.r = 10.6;
  S.beads.push(n);
  return n;
}
const beadGoal = () => (S.W * H) / T.beadArea;
function fillBeads() {
  const n = beadGoal();
  for (let i = 0; S.beads.length < n && i < n * 4; i++) addBead(rnd(0, S.W), rnd(0, H)).g = 1;
  if (S.beads.length > n * 2.2) S.beads.length = Math.round(n);
}

/* 玻璃每一處黏的程度不同；水流過的路是濕的，後面的雨滴走起來比較滑 */
const CELL = 7;
let wet = new Float32Array(1),
  gw = 1,
  gh = 1,
  seedX = 0;
function newGlass() {
  gw = Math.ceil(S.W / CELL) + 2;
  gh = Math.ceil(H / CELL) + 6;
  wet = new Float32Array(gw * gh);
  seedX = Math.random() * 1000;
}
const hash = (i, j) => {
  const v = Math.sin(i * 127.1 + j * 311.7 + seedX) * 43758.5453;
  return v - Math.floor(v);
};
function patch(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return (
    (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) +
    (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v
  );
}
const wetAt = (x, y) =>
  wet[clamp(Math.round(x / CELL), 0, gw - 1) + clamp(Math.round(y / CELL), 0, gh - 1) * gw];
function stick(x, y) {
  return (0.5 + patch(x / 34, y / 34) * 0.62 + patch(x / 11 + 50, y / 11) * 0.42) * (1 - 0.6 * wetAt(x, y));
}
function soak(x, y, w) {
  const a = Math.round(x / CELL),
    b = Math.round(y / CELL),
    n = w > 9 ? 1 : 0;
  for (let i = -n; i <= n; i++)
    if (a + i >= 0 && a + i < gw && b >= 0 && b < gh)
      wet[a + i + b * gw] = Math.max(wet[a + i + b * gw], i ? 0.6 : 1);
}
/* 會動的雨滴。tx,ty 是尾巴的位置，跟在頭後面 */
const newDrop = (x, y, rad) => ({
  x,
  y,
  V: cube(rad),
  vx: 0,
  vy: 0,
  tx: x,
  ty: y - rad * 0.3,
  L: rad * 0.3,
  osc: 0,
  ov: 0,
  film: 0,
  gap: 12,
  eat: [],
  hits: 0,
  age: 0,
  done: 0,
  ph: rnd(0, 6),
  moving: false,
});
const radius = (d) => root(d.V);
function fillMicro(n) {
  if (quiet) return;
  const all = n === undefined;
  if (all) mg.clearRect(0, 0, microC.width, microC.height);
  n = all ? (S.W * H) / 98 : n;
  if (!all) {
    mg.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < n; i++) {
      mg.beginPath();
      mg.arc(rnd(0, S.W) * DS, rnd(0, H) * DS, 5.7 * DS, 0, 7);
      mg.fill();
    }
    mg.globalCompositeOperation = 'source-over';
  } // 舊的水氣慢慢乾掉，才不會越積越多
  for (let i = 0; i < n; i++) {
    const r = 0.55 + Math.pow(Math.random(), 2.7) * 1.95;
    put(mg, BEADS[i % 5], rnd(0, S.W), rnd(0, H), r, r);
  }
}
function wipe(g, s, x0, y0, x1, y1, w, a) {
  if (quiet) return;
  g.strokeStyle = g === fg ? `rgba(255,0,0,${a})` : '#000';
  g.lineWidth = w * s;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x0 * s, y0 * s);
  g.lineTo(x1 * s, y1 * s);
  g.stroke();
}
function wipeMicro(x0, y0, x1, y1, w) {
  mg.globalCompositeOperation = 'destination-out';
  wipe(mg, DS, x0, y0, x1, y1, w);
  mg.globalCompositeOperation = 'source-over';
}

function toPick() {
  S.mode = 'pick';
  S.t = 0;
  S.ev = null;
  S.evAt = rnd(2.5, 5);
  S.mine = null;
  S.order = [];
  S.note = null;
  S.focus = null;
  S.burst = 0;
  if (!quiet) fg.clearRect(0, 0, fogC.width, fogC.height);
  const names = NAMES.slice().sort(() => Math.random() - 0.5),
    n = T.racers,
    gap = Math.min(S.W / (n + 0.45), 100),
    k = Math.min(1, S.W / 800);
  const x0 = S.W / 2 - (gap * (n - 1)) / 2 + (S.W < 560 ? 0 : 12 * k);
  S.racers = names
    .slice(0, n)
    .map((name, i) =>
      Object.assign(newDrop(x0 + i * gap + rnd(-5, 5) * k, rnd(68, 78), rnd(12.3, 13.7)), { names: [name] }),
    );
  S.beads = [];
  S.runs = [];
  newGlass();
  fillBeads();
  S.beads.forEach((b) => {
    b.g = -Math.random();
  }); // 新的一段路，水珠重新分布
  S.beads = S.beads.filter((b) => !S.racers.some((r) => Math.abs(b.x - r.x) < 24 && b.y < 95 && b.y > 20));
  makeTags();
  say('挑一滴你覺得會先到底的', scene.title + '。窗上別的雨滴也可以點');
  if (!quiet) ui();
}
/* 點玻璃上任何一顆:它和高度差不多的四顆一起比 */
function pickBead(x, y) {
  let me = null,
    best = 26;
  for (const b of S.beads) {
    const d = Math.hypot(b.x - x, b.y - y) - b.r;
    if (b.g > 0 && b.r > 3.6 && d < best) {
      best = d;
      me = b;
    }
  }
  if (!me) return;
  if (me.y > H * 0.6) {
    say('這滴快到底了', '挑高一點的，比較有得看');
    return;
  }
  const gone = S.racers;
  for (const r of gone) {
    r.names = null;
    r.moving = true;
    S.runs.push(r);
  }
  const four = [me],
    near = S.beads
      .filter((b) => b !== me && b.r > 3.6 && b.g > 0 && Math.abs(b.y - me.y) < 60)
      .sort((a, b) => Math.abs(a.x - me.x) - Math.abs(b.x - me.x));
  for (const b of near)
    if (
      four.length < T.racers &&
      b.x > 24 &&
      b.x < S.W - 70 &&
      four.every((o) => Math.hypot(o.x - b.x, o.y - b.y) > 46)
    )
      four.push(b);
  while (four.length < T.racers) four.push(newBead(rnd(30, S.W - 80), me.y + rnd(-30, 30), 4));
  S.beads = S.beads.filter((b) => !four.includes(b));
  const names = NAMES.slice().sort(() => Math.random() - 0.5);
  S.racers = four.map((b, i) => {
    const d = Object.assign(newDrop(b.x, b.y, b.r), { names: [names[i]] });
    d.eat.push({ x: b.x, y: b.y, r: 0.1, v: cube(rnd(12.3, 13.7)) - cube(b.r), t: 0, T: 0.7, hx: 0, hy: 0 });
    return d;
  });
  makeTags();
  pick(0);
}
function pick(i) {
  if (S.mode !== 'pick') return;
  // Cabin vibration at departure releases pinned contact lines at different times.
  const loose = Math.floor(Math.random() * S.racers.length);
  S.racers.forEach((d, j) => {
    d.release = j === loose ? rnd(0.08, 0.41) : rnd(0.42, 2.55);
    d.pulse = j === loose ? 1 : rnd(0.29, 0.82);
  });
  S.mine = S.racers[i];
  S.mine.pickName = S.mine.names[0];
  S.mode = 'race';
  S.t = 0;
  S.raceKm = 0;
  tags.classList.remove('pick');
  if (!quiet) {
    S.racers.forEach((r) => {
      r.tag.classList.toggle('mine', r === S.mine);
      r.tag.tabIndex = -1;
    });
    view.document.activeElement && view.document.activeElement.blur();
    wake();
    ui();
  }
  plink(900, 0.12);
  say(`${S.mine.pickName}加油！`, '卡住的時候，可以輕敲玻璃幫它鬆開');
}
const EVENTS = {
  light: [7, '紅燈，煞車！', '風停了，雨滴一起往下衝'],
  jam: [6, '前面塞車，煞車！', '風停了，雨滴一起往下衝'],
  train: [8, '噹噹噹，等火車過去', '風停了，雨滴一起往下衝'],
  truck: [4, '旁邊有大車', '水花要潑過來了'],
  tunnel: [7, '進隧道了', '雨停了，只剩牆上的燈'],
};
const STOPS = ['light', 'jam', 'train'];
function setEvent(type) {
  S.ev = {
    type,
    t: 0,
    k: 0,
    col: ['#d8d9d4', '#5c7f9c', '#b5564a'][Math.floor(Math.random() * 3)],
    hit: false,
  };
  if (S.mode === 'race') say(EVENTS[type][1], EVENTS[type][2]);
}
function finish() {
  S.mode = 'end';
  S.t = 0;
  const left = S.racers.filter((r) => !r.done).sort((a, b) => b.y - a.y);
  left.forEach((r) => S.order.push(r));
  let place = 1;
  for (const r of S.order) {
    r.rank = place;
    place += r.names.length;
  }
  const m = S.mine,
    win = m.rank === 1;
  save.plays++;
  if (win) save.wins++;
  const went = S.raceKm || 0,
    fresh = quiet ? [] : addKm(went);
  const w = S.order[0],
    who = w.names.join('和');
  S.lastInscription = 0;
  S.note = { text: w.names.length > 1 ? who + '一起贏' : who + '贏了', p: 0 };
  const my = m.pickName;
  const mates = m.names.filter((n) => n !== my);
  say(
    win
      ? mates.length
        ? `${my}跟${mates.join('、')}黏在一起，拿到第一！`
        : `你選的${my}第一個到底！`
      : `你選的${my}是第 ${m.rank} 名`,
    fresh.length ? `開到新路線了：${fresh.join('、')}` : `開了 ${km(went)}，一共 ${km(save.km)}`,
  );
  if (!quiet) ui();
  if (win) [660, 880].forEach((f, i) => plink(f, 0.07, i * 0.16));
}
function say(a, b) {
  if (quiet) return;
  $('main').textContent = a;
  $('sub').textContent = b;
}

/* ========== 名牌 ========== */
function makeTags() {
  if (quiet) return;
  tags.textContent = '';
  tags.className = 'pick';
  S.racers.forEach((r, i) => {
    const b = document.createElement('button');
    b.className = 'tag';
    b.setAttribute('aria-label', '選' + r.names[0]);
    const s = document.createElement('span');
    s.textContent = r.names[0];
    b.append(s);
    b.onclick = () => pick(i);
    tags.append(b);
    r.tag = b;
    r.lab = s;
  });
  layoutTags();
}
function layoutTags() {
  const pickMode = S.mode === 'pick';
  const active = S.racers.filter((r) => r.tag && !r.gone && !r.done);
  const placed = [];
  for (const r of S.racers) {
    if (!r.tag || r.gone) continue;
    const x = r.x * U,
      y = r.y * U;
    r.tag.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
    r.tag.style.opacity = r.done ? '0' : '1';
    if (pickMode || r.done) continue;
    const R = radius(r) * U + 8;
    const w = r.labelWidth || (r.labelWidth = r.lab.offsetWidth),
      h = 30;
    const choices = [
      [R, -h / 2],
      [-w - R, -h / 2],
      [-w / 2, -h - R],
      [-w / 2, R],
      [R, -h - R],
      [-w - R, -h - R],
      [R, R],
      [-w - R, R],
      [-w / 2, -h - R - 32],
      [-w / 2, R + 32],
    ];
    const rightTrim = (1 - y / glass.h) * Math.min(78, 0.06 * glass.w);
    let best = null,
      cost = Infinity;
    for (let i = 0; i < choices.length; i++) {
      const [dx, dy] = choices[i],
        left = x + dx,
        top = y + dy;
      let score = i + (i === r.side ? -3.5 : 0);
      if (left < 3 || left + w > glass.w - rightTrim - 4 || top < 5 || top + h > glass.h - 4) score += 500;
      for (const [l, t, v] of placed)
        if (l < left + w + 4 && l + v + 4 > left && t < top + h + 2 && t + h + 2 > top) score += 200;
      for (const a of active) {
        const radiusPx = radius(a) * U + 3;
        if (
          a !== r &&
          Math.hypot(a.x * U - clamp(a.x * U, left, left + w), a.y * U - clamp(a.y * U, top, top + h)) <
            radiusPx
        )
          score += 100;
      }
      if (score < cost) {
        cost = score;
        best = [left, top, i];
      }
    }
    const [bx, by, side] = best;
    r.side = side;
    placed.push([bx, by, w]);
    r.lab.style.left = bx - x + 'px';
    r.lab.style.top = by - y + 'px';
  }
}
/* ========== 每一步 ========== */
function swallow(d, x, y, rad) {
  // d 把一顆水吸進來:體積相加，動量守恆，水面晃一下
  const v = cube(rad),
    k = v / (d.V + v);
  d.eat.push({ x, y, r: rad, v, t: 0, T: 0.1 + rad * 0.009, hx: (x - d.x) * k, hy: (y - d.y) * k });
  d.vx *= 1 - k;
  d.vy *= 1 - k;
  d.ov += (Math.abs(y - d.y) > Math.abs(x - d.x) ? 1 : -1) * Math.min(7, 26 * k + 1);
  d.moving = true;
}
function join(a, b) {
  // 兩顆比賽的雨滴碰在一起:變一大顆，一起走
  const [lead, sub] = a.y >= b.y ? [a, b] : [b, a],
    k = sub.V / (lead.V + sub.V);
  const vx = lead.vx * (1 - k) + sub.vx * k,
    vy = lead.vy * (1 - k) + sub.vy * k;
  swallow(lead, sub.x, sub.y, radius(sub));
  lead.eat[lead.eat.length - 1].T = 0.3;
  lead.vx = vx;
  lead.vy = vy;
  lead.eat.push(...sub.eat);
  lead.names.push(...sub.names);
  lead.hits += sub.hits;
  sub.gone = true;
  if (sub === S.mine) {
    lead.pickName = sub.pickName;
    S.mine = lead;
  }
  S.racers = S.racers.filter((r) => r !== sub);
  if (!quiet) {
    sub.tag.remove();
    lead.labelWidth = 0;
    lead.lab.textContent = lead.names.join('＋');
    lead.tag.classList.toggle('mine', lead === S.mine);
    say(
      `${lead.names.slice(0, -sub.names.length).join('、')}和${sub.names.join('、')}黏在一起了！`,
      '變大顆，跑更快',
    );
  }
  plink(330, 0.2);
}
/* 輕敲玻璃:附近卡住的雨滴會鬆開。連續一直敲，力道會變小 */
function tap(x, y) {
  const e = S.tapE;
  S.tapE *= 0.3;
  puffTap(e);
  for (const d of [...S.racers, ...S.runs]) {
    const q = 1 - Math.hypot(d.x - x, d.y - y) / 170;
    if (q > 0) {
      d.shake = Math.max(d.shake || 0, 0.7 * e * Math.min(1, q * 1.8));
      d.ov += 6 * e * q;
      d.moving = true;
    }
  }
  for (const b of S.beads) if (Math.hypot(b.x - x, b.y - y) < 150) b.pop = 0.16 * e;
}
function puffTap(e) {
  plink(150, 0.22 * e);
  plink(95, 0.2 * e);
}
function stepDrop(r, dt) {
  r.age += dt;
  const mine = r === S.mine,
    racer = !!r.names,
    late = racer ? Math.max(0, S.t - T.maxTime) : 0;
  // 吸進來的水要一點時間才流進去
  for (let i = r.eat.length - 1; i >= 0; i--) {
    const e = r.eat[i],
      q = Math.min(1 - e.t, dt / e.T);
    e.t += q;
    r.V += e.v * q;
    r.x += e.hx * q;
    r.y += e.hy * q;
    if (e.t >= 1) r.eat.splice(i, 1);
  }
  const rad = radius(r),
    sp0 = Math.hypot(r.vx, r.vy),
    wind = S.speed;
  r.shake = Math.max(0, (r.shake || 0) - dt);
  if (!racer && sp0 < 8) r.V += dt * (65 * S.rain + Math.min(620, r.age * 14));
  if (sp0 < 8 && racer)
    r.V +=
      T.rainFeed *
      (0.23 + 0.77 * S.rain) *
      (1 + late * 0.6) *
      dt *
      (0.5 + 0.5 * Math.sin(r.ph + S.t * 2.1) ** 2);
  // 重力和風
  const g = T.weight * rad * rad * (racer ? 1 : 1.38);
  let fx = (S.lean + 0.061 * Math.sin(r.ph + S.clock * 1.85) * wind + (S.brake || 0) * 0.095) * g,
    fy = g * (1 - T.headwind * wind);
  const l = stick(r.x - rad * 0.8, r.y + rad),
    q = stick(r.x + rad * 0.8, r.y + rad);
  fx += ((l - q) * T.wander + (patch(r.x / 70 + 9, r.y / 90) - 0.5) * 0.7) * g; // 往比較滑、比較濕的那邊偏
  // 玻璃的黏性:力道不夠就停住，車子的震動會幫一點忙
  let hold =
    (stick(r.x, r.y + rad * 0.4) * T.grip * (1 - 0.04 * wind) * (1 - T.tap * Math.min(1, r.shake * 2.5))) /
    (1 + late * 0.08);
  if (!r.moving) hold *= T.gripStart;
  if (racer && r.release !== undefined) {
    const age = r.age - r.release;
    if (age >= 0 && age < 1.17) {
      const impulse = (1 - smooth(0.4, 1.17, age)) * smooth(0, 0.07, age);
      hold *= 1 - r.pulse * 0.876 * impulse;
    }
  }
  const f = Math.hypot(fx, fy),
    net = f - hold;
  let gx = 0,
    gy = 0;
  if (net > 0) {
    r.moving = true;
    gx = (fx / f) * net;
    gy = (fy / f) * net;
  } else if (sp0 < 3) r.moving = false;
  const ease = Math.min(1, dt / (T.inertia * Math.pow(rad / 13, 2) * (net > 0 ? 1 : 0.45)));
  r.vx += (gx - r.vx) * ease;
  r.vy += (gy - r.vy) * ease;
  const x0 = r.x,
    y0 = r.y,
    xr = S.W - 15 - Math.min(S.W * 0.06, 70 / U) * (1 - r.y / H);
  r.x += r.vx * dt;
  r.y += r.vy * dt;
  if (r.x < 15) {
    r.x = 15;
    r.vx = Math.abs(r.vx) * 0.3;
  }
  if (r.x > xr) {
    r.x = xr;
    r.vx = -Math.abs(r.vx) * 0.3;
  }
  const go = Math.hypot(r.x - x0, r.y - y0),
    v = go / dt;
  // 水面張力:像果凍一樣晃，大顆晃得慢
  const w = Math.min(68, 32 * Math.pow(13 / rad, 1.5));
  r.ov += (-r.osc * w * w - r.ov * 10) * dt;
  r.osc = clamp(r.osc + r.ov * dt, -0.35, 0.35);
  // 尾巴
  const want = rad * (0.42 + 2.15 * (1 - Math.exp(-v / 115))) * (1 + r.osc * 1.3);
  r.L += (want - r.L) * Math.min(1, dt * 9);
  let dx = r.x - r.tx,
    dy = r.y - r.ty,
    d = Math.hypot(dx, dy) || 1;
  if (d > r.L) {
    r.tx = r.x - (dx / d) * r.L;
    r.ty = r.y - (dy / d) * r.L;
  } else if (d < rad * 0.25) r.ty -= dt * 14;
  // 流過的地方留下水膜，水膜再縮成一顆顆小水珠
  if (go > 0) {
    // A short thread stretches behind the receding contact line, then
    // contracts into a string of satellites. Store actual path samples.
    if (!r.path) r.path = [];
    const prev = r.path.at(-1);
    if (!prev || Math.hypot(prev.x - x0, prev.y - y0) > 4.2) r.path.push({ x: x0, y: y0, t: r.age });
    if (r.path.length > 36) r.path.shift();
    const lose = Math.min(r.V * 0.02, T.film * rad * rad * go * (0.55 + 0.5 * Math.min(1.6, v / 80)));
    r.V -= lose;
    r.film += lose;
    r.gap -= go;
    soak(r.x, r.y, rad);
    wipeMicro(x0, y0, r.x, r.y, rad * 1.75);
    if (S.mode === 'race' || !racer)
      wipe(fg, FS, x0, y0, r.x, r.y, rad * 1.5, S.mode === 'end' ? 0.15 : 0.45);
    if (r.gap <= 0) {
      r.gap = rad * rnd(0.58, 1.86);
      const left = Math.min(rnd(1.35, 3.45), root(r.film));
      r.film = Math.min(14, Math.max(0, r.film - cube(left)));
      if (left > 1.2 && r.ty > 2) {
        const b = newBead(r.tx + rnd(-0.12, 0.12) * rad, r.ty - rad * 0.55, left);
        b.g = 1;
        b.fresh = r;
        b.pop = 0.25;
        b.sq = 0.9;
        S.beads.push(b);
      }
    }
  }
  for (let i = S.beads.length - 1; i >= 0; i--) {
    const b = S.beads[i],
      bx = b.x - r.x,
      by = b.y - r.y;
    if (b.g <= 0 || Math.abs(by) > 34 || (by < -rad * 0.6 && b.fresh === r)) continue;
    const m = rad + b.r * 0.92;
    if (bx * bx + by * by < m * m) {
      S.beads.splice(i, 1);
      swallow(r, b.x, b.y, b.r);
      if (b.r > 3) {
        r.hits++;
        if (mine) plink(520 + Math.min(20, r.hits) * 30, 0.1);
      }
    }
  }
  if (racer && r.y > H + rad * 0.6 && !r.done) {
    r.done = S.t;
    S.order.push(r);
    plink(mine ? 700 : 420, 0.12);
  }
}
function step(dt) {
  S.t += dt;
  S.clock += dt;
  const racing = S.mode === 'race';
  let sp = 1 + 0.3 * Math.sin(S.clock * 0.55),
    rain = { light: 0.44, normal: 1, heavy: 1.86 }[save.storm] || 1;
  const riding = racing || S.mode === 'drive'; // 路況有快有慢
  if (S.mode === 'drive') sp *= 0.8;
  if (riding && !S.ev && S.t > S.evAt) {
    const e = PLACES[scene.place].events.filter((x) => x !== S.lastEv);
    setEvent((S.lastEv = e[Math.floor(Math.random() * e.length)]));
  }
  if (S.ev) {
    const e = S.ev,
      stop = STOPS.includes(e.type);
    e.t += dt;
    e.k = e.t / EVENTS[e.type][0];
    if (stop && e.k < 0.84) sp = 0;
    if (stop && !e.hit && S.speed < 0.45) {
      e.hit = true;
      for (const d of [...S.racers, ...S.runs]) {
        d.shake = 0.55;
        d.moving = true;
        d.ov += 5;
      }
    } // 煞停那一下，卡住的雨滴一起往下衝
    if (e.type === 'tunnel') {
      if (e.k > 0.06 && e.k < 0.92) rain = 0;
      if (!e.hit && e.k > 0.92) {
        e.hit = true;
        S.burst = 2.6;
        splash();
        if (racing) say('出隧道，大雨打上來了', '');
        for (const d of S.racers) {
          d.V += 220;
          d.moving = true;
        }
      }
    }
    if (e.type === 'truck' && !e.hit && e.k > 0.3) {
      e.hit = true;
      const n = beadGoal() * 0.45;
      for (let i = 0; i < n; i++) addBead(rnd(0, S.W), rnd(60, H));
      fillMicro(500);
      splash();
      S.racers.forEach((r) => {
        r.V += 260;
        r.ov += 5;
        r.moving = true;
      });
    }
    if (e.k >= 1) {
      S.ev = null;
      S.evAt = S.t + (racing ? rnd(2.5, 5) : rnd(22, 50));
    }
  }
  if (S.burst > 0) {
    S.burst -= dt;
    rain = 2.8;
  }
  S.tapE = Math.min(1, S.tapE + dt * 0.45);
  S.fade = Math.max(0, S.fade - dt / (S.mode === 'drive' ? 4 : 1.2));
  if (racing) S.raceKm += S.speed * KM_PER_SEC * dt;

  S.brake = clamp((S.speed - sp) * 2, -1, 1);
  S.speed += (sp - S.speed) * Math.min(1, dt * (sp ? 1.2 : 2.6));
  S.rain += (rain - S.rain) * Math.min(1, dt * (S.burst > 0 ? 12 : 4));
  S.dist += S.speed * scene.velocity * dt;
  S.lean = -T.slant * S.speed * Math.min(1, S.W / 800);
  S.fog +=
    ((S.mode === 'home' ? 0.38 : S.mode === 'end' ? 0.54 : Math.min(0.37, 0.25 + S.t * 0.006)) - S.fog) *
    Math.min(1, dt * 1.6);

  // 新的雨打在玻璃上
  const need = beadGoal() * ((S.t > T.maxTime ? 1.36 : 1) * (0.63 + 0.37 * S.rain));
  if (
    S.beads.length < need * (S.burst > 0 ? 2.1 : 1.5) &&
    Math.random() < dt * (S.burst > 0 ? 22 : 11) * S.rain
  )
    addBead(rnd(0, S.W), rnd(0, H));
  if (Math.random() < S.rain) fillMicro(S.W * 0.002 * Math.max(1, S.rain));
  for (let i = 0; i < wet.length; i++) wet[i] *= 1 - dt * 0.07;
  const calm = !racing && S.mode !== 'pick';
  for (let i = S.beads.length - 1; i >= 0; i--) {
    const b = S.beads[i];
    b.g = Math.min(1, b.g + dt * 7);
    b.pop *= 1 - Math.min(1, dt * 9);
    if (b.r < 2.4) {
      b.r -= dt * 0.1;
      if (b.r < 1.3) {
        S.beads.splice(i, 1);
        continue;
      }
    } // 太小的慢慢乾掉
    if (
      calm &&
      b.r > 6.8 &&
      S.runs.length < Math.min(15, Math.max(5, S.W / 90)) &&
      Math.random() < dt * 0.082 * S.rain * (S.W < 550 ? 1.85 : 1)
    ) {
      S.beads.splice(i, 1);
      const d = newDrop(b.x, b.y, b.r);
      d.eat.push({ x: b.x, y: b.y - 3, r: 1.1, v: cube(rnd(11.4, 13.4)) - d.V, t: 0, T: 0.38, hx: 0, hy: 0 });
      d.moving = true;
      S.runs.push(d);
    }
  }
  for (const d of S.runs) stepDrop(d, dt);
  mergeRuns();
  S.runs = S.runs.filter((d) => d.y < H + 70 && !d.gone);
  if (S.mode === 'pick')
    S.racers.forEach((r) => {
      r.osc = Math.sin(S.clock * 9 + r.ph) * 0.06;
      r.ty = r.y - radius(r) * (0.45 + r.osc);
    });
  if (racing || S.mode === 'end') {
    for (const r of S.racers.slice())
      if (r.done) {
        const v = Math.max(60, r.vy) * dt;
        r.y += v;
        r.ty += v;
      } else if (!r.gone) stepDrop(r, dt);
    for (const r of S.racers)
      for (const d of S.runs)
        if (!r.done && !d.gone && Math.hypot(r.x - d.x, r.y - d.y) < (radius(r) + radius(d)) * 0.92) {
          ingestMoving(r, d);
          r.hits++;
        }
    if (racing)
      for (let i = 0; i < S.racers.length; i++)
        for (let j = i + 1; j < S.racers.length; j++) {
          const a = S.racers[i],
            b = S.racers[j];
          if (a.done || b.done) continue;
          if (Math.hypot(a.x - b.x, a.y - b.y) < (radius(a) + radius(b)) * 0.92) {
            join(a, b);
            i = 9;
            break;
          }
        }
    if (racing) {
      const first = S.order[0];
      if (S.mine.done || (first && S.t - first.done > 4)) finish();
    }
  }

  if (S.note && S.t > 1.1) S.note.p = Math.min(1, S.note.p + dt * 0.9);
}

function mergeRuns() {
  for (let i = 0; i < S.runs.length; i++) {
    const a = S.runs[i];
    if (a.gone) continue;
    for (let j = i + 1; j < S.runs.length; j++) {
      const b = S.runs[j];
      if (b.gone) continue;
      if (Math.hypot(a.x - b.x, a.y - b.y) > 0.93 * (radius(a) + radius(b))) continue;
      const lead = a.V > b.V ? a : b,
        other = lead === a ? b : a;
      ingestMoving(lead, other);
      if (a.gone) break;
    }
  }
}
function ingestMoving(lead, other) {
  const k = other.V / (lead.V + other.V);
  swallow(lead, other.x, other.y, radius(other));
  lead.vx += other.vx * k;
  lead.vy += other.vy * k;
  lead.eat.push(...other.eat);
  other.gone = true;
}
function seedStreams() {
  for (let i = 0; i < clamp(S.W / 180, 3, 9); i++) {
    const x = rnd(0.08, 0.94) * S.W,
      y = rnd(48, 435);
    const stream = newDrop(x, y, rnd(10.8, 14.1));
    stream.moving = true;
    stream.vy = rnd(19, 78);
    stream.vx = -stream.vy * 0.28;
    stream.ty = y - rnd(8, 24);
    stream.tx = x + 4;
    S.runs.push(stream);
  }
}
function fogWork(dt) {
  // End-of-race inscription in the condensation.
  if (
    S.mode === 'end' &&
    S.note &&
    S.note.p > 0 &&
    S.note.p !== S.lastInscription &&
    !$('stage').classList.contains('clear')
  ) {
    const text = S.note.text,
      size = Math.min(68, (S.W * 0.69) / text.length);
    fg.save();
    fg.scale(FS, FS);
    fg.textAlign = 'center';
    fg.textBaseline = 'middle';
    fg.font = '600 ' + size + 'px "Microsoft JhengHei","PingFang TC",sans-serif';
    const tw = fg.measureText(text).width;
    fg.beginPath();
    fg.rect((S.W - tw) / 2 - 6, 0, (tw + 12) * S.note.p, H);
    fg.clip();
    fg.fillStyle = 'rgba(0,255,0,.86)';
    fg.fillText(text, S.W / 2, H * 0.42);
    fg.restore();
    S.lastInscription = S.note.p;
  }
  // Red is the outer wet track. Green is a finger mark on the inside pane.
  // Condensation returns on a real-time scale, independent of frame rate.
  S.fogTime = (S.fogTime || 0) + dt;
  if (S.fogTime < 0.13) return;
  fg.globalCompositeOperation = 'destination-out';
  fg.fillStyle = 'rgba(0,0,0,' + (1 - Math.exp(-S.fogTime * 0.15)) + ')';
  fg.fillRect(0, 0, fogC.width, fogC.height);
  fg.globalCompositeOperation = 'source-over';
  S.fogTime = 0;
}
function finger(x0, y0, x1, y1) {
  fg.save();
  fg.globalCompositeOperation = 'lighter';
  for (const [w, a] of [
    [32, 0.12],
    [28, 0.36],
    [24, 0.56],
    [19, 0.44],
  ]) {
    fg.strokeStyle = 'rgba(0,255,0,' + a + ')';
    fg.lineCap = 'round';
    fg.lineWidth = w * FS;
    fg.beginPath();
    fg.moveTo(x0 * FS, y0 * FS);
    fg.lineTo(x1 * FS, y1 * FS);
    fg.stroke();
  }
  fg.restore();
}
