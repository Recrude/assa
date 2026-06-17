// 렌즈 — 같은 작품 묶음을 여러 배열로 본다. 캔버스 위에서 부드럽게 재배치(morph).
// "인간이 만든 분류"가 아니라 "작품이 가진 값"(색·명도·복잡도·크기·시간·시리즈)으로 스스로 조직.
// 데이터: /data/works.json + /data/visual.json (50점 stand-in, 태그된 1000점 들어오면 그대로 확장).

const PAD = 56;
let DATA = { works: [], visual: {} };
let items = [];
let cv, ctx, W = 0, H = 0, DPR = 1;
let state = { lens: '격자' };
let mouse = { x: -1, y: -1, on: false };
let hovered = null;

// ─── 색 변환: avgRGB(0–255) → HSL. avgHSL 포맷 모호성 피하려 직접 계산 ──────
function rgb2hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  const l = (max + min) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  return [h, s, l];
}

async function load() {
  const [w, v] = await Promise.all([
    fetch('/data/works.json').then(r => r.json()),
    fetch('/data/visual.json').then(r => r.json()),
  ]);
  DATA = { works: w, visual: v };
  items = w.map(o => {
    const vv = v[o.id] || {};
    const rgb = vv.avgRGB || [136, 136, 136];
    const [h, s, l] = rgb2hsl(rgb[0], rgb[1], rgb[2]);
    const ar = Math.min(3, Math.max(1 / 3, vv.aspectRatio || ((vv.width && vv.height) ? vv.width / vv.height : 1)));
    const img = new Image();
    const loc = o.image?.local;
    if (loc) { img.src = '/' + loc; }
    const it = {
      id: o.id, meta: o, img, loaded: false, ar,
      rgb: `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`,
      hue: h, sat: s, light: l,
      lum: vv.avgLuminance ?? l,
      edge: vv.edgeDensity ?? 0,
      date: (o.year || 0) * 12 + (o.month || 0),
      area: (o.size?.widthCm || 50) * (o.size?.heightCm || 50),
      series: o.series || '·',
      x: 0, y: 0, s: 0, tx: 0, ty: 0, ts: 40,
    };
    img.onload = () => { it.loaded = true; };
    return it;
  });
  // 진입 시 화면 중앙에서 퍼지는 느낌
  items.forEach(it => { it.x = W / 2 + (Math.random() - 0.5) * 40; it.y = H / 2 + (Math.random() - 0.5) * 40; it.s = 4; });
}

