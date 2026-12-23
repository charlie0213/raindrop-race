'use strict';
/* ========== 路線、公里數、專注車程、小窗 ========== */
const KM_PER_SEC = 0.02,
  openRoute = (p) => save.km >= PLACES[p].km;
function addKm(v) {
  const was = Object.keys(PLACES).filter(openRoute);
  save.km += v;
  store();
  return Object.keys(PLACES)
    .filter((p) => openRoute(p) && !was.includes(p))
    .map((p) => PLACES[p].road);
}
const km = (v) => v.toFixed(1) + ' 公里';

function drawSheet() {
  $('odo').textContent = '已經開了 ' + km(save.km);
  for (const b of $('roads').children) {
    const p = b.dataset.p,
      ok = p === 'any' || openRoute(p);
    b.disabled = !ok;
    b.setAttribute('aria-pressed', save.route === p);
    b.querySelector('small').textContent = ok
      ? ''
      : '再開 ' + km(Math.ceil((PLACES[p].km - save.km) * 10) / 10);
  }
  for (const b of $('mins').children) b.setAttribute('aria-pressed', +b.dataset.m === mins);
}

function startFocus() {
  closeSheet();
  wake();
  S.racers = [];
  tags.textContent = '';
  S.mine = null;
  S.ev = null;
  S.note = null;
  newTrip(true);
  S.mode = 'drive';
  S.ptr = null;
  fg.clearRect(0, 0, fogC.width, fogC.height);
  breath.reset();
  S.t = 0;
  S.evAt = rnd(12, 25);
  S.focus = { from: Date.now(), end: Date.now() + mins * 60000, mins, paid: 0 };
  ui();
  focusTick();
}
function focusTick() {
  const f = S.focus;
  if (!f) return;
  const now = clamp(Date.now(), f.from, f.end),
    s = Math.ceil((f.end - now) / 1000),
    due = ((now - f.from) / 1000) * KM_PER_SEC;
  if (due - f.paid > 0.2 || !s) {
    addKm(due - f.paid);
    f.paid = due;
  }
  if (s) {
    say(`還有 ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, '按「哈氣」或長按車窗，在霧上畫畫');
    return;
  }
  S.focus = null;
  chime();
  toPick();
  say(`${f.mins} 分鐘到了，休息一下`, '挑一滴雨，看它們賽跑');
}
function stopFocus() {
  const f = S.focus;
  if (!f) return;
  addKm(Math.max(0, ((Math.min(Date.now(), f.end) - f.from) / 1000) * KM_PER_SEC - f.paid));
  S.focus = null;
  toPick();
}
setInterval(focusTick, 500);

/* 一直浮在最上面的小窗(Chrome 和 Edge 電腦版才有) */

async function popOut() {
  if (view !== window) {
    view.close();
    return;
  }
  try {
    const w = await window.documentPictureInPicture.requestWindow({ width: 480, height: 320 });
    for (const sheet of document.styleSheets) {
      try {
        const style = w.document.createElement('style');
        style.textContent = Array.from(sheet.cssRules, (r) => r.cssText).join('\n');
        w.document.head.append(style);
      } catch {
        const link = w.document.createElement('link');
        link.rel = 'stylesheet';
        link.href = sheet.href;
        w.document.head.append(link);
      }
    }
    w.document.title = '車窗雨滴賽跑';
    w.document.body.append($('stage'));
    view = w;
    $('away').hidden = false;
    closeSheet();
    resize();
    ui();
    listen(w);
    scheduleFrame();
    w.addEventListener('pagehide', () => {
      document.body.prepend($('stage'));
      view = window;
      $('away').hidden = true;
      resize();
      ui();
      scheduleFrame();
    });
  } catch (e) {
    say('這個瀏覽器開不了小窗', '可以把視窗縮小，放在螢幕角落');
  }
}
function ui() {
  const m = S.mode;
  syncControls();
  $('go').hidden = m === 'pick' || m === 'race';
  $('goText').textContent = m === 'end' ? '下一段路' : m === 'drive' ? '提早下車' : '上車';
  $('go').classList.toggle('soft', m === 'drive');
  $('road').hidden = m === 'race' || m === 'drive';
  $('pop').hidden = !('documentPictureInPicture' in window) || (m === 'race' && view === window);
  $('pop').setAttribute('aria-pressed', view !== window);
  $('snd').setAttribute('aria-pressed', save.sound);
  $('radio').setAttribute('aria-pressed', !!save.radio);
}

/* ========== 操作 ========== */
const at = (e) => ({ x: (e.clientX - glass.x) / U, y: (e.clientY - glass.y) / U });
glc.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || e.button !== 0) return;
  const p = at(e);
  S.ptr = { ...p, lx: p.x, ly: p.y, x0: p.x, y0: p.y, far: 0, id: e.pointerId };
  if (S.mode === 'drive') {
    const held = S.ptr;
    view.setTimeout(() => {
      if (S.mode === 'drive' && S.ptr === held && held.far <= 5 && $('sheet').hidden) {
        held.breathed = true;
        breath.puff(held.x, held.y);
      }
    }, 450);
  }
  try {
    glc.setPointerCapture(e.pointerId);
  } catch (x) {
    /* 沒關係 */
  }
});
glc.addEventListener('pointermove', (e) => {
  const p = S.ptr;
  if (p && e.pointerId === p.id) {
    Object.assign(p, at(e));
    p.far = Math.max(p.far, Math.hypot(p.x - p.x0, p.y - p.y0));
    if (p.far > 5) {
      if (S.mode === 'drive') breath.draw(p.lx, p.ly, p.x, p.y);
      else finger(p.lx, p.ly, p.x, p.y);
      p.lx = p.x;
      p.ly = p.y;
    }
  }
});
glc.addEventListener('contextmenu', (e) => {
  if (S.mode === 'drive') e.preventDefault();
});
$('breathe').onclick = () => breath.puff();
glc.addEventListener('pointerup', (e) => {
  if (e.pointerId !== S.ptr?.id) return;
  const p = S.ptr;
  S.ptr = null;
  if (!p || p.breathed || p.far > 5) return;
  wake();
  if (S.mode === 'pick') pickBead(p.x, p.y);
  else tap(p.x, p.y);
}); // 沒有滑動就是輕敲，有滑動就是在霧上畫畫
glc.addEventListener('pointercancel', (e) => {
  if (e.pointerId === S.ptr?.id) S.ptr = null;
});
function listen(w) {
  w.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeSheet();
      setClear(false);
    } else if (!$('sheet').hidden || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    else if (e.key === ' ' && e.target.tagName !== 'BUTTON' && S.mine && S.mode === 'race') {
      e.preventDefault();
      tap(S.mine.x, S.mine.y);
    } else if (S.mode === 'pick' && e.key >= '1' && e.key <= '5') pick(e.key - 1);
  });
  w.addEventListener('resize', () => queueResize());
}
listen(window);
$('go').onclick = () => {
  wake();
  if (S.mode === 'drive') {
    stopFocus();
    return;
  }
  if (S.mode === 'end') newTrip();
  toPick();
};
$('snd').onclick = () => {
  save.sound = !save.sound;
  store();
  ui();
  if (save.sound) wake();
  else if (ac) ac.suspend();
};
$('radio').onclick = () => {
  save.radio = !save.radio;
  if (save.radio) save.sound = true;
  store();
  ui();
  wake();
  if (au) au.bar = 0;
};
$('road').onclick = () => ($('sheet').hidden ? openSheet() : closeSheet());
$('close').onclick = () => closeSheet();
$('focus').onclick = startFocus;
$('pop').onclick = popOut;
document.addEventListener('visibilitychange', () => {
  if (ac) document.hidden && !S.focus && view === window ? ac.suspend() : save.sound && ac.resume();
});
