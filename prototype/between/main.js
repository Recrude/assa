// 사이(between) — 낱말묶음 각각의 합성 '원형'들 사이를 끊김 없이 건너본다.
// synthesis가 구운 ../synthesis/img/<묶음>__<연산>.png 만 읽음. 런타임 픽셀연산 0.
// v ∈ [0, n-1] 연속 위치 → i=floor(v), f=v-i. 인접 원형 두 장을 (1-f)/f 투명도로 교차.
// 그래서 손잡이를 끌면 형태가 낱말과 낱말 '사이'를 매끄럽게 가로지른다.

const $ = s => document.querySelector(s);
const cpath = (sub, op) => `../synthesis/img/${sub}__${op}.png`;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const loadImg = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

// 두 원형 family(연산)만 노출: 중앙값(median) / 정합(reg). 정합이 더 또렷한 형.
const OPS = [
  { key: 'median', label: '중앙값' },
  { key: 'reg', label: '정합' },
];

let M;                 // manifest
let stops = [];        // 현재 순서로 morph할 묶음들 [{key,label,count}]
let op = OPS[0].key;   // 현재 연산
let v = 0;             // 연속 위치 [0, n-1]
let cache = {};        // op -> [Image|null] (정렬된 stops 기준)

function perWord() { return M.subsets.filter(s => s.key !== 'all'); }

// 'all' 포함 여부에 따라 morph 대상 순서를 만든다(전체 → 낱말들 순). 기본=낱말들만.
function rebuildStops(includeAll) {
  const words = perWord();
  stops = includeAll && M.subsets.some(s => s.key === 'all')
    ? [M.subsets.find(s => s.key === 'all'), ...words]
    : words;
  cache = {};
  v = clamp(v, 0, stops.length - 1);
}

async function ensureLoaded(o) {
  if (cache[o]) return cache[o];
  cache[o] = await Promise.all(stops.map(s => loadImg(cpath(s.key, o))));
  return cache[o];
}

function setImg(el, im, alpha) {
  if (im) { if (el.src !== im.src) el.src = im.src; el.style.opacity = alpha; }
  else el.style.opacity = 0;
}

function render() {
  const n = stops.length;
  const imgs = cache[op];
  if (!imgs) return;
  const i = clamp(Math.floor(v), 0, n - 1);
  const j = Math.min(i + 1, n - 1);
  const f = v - i;
  setImg($('#imgA'), imgs[i], 1);            // 바탕 원형은 항상 불투명
  setImg($('#imgB'), imgs[j], i === j ? 0 : f); // 다음 원형을 f 만큼 덧입혀 교차

  const A = stops[i], B = stops[j];
  if (i === j) {
    $('#span').innerHTML = `<b>${A.label}</b> <span class="pct">원형</span>`;
  } else {
    $('#span').innerHTML =
      `<b>${A.label}</b> —— <b>${B.label}</b> <span class="pct">${Math.round(f * 100)}%</span>`;
  }

  // 트랙 위치 갱신
  const t = n > 1 ? v / (n - 1) : 0;
  $('#fill').style.width = `${t * 100}%`;
  $('#handle').style.left = `${t * 100}%`;
  const track = $('#track');
  track.setAttribute('aria-valuemax', String(n - 1));
  track.setAttribute('aria-valuenow', v.toFixed(2));
  track.setAttribute('aria-valuetext', $('#span').textContent);

  // 가장 가까운 낱말 눈금 강조
  const near = Math.round(v);
  document.querySelectorAll('.tick').forEach((el, k) => el.classList.toggle('near', k === near));
}

function buildTicks() {
  const n = stops.length;
  $('#ticks').innerHTML = stops.map((s, k) => {
    const t = n > 1 ? k / (n - 1) : 0;
    return `<span class="tick" style="left:${t * 100}%"><span class="dot"></span><span class="name">${s.label}</span></span>`;
  }).join('');
}

function buildOps() {
  $('#ops').innerHTML = OPS.map(o => `<a data-op="${o.key}">${o.label}</a>`).join('');
  $('#ops').querySelectorAll('a').forEach(a =>
    a.addEventListener('click', async () => {
      op = a.dataset.op;
      $('#ops').querySelectorAll('a').forEach(x => x.classList.toggle('on', x.dataset.op === op));
      await ensureLoaded(op);
      render();
    }));
  $('#ops').querySelectorAll('a').forEach(x => x.classList.toggle('on', x.dataset.op === op));
}

// ---- 입력: 포인터 드래그 + 트랙 클릭 + 화살표 ----
function posToV(clientX) {
  const r = $('#track').getBoundingClientRect();
  const t = r.width > 0 ? clamp((clientX - r.left) / r.width, 0, 1) : 0;
  return t * (stops.length - 1);
}

function wireInput() {
  const track = $('#track');
  let dragging = false;

  const move = e => { if (!dragging) return; v = posToV(e.clientX); render(); e.preventDefault(); };
  const up = e => {
    if (!dragging) return;
    dragging = false;
    try { track.releasePointerCapture(e.pointerId); } catch (_) {}
  };

  // 트랙 아무 곳이나 누르면 그 지점으로 점프 + 즉시 드래그 시작
  track.addEventListener('pointerdown', e => {
    dragging = true;
    try { track.setPointerCapture(e.pointerId); } catch (_) {}
    v = posToV(e.clientX); render();
    track.focus();
    e.preventDefault();
  });
  track.addEventListener('pointermove', move);
  track.addEventListener('pointerup', up);
  track.addEventListener('pointercancel', up);

  // 화살표: 미세 이동(0.04), Shift면 낱말 단위로 점프
  track.addEventListener('keydown', e => {
    const step = e.shiftKey ? 1 : 0.04;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { v = clamp(v + step, 0, stops.length - 1); render(); e.preventDefault(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { v = clamp(v - step, 0, stops.length - 1); render(); e.preventDefault(); }
    else if (e.key === 'Home') { v = 0; render(); e.preventDefault(); }
    else if (e.key === 'End') { v = stops.length - 1; render(); e.preventDefault(); }
  });
}

(async () => {
  try {
    M = await fetch('../synthesis/manifest.json').then(r => r.json());
  } catch (e) {
    $('#span').textContent = 'manifest를 불러오지 못했습니다 (scripts/synthesis-bake.mjs 실행 필요)';
    return;
  }
  if (!M.subsets || !M.subsets.length) { $('#span').textContent = '묶음이 없습니다'; return; }

  rebuildStops(false);       // 기본: 낱말묶음들만 가로지른다
  buildOps();
  buildTicks();
  wireInput();

  $('#incAll').addEventListener('change', async e => {
    const t = stops.length > 1 ? v / (stops.length - 1) : 0; // 비율 보존
    rebuildStops(e.target.checked);
    v = t * (stops.length - 1);
    buildTicks();
    await ensureLoaded(op);
    render();
  });

  await ensureLoaded(op);
  render();
})();