// ─── 정규화 헬퍼 ─────────────────────────────────────────
const ext = (arr, f) => { let lo = Infinity, hi = -Infinity; for (const it of arr) { const v = f(it); if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; };
const norm = (v, lo, hi) => hi > lo ? (v - lo) / (hi - lo) : 0.5;

// ─── 렌즈 정의 ───────────────────────────────────────────
const LENSES = {
  '격자': { note: 'ID 순 격자 — 출발점', axis: '', layout: gridLayout },
  '시간': { note: '시기 → · 시리즈별 가로 띠', axis: 'x  시기(연·월) →', layout: timeLayout },
  '색':   { note: '무채색은 왼쪽 회색 띠, 유채색은 색상환', axis: 'x  색상(hue) →   ·   y  밝기 ↑', layout: colorLayout },
  '명도×복잡': { note: '밝을수록 오른쪽, 복잡할수록 위', axis: 'x  명도 →   ·   y  엣지(복잡도) ↑', layout: featureLayout },
  '크기': { note: '실제 면적 비례', axis: '크기 = 실제 cm 면적', layout: sizeLayout },
  '무리': { note: '시리즈로 뭉침', axis: '', layout: clusterLayout },
};
const drawW = () => W - PAD * 2, drawH = () => H - PAD * 2;

function gridLayout() {
  const arr = [...items].sort((a, b) => a.id.localeCompare(b.id));
  const n = arr.length, aspect = drawW() / drawH();
  const cols = Math.max(1, Math.round(Math.sqrt(n * aspect)));
  const cell = Math.min(drawW() / cols, drawH() / Math.ceil(n / cols));
  arr.forEach((it, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    it.tx = PAD + c * cell + cell / 2;
    it.ty = PAD + r * cell + cell / 2;
    it.ts = cell * 0.84;
  });
}

function timeLayout() {
  const [lo, hi] = ext(items, it => it.date);
  const series = [...new Set(items.map(it => it.series))].sort();
  const lane = drawH() / series.length;
  const byKey = {};
  items.forEach(it => {
    const li = series.indexOf(it.series);
    const k = it.series + ':' + it.date;
    byKey[k] = (byKey[k] || 0);
    const stack = byKey[k]++; // 같은 시기·시리즈 겹치면 살짝 위로
    it.tx = PAD + norm(it.date, lo, hi) * drawW();
    it.ty = PAD + li * lane + lane / 2 - stack * 16;
    it.ts = Math.min(54, lane * 0.7);
  });
}

function colorLayout() {
  const grey = items.filter(it => it.sat < 0.12).sort((a, b) => a.light - b.light);
  const col = items.filter(it => it.sat >= 0.12);
  const band = drawW() * 0.14;
  grey.forEach((it, i) => {
    const per = Math.max(1, Math.floor((grey.length) ** 0.5 * 0.7));
    it.tx = PAD + (i % 3) * (band / 3) + band / 6;
    it.ty = PAD + (1 - it.light) * drawH() * 0.0 + (i / grey.length) * drawH();
    it.ts = 34;
  });
  col.forEach(it => {
    it.tx = PAD + band + 24 + (it.hue / 360) * (drawW() - band - 24);
    it.ty = PAD + (1 - it.light) * drawH();
    it.ts = 46;
  });
}

function featureLayout() {
  const [eLo, eHi] = ext(items, it => it.edge);
  items.forEach(it => {
    it.tx = PAD + it.lum * drawW();
    it.ty = PAD + (1 - norm(it.edge, eLo, eHi)) * drawH();
    it.ts = 42;
  });
}

function sizeLayout() {
  const arr = [...items].sort((a, b) => b.area - a.area);
  const [, hi] = ext(items, it => it.area);
  const scale = it => 28 + Math.sqrt(it.area / hi) * 96; // 28~124px
  // 행 흐름 배치
  let x = PAD, y = PAD, rowH = 0;
  arr.forEach(it => {
    const s = scale(it);
    if (x + s > W - PAD) { x = PAD; y += rowH + 16; rowH = 0; }
    it.tx = x + s / 2; it.ty = y + s / 2; it.ts = s;
    x += s + 16; rowH = Math.max(rowH, s);
  });
}

function clusterLayout() {
  const series = [...new Set(items.map(it => it.series))].sort();
  const cols = Math.ceil(Math.sqrt(series.length));
  const rows = Math.ceil(series.length / cols);
  const cw = drawW() / cols, ch = drawH() / rows;
  series.forEach((sName, si) => {
    const group = items.filter(it => it.series === sName);
    const gc = si % cols, gr = Math.floor(si / cols);
    const cx = PAD + gc * cw + cw / 2, cy = PAD + gr * ch + ch / 2;
    const gcols = Math.max(1, Math.round(Math.sqrt(group.length)));
    const cell = Math.min(cw, ch) * 0.8 / Math.max(gcols, Math.ceil(group.length / gcols));
    group.forEach((it, i) => {
      const c = i % gcols, r = Math.floor(i / gcols);
      const gw = gcols * cell, gh = Math.ceil(group.length / gcols) * cell;
      it.tx = cx - gw / 2 + c * cell + cell / 2;
      it.ty = cy - gh / 2 + r * cell + cell / 2 + 10;
      it.ts = cell * 0.82;
    });
  });
}

function relayout() { (LENSES[state.lens].layout)(); }

// ─── 렌더 루프 ───────────────────────────────────────────
function fit(it, box) {
  // box 정사각 안에 비율 보존
  let w, h;
  if (it.ar >= 1) { w = box; h = box / it.ar; } else { h = box; w = box * it.ar; }
  return [w, h];
}

function frame() {
  ctx.clearRect(0, 0, W, H);
  for (const it of items) {
    it.x += (it.tx - it.x) * 0.16;
    it.y += (it.ty - it.y) * 0.16;
    it.s += (it.ts - it.s) * 0.16;
    const [w, h] = fit(it, it.s);
    const x = it.x - w / 2, y = it.y - h / 2;
    if (it.loaded) {
      ctx.drawImage(it.img, x, y, w, h);
    } else {
      ctx.fillStyle = it.rgb; ctx.fillRect(x, y, w, h);
    }
  }
  // 호버 강조 — 위에 테두리
  if (hovered) {
    const [w, h] = fit(hovered, hovered.s + 8);
    ctx.strokeStyle = '#111'; ctx.lineWidth = 1;
    ctx.strokeRect(hovered.x - w / 2, hovered.y - h / 2, w, h);
  }
  requestAnimationFrame(frame);
}

// ─── 호버/클릭 히트테스트 ────────────────────────────────
function hitTest(mx, my) {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    const [w, h] = fit(it, Math.max(it.s, 18));
    if (mx >= it.x - w / 2 && mx <= it.x + w / 2 && my >= it.y - h / 2 && my <= it.y + h / 2) return it;
  }
  return null;
}

