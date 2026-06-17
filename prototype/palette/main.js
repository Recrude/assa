// 팔레트 — 작품을 '색'으로만 환원한다. 각 셀은 한 작품의 지배색(dominantColors)을
// 비율대로 쌓은 가로 띠 묶음. 전체 페이지는 색 팔레트들의 quilt가 된다.
// 안상수 전작 대부분은 무채색(흑백)이라 회색 띠가 압도하고, 드물게 유채색이 튄다 — 그 대비가 핵심.
// 데이터: /data/works.json + /data/visual.json. 이미지 URL = '/' + work.image.local.

const WORKS = '/data/works.json';
const VISUAL = '/data/visual.json';

const els = {
  quilt: document.getElementById('quilt'),
  status: document.getElementById('status'),
  count: document.getElementById('count'),
  chroma: document.getElementById('chroma'),
  preview: document.getElementById('preview'),
  previewImg: document.getElementById('preview-img'),
  previewCap: document.getElementById('preview-cap'),
};

let items = [];           // { id, title, ym, img, colors:[{rgb,ratio}], hue, lum, sat }
let order = 'id';

// ─── 색 변환 ─────────────────────────────────────────────
// avgRGB(0–255) → HSL. 지배색 비율 형식의 모호함을 피하려 직접 계산.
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
// 지각 명도(Rec.709). avgLuminance가 있으면 그걸 쓰고, 없으면 여기서 계산.
const lum709 = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

// ─── 데이터 ──────────────────────────────────────────────
async function load() {
  const [works, visual] = await Promise.all([
    fetch(WORKS).then(r => { if (!r.ok) throw new Error('works ' + r.status); return r.json(); }),
    fetch(VISUAL).then(r => { if (!r.ok) throw new Error('visual ' + r.status); return r.json(); }),
  ]);

  items = works.map(w => {
    const v = visual[w.id] || {};
    // dominantColors 우선, 없으면 avgRGB 하나로 폴백.
    let raw = Array.isArray(v.dominantColors) && v.dominantColors.length
      ? v.dominantColors
      : (v.avgRGB ? [{ rgb: v.avgRGB, ratio: 1 }] : null);
    if (!raw) raw = [{ rgb: [153, 153, 153], ratio: 1 }]; // 색 정보 자체가 없을 때(#999)

    const colors = raw
      .filter(c => Array.isArray(c.rgb) && c.rgb.length >= 3)
      .map(c => ({ rgb: c.rgb.slice(0, 3), ratio: typeof c.ratio === 'number' ? c.ratio : 0 }));
    // ratio 합이 0이면(=비율 정보 없음) 균등 분배.
    const sum = colors.reduce((a, c) => a + c.ratio, 0);
    if (sum <= 0) colors.forEach(c => { c.ratio = 1 / colors.length; });

    const rgb = v.avgRGB || [153, 153, 153];
    const [hue, sat] = rgb2hsl(rgb[0], rgb[1], rgb[2]);
    const lum = typeof v.avgLuminance === 'number' ? v.avgLuminance : lum709(rgb[0], rgb[1], rgb[2]);

    return {
      id: w.id,
      title: w.title || '—',
      ym: w.yearMonth || '',
      local: w.image && w.image.local ? w.image.local : null,
      colors, hue, sat, lum,
    };
  });
}

// ─── 정렬 ────────────────────────────────────────────────
// 색상 정렬: 무채색(채도 낮음)을 한쪽에 모으고 — 그래야 드문 유채색이 띠로 뭉쳐 도드라진다 —
// 유채색은 색상환 순으로. 일종의 step-sort.
const ACHROMA = 0.15; // 이 채도 미만이면 무채색 취급
function sortItems(arr, mode) {
  const a = [...arr];
  if (mode === 'hue') {
    a.sort((x, y) => {
      const gx = x.sat < ACHROMA, gy = y.sat < ACHROMA;
      if (gx && gy) return x.lum - y.lum;            // 무채색끼리는 어두운→밝은
      if (gx) return -1;                              // 무채색 먼저(왼쪽 위)
      if (gy) return 1;
      if (x.hue !== y.hue) return x.hue - y.hue;      // 유채색은 색상환
      return y.sat - x.sat;
    });
  } else if (mode === 'lum') {
    a.sort((x, y) => x.lum - y.lum || x.hue - y.hue); // 어두운→밝은
  } else {
    a.sort((x, y) => x.id.localeCompare(y.id));       // 작품순(기본)
  }
  return a;
}

