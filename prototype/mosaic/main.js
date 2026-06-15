// 모자이크 — target = 한글 글자, 폰트 = "Ahn" 안상수체
// 셀들은 random 위치·시간에서 모이는 stagger entry (우아함 안 벗어나는 선)

let DATASETS = {
  ahn:    { works: [], visual: {} },
  sm:     { works: [], visual: {} },
  jp2:    { works: [], visual: {} },
  hk:     { works: [], visual: {} },
  ep:     { works: [], visual: {} },
  typo:   { works: [], visual: {} },
  yokoo:  { works: [], visual: {} },
  jp:     { works: [], visual: {} },
  prints: { works: [], visual: {} },
  tg:     { works: [], visual: {} },
  syn:    { works: [], visual: {} },
};
const DATASET_LABELS = { ahn: '안상수', sm: '슬기와 민', jp2: '진달래박우혁', hk: '홍은주김형재', ep: '일상의실천', typo: '타이포 거장', yokoo: '요코오', jp: '일본', prints: '포스터', tg: 'tg/posters', syn: '합성' };

let state = {
  dataset: 'ahn',
  text: '안',
  density: 0.5,           // 0~1. 밀도 ↑ → cell ↓ + cell 수 ↑ (영역 꽉 채움)
  cellMode: 'photo',      // 셀 렌더: 'photo' / 'pixel' / 'dot' / 'dither' / 'ascii' / 'edge' (D066)
  targetMode: 'text',     // 대상 모드(target 소스): 'text' / 'image' / 'noise' / 'gradient'
  targetUrl: '',
  fitMode: 'contain',     // 작품 cell 맞춤: 'contain'(원본 letterbox) / 'cover'(중앙 정사각 crop) (D059)
};

// 밀도 → 영역 측정해 cellsX/cellsY 자동 계산. **cell은 정사각** (D059) — 작품 비율 보존
function computeGrid() {
  const main = document.querySelector('main');
  let W = (main?.clientWidth || window.innerWidth) - 32;
  let H = (main?.clientHeight || window.innerHeight - 80) - 32;
  W = Math.max(200, W);
  H = Math.max(200, H);
  const cellSize = Math.max(6, Math.round(50 - state.density * 44));
  const cellsX = Math.max(8, Math.floor(W / cellSize));
  const cellsY = Math.max(6, Math.floor(H / cellSize));
  return { cellsX, cellsY, cellSize };
}
let _targetImageData = null; // 캐시 — 사진 모드 같은 URL·같은 cellsX면 재사용
let _imgCache = new Map();   // entry image src → HTMLImageElement (canvas drawImage 용)
let _lastBuilt = null;       // 마지막 buildCells 결과 — hover 좌표 → 셀 변환에 사용 (D054)

// ─── 로딩 애니메이션 ─────────────────────────────────────
let _loadDelayTimer = null;
function showLoading() {
  clearTimeout(_loadDelayTimer);
  // 짧은 작업에서는 깜빡이지 않도록 180ms 지연 후 노출
  _loadDelayTimer = setTimeout(() => document.getElementById('loading').classList.add('on'), 180);
}
function hideLoading() {
  clearTimeout(_loadDelayTimer);
  document.getElementById('loading').classList.remove('on');
}

// ─── 이미지 preload (canvas drawImage 용) ────────────────
async function preloadEntryImages(ents) {
  const promises = [];
  for (const e of ents) {
    if (!e.image || _imgCache.has(e.image)) continue;
    const img = new Image();
    img.src = '../../' + e.image;
    _imgCache.set(e.image, img);
    if (!img.complete || !img.naturalWidth) {
      promises.push(new Promise(res => { img.onload = res; img.onerror = res; }));
    }
  }
  if (promises.length) await Promise.all(promises);
}

