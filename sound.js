'use strict';
/* ========== 聲音:全部由程式即時合成 ==========
   雨聲走「雨」這條線，進隧道時會變悶並加上回音；收音機是另一條線，可以開關 */
let ac = null,
  au = null;
function wake() {
  if (ac) {
    if (save.sound && ac.state === 'suspended') ac.resume();
    return;
  }
  if (!save.sound) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ac = new AC();
  const sr = ac.sampleRate,
    buf = ac.createBuffer(1, sr * 4, sr),
    d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const ir = ac.createBuffer(2, sr * 2.4, sr);
  for (let c = 0; c < 2; c++) {
    const q = ir.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < q.length; i++) {
      lp += (Math.random() * 2 - 1 - lp) * 0.35;
      q[i] = lp * Math.pow(1 - i / q.length, 2.6);
    }
  }
  const gain = (v, to) => {
    const g = ac.createGain();
    g.gain.value = v;
    if (to) g.connect(to);
    return g;
  };
  const filt = (type, f, q, to) => {
    const b = ac.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    b.connect(to);
    return b;
  };
  const out = gain(0.72, ac.destination),
    room = ac.createConvolver(),
    roomIn = gain(0, room);
  room.buffer = ir;
  room.connect(out);
  const muffle = filt('lowpass', 16000, 0.4, out);
  muffle.connect(roomIn);
  const noise = (type, f, q, to) => {
    const s = ac.createBufferSource(),
      g = gain(0, to),
      b = filt(type, f, q, g);
    s.buffer = buf;
    s.loop = true;
    s.connect(b);
    s.start(0, Math.random() * 3);
    return g.gain;
  };
  const band = gain(0, out),
    top = filt('lowpass', 1900, 0.7, band),
    radio = filt('highpass', 260, 0.6, top); // 老車收音機:只剩中間的音
  au = {
    out,
    muffle,
    roomIn,
    band,
    radio,
    hiss: noise('bandpass', 2600, 0.4, muffle),
    drum: noise('lowpass', 520, 0.3, muffle),
    road: noise('lowpass', 120, 0.8, muffle),
    tyre: noise('bandpass', 330, 0.7, muffle),
    wip: noise('bandpass', 620, 1.2, muffle),
    pud: noise('bandpass', 1500, 0.5, muffle),
    hum: noise('bandpass', 1300, 0.6, band),
    wipeAt: 0,
    pudAt: 6,
    tick: 0,
    pat: 0,
    bar: 0,
    n: 0,
  };
}
function plink(f, v, dly = 0) {
  if (!ac || quiet || !save.sound) return;
  const t = ac.currentTime + dly,
    o = ac.createOscillator(),
    g = ac.createGain();
  o.frequency.setValueAtTime(f * 1.25, t);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(v, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0005, t + 0.3);
  o.connect(g).connect(au.muffle);
  o.start(t);
  o.stop(t + 0.32);
}
function puff(p, v, up, down) {
  if (!ac || quiet || !save.sound) return;
  const t = ac.currentTime;
  p.cancelScheduledValues(t);
  p.setTargetAtTime(v, t, up);
  p.setTargetAtTime(0, t + up * 3, down);
}
function splash() {
  if (au) {
    puff(au.pud, 0.3, 0.07, 0.4);
    puff(au.wip, 0.35, 0.05, 0.3);
    au.wipeAt = S.clock + 2.5;
  }
}
function chime() {
  [523, 659, 784].forEach((f, i) => {
    plink(f, 0.1, i * 0.28);
    plink(f * 2, 0.025, i * 0.28);
  });
}
function sound() {
  if (!ac || !save.sound) return;
  const t = ac.currentTime,
    e = S.ev,
    tun = e && e.type === 'tunnel' && e.k > 0.06 && e.k < 0.92,
    r = S.rain,
    sp = S.speed;
  au.muffle.frequency.setTargetAtTime(tun ? 620 : 16000, t, tun ? 0.12 : 0.04);
  au.roomIn.gain.setTargetAtTime(tun ? 1.5 : 0, t, tun ? 0.2 : 0.1);
  au.hiss.setTargetAtTime(0.04 * r, t, 0.1);
  au.drum.setTargetAtTime(0.13 * Math.min(2, r), t, 0.1);
  au.road.setTargetAtTime(0.1 + sp * 0.26 + (tun ? 0.5 : 0), t, 0.25);
  au.tyre.setTargetAtTime(sp * sp * (tun ? 0.16 : 0.05), t, 0.3);
  if (r > 0.5 && S.clock > au.pat) {
    au.pat = S.clock + rnd(0.04, 0.3) / r;
    plink(rnd(260, 900), rnd(0.008, 0.03));
  }
  if (S.clock > au.wipeAt) {
    au.wipeAt = S.clock + 3;
    if (r > 0.5) {
      au.wip.setTargetAtTime(0.055, t, 0.12);
      au.wip.setTargetAtTime(0, t + 0.42, 0.1);
    }
  }
  if (S.clock > au.pudAt) {
    au.pudAt = S.clock + rnd(7, 18);
    if (sp > 0.6 && !tun) {
      puff(au.pud, 0.13, 0.1, 0.35);
      fillMicro(60);
    }
  } // 輾過積水
  if (e && S.clock > au.tick) {
    if (e.type === 'light' && e.k < 0.84) {
      au.tick = S.clock + 0.357;
      S.tk = !S.tk;
      plink(S.tk ? 1900 : 1400, 0.035);
    }
    if (e.type === 'train') {
      au.tick = S.clock + 0.4545;
      S.tk = !S.tk;
      plink(S.tk ? 740 : 620, 0.07);
      if (e.k > 0.25 && e.k < 0.75) au.road.setTargetAtTime(0.7, t, 0.1);
    }
  }
  au.band.gain.setTargetAtTime(save.radio ? 0.8 : 0, t, 0.2);
  au.hum.setTargetAtTime(save.radio ? (tun ? 0.13 : 0.006) : 0, t, 0.15);
  au.radio.frequency.setTargetAtTime(tun ? 900 : 260, t, 0.2);
}
/* 收音機裡慢慢的曲子:和弦固定輪流，旋律隨機挑音 */
const CHORDS = [
  [41, 57, 60, 64, 67],
  [40, 55, 59, 62, 67],
  [38, 53, 57, 60, 64],
  [43, 53, 57, 59, 64],
  [36, 52, 55, 59, 62],
  [45, 55, 60, 64, 67],
  [38, 53, 57, 60, 65],
  [43, 53, 58, 62, 65],
];
function note(m, t, len, v, type) {
  const o = ac.createOscillator(),
    g = ac.createGain(),
    f = 440 * Math.pow(2, (m - 69) / 12);
  o.type = type;
  o.frequency.value = f;
  o.detune.setValueAtTime(rnd(-9, 9), t);
  o.detune.linearRampToValueAtTime(rnd(-9, 9), t + len);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(v, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0006, t + len);
  o.connect(g).connect(au.radio);
  o.start(t);
  o.stop(t + len + 0.05);
}
function radioTick() {
  if (!ac || !save.radio || !save.sound || ac.state !== 'running') return;
  const beat = 60 / 70,
    bar = beat * 4;
  if (au.bar < ac.currentTime) au.bar = ac.currentTime + 0.1;
  while (au.bar < ac.currentTime + 3) {
    const c = CHORDS[au.n++ % CHORDS.length],
      t = au.bar;
    note(c[0] + 12, t, bar * 0.8, 0.2, 'triangle');
    note(c[0] + 12, t + beat * 2.5, beat * 1.4, 0.13, 'triangle');
    for (const [b, v] of [
      [0, 0.075],
      [1.5, 0.05],
      [3, 0.045],
    ])
      c.slice(1).forEach((m, i) => note(m, t + b * beat + i * 0.018, beat * 2.4, v, 'triangle'));
    for (let i = 0; i < 8; i++)
      if (Math.random() < 0.36)
        note(
          [72, 74, 76, 79, 81][Math.floor(Math.random() * 5)],
          t + ((i + (i % 2 ? 0.12 : 0)) * beat) / 2,
          beat * 1.6,
          0.07,
          'sine',
        );
    au.bar += bar;
  }
}
setInterval(radioTick, 500);
