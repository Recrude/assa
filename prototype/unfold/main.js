// 풀어보기(unfold) — 합성(synthesis)의 굽기 결과 위에 세운 촉각적 변주.
// 하나: 합쳐진 한 형태(<묶음>__<연산>.png)가 화면을 덮는다.
// 여럿: 그 묶음의 실제 작품들을 화면 가득 콘택트시트로 깐다(오프스크린 A).
// 커서가 닿는 원형 영역만 '하나'가 걷히고 '여럿'이 드러난다 — 떠나면 다시 한 형태로 녹는다.
// 런타임 합성 연산 0. manifest.json + 기존 합성 산출물만 읽음. 의존성 없음.

const $ = s => document.querySelector(s);
const canvas = $('#c');
const ctx = canvas.getContext('2d');

const COMPOSITE_BASE = '/prototype/synthesis/img'; // <subset>__<op>.png
const REVEAL_FRAC = 0.18;   // 원 반지름 = min(W,H) * 이 값
const EASE = 0.18;          // 커서 추종 보간
const DRIFT_IDLE_MS = 1400; // 이 시간 동안 포인터 정지 시 자동 부유 시작

let M = null;
const state = { subset: null, op: null };

// 디바이스 픽셀 좌표(=캔버스 내부 좌표). DPR 반영.
let W = 0, H = 0, DPR = 1;
const reveal = { x: 0, y: 0, tx: 0, ty: 0 }; // 현재/목표 중심
let pointerInside = false;
let lastMove = 0;
let driftT = Math.random() * 1000;

// ── 이미지 로딩 (그래시플: 실패해도 루프는 계속, 가능한 것만 그림) ──────────────
function loadImg(src) {
  return new Promise(resolve => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = src;
  });
}

// 오프스크린 레이어 A(여럿) — 작품들을 화면 비율의 콘택트시트로 한 번 굽는다.
// 캔버스 리사이즈/묶음 변경 시 재생성. 토큰으로 경쟁 상태 차단.
const works = { canvas: document.createElement('canvas'), ready: false, token: 0 };
let composite = { img: null, token: 0 };

async function loadComposite() {
  const key = `${state.subset}__${state.op}`;
  const token = ++composite.token;
  const img = await loadImg(`${COMPOSITE_BASE}/${key}.png`);
  if (token !== composite.token) return; // 더 최신 요청이 있음
  composite.img = img;
}

async function buildWorks() {
  const sub = M.subsets.find(s => s.key === state.subset);
  if (!sub) return;
  const token = ++works.token;
  works.ready = false;
  const imgs = (await Promise.all(sub.images.map(p => loadImg('/' + p)))).filter(Boolean);
  if (token !== works.token) return; // 묶음이 바뀌었음
  renderWorksGrid(imgs, token);
}

// 콘택트시트: 캔버스 비율에 맞춰 N칸을 거의 정사각 격자로 깔고, 각 칸을 cover로 채운다(빈틈 없음).
function renderWorksGrid(imgs, token) {
  if (W === 0 || H === 0) return;
  const wc = works.canvas;
  wc.width = W; wc.height = H;
  const g = wc.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  works._imgs = imgs;        // 리사이즈 시 재배치용 보관
  if (!imgs.length) { works.ready = true; return; }

  const N = imgs.length;
  const aspect = W / H;
  // 화면 비율을 고려해 칸이 가장 정사각에 가깝도록 열 수 선택.
  let cols = Math.max(1, Math.round(Math.sqrt(N * aspect)));
  let rows = Math.ceil(N / cols);
  while ((cols - 1) * rows >= N && cols > 1) cols--; // 빈 열 제거
  rows = Math.ceil(N / cols);

  const cw = W / cols, ch = H / rows;
  for (let i = 0; i < N; i++) {
    const r = Math.floor(i / cols), c = i % cols;
    drawCover(g, imgs[i], c * cw, r * ch, cw, ch);
  }
  // 마지막 줄이 덜 찼으면 남는 칸을 작품들로 되감아 채운다(빈 흰칸 방지).
  const filled = N;
  const total = cols * rows;
  for (let i = filled; i < total; i++) {
    const r = Math.floor(i / cols), c = i % cols;
    drawCover(g, imgs[i % N], c * cw, r * ch, cw, ch);
  }
  // 칸 구분 헤어라인 — 여럿임이 읽히도록.
  g.strokeStyle = '#fff';
  g.lineWidth = Math.max(1, DPR);
  for (let c = 1; c < cols; c++) { g.beginPath(); g.moveTo(c * cw, 0); g.lineTo(c * cw, H); g.stroke(); }
  for (let r = 1; r < rows; r++) { g.beginPath(); g.moveTo(0, r * ch); g.lineTo(W, r * ch); g.stroke(); }

  if (token === works.token) works.ready = true;
}

// object-fit: cover 와 동일하게 dst 영역을 가득 채우도록 src를 잘라 그린다.
function drawCover(g, im, dx, dy, dw, dh) {
  if (!im || !im.width) return;
  const s = Math.max(dw / im.width, dh / im.height);
  const sw = dw / s, sh = dh / s;
  const sx = (im.width - sw) / 2, sy = (im.height - sh) / 2;
  g.drawImage(im, sx, sy, sw, sh, dx, dy, dw, dh);
}

// object-fit: contain 으로 캔버스 중앙에 맞춰 그린다(하나 = 합성 PNG).
function drawContain(im) {
  const s = Math.min(W / im.width, H / im.height);
  const dw = im.width * s, dh = im.height * s;
  ctx.drawImage(im, (W - dw) / 2, (H - dh) / 2, dw, dh);
}