async function loadDatasets() {
  const sources = {
    ahn:    ['../../data/works.json',                              '../../data/visual.json'],
    sm:     ['../../data/masters/sulki-min/works.json',            '../../data/masters/sulki-min/visual.json'],
    jp2:    ['../../data/masters/jinandpark/works.json',           '../../data/masters/jinandpark/visual.json'],
    hk:     ['../../data/masters/hongxkim/works.json',             '../../data/masters/hongxkim/visual.json'],
    ep:     ['../../data/masters/everyday/works.json',             '../../data/masters/everyday/visual.json'],
    typo:   ['../../data/masters/typo-masters/works.json',         '../../data/masters/typo-masters/visual.json'],
    yokoo:  ['../../data/masters/yokoo-tadanori/works.json',       '../../data/masters/yokoo-tadanori/visual.json'],
    jp:     ['../../data/masters/japanese-design/works.json',      '../../data/masters/japanese-design/visual.json'],
    prints: ['../../data/masters/moma-prints/works.json',          '../../data/masters/moma-prints/visual.json'],
    tg:     ['../../data/masters/tgposters/works.json',            '../../data/masters/tgposters/visual.json'],
    syn:    ['../../data/masters/synthetic-5k/works.json',         '../../data/masters/synthetic-5k/visual.json'],
  };
  // 일부 데이터셋의 visual.json이 분석 완료 전이면 비어있을 수 있음 — 실패 무시 (아래 fetch에서 처리)
  await Promise.all(Object.entries(sources).map(async ([k, [wp, vp]]) => {
    const [w, v] = await Promise.all([
      fetch(wp).then(r => r.ok ? r.json() : []).catch(() => []),
      fetch(vp).then(r => r.ok ? r.json() : {}).catch(() => ({})),
    ]);
    DATASETS[k] = { works: w, visual: v };
  }));
}

function entries() {
  const ds = DATASETS[state.dataset];
  return ds.works.map(w => {
    const v = ds.visual[w.id] || {};
    const dom = (v.dominantColors || [])[0]?.rgb;
    const avg = v.avgRGB || [128, 128, 128];
    return {
      id: w.id,
      rgb: avg,
      dom: dom || avg,            // 주색(없으면 평균색 fallback) — cell padding 색용 (D061)
      edgeDensity: v.edgeDensity || 0,  // edge cellMode용 (D066)
      image: w.image?.local || (w.refId ? DATASETS.ahn.works.find(a => a.id === w.refId)?.image?.local : null),
    };
  }).filter(e => e.image);
}

// 글자별 wrap — 한글은 단어 단위 분리가 어색해 character-by-character.
// 공백·줄바꿈은 forced break로 처리.
function wrapTextChars(ctx, text, maxWidth) {
  const lines = [''];
  for (const ch of text) {
    if (ch === '\n') { lines.push(''); continue; }
    const cur = lines[lines.length - 1];
    const next = cur + ch;
    if (cur && ctx.measureText(next).width > maxWidth) {
      lines.push(ch);
    } else {
      lines[lines.length - 1] = next;
    }
  }
  return lines.filter(l => l.length > 0);
}

// 영역(maxW × maxH)에 글자가 들어가는 적정 fontSize 자동 산출 (이진 탐색 비슷)
function fitText(ctx, text, maxW, maxH, family, lineHeightRatio = 1.05) {
  // 시작 fontSize: 텍스트가 짧으면 큰 폰트, 길수록 작은 폰트로 시작 (수렴 빠르게)
  let fontSize = Math.min(maxH * 0.95, maxW * 0.95);
  for (let i = 0; i < 24; i++) {
    ctx.font = `900 ${fontSize}px ${family}`;
    const lines = wrapTextChars(ctx, text, maxW);
    const totalH = lines.length * fontSize * lineHeightRatio;
    const widest = lines.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);
    if (totalH <= maxH && widest <= maxW) {
      // 들어감 — 약간 키워볼지? 단 줄바꿈 위치 변할 수 있어 한 번에 결정 (충분히 들어감 OK)
      return { fontSize, lines };
    }
    fontSize *= 0.86;  // 줄임 — 14% 감소
    if (fontSize < 6) break;
  }
  ctx.font = `900 ${fontSize}px ${family}`;
  const lines = wrapTextChars(ctx, text, maxW);
  return { fontSize, lines };
}

// target = 글자: 영역 비율(cellsX:cellsY)에 맞춰 캔버스 렌더 후 다운샘플. 자동 wrap + fit (D057)
function renderTextTarget(cellsX, cellsY) {
  const text = state.text || '안';
  const big = document.createElement('canvas');
  big.width = 800;
  big.height = Math.max(200, Math.round(800 * cellsY / cellsX));
  const ctx = big.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, big.width, big.height);
  ctx.fillStyle = '#111';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const family = '"Ahn", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  const padX = big.width * 0.04;
  const padY = big.height * 0.04;
  const maxW = big.width - padX * 2;
  const maxH = big.height - padY * 2;
  const fit = fitText(ctx, text, maxW, maxH, family, 1.05);
  ctx.font = `900 ${fit.fontSize}px ${family}`;
  const lineH = fit.fontSize * 1.05;
  const totalH = fit.lines.length * lineH;
  let y = (big.height - totalH) / 2 + lineH / 2;
  for (const line of fit.lines) {
    ctx.fillText(line, big.width / 2, y);
    y += lineH;
  }

  const small = document.createElement('canvas');
  small.width = cellsX; small.height = cellsY;
  const sctx = small.getContext('2d', { willReadFrequently: true });
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(big, 0, 0, small.width, small.height);
  return { data: sctx.getImageData(0, 0, cellsX, cellsY), cellsX, cellsY };
}

