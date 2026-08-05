// 정렬 프로토타입

const DATASET_CONF = {
  ahn:    { works: '../../data/works.json',                              visual: '../../data/visual.json' },
  sm:     { works: '../../data/masters/sulki-min/works.json',            visual: '../../data/masters/sulki-min/visual.json' },
  jp2:    { works: '../../data/masters/jinandpark/works.json',           visual: '../../data/masters/jinandpark/visual.json' },
  hk:     { works: '../../data/masters/hongxkim/works.json',             visual: '../../data/masters/hongxkim/visual.json' },
  ep:     { works: '../../data/masters/everyday/works.json',             visual: '../../data/masters/everyday/visual.json' },
  typo:   { works: '../../data/masters/typo-masters/works.json',         visual: '../../data/masters/typo-masters/visual.json' },
  yokoo:  { works: '../../data/masters/yokoo-tadanori/works.json',       visual: '../../data/masters/yokoo-tadanori/visual.json' },
  jp:     { works: '../../data/masters/japanese-design/works.json',      visual: '../../data/masters/japanese-design/visual.json' },
  prints: { works: '../../data/masters/moma-prints/works.json',          visual: '../../data/masters/moma-prints/visual.json' },
  tg:     { works: '../../data/masters/tgposters/works.json',            visual: '../../data/masters/tgposters/visual.json' },
};

const AXES = [
  { key: 'id',     label: 'ID',     layout: 'gallery'  },
  { key: 'title',  label: '제목',   layout: 'gallery'  },
  { key: 'date',   label: '시기',   layout: 'gallery'  },
  { key: 'type',   label: '종류',   layout: 'gallery', sub: 'auto' },
  { key: 'series', label: '시리즈', layout: 'gallery', sub: 'auto' },
  { key: 'area',   label: '면적',   layout: 'physical' },
  { key: 'lum',    label: '명도',   layout: 'gallery'  },
  { key: 'hue',    label: '색상',   layout: 'gallery'  },
  { key: 'sat',    label: '채도',   layout: 'gallery'  },
  { key: 'domLum', label: '주색',   layout: 'gallery'  },
];

const SORTERS = {
  id:     (a, b) => a.id.localeCompare(b.id),
  title:  (a, b) => (a.title || '').localeCompare(b.title || '', 'ko'),
  date:   (a, b) => a._date - b._date,
  type:   (a, b) => (a.type || '').localeCompare(b.type || '') || a.id.localeCompare(b.id),
  series: (a, b) => (a.series || '').localeCompare(b.series || '') || a.id.localeCompare(b.id),
  area:   (a, b) => a._area - b._area,
  lum:    (a, b) => a._lum - b._lum,
  hue:    (a, b) => a._hue - b._hue,
  sat:    (a, b) => a._sat - b._sat,
  domLum: (a, b) => a._domLum - b._domLum,
};

let WORKS = [];
let state = { dataset: 'ahn', axis: 'id', dir: 'asc', grid: 'rope', filter: { type: null, series: null } };

const clampAR = ar => Math.min(3, Math.max(1/3, ar || 1));

// 기록은 있고 사진 파일만 없는 작품은 깨진 이미지 아이콘 대신 기록된 외곽선만 남긴다.
// 자리를 지우면 치수 기록이 있다는 사실까지 사라지므로 크기는 그대로 둔다.
const MISSING_IMAGE =
  "this.removeAttribute('src');(this.closest('.work')||this).classList.add('no-image')";

// L3 — Scroll-mapped progress 모델 (D052·D055).
//   progress 0~1 단일 변수로 줌·이동 동시 보간 + rAF 기반 부드러운 따라옴(target → current).
//   wheel은 target만 갱신, 매 frame current가 target으로 부드럽게 lerp → trackpad jitter·step 사라짐
const L3 = {
  progress: 0,
  target: 0,
  scaleStart: 8,
  scaleFit: 2,
  pxpercm: 8,
  scrollLeft: 0,
  totalCm: 0,
  animating: false,
};
const lerp = (a, b, t) => a + (b - a) * t;
const easing = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

