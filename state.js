'use strict';
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const PLACES = {
  street: { road: '老街', name: '放學回家的路上', events: ['light', 'light', 'truck'], km: 0, traffic: 0.6 },
  field: { road: '田邊小路', name: '去阿嬤家的路上', events: ['train', 'truck'], km: 0, traffic: 0.25 },
  sea: {
    road: '濱海公路',
    name: '從海邊回來的路上',
    events: ['truck', 'tunnel', 'jam'],
    km: 0,
    traffic: 0.4,
  },
  viaduct: {
    road: '深夜高架橋',
    name: '看完夜景回家的路上',
    events: ['tunnel', 'jam', 'truck'],
    km: 0,
    traffic: 0.7,
  },
  highway: {
    road: '高速公路',
    name: '回老家的路上',
    events: ['tunnel', 'truck', 'jam'],
    km: 1.5,
    traffic: 0.6,
  },
  hill: { road: '山路', name: '全家出去玩的路上', events: ['tunnel', 'light'], km: 4, traffic: 0.25 },
  harbor: {
    road: '夜裡的港口',
    name: '去港邊吃消夜的路上',
    events: ['light', 'truck', 'jam'],
    km: 10,
    traffic: 0.5,
  },
};
function rngFrom(seed) {
  let a = seed >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.state = (v) => (v === undefined ? a : (a = v));
  return r;
}
/* ========== 可以調的數字(玻璃高度固定當作 600) ========== */
const T = {
  racers: 5,
  // 雨滴的物理:重量往下拉、玻璃黏住它、水的黏性讓它不會一直加速
  weight: 0.8, // 重力拉多用力(跟大小的平方成正比)
  grip: 124, // 玻璃黏住雨滴的力道，雨滴太輕就停住
  gripStart: 1.2, // 停住後要多用力才會再滑動
  inertia: 0.155, // 加速要花的時間
  film: 0.012, // 流過的地方留下多少水(會縮成一顆顆小水珠)
  rainFeed: 170, // 停住時，雨打進來讓它變大的速度
  beadArea: 2600, // 幾單位面積有一顆小水珠(越小越密)
  wander: 1.14, // 玻璃不平整，讓雨滴彎來彎去的程度
  tap: 0.5, // 輕敲玻璃能讓雨滴鬆開多少
  slant: 0.36, // 車開快時，側風把雨往後吹多斜
  headwind: 0.3, // 車開快時，風撐住雨滴的力道；煞車時這個力會突然消失
  maxTime: 32, // 超過這個秒數，雨變大，催大家到底
};
const NAMES = ['圓圓', '胖胖', '阿豆', '咚咚', '亮亮', '滾滾', '糖糖', '小米', '布丁', '泡泡'];
const H = 600,
  els = {},
  $ = (id) => els[id] || (els[id] = document.getElementById(id)),
  rnd = (a, b) => a + Math.random() * (b - a),
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
document.querySelectorAll('[id]').forEach((e) => {
  els[e.id] = e;
});
const glc = $('gl'),
  frame = $('frame'),
  tags = $('tags');
let view = window,
  maxW = 3840,
  quiet = false,
  scene = null;

const KEY = 'raindrop-race-v2';
let save = {
  plays: 0,
  wins: 0,
  km: 0,
  route: 'any',
  sound: true,
  radio: false,
  quality: 'auto',
  focusPlane: 'glass',
};
try {
  save = Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {});
} catch (e) {
  /* 存不了也能玩 */
}
const store = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch (e) {
    /* 同上 */
  }
};

const S = {
  mode: 'home',
  t: 0,
  clock: 0,
  W: 1000,
  beads: [],
  runs: [],
  racers: [],
  mine: null,
  ev: null,
  evAt: 0,
  speed: 1,
  dist: rnd(0, 2000),
  fog: 0.8,
  rain: 1,
  order: [],
  ptr: null,
  note: null,
  fade: 0,
  tapE: 1,
  burst: 0,
  focus: null,
};

/* ========== 畫面大小 ========== */
let glass = { x: 0, y: 0, w: 100, h: 100, r: 40 },
  U = 1,
  DS = 1,
  FS = 1;
const mk = () => document.createElement('canvas');
const dropC = mk(),
  microC = mk(),
  fogC = mk(),
  sceneC = mk(),
  oldC = mk(),
  og = oldC.getContext('2d');
const dg = dropC.getContext('2d'),
  mg = microC.getContext('2d'),
  fg = fogC.getContext('2d'),
  sg = sceneC.getContext('2d');
