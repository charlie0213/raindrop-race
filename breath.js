'use strict';
// Inner-pane condensation has its own coverage mask. Erasing subtracts only
// existing moisture. A dry stroke can never be revealed by a later puff.
const breath = (() => {
  const mask = mk(),
    ctx = mask.getContext('2d');
  mask.width = mask.height = 1;
  const clouds = [];
  let lastUpdate = -Infinity,
    dirty = false,
    active = false,
    revision = 0;
  const duration = 48000,
    growth = 820;
  function reset() {
    clouds.length = 0;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, mask.width, mask.height);
    dirty = false;
    active = false;
    revision++;
  }
  function createPatch() {
    const c = mk();
    c.width = 512;
    c.height = 416;
    const g = c.getContext('2d');
    // Interpolate a small random lattice instead of hashing every pixel.
    const values = Float32Array.from({ length: 24 * 24 }, () => Math.random());
    function noise(x, y) {
      const u = x + 11,
        v = y + 11,
        i = Math.floor(u),
        j = Math.floor(v),
        k = i + 24 * j;
      const dx = smooth(0, 1, u - i),
        dy = smooth(0, 1, v - j);
      return (
        (values[k] * (1 - dx) + values[k + 1] * dx) * (1 - dy) +
        (values[k + 24] * (1 - dx) + values[k + 25] * dx) * dy
      );
    }
    const im = g.createImageData(c.width, c.height);
    for (let j = 0; j < c.height; j++)
      for (let i = 0; i < c.width; i++) {
        const x = i / 256 - 1,
          y = j / 208 - 1;
        const a = noise(x * 2.7, y * 2.7) - 0.5,
          b = noise(x * 9, y * 9) - 0.5;
        const d = Math.hypot(x * (1 - 0.09 * y), y) + 0.18 * a + 0.068 * b;
        const alpha = (1 - smooth(0.48, 1, d)) * (0.946 + 0.06 * b + 0.074 * (Math.random() - 0.5));
        const n = (j * c.width + i) * 4;
        im.data[n] = im.data[n + 1] = im.data[n + 2] = 255;
        im.data[n + 3] = 255 * alpha;
      }
    g.putImageData(im, 0, 0);
    return c;
  }
  function puff(x = S.W * 0.5, y = H * 0.445) {
    if (S.mode !== 'drive') return;
    wake();
    const c = createPatch();
    const radius = Math.min(S.W * 0.455, H * 0.385);
    if (clouds.length >= 8) clouds.shift();
    clouds.push({
      c,
      x: x / S.W,
      y: y / H,
      rx: radius / S.W,
      ry: (radius * 0.81) / H,
      born: performance.now(),
      fixed: false,
    });
    dirty = true;
    if (ac && au && save.sound) {
      const noise = ac.createBuffer(1, Math.ceil(ac.sampleRate * 0.86), ac.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++)
        data[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * Math.pow(i / data.length, 0.72)) ** 2;
      const source = ac.createBufferSource(),
        filter = ac.createBiquadFilter(),
        amp = ac.createGain();
      filter.type = 'bandpass';
      filter.frequency.value = 830;
      filter.Q.value = 0.6;
      amp.gain.value = 0.17;
      source.buffer = noise;
      source.connect(filter).connect(amp).connect(au.muffle);
      source.start();
    }
  }
  function bounds(p, now) {
    const t = p.fixed ? 1 : Math.min(1, (now - p.born) / growth);
    const scale = 1 - 0.86 * (1 - t) ** 3;
    return {
      x: p.x * S.W,
      y: p.y * H + p.ry * H * 0.19 * (1 - t),
      rx: p.rx * S.W * scale,
      ry: p.ry * H * scale,
    };
  }
  function draw(x0, y0, x1, y1) {
    const now = performance.now();
    for (const p of clouds) {
      if (now - p.born >= duration) continue;
      const { x, y, rx, ry } = bounds(p, now);
      if (
        Math.min(x0, x1) > x + rx + 12 ||
        Math.max(x0, x1) < x - rx - 12 ||
        Math.min(y0, y1) > y + ry + 12 ||
        Math.max(y0, y1) < y - ry - 12
      )
        continue;
      if (!p.fixed && now - p.born < 120) continue;
      if (!p.fixed) {
        // Freeze the live footprint at first contact so that the stroke
        // stays under the finger while the rest of the pane keeps moving.
        p.fixed = true;
        p.rx = rx / S.W;
        p.ry = ry / H;
        p.y = y / H;
      }
      const g = p.c.getContext('2d');
      g.save();
      g.scale(p.c.width / (2 * rx), p.c.height / (2 * ry));
      g.translate(rx - x, ry - y);
      g.globalCompositeOperation = 'destination-out';
      g.lineCap = 'round';
      const width = Math.min(18, Math.max(9, Math.min(S.W, H) * 0.035));
      for (const [k, a] of [
        [1.32, 0.14],
        [1.12, 0.34],
        [0.94, 0.94],
        [0.74, 1],
      ]) {
        g.lineWidth = width * k;
        g.strokeStyle = 'rgba(0,0,0,' + a + ')';
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        g.stroke();
      }
      g.restore();
      dirty = true;
    }
  }
  function update(now = performance.now()) {
    if (S.mode !== 'drive') {
      if (active || clouds.length) reset();
      return;
    }
    if (!clouds.length) return;
    while (clouds.length && now - clouds[0].born >= duration) {
      clouds.shift();
      dirty = true;
    }
    if (!clouds.length) {
      reset();
      return;
    }
    const w = Math.min(1920, Math.ceil(S.W * 1.4)),
      h = Math.ceil(H * 1.4);
    if (w !== mask.width || h !== mask.height) {
      mask.width = w;
      mask.height = h;
      dirty = true;
    }
    if (!dirty && now - lastUpdate < (now - clouds.at(-1).born < growth ? 12 : 100)) return;
    lastUpdate = now;
    dirty = false;
    ctx.setTransform(w / S.W, 0, 0, h / H, 0, 0);
    ctx.clearRect(0, 0, S.W, H);
    for (const p of clouds) {
      const age = now - p.born;
      const { x, y, rx, ry } = bounds(p, now);
      ctx.globalAlpha = (p.fixed ? 1 : smooth(0, 460, age)) * (1 - smooth(12000, duration, age));
      ctx.drawImage(p.c, x - rx, y - ry, rx * 2, ry * 2);
    }
    ctx.globalAlpha = 1;
    active = true;
    revision++;
  }
  return {
    puff,
    draw,
    reset,
    update,
    mask,
    get active() {
      return active;
    },
    get revision() {
      return revision;
    },
  };
})();