function defaultPhysicalSize(idx) {
  // 데이터셋에 widthCm/heightCm가 없는 작품을 위한 임의 비례 — 인덱스 기반 결정적 분포
  const seed = idx * 9301 + 49297;
  const r = (seed % 233280) / 233280;
  const w = 30 + r * 70;             // 30~100 cm
  const h = 30 + ((seed >> 4) % 233280) / 233280 * 70;
  return { widthCm: Math.round(w), heightCm: Math.round(h) };
}

async function load(datasetKey) {
  const conf = DATASET_CONF[datasetKey];
  const [works, visual] = await Promise.all([
    fetch(conf.works).then(r => r.json()),
    fetch(conf.visual).then(r => r.json()),
  ]);
  WORKS = works.map((w, i) => {
    const v = visual[w.id] || {};
    const dom = (v.dominantColors || [])[0]?.rgb;
    let widthCm  = w.size?.widthCm  || 0;
    let heightCm = w.size?.heightCm || 0;
    // 안상수 데이터셋은 치수가 기록 자체이므로 지어내지 않는다. 없으면 0으로 두어
    // 실제 크기 배치에서 빠진다. 대조용 마스터 데이터셋만 임의 비례를 받는다.
    if (datasetKey !== 'ahn' && (!widthCm || !heightCm)) {
      const fallback = defaultPhysicalSize(i + datasetKey.charCodeAt(0) * 31);
      if (!widthCm)  widthCm  = fallback.widthCm;
      if (!heightCm) heightCm = fallback.heightCm;
    }
    return {
      ...w, v,
      _date:    (w.year || 0) * 100 + (w.month || 0),
      _width:   widthCm,
      _height:  heightCm,
      _area:    widthCm * heightCm,
      _lum:     v.avgLuminance ?? 0,
      _hue:     v.avgHSL?.[0] ?? 0,
      _sat:     v.avgHSL?.[1] ?? 0,
      _domLum:  dom ? (0.299*dom[0] + 0.587*dom[1] + 0.114*dom[2]) / 255 : 0,
      // type/series는 enrich-moma로 정규화됨 (Classification / artist)
    };
  });
}

function uniqueValues(key) {
  const set = new Set(WORKS.map(w => w[key]).filter(Boolean));
  return [...set].sort();
}

// filter는 axis가 그 axis(type/series)일 때만 적용. 다른 axis 보면 ignored.
// 즉 종류·시리즈 안에서의 *서브 정렬*로만 의미를 갖고, 다른 정렬축에 따라붙지 않음.
function visibleWorks() {
  let arr = [...WORKS];
  if (state.axis === 'type'   && state.filter.type)   arr = arr.filter(w => w.type === state.filter.type);
  if (state.axis === 'series' && state.filter.series) arr = arr.filter(w => w.series === state.filter.series);
  return arr;
}

const sorted = () => {
  const cmp = SORTERS[state.axis] || SORTERS.id;
  const arr = visibleWorks().sort(cmp);
  return state.dir === 'desc' ? arr.reverse() : arr;
};

const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// 그리드 모드별 렌더 — 같은 sorted() 결과를 다른 spatial 어법으로
function renderGallery() {
  const arr = sorted();
  if (state.grid === 'rows')    return renderRows(arr);
  if (state.grid === 'masonry') return renderMasonryGrid(arr);
  if (state.grid === 'size')    return renderSizeFree(arr);
  return renderRope(arr);
}

const tileImg = (w, styleAttr) =>
  `<img class="tile" src="../../${w.image.local}" alt="${escapeHtml(w.title || '')}" data-id="${w.id}" loading="lazy" onerror="${MISSING_IMAGE}"${styleAttr ? ' style="' + styleAttr + '"' : ''}>`;

// 빨래줄: 너비 통일·높이 가변·top 정렬
function renderRope(arr) {
  return arr.map(w => {
    const ar = clampAR(w.v?.aspectRatio || ((w.v?.width && w.v?.height) ? w.v.width / w.v.height : 1));
    return tileImg(w, `aspect-ratio:${ar.toFixed(3)}`);
  }).join('');
}