// ─── 셀 만들기 ───────────────────────────────────────────
function cellHTML(it) {
  // 지배색을 비율대로 가로 띠로 쌓는다. flex-grow로 셀을 가득 채움.
  const bands = it.colors.map(c => {
    const [r, g, b] = c.rgb;
    const grow = Math.max(c.ratio, 0.001);
    return `<span class="band" style="flex:${grow.toFixed(4)} 0 0;background:rgb(${r},${g},${b})"></span>`;
  }).join('');
  return bands;
}

function render() {
  const arr = sortItems(items, order);
  const frag = document.createDocumentFragment();
  for (const it of arr) {
    const cell = document.createElement('a');
    cell.className = 'cell';
    cell.href = `/prototype/sort/work.html?id=${encodeURIComponent(it.id)}&ds=ahn`;
    cell.dataset.id = it.id;
    cell.setAttribute('aria-label', `${it.title} ${it.ym} — 색 팔레트`);
    cell.innerHTML = cellHTML(it);
    frag.appendChild(cell);
  }
  els.quilt.replaceChildren(frag);
}

// ─── 커서 옆 미리보기 ───────────────────────────────────
const byId = id => items.find(i => i.id === id);
let curId = null;

function showPreview(it) {
  if (curId === it.id) return;
  curId = it.id;
  els.previewImg.removeAttribute('src');
  if (it.local) {
    els.previewImg.alt = it.title;
    els.previewImg.src = '/' + it.local;
  } else {
    els.previewImg.alt = '';
  }
  els.previewCap.innerHTML =
    `<div>${it.title}</div><div class="ym">${it.ym}</div>`;
  els.preview.classList.add('on');
  els.preview.setAttribute('aria-hidden', 'false');
}
function hidePreview() {
  curId = null;
  els.preview.classList.remove('on');
  els.preview.setAttribute('aria-hidden', 'true');
}
function movePreview(e) {
  const pad = 16, pw = els.preview.offsetWidth || 200, ph = els.preview.offsetHeight || 260;
  let x = e.clientX + pad, y = e.clientY + pad;
  if (x + pw > window.innerWidth) x = e.clientX - pad - pw;   // 오른쪽 넘치면 왼쪽으로
  if (y + ph > window.innerHeight) y = e.clientY - pad - ph;  // 아래 넘치면 위로
  els.preview.style.left = Math.max(0, x) + 'px';
  els.preview.style.top = Math.max(0, y) + 'px';
}

function wireQuilt() {
  // 이벤트 위임: 셀 단위 호버/이동.
  els.quilt.addEventListener('mouseover', e => {
    const cell = e.target.closest('.cell');
    if (cell) { const it = byId(cell.dataset.id); if (it) showPreview(it); }
  });
  els.quilt.addEventListener('mousemove', movePreview);
  els.quilt.addEventListener('mouseleave', hidePreview);
  // 키보드 포커스에도 미리보기(접근성). 위치는 셀 옆.
  els.quilt.addEventListener('focusin', e => {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    const it = byId(cell.dataset.id); if (!it) return;
    showPreview(it);
    const r = cell.getBoundingClientRect();
    movePreview({ clientX: r.right, clientY: r.top });
  });
  els.quilt.addEventListener('focusout', hidePreview);
}

// ─── 정렬 버튼 ───────────────────────────────────────────
function setOrder(next) {
  order = next;
  document.querySelectorAll('.ord').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.order === order)));
  if (location.hash.slice(1) !== order) location.hash = order;
  render();
}
function wireControls() {
  document.querySelectorAll('.ord').forEach(b =>
    b.addEventListener('click', () => setOrder(b.dataset.order)));
  window.addEventListener('hashchange', () => {
    const h = location.hash.slice(1);
    if (['hue', 'lum', 'id'].includes(h) && h !== order) setOrder(h);
  });
}

// ─── 시작 ────────────────────────────────────────────────
(async () => {
  try {
    await load();
  } catch (err) {
    els.status.textContent = '색 데이터를 불러올 수 없습니다. (data/works.json · data/visual.json 확인)';
    return;
  }
  if (!items.length) { els.status.textContent = '표시할 작품이 없습니다.'; return; }

  const chromatic = items.filter(i => i.sat >= ACHROMA).length;
  els.count.textContent = `${items.length}점`;
  els.chroma.textContent = `유채색 ${chromatic} · 무채색 ${items.length - chromatic}`;

  const h = location.hash.slice(1);
  if (['hue', 'lum', 'id'].includes(h)) order = h;
  document.querySelectorAll('.ord').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.order === order)));

  render();
  wireQuilt();
  wireControls();
})();
