// 측정 — 전작의 객관적 지문. /data/works.json + /data/visual.json 을 id로 조인.
// 채도 s = (max-min)/max (max=0이면 0), s < 0.12 면 무채색.
// 비율 aspectRatio = 가로/세로(w/h): <1 = 세로로 김(tall), >1 = 가로로 넓음(wide).

const WORKS = '/data/works.json';
const VISUAL = '/data/visual.json';
const ACHROMA = 0.12;
const SVGNS = 'http://www.w3.org/2000/svg';

const els = {
  status: document.getElementById('status'),
  metrics: document.getElementById('metrics'),
  count: document.getElementById('count'),
};

// ── 유틸 ──────────────────────────────────────────────────
function saturation(rgb) {
  const max = Math.max(rgb[0], rgb[1], rgb[2]);
  const min = Math.min(rgb[0], rgb[1], rgb[2]);
  return max === 0 ? 0 : (max - min) / max;
}

// rgb → hue(0–360). 무채색이면 null.
function hue(rgb) {
  const r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return null;
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

const fmt = (x, dp = 2) => {
  if (!isFinite(x)) return '—';
  const r = Math.round(x * 10 ** dp) / 10 ** dp;
  return r.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: dp });
};

function stats(arr) {
  const a = arr.filter((x) => isFinite(x)).sort((x, y) => x - y);
  if (!a.length) return { min: NaN, median: NaN, max: NaN, n: 0 };
  const mid = Math.floor(a.length / 2);
  const median = a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
  return { min: a[0], median, max: a[a.length - 1], n: a.length };
}

// 값 배열 → 균등 구간 카운트. 범위는 [min, max], 마지막 빈에 max 포함.
function histogram(values, bins, lo, hi) {
  const counts = new Array(bins).fill(0);
  const span = hi - lo;
  for (const v of values) {
    if (!isFinite(v)) continue;
    let i = span === 0 ? 0 : Math.floor(((v - lo) / span) * bins);
    if (i >= bins) i = bins - 1;
    if (i < 0) i = 0;
    counts[i]++;
  }
  return counts;
}