function setupPointer() {
  const tip = document.getElementById('tip');
  cv.addEventListener('mousemove', e => {
    const r = cv.getBoundingClientRect();
    mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.on = true;
    hovered = hitTest(mouse.x, mouse.y);
    if (hovered) {
      const m = hovered.meta;
      tip.innerHTML = `<b>${m.title || '—'}</b><br><span>${m.yearMonth || ''} · ${m.series || ''} · ${m.type || ''}</span><br><span>${(m.material || '').slice(0, 28)}</span>`;
      tip.classList.add('on');
      const tx = Math.min(e.clientX - r.left + 14, W - 250);
      const ty = Math.min(e.clientY - r.top + 14, H - 80);
      tip.style.left = tx + 'px'; tip.style.top = ty + 'px';
      cv.style.cursor = 'pointer';
    } else { tip.classList.remove('on'); cv.style.cursor = 'default'; }
  });
  cv.addEventListener('mouseleave', () => { mouse.on = false; hovered = null; tip.classList.remove('on'); });
  cv.addEventListener('click', () => {
    if (hovered) location.href = `../sort/work.html?id=${encodeURIComponent(hovered.id)}&ds=ahn`;
  });
}

// ─── 렌즈 버튼 ───────────────────────────────────────────
function buildLensList() {
  const ul = document.getElementById('lens-list');
  ul.innerHTML = Object.keys(LENSES).map(k => `<li data-lens="${k}"${k === state.lens ? ' class="active"' : ''}>${k}</li>`).join('');
  ul.querySelectorAll('li').forEach(li => li.addEventListener('click', () => setLens(li.dataset.lens)));
}

function setLens(key) {
  if (!LENSES[key]) return;
  state.lens = key;
  document.querySelectorAll('#lens-list li').forEach(o => o.classList.toggle('active', o.dataset.lens === key));
  document.getElementById('lens-note').textContent = LENSES[key].note;
  document.getElementById('axis').textContent = LENSES[key].axis;
  location.hash = encodeURIComponent(key);
  relayout();
}

// ─── 캔버스 사이즈 ───────────────────────────────────────
function resize() {
  const r = cv.parentElement.getBoundingClientRect();
  W = r.width; H = r.height; DPR = window.devicePixelRatio || 1;
  cv.width = W * DPR; cv.height = H * DPR;
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  relayout();
}

(async () => {
  cv = document.getElementById('field');
  ctx = cv.getContext('2d');
  const r = cv.parentElement.getBoundingClientRect();
  W = r.width; H = r.height;
  await load();
  const fromHash = decodeURIComponent(location.hash.slice(1));
  if (LENSES[fromHash]) state.lens = fromHash;
  buildLensList();
  document.getElementById('lens-note').textContent = LENSES[state.lens].note;
  document.getElementById('axis').textContent = LENSES[state.lens].axis;
  resize();
  window.addEventListener('resize', () => { clearTimeout(window._rz); window._rz = setTimeout(resize, 120); });
  window.addEventListener('hashchange', () => {
    const h = decodeURIComponent(location.hash.slice(1));
    if (LENSES[h] && h !== state.lens) setLens(h);
  });
  setupPointer();
  frame();
})();
