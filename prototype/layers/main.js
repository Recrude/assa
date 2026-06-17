// 쌓기 — 한 낱말의 변주를 반투명하게 겹쳐 쌓는다.
// 아이디어: 많이 쌓을수록, 변주들 사이에서 '안 변하는' 곳(공통 뼈대)은 진해지고
//          '매번 달라지는' 곳(그때그때의 장식)은 흐려진다. 쌓는 손으로 공통과 변주를 갈라낸다.
//   · 교집합(multiply): 흰 바탕에서 시작해 어두운잉크-흰바탕 작품을 곱셈 합성.
//     → 모든 작품에서 어두운 화소만 끝까지 어둡게 남는다(공통 뼈대). 일부에서만 어두운 곳은 흐려진다.
//   · 평균(source-over, alpha 1/k): k장의 평균 — 흐릿한 겹침(블러).
// 재료: 제목 + 이미지 + 날짜 (전부 확보된 데이터, 새 콘텐츠 0). 이미지는 동일 출처 → 캔버스 untainted.

const MIN_VARIATIONS = 3;          // ≥3점인 낱말만 '낱말'로 제공
let WORDS = [];                    // [{ title, works:[...] (날짜순) }]
let cur = null;                    // 현재 낱말
let mode = 'avg';                  // 'avg' = 평균(기본) | 'mul' = 합집합(먹 이미지 multiply는 union=닿은 영역)
let k = 1;                         // 쌓은 개수
let imgs = [];                     // 현재 낱말의 로드된 Image[] (works와 같은 순서, 실패 시 null)

let canvas, ctx, scrub, strip, kread, empty;
let drawSeq = 0;                   // 비동기 합성 경합 방지 토큰

const $ = s => document.querySelector(s);
const escapeHtml = s => (s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const imgSrc = o => '/' + (o.image?.local || '');
const dateKey = o => (o.year || 0) * 12 + (o.month || 0);
const loadImg = src => new Promise(res => {
  const im = new Image();
  im.onload = () => res(im);
  im.onerror = () => res(null);
  im.src = src;
});

async function load() {
  const works = await fetch('/data/works.json').then(r => r.json());
  const by = {};
  for (const o of works) {
    const key = o.title || '—';
    (by[key] = by[key] || []).push(o);
  }
  WORDS = Object.entries(by)
    .map(([title, ws]) => ({
      title,
      works: ws.sort((a, b) => (dateKey(a) - dateKey(b)) || a.id.localeCompare(b.id)),
    }))
    .filter(w => w.works.length >= MIN_VARIATIONS)            // 쌓을 게 있어야 한다
    .sort((a, b) => b.works.length - a.works.length || a.title.localeCompare(b.title, 'ko'));
}

function buildLexicon() {
  const el = $('#lexicon');
  el.innerHTML = '';
  WORDS.forEach(word => {
    const a = document.createElement('a');
    a.className = 'word';
    a.style.fontSize = (14 + Math.min(word.works.length, 24) * 1.1).toFixed(0) + 'px';
    a.innerHTML = `${escapeHtml(word.title)} <span class="n">${word.works.length}</span>`;
    a.addEventListener('click', () => selectWord(word));
    word._el = a;
    el.appendChild(a);
  });
}

function selectWord(word) {
  cur = word;
  WORDS.forEach(w => w._el.classList.toggle('active', w === word));
  $('#word-title').textContent = word.title;
  $('#word-count').textContent = word.works.length + '점';
  empty.style.display = 'none';

  const n = word.works.length;
  scrub.min = 1; scrub.max = n; scrub.step = 1;
  k = Math.min(k, n); if (k < 1) k = 1;
  scrub.value = k;

  // 필름스트립 — 클릭하면 그 점까지 쌓는다
  strip.innerHTML = '';
  word.works.forEach((o, i) => {
    const fig = document.createElement('figure');
    const t = document.createElement('img');
    t.src = imgSrc(o); t.alt = '';
    const cap = document.createElement('figcaption');
    cap.textContent = o.yearMonth || '';
    fig.appendChild(t); fig.appendChild(cap);
    fig.addEventListener('click', () => setK(i + 1));
    strip.appendChild(fig);
  });

  // 이미지 선로딩 → k를 바꿀 때마다 즉시 재합성(깜빡임 없음)
  const seq = ++drawSeq;
  imgs = new Array(n).fill(null);
  resizeCanvas();
  draw();                                                     // 우선 가능한 만큼 즉시 그림
  word.works.forEach((o, i) => {
    loadImg(imgSrc(o)).then(im => {
      if (seq !== drawSeq) return;                            // 그 사이 다른 낱말로 바뀜
      imgs[i] = im;
      draw();                                                 // 도착할 때마다 갱신
    });
  });
  setK(k);
}

function setMode(m) {
  mode = m;
  $('#mode-mul').classList.toggle('active', m === 'mul');
  $('#mode-avg').classList.toggle('active', m === 'avg');
  draw();
}

function setK(v) {
  if (!cur) return;
  const n = cur.works.length;
  k = Math.max(1, Math.min(n, Math.round(v)));
  scrub.value = k;
  kread.textContent = `쌓기 ${k} / ${n}`;
  [...strip.children].forEach((fig, idx) => fig.classList.toggle('on', idx < k));  // 처음 k장 = 쌓인 것
  draw();
}

// DPR 인식 + 무대 크기에 맞춰 캔버스 백버퍼 설정
function resizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  const r = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(r.width * dpr));
  const h = Math.max(1, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}