// 행 정렬(justified rows): 각 행마다 높이 균일, 가로 폭 꽉 채움
function renderRows(arr) {
  const stage = document.getElementById('stage');
  const viewport = Math.max(320, stage.clientWidth - 32);
  const gap = 8;
  const targetH = Math.min(220, Math.max(140, viewport / 8));
  const rows = [];
  let row = [], sumAr = 0;
  for (const w of arr) {
    const ar = clampAR(w.v?.aspectRatio || 1);
    row.push({ w, ar });
    sumAr += ar;
    if (sumAr * targetH + gap * (row.length - 1) >= viewport) {
      const avail = viewport - gap * (row.length - 1);
      rows.push({ items: row, h: avail / sumAr });
      row = []; sumAr = 0;
    }
  }
  if (row.length) {
    const avail = viewport - gap * (row.length - 1);
    rows.push({ items: row, h: Math.min(targetH * 1.3, avail / sumAr) });
  }
  return rows.map(r =>
    `<div class="row" style="height:${r.h.toFixed(1)}px">` +
    r.items.map(it => tileImg(it.w, `width:${(it.ar * r.h).toFixed(1)}px;height:${r.h.toFixed(1)}px`)).join('') +
    `</div>`
  ).join('');
}

// 마손리: CSS multi-column으로 자동 packing. tile은 column-width 100%, aspect-ratio로 높이 결정
function renderMasonryGrid(arr) {
  return arr.map(w => {
    const ar = clampAR(w.v?.aspectRatio || 1);
    return tileImg(w, `aspect-ratio:${ar.toFixed(3)}`);
  }).join('');
}

// 실제 크기: 작품의 cm 사이즈를 pxpercm으로 스케일, flex wrap, top 정렬
function renderSizeFree(arr) {
  // 가장 큰 작품 폭이 viewport의 70%를 넘지 않도록 동적 pxpercm
  const stage = document.getElementById('stage');
  const viewport = Math.max(320, stage.clientWidth - 32);
  const filtered = arr.filter(w => w._width > 0 && w._height > 0);
  const maxW = filtered.length ? Math.max(...filtered.map(w => w._width)) : 100;
  const pxpercm = Math.max(0.6, Math.min(4, (viewport * 0.7) / maxW));
  return filtered.map(w => {
    const wPx = (w._width * pxpercm).toFixed(0);
    const hPx = (w._height * pxpercm).toFixed(0);
    return tileImg(w, `width:${wPx}px;height:${hPx}px`);
  }).join('');
}


function snapPositions(stageEl) {
  const m = new Map();
  stageEl.querySelectorAll('.tile').forEach(el => {
    const r = el.getBoundingClientRect();
    m.set(el.dataset.id, { x: r.left, y: r.top });
  });
  return m;
}
function flipFromPrev(stageEl, prev) {
  if (!prev) return;
  stageEl.querySelectorAll('.tile').forEach(el => {
    const id = el.dataset.id;
    const old = prev.get(id);
    if (!old) return;
    const r = el.getBoundingClientRect();
    const dx = old.x - r.left, dy = old.y - r.top;
    if (dx === 0 && dy === 0) return;
    el.style.transform = `translate(${dx}px, ${dy}px)`;
    el.style.transition = 'none';
    requestAnimationFrame(() => {
      el.style.transform = '';
      el.style.transition = '';
    });
  });
}

function renderPhysical() {
  const arr = sorted().filter(w => w._width > 0 && w._height > 0);
  const works = arr.map(w => {
    const wPx = `calc(${w._width} * var(--pxpercm) * 1px)`;
    const hPx = `calc(${w._height} * var(--pxpercm) * 1px)`;
    return `<div class="work" data-id="${w.id}" style="width:${wPx}; height:${hPx}"><img src="../../${w.image.local}" alt="" loading="lazy" onerror="${MISSING_IMAGE}"></div>`;
  }).join('');
  const totalCm = arr.reduce((s, w) => s + w._width, 0) + Math.max(0, arr.length - 1) * 6 + 100;
  const tickCount = Math.ceil(totalCm / 50);
  const ticks = Array.from({ length: tickCount }, (_, i) => `<div class="ruler-tick">${i * 50}cm</div>`).join('');
  return `
    <div class="scale-line">${works}</div>
    <div class="ruler"><div class="ruler-track">${ticks}</div></div>
  `;
}