// ── 렌더 루프 ────────────────────────────────────────────────────────────────
function frame(now) {
  requestAnimationFrame(frame);
  if (W === 0 || H === 0) return;

  // 목표 중심: 포인터가 살아있으면 그쪽, 아니면 부드러운 자동 부유.
  const idle = !pointerInside || (now - lastMove) > DRIFT_IDLE_MS;
  if (idle) {
    driftT += 0.012;
    const cx = W / 2, cy = H / 2;
    const rx = W * 0.22, ry = H * 0.22;
    reveal.tx = cx + Math.cos(driftT) * rx + Math.cos(driftT * 0.37) * rx * 0.4;
    reveal.ty = cy + Math.sin(driftT * 0.8) * ry + Math.sin(driftT * 0.53) * ry * 0.4;
  }
  reveal.x += (reveal.tx - reveal.x) * EASE;
  reveal.y += (reveal.ty - reveal.y) * EASE;

  // 1) 하나 — 합쳐진 한 형태로 화면을 덮는다.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  if (composite.img) drawContain(composite.img);

  // 2) 커서가 닿는 원형 영역만 여럿(콘택트시트)으로 풀어 드러낸다.
  if (works.ready) {
    const radius = Math.min(W, H) * REVEAL_FRAC;
    ctx.save();
    ctx.beginPath();
    ctx.arc(reveal.x, reveal.y, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(works.canvas, 0, 0);
    ctx.restore();
    // 경계 헤어라인 — '여기서 풀린다'는 경계를 또렷이.
    ctx.beginPath();
    ctx.arc(reveal.x, reveal.y, radius, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(1, DPR);
    ctx.strokeStyle = '#111';
    ctx.stroke();
  }
}

// ── 리사이즈 (DPR 인지) ───────────────────────────────────────────────────────
function resize() {
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = Math.round(rect.width * DPR);
  H = Math.round(rect.height * DPR);
  canvas.width = W; canvas.height = H;
  // 중심 좌표가 비어있으면 가운데에서 시작.
  if (!reveal.x && !reveal.y) { reveal.x = reveal.tx = W / 2; reveal.y = reveal.ty = H / 2; }
  // 격자는 캔버스 픽셀 크기에 의존하므로 다시 굽는다.
  if (works._imgs) renderWorksGrid(works._imgs, works.token);
}

// ── 포인터 ────────────────────────────────────────────────────────────────────
function setTargetFromEvent(e) {
  const rect = canvas.getBoundingClientRect();
  reveal.tx = (e.clientX - rect.left) * DPR;
  reveal.ty = (e.clientY - rect.top) * DPR;
  pointerInside = true;
  lastMove = performance.now();
}
canvas.addEventListener('pointermove', setTargetFromEvent);
canvas.addEventListener('pointerdown', setTargetFromEvent);
canvas.addEventListener('pointerleave', () => { pointerInside = false; });

// ── 컨트롤 ────────────────────────────────────────────────────────────────────
function buildControls() {
  $('#subsets').innerHTML = M.subsets
    .map(s => `<a data-sub="${s.key}">${s.label} <span class="n">${s.count}</span></a>`).join('');
  $('#ops').innerHTML = M.ops.map(o => `<a data-op="${o.key}">${o.label}</a>`).join('');
  $('#subsets').querySelectorAll('a').forEach(a =>
    a.addEventListener('click', () => { if (state.subset === a.dataset.sub) return; state.subset = a.dataset.sub; onSubset(); }));
  $('#ops').querySelectorAll('a').forEach(a =>
    a.addEventListener('click', () => { if (state.op === a.dataset.op) return; state.op = a.dataset.op; onOp(); }));
}
function syncControls() {
  $('#subsets').querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.sub === state.subset));
  $('#ops').querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.op === state.op));
  updateCaption();
}
function updateCaption() {
  const sub = M.subsets.find(s => s.key === state.subset);
  const op = M.ops.find(o => o.key === state.op);
  if (!sub || !op) return;
  $('#caption').innerHTML =
    `<b>${sub.label}</b> ${sub.count}점이 <b>${op.label}</b>으로 합쳐진 한 형태 — 커서가 닿는 곳에서 여럿으로 풀린다.`;
}
function onSubset() { buildWorks(); loadComposite(); syncControls(); }
function onOp() { loadComposite(); syncControls(); }

// ── 시작 ──────────────────────────────────────────────────────────────────────
(async () => {
  try {
    M = await fetch('/prototype/synthesis/manifest.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
  } catch (e) {
    const m = $('#msg');
    m.hidden = false;
    m.textContent = 'manifest를 불러오지 못했습니다 (scripts/synthesis-bake.mjs 실행 필요).';
    return;
  }
  // 기본 묶음 = 홀려라(t0) 있으면, 없으면 첫 비'all' 묶음, 그것도 없으면 첫 묶음.
  const t0 = M.subsets.find(s => s.key === 't0');
  const nonAll = M.subsets.find(s => s.key !== 'all');
  state.subset = (t0 || nonAll || M.subsets[0]).key;
  // 기본 연산 = 중앙값(median) 있으면, 없으면 첫 연산.
  state.op = (M.ops.find(o => o.key === 'median') || M.ops[0]).key;

  buildControls();
  syncControls();

  if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
  window.addEventListener('resize', resize);
  resize();

  buildWorks();
  loadComposite();
  requestAnimationFrame(frame);
})();