// target = 사진: URL을 /_proxy로 fetch (same-origin 보장 → canvas getImageData 가능). 정사각 cover-crop.
function loadImageToCanvas(url) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('image load failed'));
    img.src = '/_proxy?url=' + encodeURIComponent(url);
  });
}

async function renderImageTarget(cellsX, cellsY) {
  const url = state.targetUrl;
  if (!url) return null;
  const cacheKey = url + '|' + cellsX + 'x' + cellsY;
  if (_targetImageData && _targetImageData.key === cacheKey) {
    return { data: _targetImageData.data, cellsX, cellsY };
  }
  let img;
  try {
    img = await loadImageToCanvas(url);
  } catch (e) {
    // 사진 URL 로드 실패 — input에 .error 클래스 0.8s (D068)
    const input = document.getElementById('target-url');
    input.classList.add('error');
    setTimeout(() => input.classList.remove('error'), 800);
    return null;
  }
  // big canvas 비율 = cellsX:cellsY (영역 비율과 일치)
  const targetAr = cellsX / cellsY;
  const big = document.createElement('canvas');
  big.width = 800;
  big.height = Math.max(200, Math.round(800 / targetAr));
  const bctx = big.getContext('2d', { willReadFrequently: true });
  bctx.fillStyle = '#fff';
  bctx.fillRect(0, 0, big.width, big.height);
  // image cover crop을 영역 비율에 맞춤
  const imgAr = img.naturalWidth / img.naturalHeight;
  let sx, sy, sw, sh;
  if (imgAr > targetAr) {
    sh = img.naturalHeight; sw = sh * targetAr;
    sx = (img.naturalWidth - sw) / 2; sy = 0;
  } else {
    sw = img.naturalWidth; sh = sw / targetAr;
    sx = 0; sy = (img.naturalHeight - sh) / 2;
  }
  bctx.drawImage(img, sx, sy, sw, sh, 0, 0, big.width, big.height);

  const small = document.createElement('canvas');
  small.width = cellsX; small.height = cellsY;
  const sctx = small.getContext('2d', { willReadFrequently: true });
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(big, 0, 0, small.width, small.height);
  const data = sctx.getImageData(0, 0, cellsX, cellsY);
  _targetImageData = { key: cacheKey, data };
  return { data, cellsX, cellsY };
}

// 노이즈: 각 셀에 무작위 RGB. 같은 모드라도 다시 누르면 새 패턴
function renderNoiseTarget(cellsX, cellsY) {
  const small = document.createElement('canvas');
  small.width = cellsX; small.height = cellsY;
  const sctx = small.getContext('2d', { willReadFrequently: true });
  const img = sctx.createImageData(cellsX, cellsY);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = (Math.random() * 256) | 0;
    d[i + 1] = (Math.random() * 256) | 0;
    d[i + 2] = (Math.random() * 256) | 0;
    d[i + 3] = 255;
  }
  sctx.putImageData(img, 0, 0);
  return { data: img, cellsX, cellsY };
}