// 한 작품을 캔버스에 꽉 맞춰 가운데 정렬해 그린다(비율 유지).
function drawFit(im) {
  const cw = canvas.width, ch = canvas.height;
  const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
  if (!iw || !ih) return;
  const s = Math.min(cw / iw, ch / ih);
  const dw = iw * s, dh = ih * s;
  ctx.drawImage(im, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
}

function draw() {
  if (!ctx) return;
  const cw = canvas.width, ch = canvas.height;
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, cw, ch);
  if (!cur) return;

  // 처음 k장 중 실제 로드된 것만 합성
  const stack = imgs.slice(0, k).filter(Boolean);
  if (!stack.length) return;

  if (mode === 'mul') {
    // 교집합 — 곱셈. 모든 장에서 어두운 화소만 어둡게 남는다(공통 뼈대).
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 1;
    for (const im of stack) drawFit(im);
  } else {
    // 평균 — 각 장 alpha 1/m 으로 덧칠 → m장의 평균(흐릿한 겹침).
    ctx.globalCompositeOperation = 'source-over';
    const m = stack.length;
    for (let i = 0; i < m; i++) {
      ctx.globalAlpha = 1 / (i + 1);                          // 누적 평균: 1, 1/2, 1/3 … → 균등 평균
      drawFit(stack[i]);
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}

// 캔버스 위 드래그/클릭으로도 k 조절 (좌→우 = 적게→많이)
function kFromPointer(clientX) {
  if (!cur) return k;
  const r = canvas.getBoundingClientRect();
  const f = (clientX - r.left) / Math.max(1, r.width);
  const n = cur.works.length;
  return Math.max(1, Math.min(n, Math.round(f * (n - 1)) + 1));
}

(async () => {
  canvas = $('#canvas');
  ctx = canvas.getContext('2d');
  scrub = $('#scrub');
  strip = $('#strip');
  kread = $('#kread');
  empty = $('#empty');

  $('#mode-mul').addEventListener('click', () => setMode('mul'));
  $('#mode-avg').addEventListener('click', () => setMode('avg'));
  scrub.addEventListener('input', e => setK(parseInt(e.target.value, 10)));

  // 캔버스 드래그로 쌓기
  let dragging = false;
  canvas.addEventListener('pointerdown', e => {
    if (!cur) return;
    dragging = true; canvas.setPointerCapture(e.pointerId);
    setK(kFromPointer(e.clientX));
  });
  canvas.addEventListener('pointermove', e => { if (dragging) setK(kFromPointer(e.clientX)); });
  const endDrag = () => { dragging = false; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // 무대 크기 변하면 캔버스 다시 맞춰 그림
  window.addEventListener('resize', () => { resizeCanvas(); draw(); });

  $('#count').textContent = '셋부터 스물셋까지';

  try {
    await load();
  } catch (e) {
    empty.textContent = '데이터를 불러오지 못했습니다 (scripts/serve 실행 필요)';
    return;
  }
  if (!WORDS.length) { empty.textContent = '쌓을 낱말이 없습니다'; return; }
  buildLexicon();
  selectWord(WORDS[0]);                                       // 가장 많은 낱말(홀려라)부터
})();