// progress·viewport·콘텐츠 cm으로부터 scaleStart / scaleFit 두 끝값 산출
function l3Init() {
  const arr = visibleWorks().filter(w => w._width > 0);
  if (!arr.length) { L3.totalCm = 0; return; }
  const stage = document.getElementById('stage');
  const viewport = Math.max(320, stage.clientWidth - 32);
  L3.totalCm = arr.reduce((s, w) => s + w._width, 0) + Math.max(0, arr.length - 1) * 6;
  // scaleFit: 전체 콘텐츠가 viewport에 정확히 들어가는 pxpercm
  L3.scaleFit = Math.max(0.3, viewport / L3.totalCm);
  // scaleStart: 가장 큰 작품이 viewport의 ~85%가 되는 큰 줌 (작품 강조)
  const maxW = Math.max(...arr.map(w => w._width));
  L3.scaleStart = Math.max(L3.scaleFit * 1.5, viewport * 0.85 / maxW);
}

// progress(0~1) → pxpercm·scrollLeft 동시 보간. 줌과 가로 이동이 단일 변수로 묶임.
function l3Apply() {
  const t = easing(Math.max(0, Math.min(1, L3.progress)));
  L3.pxpercm = lerp(L3.scaleStart, L3.scaleFit, t);
  // scroll 가능 거리는 *현재 pxpercm 기반* 콘텐츠 폭 기반
  const stage = document.getElementById('stage');
  const viewport = Math.max(320, stage.clientWidth - 32);
  const contentPx = L3.totalCm * L3.pxpercm;
  const overshoot = Math.max(0, contentPx - viewport);
  // progress가 끝(1)이면 모든 작품이 viewport에 들어가므로 scrollLeft = 0
  // progress가 시작(0)이면 큰 줌 → 가로로 모두 펼쳐져 max scroll
  L3.scrollLeft = lerp(overshoot, 0, t);
  document.documentElement.style.setProperty('--pxpercm', L3.pxpercm.toFixed(3));
  const line = stage.querySelector('.scale-line');
  const track = stage.querySelector('.ruler-track');
  if (line)  line.style.transform  = `translateX(${-L3.scrollLeft}px)`;
  if (track) track.style.transform = `translateX(${-L3.scrollLeft}px)`;
}

// 휠 = target progress 가속·감속. current progress는 rAF로 부드럽게 따라감.
function l3OnWheel(e) {
  e.preventDefault();
  const dy = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
  L3.target = Math.max(0, Math.min(1, L3.target + dy * 0.0009));
  l3StartAnim();
}

// rAF 보간 — current progress가 target으로 매 frame 12% 진행 → 자연 따라옴 (drag 효과)
function l3Tick() {
  const diff = L3.target - L3.progress;
  if (Math.abs(diff) < 0.0008) {
    L3.progress = L3.target;
    L3.animating = false;
    l3Apply();
    return;
  }
  L3.progress += diff * 0.12;
  l3Apply();
  requestAnimationFrame(l3Tick);
}
function l3StartAnim() {
  if (L3.animating) return;
  L3.animating = true;
  requestAnimationFrame(l3Tick);
}

let l3Wheel = null;
function attachL3() {
  if (l3Wheel) return;
  l3Wheel = l3OnWheel;
  document.getElementById('stage').addEventListener('wheel', l3Wheel, { passive: false });
}
function detachL3() {
  if (!l3Wheel) return;
  document.getElementById('stage').removeEventListener('wheel', l3Wheel);
  l3Wheel = null;
}

const currentLayout = () => AXES.find(a => a.key === state.axis)?.layout || 'gallery';

function render(opts = {}) {
  const stage = document.getElementById('stage');
  const layout = currentLayout();
  const wasPhysical = document.body.classList.contains('layout-physical');

  document.body.className = 'layout-' + layout + (layout === 'gallery' ? ' grid-' + state.grid : '');

  if (wasPhysical && layout !== 'physical') detachL3();
  if (layout === 'physical') { L3.progress = 0; L3.target = 0; L3.animating = false; }

  let prev = null;
  if (layout === 'gallery' && opts.flip) prev = snapPositions(stage);

  if (layout === 'gallery') stage.innerHTML = renderGallery();
  else if (layout === 'physical') {
    stage.innerHTML = renderPhysical();
    l3Init();
    l3Apply();
    attachL3();
  }

  if (layout === 'gallery' && prev) flipFromPrev(stage, prev);

  renderSortList();
  document.getElementById('count').textContent = visibleWorks().length;
}