// 그라디언트: 가로 무지개(hue 0→360) × 세로 명도(0.7→0.3)
function renderGradientTarget(cellsX, cellsY) {
  const big = document.createElement('canvas');
  big.width = 800;
  big.height = Math.max(200, Math.round(800 * cellsY / cellsX));
  const ctx = big.getContext('2d', { willReadFrequently: true });
  // 가로 hue grad
  const grad = ctx.createLinearGradient(0, 0, big.width, 0);
  for (let i = 0; i <= 6; i++) grad.addColorStop(i / 6, `hsl(${i * 60}, 80%, 55%)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, big.width, big.height);
  // 세로 명도 overlay (위 밝음 → 아래 어두움)
  const v = ctx.createLinearGradient(0, 0, 0, big.height);
  v.addColorStop(0, 'rgba(255,255,255,0.35)');
  v.addColorStop(0.5, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, big.width, big.height);

  const small = document.createElement('canvas');
  small.width = cellsX; small.height = cellsY;
  const sctx = small.getContext('2d', { willReadFrequently: true });
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(big, 0, 0, small.width, small.height);
  return { data: sctx.getImageData(0, 0, cellsX, cellsY), cellsX, cellsY };
}

async function renderTarget(cellsX, cellsY) {
  if (state.targetMode === 'image' && state.targetUrl) return renderImageTarget(cellsX, cellsY);
  if (state.targetMode === 'noise')    return renderNoiseTarget(cellsX, cellsY);
  if (state.targetMode === 'gradient') return renderGradientTarget(cellsX, cellsY);
  return renderTextTarget(cellsX, cellsY);
}

function dist(a, b) {
  const dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2];
  return 0.299 * dr * dr + 0.587 * dg * dg + 0.114 * db * db;
}

// 매칭 — nearest-neighbor 4-bit bin 가속. 색 거리 우선. (D069: Stage A 폐기 + PEN/cap 완화)
// 다양성은 가벼운 PEN + 느슨한 cap으로만 — 색 매칭을 압도하지 않게.
async function buildCells() {
  const ents = entries();
  if (!ents.length) return null;

  const { cellsX, cellsY, cellSize } = computeGrid();
  const target = await renderTarget(cellsX, cellsY);
  if (!target) return null;
  const { data } = target;
  document.documentElement.style.setProperty('--cells-x', cellsX);
  document.documentElement.style.setProperty('--cells-y', cellsY);

  const N = ents.length;
  const total = cellsX * cellsY;
  const d8 = data.data;
  const cellMap = new Int32Array(total).fill(-1);

  // 4-bit RGB bin 인덱싱 (pool 200+ 가속)
  const useBins = N > 200;
  let bins;
  if (useBins) {
    bins = new Array(4096);
    for (let i = 0; i < N; i++) {
      const e = ents[i];
      const k = ((e.rgb[0] >> 4) << 8) | ((e.rgb[1] >> 4) << 4) | (e.rgb[2] >> 4);
      (bins[k] || (bins[k] = [])).push(i);
    }
  }
  const used = new Int32Array(N);

  // 다양성 안전망 — 평균 ×3까지 허용. 색 거리(최대 ~16,000)에 비해 페널티(PEN×used)가 작아 색 매칭이 우선됨. (D069)
  const cap = Math.max(3, Math.ceil((total / Math.max(1, N)) * 3));
  const PEN = 200;
  for (let c = 0; c < total; c++) {
    if (cellMap[c] >= 0) continue;
    const i = c * 4;
    const tr = d8[i], tg = d8[i + 1], tb = d8[i + 2];
    let bestIdx = -1, bestD = Infinity;

    if (useBins) {
      const r0 = tr >> 4, g0 = tg >> 4, b0 = tb >> 4;
      for (let radius = 0; radius <= 4; radius++) {
        let foundAny = bestIdx >= 0;
        const rmin = Math.max(0, r0 - radius), rmax = Math.min(15, r0 + radius);
        const gmin = Math.max(0, g0 - radius), gmax = Math.min(15, g0 + radius);
        const bmin = Math.max(0, b0 - radius), bmax = Math.min(15, b0 + radius);
        for (let r = rmin; r <= rmax; r++)
        for (let g = gmin; g <= gmax; g++)
        for (let b = bmin; b <= bmax; b++) {
          if (radius > 0 && Math.max(Math.abs(r - r0), Math.abs(g - g0), Math.abs(b - b0)) !== radius) continue;
          const arr = bins[(r << 8) | (g << 4) | b];
          if (!arr) continue;
          for (let j = 0; j < arr.length; j++) {
            const idx = arr[j];
            const e = ents[idx];
            const Dr = e.rgb[0] - tr, Dg = e.rgb[1] - tg, Db = e.rgb[2] - tb;
            const penalty = used[idx] >= cap ? 1e9 : used[idx] * PEN;
            const dd = 0.299 * Dr * Dr + 0.587 * Dg * Dg + 0.114 * Db * Db + penalty;
            if (dd < bestD) { bestD = dd; bestIdx = idx; foundAny = true; }
          }
        }
        if (foundAny && radius >= 1) break;
      }
    } else {
      for (let idx = 0; idx < N; idx++) {
        const e = ents[idx];
        const Dr = e.rgb[0] - tr, Dg = e.rgb[1] - tg, Db = e.rgb[2] - tb;
        const penalty = used[idx] >= cap ? 1e9 : used[idx] * PEN;
        const dd = 0.299 * Dr * Dr + 0.587 * Dg * Dg + 0.114 * Db * Db + penalty;
        if (dd < bestD) { bestD = dd; bestIdx = idx; }
      }
    }
    if (bestIdx < 0) bestIdx = 0;
    used[bestIdx]++;
    cellMap[c] = bestIdx;
  }

  return { cellMap, cellsX, cellsY, cellSize, total, ents, data };
}

// canvas fade — 전체 opacity 트랜지션
function staggerEntry(canvasEl) {
  canvasEl.classList.remove('fading');
}
function staggerExit(canvasEl) {
  return new Promise(res => {
    canvasEl.classList.add('fading');
    setTimeout(res, 250);
  });
}

// 작품 cell 맞춤 — contain(원본 letterbox) 또는 cover(정사각 crop) (D059·D060·D061)
// D061: cell 빈자리 + 약간의 둘레 padding을 *작품 주색*으로. 작품 위 합성은 없음(D060 그대로).
function drawArtToCell(ctx, img, dx, dy, cellSize, dom) {
  const imgW = img.naturalWidth, imgH = img.naturalHeight;
  // cell 전체를 주색으로 칠하고, 그 안에 작품을 약간 padding 두고 그림
  ctx.fillStyle = `rgb(${dom[0]},${dom[1]},${dom[2]})`;
  ctx.fillRect(dx, dy, cellSize, cellSize);
  const pad = Math.max(1, Math.round(cellSize * 0.05));   // 약 5% — 작은 cell도 최소 1px
  const inner = cellSize - pad * 2;
  if (inner <= 0) return;
  if (state.fitMode === 'cover') {
    const sw = Math.min(imgW, imgH), sh = sw;
    const sx = (imgW - sw) / 2, sy = (imgH - sh) / 2;
    ctx.drawImage(img, sx, sy, sw, sh, dx + pad, dy + pad, inner, inner);
  } else {
    const ar = imgW / imgH;
    const dw = ar > 1 ? inner : inner * ar;
    const dh = ar > 1 ? inner / ar : inner;
    ctx.drawImage(img, dx + pad + (inner - dw) / 2, dy + pad + (inner - dh) / 2, dw, dh);
  }
}

// ─── 셀 렌더 변주 (D066) — tooooools.app 풍 ─────────────
// 입력: target 색 fillRect는 이미 1단계에서 깔렸으므로 그 위에 그림.
// e.dom = 작품 주색(R,G,B). e.lum = 사전 계산 luminance (0~1).
const BAYER4 = [
  [ 0, 8, 2,10],[12, 4,14, 6],
  [ 3,11, 1, 9],[15, 7,13, 5],
];
const ASCII_RAMP = ' .·▒▓█';

function rgbLum(rgb) {
  return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
}

// 도트 — cell 가운데 원. 반지름 = (1 - lum) × cellSize × 0.5. 어두운 작품 = 큰 도트.
function drawDotCell(ctx, dx, dy, cellSize, dom) {
  const lum = rgbLum(dom);
  const r = (1 - lum) * cellSize * 0.5;
  if (r < 0.5) return;
  ctx.fillStyle = `rgb(${dom[0]},${dom[1]},${dom[2]})`;
  ctx.beginPath();
  ctx.arc(dx + cellSize / 2, dy + cellSize / 2, r, 0, Math.PI * 2);
  ctx.fill();
}

// 디더 — 셀에 Bayer 4×4 임계로 작품 lum 비교해 흑/흰 패턴.
// 셀이 너무 작으면(<= 4px) 단색 fillRect로 fallback.
function drawDitherCell(ctx, dx, dy, cellSize, dom) {
  const lum = rgbLum(dom);
  const step = Math.max(1, Math.floor(cellSize / 4));
  if (cellSize <= 4) {
    ctx.fillStyle = lum > 0.5 ? '#fff' : '#111';
    ctx.fillRect(dx, dy, cellSize, cellSize);
    return;
  }
  for (let py = 0; py < 4; py++) {
    for (let px = 0; px < 4; px++) {
      const th = (BAYER4[py][px] + 0.5) / 16;
      ctx.fillStyle = lum > th ? '#fff' : '#111';
      ctx.fillRect(dx + px * step, dy + py * step, step, step);
    }
  }
}

// ASCII — 작품 lum에 매핑된 글자.
function drawAsciiCell(ctx, dx, dy, cellSize, dom) {
  const lum = rgbLum(dom);
  const ci = Math.min(ASCII_RAMP.length - 1, Math.max(0, Math.floor((1 - lum) * ASCII_RAMP.length)));
  const ch = ASCII_RAMP[ci];
  if (ch === ' ') return;
  ctx.fillStyle = '#111';
  ctx.font = `${Math.round(cellSize * 0.9)}px -apple-system, "Apple SD Gothic Neo", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ch, dx + cellSize / 2, dy + cellSize / 2);
}

