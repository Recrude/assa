// 글 — 안상수체 글자를 입자로 본다. 입자가 스프링으로 글자의 형을 붙들고, 평상시 은은히
// 숨 쉰다. 커서로 문지르면 흩어졌다(흩어진 = 자유로운 형) 놓으면 다시 글자로 모인다.
// 글자/획굵기를 바꾸면 입자가 새 형으로 모핑한다. (생성 타이포 — 폰트 테스터가 아니라 살아있는 형)

const $ = s => document.querySelector(s);
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const GLYPHS = ['안', '멋', '글', '한', '빛', 'ㅎ', 'ㅇ'];
const WEIGHTS = [{ w: 100, label: '가는' }, { w: 500, label: '중간' }, { w: 900, label: '굵은' }];
const MAXP = 6500;

const canvas = $('#cv');
const stage = canvas.parentElement;
const ctx = canvas.getContext('2d');
const off = document.createElement('canvas');
const octx = off.getContext('2d', { willReadFrequently: true });
let dpr = Math.min(2, devicePixelRatio || 1);

let state = { glyph: '안', weight: 900 };
let P = [];                 // {hx,hy, x,y, vx,vy, ph}
let cursor = { x: -1e4, y: -1e4, on: false };

// ── 글자 → 입자 홈좌표 ────────────────────────────────────────────────
function sampleGlyph(ch, weight) {
  const W = canvas.width, H = canvas.height;
  off.width = W; off.height = H;
  octx.clearRect(0, 0, W, H);
  const size = Math.min(W, H) * 0.72;
  octx.fillStyle = '#000';
  octx.textAlign = 'center';
  octx.textBaseline = 'middle';
  octx.font = `${weight} ${size}px Ahn, sans-serif`;
  octx.fillText(ch, W / 2, H / 2 + size * 0.02);

  const img = octx.getImageData(0, 0, W, H).data;
  // 커버리지에 맞춰 표본 간격 자동 — 글자 클수록 촘촘, MAXP 넘으면 성기게
  let step = Math.max(3, Math.round(4 * dpr));
  let homes = collect(img, W, H, step);
  while (homes.length > MAXP) { step += 1; homes = collect(img, W, H, step); }
  return homes;
}
function collect(img, W, H, step) {
  const out = [];
  for (let y = 0; y < H; y += step) {
    for (let x = 0; x < W; x += step) {
      if (img[(y * W + x) * 4 + 3] > 100) out.push([x, y]);   // 알파 > 100 = 글자 획
    }
  }
  return out;
}

function rebuild(morph) {
  const homes = sampleGlyph(state.glyph, state.weight);
  const next = [];
  const cx = canvas.width / 2, cy = canvas.height / 2;
  for (let i = 0; i < homes.length; i++) {
    const hx = homes[i][0], hy = homes[i][1];
    const old = morph && P[i];
    let x, y, vx = 0, vy = 0;
    if (old) { x = old.x; y = old.y; vx = old.vx; vy = old.vy; }   // 모핑: 현 위치에서 새 형으로
    else if (morph) { x = cx + (Math.random() - 0.5) * 40; y = cy + (Math.random() - 0.5) * 40; }
    else { x = hx; y = hy; }                                        // 초기엔 형으로 바로 시작
    next.push({ hx, hy, x, y, vx, vy, ph: (hx + hy) * 0.01 });
  }
  P = next;
}

// ── 입력 ─────────────────────────────────────────────────────────────
function toCanvas(e) {
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left) * (canvas.width / r.width), (e.clientY - r.top) * (canvas.height / r.height)];
}
canvas.addEventListener('pointermove', e => { const [x, y] = toCanvas(e); cursor.x = x; cursor.y = y; cursor.on = true; }, { passive: true });
canvas.addEventListener('pointerleave', () => { cursor.on = false; cursor.x = cursor.y = -1e4; });
canvas.addEventListener('pointerdown', e => {                  // 누르면 터짐
  const [x, y] = toCanvas(e);
  for (const p of P) {
    const dx = p.x - x, dy = p.y - y, d2 = dx * dx + dy * dy, d = Math.sqrt(d2) + 1;
    const f = Math.min(60, 90000 / d2);
    p.vx += dx / d * f; p.vy += dy / d * f;
  }
});

function resize() {
  dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(stage.clientWidth * dpr);
  canvas.height = Math.round(stage.clientHeight * dpr);
  rebuild(false);
}
new ResizeObserver(resize).observe(stage);

// ── 토글 바 ──────────────────────────────────────────────────────────
function buildBars() {
  $('#glyphs').innerHTML = GLYPHS.map(g => `<a data-g="${g}" style="font-family:Ahn">${g}</a>`).join(' ');
  $('#weights').innerHTML = WEIGHTS.map(w => `<a data-w="${w.w}">${w.label}</a>`).join(' ');
  $('#glyphs').querySelectorAll('a').forEach(a => a.addEventListener('click', () => { state.glyph = a.dataset.g; rebuild(true); mark(); }));
  $('#weights').querySelectorAll('a').forEach(a => a.addEventListener('click', () => { state.weight = +a.dataset.w; rebuild(true); mark(); }));
}
function mark() {
  $('#glyphs').querySelectorAll('a').forEach(a => a.classList.toggle('active', a.dataset.g === state.glyph));
  $('#weights').querySelectorAll('a').forEach(a => a.classList.toggle('active', +a.dataset.w === state.weight));
  $('#cap').innerHTML = `<b>${state.glyph}</b> · 안상수체 ${WEIGHTS.find(w => w.w === state.weight).label} · ${P.length}점`;
}

// ── 루프 ─────────────────────────────────────────────────────────────
const R = 95;                       // 커서 반발 반경(CSS px)
function simulate() {
  const t = performance.now() / 1000;
  const Rp = R * dpr, R2 = Rp * Rp;
  const k = 0.055, damp = 0.86, amb = REDUCE ? 0 : 1.1 * dpr;
  for (const p of P) {
    // 평상시 은은한 호흡
    const hx = p.hx + (amb ? Math.sin(t * 1.3 + p.ph) * amb : 0);
    const hy = p.hy + (amb ? Math.cos(t * 1.1 + p.ph) * amb : 0);
    // 형으로 당기는 스프링
    p.vx += (hx - p.x) * k; p.vy += (hy - p.y) * k;
    // 커서 반발 — 흩어짐
    if (cursor.on) {
      const dx = p.x - cursor.x, dy = p.y - cursor.y, d2 = dx * dx + dy * dy;
      if (d2 < R2 && d2 > 0.01) {
        const dist = Math.sqrt(d2), f = (1 - dist / Rp) * 7 * dpr;
        p.vx += dx / dist * f; p.vy += dy / dist * f;
      }
    }
    p.vx *= damp; p.vy *= damp;
    p.x += p.vx; p.y += p.vy;
  }
}
function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#111';
  const r = 1.6 * dpr, d = r * 2;
  for (const p of P) ctx.fillRect(p.x - r, p.y - r, d, d);
}
function frame() { requestAnimationFrame(frame); simulate(); draw(); }

// ── 시작 ─────────────────────────────────────────────────────────────
(async () => {
  try {
    await Promise.all(WEIGHTS.map(w => document.fonts.load(`${w.w} 200px Ahn`)));
    await document.fonts.ready;
  } catch (e) { /* 폰트 로드 실패해도 fallback로 진행 */ }
  buildBars();
  resize();
  mark();
  $('#loading').hidden = true;
  frame();
})();