function svg(tag, attrs) {
  const el = document.createElementNS(SVGNS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  return el;
}

// ── 히스토그램 차트(SVG) ──────────────────────────────────
// opts: { values, bins, lo, hi, unit, dp, ticks:[{at,label}], dividers:[{at,label}], onHover }
function drawHistogram(opts) {
  const { values, bins, lo, hi, dp = 2, unit = '' } = opts;
  const counts = histogram(values, bins, lo, hi);
  const maxCount = Math.max(1, ...counts);

  const W = 328, H = 112;           // 36px 단위 근방, 격자 정렬
  const padL = 0, padR = 0, padB = 18, padT = 4;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const bw = plotW / bins;
  const gap = bins > 28 ? 0.5 : 1;  // 바 사이 미세 간격

  const root = svg('svg', {
    class: 'chart', viewBox: `0 0 ${W} ${H}`,
    preserveAspectRatio: 'none', role: 'img',
  });

  // 눈금선(있으면): 값 위치를 x로 환산
  const xOf = (val) => padL + ((val - lo) / (hi - lo)) * plotW;
  if (opts.ticks) {
    for (const t of opts.ticks) {
      const x = xOf(t.at);
      root.appendChild(svg('line', { class: 'tick', x1: x, y1: padT, x2: x, y2: padT + plotH }));
      const tx = svg('text', { class: 'ticklabel', x: x, y: H - 4,
        'text-anchor': t.at <= lo ? 'start' : t.at >= hi ? 'end' : 'middle' });
      tx.textContent = t.label;
      root.appendChild(tx);
    }
  }

  // 바
  const baseY = padT + plotH;
  counts.forEach((c, i) => {
    const h = c === 0 ? 1 : (c / maxCount) * plotH;
    const x = padL + i * bw + gap / 2;
    const w = Math.max(0.5, bw - gap);
    const rect = svg('rect', {
      class: c === 0 ? 'bar empty' : 'bar',
      x: x, y: baseY - h, width: w, height: h,
    });
    const binLo = lo + (i / bins) * (hi - lo);
    const binHi = lo + ((i + 1) / bins) * (hi - lo);
    const label = `${fmt(binLo, dp)}–${fmt(binHi, dp)}${unit} · ${c}점`;
    const title = svg('title', {});
    title.textContent = label;
    rect.appendChild(title);
    if (opts.onHover) {
      rect.addEventListener('mouseenter', () => opts.onHover(label));
      rect.addEventListener('mouseleave', () => opts.onHover(''));
    }
    root.appendChild(rect);
  });

  // 구분선(예: 세로/가로 경계)
  if (opts.dividers) {
    for (const d of opts.dividers) {
      const x = xOf(d.at);
      root.appendChild(svg('line', { class: 'divider', x1: x, y1: padT, x2: x, y2: baseY }));
      if (d.label) {
        const tx = svg('text', { class: 'divlabel', x: x + (d.side === 'left' ? -4 : 4), y: padT + 10,
          'text-anchor': d.side === 'left' ? 'end' : 'start' });
        tx.textContent = d.label;
        root.appendChild(tx);
      }
    }
  }

  // 기준선(baseline)
  root.appendChild(svg('line', { class: 'baseline', x1: padL, y1: baseY, x2: padL + plotW, y2: baseY }));
  return root;
}

// ── 한 metric 칸 만들기 ───────────────────────────────────
function metricCard({ idx, name, unit, note }) {
  const card = document.createElement('section');
  card.className = 'metric';

  const head = document.createElement('div');
  head.className = 'head';
  head.innerHTML =
    `<span class="idx">${idx}</span>` +
    `<span class="name">${name}</span>` +
    (unit ? `<span class="unit">${unit}</span>` : '');
  card.appendChild(head);

  if (note) {
    const n = document.createElement('p');
    n.className = 'note';
    n.textContent = note;
    card.appendChild(n);
  }
  return card;
}

function hoverLine(card) {
  const h = document.createElement('div');
  h.className = 'hover';
  h.innerHTML = '&nbsp;';
  card.appendChild(h);
  return (text) => {
    h.textContent = text || '';
    if (!text) h.innerHTML = '&nbsp;';
    h.classList.toggle('on', !!text);
  };
}

function statsRow(card, items) {
  const row = document.createElement('div');
  row.className = 'stats';
  for (const it of items) {
    const s = document.createElement('div');
    s.className = 's';
    s.innerHTML = `<span class="k">${it.k}</span><span class="v">${it.v}</span>`;
    row.appendChild(s);
  }
  card.appendChild(row);
}

// ── 렌더 ──────────────────────────────────────────────────
function render(works, visual) {
  // 조인
  const rows = [];
  for (const w of works) {
    const v = visual[w.id];
    if (!v) continue;
    const s = saturation(v.avgRGB);
    rows.push({
      id: w.id,
      lum: v.avgLuminance,
      ar: v.aspectRatio,
      edge: v.edgeDensity,
      sat: s,
      hue: s < ACHROMA ? null : hue(v.avgRGB),
      area: (w.size && w.size.widthCm && w.size.heightCm) ? w.size.widthCm * w.size.heightCm : NaN,
      longest: (w.size && w.size.widthCm && w.size.heightCm) ? Math.max(w.size.widthCm, w.size.heightCm) : NaN,
    });
  }

  const N = rows.length;
  els.count.textContent = `${N}점`;
  els.metrics.innerHTML = '';

  const cards = [];

  // 1) 명도 ────────────────────────────────────────────────
  {
    const vals = rows.map((r) => r.lum);
    const st = stats(vals);
    const card = metricCard({
      idx: '01', name: '명도', unit: 'avgLuminance · 0–1',
      note: '평균 휘도. 0에 가까울수록 어둡고 1에 가까울수록 밝다.',
    });
    const hov = hoverLine(card);
    card.appendChild(drawHistogram({
      values: vals, bins: 20, lo: 0, hi: 1, dp: 2, onHover: hov,
      ticks: [{ at: 0, label: '0' }, { at: 0.5, label: '0.5' }, { at: 1, label: '1' }],
    }));
    statsRow(card, [
      { k: '최소', v: fmt(st.min) }, { k: '중앙값', v: fmt(st.median) }, { k: '최대', v: fmt(st.max) },
    ]);
    cards.push(card);
  }

  // 2) 채도 / 무채색 비율 ──────────────────────────────────
  {
    const achroN = rows.filter((r) => r.sat < ACHROMA).length;
    const chroN = N - achroN;
    const hues = rows.map((r) => r.hue).filter((h) => h !== null);
    const card = metricCard({
      idx: '02', name: '채도', unit: `무채색 기준 s < ${ACHROMA}`,
      note: '평균색의 채도로 무채색·유채색을 가른다. 유채색은 색상(hue) 분포를 따로 본다.',
    });

    // 비율 막대
    const bar = document.createElement('div');
    bar.className = 'propbar';
    bar.setAttribute('title', `무채색 ${achroN} · 유채색 ${chroN}`);
    const segA = document.createElement('div');
    segA.className = 'seg-achro';
    segA.style.flex = `${achroN}`;
    const segC = document.createElement('div');
    segC.className = 'seg-chro';
    segC.style.flex = `${chroN}`;
    if (achroN) bar.appendChild(segA);
    if (chroN) bar.appendChild(segC);
    card.appendChild(bar);

    const lbl = document.createElement('div');
    lbl.className = 'proplabels';
    lbl.innerHTML =
      `<span class="l">무채색 ${achroN}</span>` +
      `<span class="r">유채색 ${chroN}</span>`;
    card.appendChild(lbl);

    // 유채색 색상 분포(0–360)
    const hov = hoverLine(card);
    const huewrap = document.createElement('div');
    huewrap.className = 'huewrap';
    const sub = document.createElement('div');
    sub.className = 'sublabel';
    sub.textContent = `유채색 ${chroN}점의 색상 분포 (0–360°)`;
    huewrap.appendChild(sub);
    huewrap.appendChild(drawHistogram({
      values: hues, bins: 24, lo: 0, hi: 360, dp: 0, unit: '°', onHover: hov,
      ticks: [{ at: 0, label: '0' }, { at: 120, label: '120' }, { at: 240, label: '240' }, { at: 360, label: '360' }],
    }));
    card.appendChild(huewrap);

    const hueSt = stats(hues);
    statsRow(card, [
      { k: '무채색 비율', v: `${fmt((achroN / N) * 100, 0)}%` },
      { k: '색상 최소', v: hueSt.n ? `${fmt(hueSt.min, 0)}°` : '—' },
      { k: '색상 최대', v: hueSt.n ? `${fmt(hueSt.max, 0)}°` : '—' },
    ]);
    cards.push(card);
  }

  // 3) 비율 ────────────────────────────────────────────────
  {
    const vals = rows.map((r) => r.ar);
    const st = stats(vals);
    const tallN = vals.filter((x) => x < 1).length;   // 세로로 김
    const wideN = vals.filter((x) => x > 1).length;   // 가로로 넓음
    const sqN = vals.filter((x) => x === 1).length;
    const hi = Math.max(1.5, Math.ceil(st.max * 10) / 10);
    const card = metricCard({
      idx: '03', name: '비율', unit: 'aspectRatio · 가로/세로',
      note: `1 미만은 세로로 긴 화면, 초과는 가로로 넓은 화면. 세로 ${tallN} · 가로 ${wideN}${sqN ? ` · 정방 ${sqN}` : ''}.`,
    });
    const hov = hoverLine(card);
    card.appendChild(drawHistogram({
      values: vals, bins: 20, lo: 0, hi, dp: 2, onHover: hov,
      ticks: [{ at: 0, label: '0' }, { at: 1, label: '1' }, { at: hi, label: fmt(hi, 1) }],
      dividers: [{ at: 1, label: '세로 ↔ 가로', side: 'left' }],
    }));
    statsRow(card, [
      { k: '최소', v: fmt(st.min) }, { k: '중앙값', v: fmt(st.median) }, { k: '최대', v: fmt(st.max) },
    ]);
    cards.push(card);
  }

  // 4) 크기 ────────────────────────────────────────────────
  {
    const areas = rows.map((r) => r.area);
    const longs = rows.map((r) => r.longest);
    const stA = stats(areas);
    const stL = stats(longs);
    const hiA = Math.ceil(stA.max / 5000) * 5000;
    const card = metricCard({
      idx: '04', name: '크기', unit: '실제 면적 · cm²',
      note: `실측 면적(가로×세로) 분포. 긴 변 기준 ${fmt(stL.min, 0)}–${fmt(stL.max, 0)}cm.`,
    });
    const hov = hoverLine(card);
    card.appendChild(drawHistogram({
      values: areas, bins: 20, lo: 0, hi: hiA, dp: 0, unit: 'cm²', onHover: hov,
      ticks: [{ at: 0, label: '0' }, { at: hiA / 2, label: `${fmt(hiA / 2000, 0)}천` }, { at: hiA, label: `${fmt(hiA / 1000, 0)}천 cm²` }],
    }));
    statsRow(card, [
      { k: '최소 면적', v: `${fmt(stA.min, 0)}cm²` },
      { k: '중앙값', v: `${fmt(stA.median, 0)}cm²` },
      { k: '최대', v: `${fmt(stA.max, 0)}cm²` },
    ]);
    statsRow(card, [
      { k: '긴 변 최소', v: `${fmt(stL.min, 0)}cm` },
      { k: '중앙값', v: `${fmt(stL.median, 0)}cm` },
      { k: '최대', v: `${fmt(stL.max, 0)}cm` },
    ]);
    cards.push(card);
  }

  // 5) 엣지 밀도 ───────────────────────────────────────────
  {
    const vals = rows.map((r) => r.edge);
    const st = stats(vals);
    const hi = Math.max(0.1, Math.ceil(st.max * 10) / 10);
    const card = metricCard({
      idx: '05', name: '엣지 밀도', unit: 'edgeDensity · 0–1',
      note: '윤곽선이 차지하는 비율. 낮을수록 단순하고 높을수록 복잡하다.',
    });
    const hov = hoverLine(card);
    card.appendChild(drawHistogram({
      values: vals, bins: 20, lo: 0, hi, dp: 3, onHover: hov,
      ticks: [{ at: 0, label: '0' }, { at: hi / 2, label: fmt(hi / 2, 2) }, { at: hi, label: fmt(hi, 2) }],
    }));
    statsRow(card, [
      { k: '최소', v: fmt(st.min, 3) }, { k: '중앙값', v: fmt(st.median, 3) }, { k: '최대', v: fmt(st.max, 3) },
    ]);
    cards.push(card);
  }

  // 격자 헤어라인 정리: 행/열 첫 칸 표시 (반응형 열 수에 맞춰 다시 계산)
  cards.forEach((c) => els.metrics.appendChild(c));
  layoutHairlines(cards);
  window.addEventListener('resize', () => layoutHairlines(cards));

  els.status.hidden = true;
  els.metrics.hidden = false;
}

// 실제 렌더된 위치로 행/열 첫 칸을 판정해 중복 헤어라인 제거
function layoutHairlines(cards) {
  if (!cards.length) return;
  const tops = cards.map((c) => c.offsetTop);
  const firstTop = Math.min(...tops);
  const lefts = cards.map((c) => c.offsetLeft);
  const firstLeft = Math.min(...lefts);
  cards.forEach((c) => {
    c.classList.toggle('row-first', c.offsetTop === firstTop);
    c.classList.toggle('col-first', c.offsetLeft === firstLeft);
  });
}

// ── 로드 ──────────────────────────────────────────────────
Promise.all([
  fetch(WORKS).then((r) => { if (!r.ok) throw new Error('works ' + r.status); return r.json(); }),
  fetch(VISUAL).then((r) => { if (!r.ok) throw new Error('visual ' + r.status); return r.json(); }),
])
  .then(([works, visual]) => {
    if (!Array.isArray(works) || !visual || typeof visual !== 'object') {
      throw new Error('형식 오류');
    }
    render(works, visual);
  })
  .catch((err) => {
    els.metrics.hidden = true;
    els.status.hidden = false;
    els.status.textContent = '데이터를 불러올 수 없습니다. (/data/works.json · /data/visual.json 확인)';
    // 콘솔 에러 없이 조용히 — 진단용으로만 기록
    console.warn('[측정] load failed:', err && err.message);
  });