// 엣지 — 작품 edgeDensity 기반 가로/세로 stroke. density 높을수록 십자 강조.
function drawEdgeCell(ctx, dx, dy, cellSize, dom, edgeDensity) {
  const ed = edgeDensity || 0;
  const len = Math.min(cellSize, cellSize * (0.3 + ed * 1.2));
  const cx = dx + cellSize / 2, cy = dy + cellSize / 2;
  ctx.strokeStyle = `rgb(${dom[0]},${dom[1]},${dom[2]})`;
  ctx.lineWidth = Math.max(1, cellSize * 0.12);
  ctx.beginPath();
  ctx.moveTo(cx - len / 2, cy); ctx.lineTo(cx + len / 2, cy);
  ctx.moveTo(cx, cy - len / 2); ctx.lineTo(cx, cy + len / 2);
  ctx.stroke();
}

// 진입 progressive draw — 셀이 random 순서로 나타남 (D058·D059)
//   1) 전체 target 색 fillRect — 모자이크 색 분포 즉시 보임 (color 모드면 끝)
//   2) image 모드: random shuffle로 cell마다 작품 그리기 (정사각, contain/cover)
//   3) chunk 단위 rAF로 매 frame 12ms 안 → 셀 수 무관 부담 적음
let _drawCancelToken = 0;
function drawMosaicProgressive(built) {
  _drawCancelToken++;
  const myToken = _drawCancelToken;
  const { cellMap, cellsX, cellsY, cellSize, ents, data } = built;
  const canvas = document.getElementById('mosaic');

  // canvas 실제 크기 = cellSize × cells (정사각). main에서 flex-center로 자동 중앙
  const W = cellsX * cellSize;
  const H = cellsY * cellSize;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
    canvas.width = W * dpr;
    canvas.height = H * dpr;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const total = cellsX * cellsY;
  const d8 = data.data;

  // 1단계: 전체 target 색 fillRect — 모든 셀 모드의 바탕
  for (let y = 0; y < cellsY; y++) {
    for (let x = 0; x < cellsX; x++) {
      const i = (y * cellsX + x) * 4;
      ctx.fillStyle = `rgb(${d8[i]},${d8[i + 1]},${d8[i + 2]})`;
      ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
    }
  }
  // pixel 모드는 target 색만 — 작품 표시 없이 종료
  if (state.cellMode === 'pixel') return;

  // 2단계: image 모드 — *seed-based diffusion* (D064)
  //   여러 random seed 지점에서 동시에 동심원 퍼짐 → "군데군데 확 퍼지는" 인상 (diffusion model 인상)
  //   priority = 가장 가까운 seed까지 거리 + jitter. 작은 priority가 먼저 그려짐
  const numSeeds = 8;
  const seeds = new Array(numSeeds);
  for (let s = 0; s < numSeeds; s++) {
    seeds[s] = { x: Math.random() * cellsX, y: Math.random() * cellsY };
  }
  const indices = new Array(total);
  for (let i = 0; i < total; i++) {
    const cx = i % cellsX;
    const cy = (i / cellsX) | 0;
    let minD = Infinity;
    for (let s = 0; s < numSeeds; s++) {
      const dx = cx - seeds[s].x, dy = cy - seeds[s].y;
      const d = dx * dx + dy * dy;
      if (d < minD) minD = d;
    }
    const priority = Math.sqrt(minD) + (Math.random() - 0.5) * 2.0;
    indices[i] = { i, p: priority };
  }
  indices.sort((a, b) => a.p - b.p);
  const order = new Int32Array(total);
  for (let k = 0; k < total; k++) order[k] = indices[k].i;

  // 총 애니메이션 시간 ~ 0.8초 (자연스럽게 더 빠르게 — D064)
  const TARGET_DURATION = 800;
  const cellsPerFrame = Math.max(1, Math.ceil(total * 16.7 / TARGET_DURATION));
  let drawn = 0;
  function step() {
    if (myToken !== _drawCancelToken) return;
    const end = Math.min(total, drawn + cellsPerFrame);
    while (drawn < end) {
      const cellIdx = order[drawn++];
      const cy = (cellIdx / cellsX) | 0;
      const cx = cellIdx % cellsX;
      const idx = cellMap[cellIdx];
      const e = ents[idx];
      const dx = cx * cellSize, dy = cy * cellSize;
      // cell 렌더 변주 (D066)
      switch (state.cellMode) {
        case 'dot':    drawDotCell(ctx, dx, dy, cellSize, e.dom); break;
        case 'dither': drawDitherCell(ctx, dx, dy, cellSize, e.dom); break;
        case 'ascii':  drawAsciiCell(ctx, dx, dy, cellSize, e.dom); break;
        case 'edge':   drawEdgeCell(ctx, dx, dy, cellSize, e.dom, e.edgeDensity); break;
        default: {  // 'photo'
          const img = _imgCache.get(e.image);
          if (img && img.complete && img.naturalWidth) {
            drawArtToCell(ctx, img, dx, dy, cellSize, e.dom);
          } else {
            ctx.fillStyle = `rgb(${e.dom[0]},${e.dom[1]},${e.dom[2]})`;
            ctx.fillRect(dx, dy, cellSize, cellSize);
          }
        }
      }
    }
    if (drawn < total) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// (이전 코드에서 `start = performance.now()` + `< 12ms` budget 방식 → cellsPerFrame 방식으로 변경 D063)

let renderToken = 0;
async function renderMosaic({ animateExit = false } = {}) {
  const t = performance.now();
  const my = ++renderToken;
  const canvasEl = document.getElementById('mosaic');

  if (animateExit) {
    await staggerExit(canvasEl);
    if (my !== renderToken) return;
  }

  // 이미지 preload — entries() 셋의 image들이 _imgCache에 모두 들어올 때까지
  const ents = entries();
  if (ents.length) await preloadEntryImages(ents);
  if (my !== renderToken) return;

  const built = await buildCells();
  if (!built) return;
  if (my !== renderToken) return;

  drawMosaicProgressive(built);
  _lastBuilt = built;
  staggerEntry(canvasEl);

  // unique 등장 작품 수 — 다양성 가시화 (D065)
  const usedSet = new Set();
  for (let c = 0; c < built.total; c++) if (built.cellMap[c] >= 0) usedSet.add(built.cellMap[c]);
  document.getElementById('cell-count').textContent = built.total.toLocaleString();
  document.getElementById('entry-count').textContent = `${usedSet.size}/${built.ents.length}`;
  document.getElementById('dataset-name').textContent = DATASET_LABELS[state.dataset] || state.dataset;
}

function bindControls() {
  document.getElementById('dataset-select').addEventListener('change', e => {
    if (state.dataset === e.target.value) return;
    state.dataset = e.target.value;
    showLoading();
    renderMosaic({ animateExit: true }).finally(hideLoading);
  });

  let densityTimer;
  document.getElementById('density').addEventListener('input', e => {
    state.density = parseFloat(e.target.value);
    _targetImageData = null;
    clearTimeout(densityTimer);
    densityTimer = setTimeout(() => renderMosaic(), 320);
  });

  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      _targetImageData = null;
      renderMosaic();
    }, 200);
  });

  let textTimer;
  document.getElementById('target-text').addEventListener('input', e => {
    state.text = e.target.value;
    clearTimeout(textTimer);
    textTimer = setTimeout(() => renderMosaic(), 280);
  }, true);

  // 바탕 모드 토글
  document.getElementById('target-mode').addEventListener('change', e => {
    state.targetMode = e.target.value;
    document.getElementById('target-text-wrap').classList.toggle('hidden', state.targetMode !== 'text');
    document.getElementById('target-image-wrap').classList.toggle('hidden', state.targetMode !== 'image');
    if (state.targetMode === 'image' && !state.targetUrl) {
      const first = document.querySelector('.preset');
      if (first) {
        state.targetUrl = first.dataset.url;
        document.getElementById('target-url').value = state.targetUrl;
        first.classList.add('on');
      }
    }
    _targetImageData = null;
    renderMosaic({ animateExit: true });
  });

  let urlTimer;
  document.getElementById('target-url').addEventListener('input', e => {
    state.targetUrl = e.target.value.trim();
    _targetImageData = null;
    document.querySelectorAll('.preset').forEach(p => p.classList.remove('on'));
    clearTimeout(urlTimer);
    urlTimer = setTimeout(() => renderMosaic({ animateExit: true }), 350);
  });

  document.querySelectorAll('.preset').forEach(p => {
    p.addEventListener('click', e => {
      e.preventDefault();
      state.targetUrl = p.dataset.url;
      document.getElementById('target-url').value = state.targetUrl;
      document.querySelectorAll('.preset').forEach(o => o.classList.remove('on'));
      p.classList.add('on');
      _targetImageData = null;
      renderMosaic({ animateExit: true });
    });
  });

  // 셀 렌더 변주 — 사진/픽셀/도트/디더/아스키/엣지 (D066)
  document.getElementById('cell-mode').addEventListener('change', e => {
    state.cellMode = e.target.value;
    renderMosaic();
  });

  // 원본 비율 토글: on(default)=contain / off=cover (D059)
  const fitBtn = document.getElementById('fit-mode');
  fitBtn.classList.add('on'); // default contain
  fitBtn.addEventListener('click', () => {
    const on = !fitBtn.classList.contains('on');
    fitBtn.classList.toggle('on', on);
    state.fitMode = on ? 'contain' : 'cover';
    renderMosaic();
  });

  document.getElementById('render').addEventListener('click', () => renderMosaic({ animateExit: true }));
}