function renderSortList() {
  const list = document.getElementById('sort-list');
  const items = [];
  for (const a of AXES) {
    const active = a.key === state.axis;
    const dir = active ? (state.dir === 'asc' ? '↑' : '↓') : '';
    items.push(`<li class="axis${active ? ' active' : ''}" data-key="${a.key}"><span class="lab">${a.label}</span><span class="dir">${dir}</span></li>`);

    const subKey = a.sub ? a.key : null;
    // sub는 그 axis가 active일 때만 노출 — 다른 axis로 가면 sub 자체가 보이지 않음 (filter는 무시)
    const showSub = subKey && active;
    if (showSub) {
      const vals = a.sub === 'auto' ? uniqueValues(a.key) : a.sub;
      const cur = state.filter[a.key];
      items.push(`<li class="sub all${!cur ? ' active' : ''}" data-filter="${a.key}" data-val="">·</li>`);
      for (const v of vals) {
        items.push(`<li class="sub${cur === v ? ' active' : ''}" data-filter="${a.key}" data-val="${escapeHtml(v)}">${escapeHtml(v)}</li>`);
      }
    }
  }
  list.innerHTML = items.join('');
  bindSortClicks();
}

function bindSortClicks() {
  document.querySelectorAll('#sort-list .axis').forEach(el => {
    el.addEventListener('click', () => {
      const newAxis = el.dataset.key;
      if (newAxis === state.axis) state.dir = state.dir === 'asc' ? 'desc' : 'asc';
      else { state.axis = newAxis; state.dir = 'asc'; }
      render({ flip: currentLayout() === 'gallery' });
      writeHash();
    });
  });
  document.querySelectorAll('#sort-list .sub').forEach(el => {
    el.addEventListener('click', () => {
      const k = el.dataset.filter;
      const v = el.dataset.val || null;
      const prev = snapPositions(document.getElementById('stage'));
      state.filter[k] = v;
      render({ flip: false });
      const stage = document.getElementById('stage');
      if (currentLayout() === 'gallery') flipFromPrev(stage, prev);
      writeHash();
    });
  });
}

async function switchDataset(key) {
  if (state.dataset === key) return;
  state.dataset = key;
  state.filter = { type: null, series: null };
  const sel = document.getElementById('dataset-select');
  if (sel.value !== key) sel.value = key;
  await load(key);
  render({ flip: false });
  writeHash();
}

function buildControls() {
  document.getElementById('dataset-select').addEventListener('change', e => {
    switchDataset(e.target.value);
  });
  document.getElementById('grid-select').addEventListener('change', e => {
    state.grid = e.target.value;
    render({ flip: currentLayout() === 'gallery' });
    writeHash();
  });
  document.getElementById('stage').addEventListener('click', e => {
    const el = e.target.closest('[data-id]');
    if (el) location.href = `work.html?id=${encodeURIComponent(el.dataset.id)}&ds=${encodeURIComponent(state.dataset)}`;
  });
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (currentLayout() === 'physical') {
        l3Init();
        l3Apply();
      } else if (state.grid === 'rows' || state.grid === 'size') {
        render({ flip: false });
      }
    }, 100);
  });
}

function readHash() {
  // #ds:axis.dir~grid
  const m = location.hash.match(/^#(?:([a-z0-9]+):)?([a-zA-Z]+)(?:\.(asc|desc))?(?:~([a-z]+))?$/);
  if (!m) return;
  if (m[1] && DATASET_CONF[m[1]]) state.dataset = m[1];
  if (AXES.find(a => a.key === m[2])) state.axis = m[2];
  if (m[3]) state.dir = m[3];
  if (m[4] && ['rope', 'rows', 'masonry', 'size'].includes(m[4])) state.grid = m[4];
}
function writeHash() {
  history.replaceState(null, '', `#${state.dataset}:${state.axis}.${state.dir}~${state.grid}`);
}

(async () => {
  buildControls();
  readHash();
  document.getElementById('dataset-select').value = state.dataset;
  document.getElementById('grid-select').value = state.grid;
  await load(state.dataset);
  render({ flip: false });
})();
