// 던지기 — 작품을 물리 바디로. 집어서 던지면 날아가 부딪히고 쌓인다. 만짐·놀이.
// matter.js(전역 Matter)로 물리, 직접 캔버스에 작품 이미지를 바디 위치/각도로 그린다.

import { DATASETS, loadDataset } from '../datasets.js';

const M = window.Matter;
if (!M) { document.querySelector('#loading').textContent = 'matter.js 로드 실패'; throw new Error('no matter'); }
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const CAP = 70;            // 던질 작품 수 상한(초과 시 균등 표본)
const $ = s => document.querySelector(s);

const canvas = $('#cv');
const stage = canvas.parentElement;
const ctx = canvas.getContext('2d');
let dpr = Math.min(2, devicePixelRatio || 1);

const engine = M.Engine.create();
engine.gravity.y = 1;
const world = engine.world;

let walls = [];
function buildWalls() {
  if (walls.length) M.Composite.remove(world, walls);
  const W = canvas.width, H = canvas.height, t = 400;
  const opt = { isStatic: true, restitution: 0.2, friction: 0.6 };
  walls = [
    M.Bodies.rectangle(W / 2, H + t / 2 - 2, W + 2 * t, t, opt),   // 바닥
    M.Bodies.rectangle(-t / 2 + 2, H / 2, t, H * 3, opt),          // 좌
    M.Bodies.rectangle(W + t / 2 - 2, H / 2, t, H * 3, opt),       // 우
    M.Bodies.rectangle(W / 2, -H - t / 2, W + 2 * t, t, opt),      // 천장(높이 위)
  ];
  M.Composite.add(world, walls);
}

let bodies = [];          // { body, img, w, h, rgb }
function clearBodies() {
  for (const b of bodies) M.Composite.remove(world, b.body);
  bodies = [];
}

function makeBodies(items) {
  clearBodies();
  const W = canvas.width, H = canvas.height;
  const target = Math.round(92 * dpr);                 // 작품 기준 높이(px)
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const ar = Math.min(2.0, Math.max(0.5, it.aspect || 1));
    const h = target, w = target * ar;
    const x = W * (0.12 + 0.76 * ((i + 0.5) / items.length)) + (i % 2 ? 12 : -12);
    const y = -((i * 0.7) % 6 + 0.5) * h - 20;          // 화면 위에서 비처럼 떨어뜨림
    const body = M.Bodies.rectangle(x, y, w, h, {
      restitution: 0.25, friction: 0.5, frictionAir: 0.012, chamfer: { radius: 2 },
    });
    M.Body.setAngle(body, (i * 137.5 % 40 - 20) * Math.PI / 180);
    M.Composite.add(world, body);
    const rec = { body, img: null, w, h, rgb: it.rgb || [180,180,180] };
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => { rec.img = im; };
    im.src = it.image;
    bodies.push(rec);
  }
}

function spill() {   // 다시 쏟기 — 위로 올려 다시 떨어뜨림
  const W = canvas.width;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i].body;
    M.Body.setPosition(b, { x: W * (0.1 + 0.8 * Math.random()), y: -bodies[i].h * (1 + Math.random() * 5) });
    M.Body.setVelocity(b, { x: (Math.random() - 0.5) * 6, y: 0 });
    M.Body.setAngularVelocity(b, (Math.random() - 0.5) * 0.2);
  }
}

// ── 마우스/터치 드래그 ────────────────────────────────────────────────
const mouse = M.Mouse.create(canvas);
mouse.pixelRatio = 1;   // 월드 좌표를 디바이스 px로 두므로 1. (Matter: pos = clientX·(canvas.width/clientWidth)·pixelRatio)
const mc = M.MouseConstraint.create(engine, { mouse, constraint: { stiffness: 0.2, render: { visible: false } } });
M.Composite.add(world, mc);
M.Events.on(mc, 'startdrag', () => canvas.classList.add('grabbing'));
M.Events.on(mc, 'enddrag', () => canvas.classList.remove('grabbing'));

function resize() {
  dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(stage.clientWidth * dpr);
  canvas.height = Math.round(stage.clientHeight * dpr);
  buildWalls();
}
new ResizeObserver(resize).observe(stage);

// ── 데이터셋 토글 ─────────────────────────────────────────────────────
function buildDsBar() {
  $('#ds-list').innerHTML = DATASETS.map(d => `<a data-slug="${d.slug}">${d.label}</a>`).join('  ');
  $('#ds-list').querySelectorAll('a').forEach(a => a.addEventListener('click', () => switchDataset(a.dataset.slug)));
}
let slug = 'ahn';
function markActive(s) { $('#ds-list').querySelectorAll('a').forEach(a => a.classList.toggle('active', a.dataset.slug === s)); }
async function switchDataset(s) {
  if (slug === s && bodies.length) return;
  slug = s; markActive(s); $('#loading').hidden = false;
  try {
    let items = await loadDataset(s);
    if (!items.length) { $('#loading').textContent = '이미지가 있는 작품이 없습니다'; return; }
    if (items.length > CAP) { const step = items.length / CAP; items = Array.from({ length: CAP }, (_, i) => items[Math.floor(i * step)]); }
    makeBodies(items);
    const ds = DATASETS.find(d => d.slug === s);
    $('#cap').innerHTML = `<b>${ds.label}</b> ${bodies.length}점 — 집어서 던져보세요`;
  } catch (e) { $('#loading').textContent = '불러오기 실패'; console.error(e); return; }
  $('#loading').hidden = true;
}

$('#spill').addEventListener('click', spill);
$('#grav').addEventListener('click', () => {
  engine.gravity.y = engine.gravity.y ? 0 : 1;
  $('#grav').textContent = engine.gravity.y ? '중력 끄기' : '중력 켜기';
});

// ── 렌더 루프 ────────────────────────────────────────────────────────
function frame() {
  requestAnimationFrame(frame);
  if (!REDUCE) M.Engine.update(engine, 1000 / 60);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const b of bodies) {
    const p = b.body.position, a = b.body.angle;
    ctx.save();
    ctx.translate(p.x, p.y); ctx.rotate(a);
    if (b.img) ctx.drawImage(b.img, -b.w / 2, -b.h / 2, b.w, b.h);
    else { ctx.fillStyle = `rgb(${b.rgb[0]},${b.rgb[1]},${b.rgb[2]})`; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); }
    ctx.lineWidth = 1 * dpr; ctx.strokeStyle = '#111';
    ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
    ctx.restore();
  }
}

// ── 시작 ─────────────────────────────────────────────────────────────
buildDsBar();
resize();
frame();
switchDataset('ahn');