// 첫 회 렌더 시 안상수체가 안 먹히는 버그 방지:
//   1) 페이지가 폰트 ready 신호를 보낸 뒤
//   2) target text의 실제 글리프(예: "안")까지 명시적으로 load
//   3) canvas font에 quote 통일된 family 사용
async function ensureAhnReady(text) {
  await document.fonts.ready;
  // 실제로 사용할 사이즈/굵기 별로 load (첫 호출 시 글리프 fetch 트리거)
  await Promise.all([
    document.fonts.load('900 720px "Ahn"', text),
    document.fonts.load('900 420px "Ahn"', text),
  ]).catch(() => {});
  // 실제 canvas 인스턴스를 한 번 워밍업 — 일부 브라우저는 처음 사용 캔버스에서 폰트 캐시 누락
  const c = document.createElement('canvas').getContext('2d');
  c.font = '900 720px "Ahn"';
  c.fillText(text || '안', 0, 0);
}

// canvas hover/click — 좌표 → 셀 인덱스 변환 → 작품 메타 / detail 이동 (D054)
function bindCanvasInteractions() {
  const canvas = document.getElementById('mosaic');
  const tooltip = document.getElementById('mosaic-tooltip');

  function cellAt(clientX, clientY) {
    if (!_lastBuilt) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x < 0 || x > rect.width || y < 0 || y > rect.height) return null;
    const cx = Math.floor(x / (rect.width / _lastBuilt.cellsX));
    const cy = Math.floor(y / (rect.height / _lastBuilt.cellsY));
    if (cx < 0 || cx >= _lastBuilt.cellsX || cy < 0 || cy >= _lastBuilt.cellsY) return null;
    const idx = _lastBuilt.cellMap[cy * _lastBuilt.cellsX + cx];
    return _lastBuilt.ents[idx] || null;
  }

  canvas.addEventListener('mousemove', e => {
    const entry = cellAt(e.clientX, e.clientY);
    if (!entry) { tooltip.classList.remove('on'); return; }
    // entry.id로 작품 메타 찾기 (DATASETS[state.dataset].works 안)
    const ds = DATASETS[state.dataset];
    let w = ds?.works?.find(x => x.id === entry.id);
    // syn dataset의 entry는 refId가 ahn 작품 — refId로 ahn 메타 찾기
    if (!w && state.dataset === 'syn') {
      w = DATASETS.ahn?.works?.find(x => x.id === entry.id);
    }
    const title = w?.title || '';
    const artist = w?.artist || w?.series || '';
    const year = w?.yearMonth || w?.year || '';
    tooltip.textContent = [entry.id, title, artist, year].filter(Boolean).join(' · ');
    // 위치: 마우스 우상단. viewport 우측 끝에 닿으면 좌측으로
    const pad = 12;
    let tx = e.clientX + pad;
    let ty = e.clientY - 24;
    const tw = 280;
    if (tx + tw > window.innerWidth) tx = e.clientX - tw - pad;
    if (ty < 0) ty = e.clientY + pad;
    tooltip.style.left = tx + 'px';
    tooltip.style.top = ty + 'px';
    tooltip.classList.add('on');
  });
  canvas.addEventListener('mouseleave', () => tooltip.classList.remove('on'));

  canvas.addEventListener('click', e => {
    const entry = cellAt(e.clientX, e.clientY);
    if (!entry) return;
    // syn은 ahn dataset으로 라우팅 (실제 메타는 ahn 작품)
    const ds = state.dataset === 'syn' ? 'ahn' : state.dataset;
    location.href = `../sort/work.html?id=${encodeURIComponent(entry.id)}&ds=${encodeURIComponent(ds)}`;
  });
}

(async () => {
  showLoading();
  bindControls();
  bindCanvasInteractions();
  document.body.classList.add('mode-image');
  document.getElementById('dataset-select').value = state.dataset;
  await loadDatasets();
  await ensureAhnReady(state.text);
  await renderMosaic();
  hideLoading();
})();
