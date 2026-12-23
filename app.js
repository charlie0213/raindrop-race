'use strict';
let mins = 25,
  resizeId = 0,
  last = 0,
  acc = 0,
  frames = 0,
  elapsed = 0,
  fps = 0,
  budgetTime = 0,
  budgetFrames = 0;
let currentFrame = 0,
  frameOwner = window,
  ready = false,
  failed = false;
if (!Object.prototype.hasOwnProperty.call(PLACES, save.route)) save.route = 'any';
if (!Number.isFinite(save.km) || save.km < 0) save.km = 0;
if (!['eco', 'auto', 'ultra'].includes(save.quality)) save.quality = 'auto';
if (!['glass', 'balanced', 'world'].includes(save.focusPlane)) save.focusPlane = 'glass';
if (!['light', 'normal', 'heavy'].includes(save.storm)) save.storm = 'normal';
function homeMessage() {
  say('車窗雨滴賽跑', '挑一滴雨，看誰先滑到窗底。');
}
function syncControls() {
  $('stage').dataset.mode = S.mode;
  $('breathe').hidden = S.mode !== 'drive';
  if (S.mode !== 'drive') breath.reset();
  $('timer').hidden = S.mode !== 'home' && S.mode !== 'end';
  $('clear').hidden = S.mode === 'race' || S.mode === 'pick';
  if (S.mode === 'pick' || S.mode === 'race') setClear(false);
}
function setClear(on) {
  $('stage').classList.toggle('clear', on);
  if (on) view.document.activeElement?.blur();
}
$('clear').onclick = () => {
  wake();
  setClear(true);
};
glc.addEventListener(
  'pointerup',
  () => {
    if (
      $('stage').classList.contains('clear') &&
      !(S.mode === 'drive' && (S.ptr?.breathed || S.ptr?.far > 5))
    )
      setClear(false);
  },
  true,
);
$('retry').onclick = () => location.reload();

function resize() {
  if (!scene) return;
  const vw = view.innerWidth,
    vh = view.innerHeight;
  const tiny = vh <= 440,
    small = vw <= 720,
    m = tiny ? 10 : small ? 13 : clamp(vw * 0.019, 19, 38);
  const bottom = tiny ? 21 : small ? 37 : clamp(vh * 0.062, 36, 72);
  const oldW = S.W;
  glass = {
    x: m,
    y: m,
    w: Math.max(50, vw - m * 2),
    h: Math.max(50, vh - m - bottom),
    r: tiny ? 22 : small ? 38 : 66,
  };
  U = glass.h / H;
  S.W = glass.w / U;
  const ratio = S.W / oldW;
  S.beads.forEach((b) => {
    b.x *= ratio;
  });
  for (const r of [...S.racers, ...S.runs]) {
    r.x *= ratio;
    r.tx *= ratio;
    r.labelWidth = 0;
    r.path = [];
    for (const e of r.eat) {
      e.x *= ratio;
      e.hx *= ratio;
    }
  }
  for (const c of [glc, tags])
    Object.assign(c.style, { left: m + 'px', top: m + 'px', width: glass.w + 'px', height: glass.h + 'px' });
  S.ptr = null;
  if (ratio < 0.78 || ratio > 1.25) newGlass();
  allocate();
  fillBeads();
  drawFrame();
  layoutTags();
}
function allocate() {
  const { w, h } = glass,
    ultra = !!gl && save.quality === 'ultra',
    eco = !gl || save.quality === 'eco';
  const dpr = view.devicePixelRatio || 1;
  const target = ultra ? Math.max(1.5, dpr) : eco ? Math.min(dpr, 1.25) : Math.min(dpr, 2);
  const maxEdge = Math.min(gl?.getParameter(gl.MAX_TEXTURE_SIZE) || 4096, ultra ? 4096 : eco ? 1120 : maxW);
  const maxArea = ultra ? 8294400 : eco ? 720000 : Math.min(4300000, maxW * maxW * 0.61);
  const q = Math.min(target, maxEdge / Math.max(w, h), Math.sqrt(maxArea / (w * h)));
  const X = Math.max(2, Math.round(w * q)),
    Y = Math.max(2, Math.round(h * q));
  if (glc.width === X && glc.height === Y && microC.width === X && sceneC.height > 150) return;
  const backup = (c) => {
    const b = mk();
    b.width = c.width;
    b.height = c.height;
    b.getContext('2d').drawImage(c, 0, 0);
    return b;
  };
  const micro = ready ? backup(microC) : null,
    fog = ready ? backup(fogC) : null;
  glc.width = dropC.width = microC.width = X;
  glc.height = dropC.height = microC.height = Y;
  DS = Y / H;
  FS = DS * 0.54;
  fogC.width = Math.ceil(X * 0.54);
  fogC.height = Math.ceil(Y * 0.54);
  const worldScale = Math.min(1, (ultra ? 3072 : eco ? 960 : 2048) / Math.max(X, Y));
  sceneC.width = Math.round(X * worldScale);
  sceneC.height = Math.round(Y * worldScale);
  if (micro) {
    mg.drawImage(micro, 0, 0, X, Y);
    fg.drawImage(fog, 0, 0, fogC.width, fogC.height);
  } else fillMicro();
  if (gpu) gpu.size = '';
  updateReadout();
}
function queueResize() {
  window.clearTimeout(resizeId);
  resizeId = window.setTimeout(() => {
    maxW = 3840;
    resize();
  }, 85);
}
function button(text, parent, click) {
  const b = document.createElement('button');
  b.textContent = text;
  b.onclick = click;
  $(parent).append(b);
  return b;
}
function buildMenu() {
  if ($('roads').childElementCount) return;
  for (const p of ['any', ...Object.keys(PLACES)]) {
    const b = button('', 'roads', () => {
      save.route = p;
      store();
      drawSheet();
      if (S.mode !== 'race') {
        newTrip(false, true);
        if (S.mode === 'pick') toPick();
        closeSheet();
      }
    });
    b.className = 'road';
    b.dataset.p = p;
    if (p === 'any')
      b.innerHTML =
        '<svg viewBox="0 0 24 24"><path d="M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3c2 0 3-1.5 4-3m4-6c2-3 3-3 7-3m-3-3 3 3-3 3"/></svg>';
    else {
      const img = new Image();
      img.src = 'assets/' + p + '.webp';
      img.alt = '';
      b.append(img);
    }
    const label = document.createElement('span');
    label.textContent = p === 'any' ? '隨機路線' : PLACES[p].road;
    b.append(label, document.createElement('small'));
  }
  for (const m of [15, 25, 45, 60])
    button(m + ' 分', 'mins', () => {
      mins = m;
      drawSheet();
    }).dataset.m = m;
}
let previousFocus = null;
function openSheet(type = 'routes') {
  previousFocus = view.document.activeElement;
  buildMenu();
  drawSheet();
  displaySettings();
  $('sheetTitle').textContent = type === 'routes' ? '選擇路線' : type === 'focus' ? '專注車程' : '畫面設定';
  $('routes').hidden = type !== 'routes';
  $('focusBlock').hidden = type === 'visual';
  $('focusBlock').querySelector('h3').hidden = type === 'focus';
  $('visual').hidden = type !== 'visual';
  $('sheet').classList.toggle('compact', type !== 'routes');
  $('sheet').hidden = $('mask').hidden = false;
  $('sheet').scrollTop = 0;
  for (const el of [$('tags'), $('panel'), $('stage').querySelector('header')]) el.inert = true;
  $('close').focus({ preventScroll: true });
}
function closeSheet() {
  if ($('sheet').hidden) return;
  $('sheet').hidden = $('mask').hidden = true;
  for (const el of [$('tags'), $('panel'), $('stage').querySelector('header')]) el.inert = false;
  previousFocus?.focus?.({ preventScroll: true });
}
$('mask').onclick = closeSheet;
$('timer').onclick = () => openSheet('focus');
$('settings').onclick = () => openSheet('visual');
$('sheet').addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  const items = [...$('sheet').querySelectorAll('button:enabled')].filter((b) => b.offsetWidth);
  const first = items[0],
    end = items.at(-1),
    active = view.document.activeElement;
  if (e.shiftKey && active === first) {
    e.preventDefault();
    end.focus();
  } else if (!e.shiftKey && active === end) {
    e.preventDefault();
    first.focus();
  }
});
const settingsGroups = { quality: 'quality', plane: 'focusPlane', storm: 'storm' };
function displaySettings() {
  for (const [group, key] of Object.entries(settingsGroups)) {
    for (const b of $(group).children) b.setAttribute('aria-pressed', b.dataset.v === save[key]);
  }
  $('qualityInfo').textContent = {
    eco: '降低渲染解析度，最高每秒 30 格。',
    auto: '依實際流暢度調整解析度，保留雨滴與車燈細節。',
    ultra: '最高約 830 萬像素，啟用水滴色散與高取樣散景。耗電量較高。',
  }[save.quality];
  if (!gl) {
    $('qualityInfo').textContent = '這台裝置未啟用 WebGL 2，目前使用相容模式。可開啟圖形加速後重新載入。';
    $('quality').hidden = true;
  }
  updateReadout();
}
for (const [group, key] of Object.entries(settingsGroups)) {
  for (const b of $(group).children)
    b.onclick = () => {
      save[key] = b.dataset.v;
      store();
      if (key === 'quality') {
        maxW = 3840;
        budgetTime = budgetFrames = 0;
        allocate();
      }
      displaySettings();
    };
}
function updateReadout() {
  $('readout').textContent =
    '渲染解析度　' + glc.width + ' × ' + glc.height + (fps ? '　·　' + fps + ' FPS' : '');
}
function showError(e) {
  console.error(e);
  failed = true;
  $('loading').hidden = true;
  $('nogl').hidden = false;
  if (gl) $('nogl').querySelector('p').textContent = '畫面載入中斷，請檢查網路或重新整理。';
}
function scheduleFrame() {
  if (currentFrame) frameOwner.cancelAnimationFrame(currentFrame);
  frameOwner = view;
  currentFrame = view.requestAnimationFrame(loop);
}
function loop() {
  currentFrame = 0;
  if (!ready || failed) return;
  const now = performance.now(),
    delta = (now - last) / 1000;
  if ((!gl || save.quality === 'eco' || (S.mode === 'drive' && save.quality !== 'ultra')) && delta < 0.031) {
    scheduleFrame();
    return;
  }
  const dt = Math.min(0.25, Math.max(0, delta));
  last = now;
  if (!view.document.hidden) {
    frames++;
    elapsed += dt;
    if (elapsed > 1) {
      fps = Math.round(frames / elapsed);
      frames = elapsed = 0;
      if (!$('visual').hidden) updateReadout();
    }
    if (save.quality === 'auto' && S.mode !== 'drive' && delta < 0.6) {
      budgetFrames++;
      budgetTime += delta;
      if (budgetTime > 3 || (budgetTime > 1.55 && budgetFrames / budgetTime < 29)) {
        const rate = budgetFrames / budgetTime;
        if (rate < 42 && Math.max(glc.width, glc.height) > 760) {
          maxW = Math.max(740, Math.floor(Math.max(glc.width, glc.height) * (rate < 25 ? 0.68 : 0.83)));
          allocate();
        } else if (rate > 59 && maxW < 3080 && budgetTime > 3) {
          maxW = Math.min(3840, Math.floor(maxW * 1.1));
          allocate();
        }
        budgetTime = budgetFrames = 0;
      }
    }
  }
  try {
    acc += dt;
    while (acc >= 1 / 90) {
      step(1 / 90);
      acc -= 1 / 90;
    }
    sound();
    render(dt);
  } catch (e) {
    showError(e);
    return;
  }
  scheduleFrame();
}
glc.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  $('loading').hidden = false;
});
glc.addEventListener('webglcontextrestored', () => {
  try {
    initGl();
    $('loading').hidden = true;
    last = performance.now();
  } catch (e) {
    showError(e);
  }
});
async function boot() {
  if (!gl && !compat) {
    showError(new Error('Canvas unavailable'));
    return;
  }
  const first = save.route !== 'any' && openRoute(save.route) ? save.route : 'street';
  const startup = [first, 'cabin', 'vehicles', ...(first === 'street' ? ['market'] : [])];
  const assets = Promise.all(startup.map(loadAsset));
  if (gl) initGl();
  else makeSheen();
  await assets;
  newTrip();
  resize();
  seedStreams();
  S.fog = 0.38;
  S.plane = 0;
  ui();
  homeMessage();
  render(1 / 60);
  ready = true;
  $('loading').hidden = true;
  last = performance.now();
  scheduleFrame();
  for (const name of ['trees', 'temple', 'tunnel', ...Object.keys(PLACES), 'market', 'train']) {
    if (!images[name])
      try {
        await loadAsset(name);
      } catch (e) {
        console.warn(e);
      }
  }
}
boot().catch(showError);
