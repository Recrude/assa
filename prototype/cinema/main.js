// 한 점 — 한 번에 한 작품만 큰 화면으로 응시한다. 배열·비교가 아니라 '머무름'.
// 정렬·렌즈가 "전체를 어떻게 볼까"라면, 여기선 작품 하나에 시간을 준다.
// 이전/다음·섞기로 넘기고, 재생을 켜면 ~4초마다 스스로 넘어간다(슬라이드 상영).
// 전환은 부드러운 크로스페이드(~500ms). 재료: 이미지 + 제목·시기·크기·재료·소장 (전부 확보된 데이터).
// 데이터: /data/works.json (현재 50점, 태그된 ~1000점 들어오면 그대로 확장).

const AUTOPLAY_MS = 4000;   // 재생 시 한 점에 머무는 시간
const FADE_MS = 500;        // style.css 의 .layer transition 과 맞춤

let works = [];             // id 순 작품 배열 (기본 순서)
let idx = 0;                // 현재 인덱스
let front = null, back = null;   // 두 겹 이미지 중 지금 보이는/숨은 쪽
let playing = false;
let timer = null;

// DOM
let layA, layB, statusEl, metaTitle, metaLine, counterEl, btnPlay;

const imgSrc = o => '/' + (o?.image?.local || '');
const sizeText = o =>
  o?.size?.raw ||
  (o?.size?.widthCm ? `${o.size.widthCm} × ${o.size.heightCm} cm` : '');

// 정보 한 줄: 제목은 위, 나머지는 가운뎃점으로 묶어 아래.
function renderMeta(o) {
  metaTitle.textContent = o?.title || '무제';
  const parts = [o?.yearMonth, sizeText(o), o?.material, o?.collection].filter(Boolean);
  metaLine.textContent = parts.join('  ·  ');
  counterEl.textContent = works.length ? `${idx + 1} / ${works.length}` : '—';
  document.title = `한 점 — ${o?.title || '안상수 아카이브'}`;
}

// 크로스페이드: 숨은 겹에 새 이미지를 올린 뒤 투명도를 맞바꾼다.
function show(i) {
  if (!works.length) return;
  idx = ((i % works.length) + works.length) % works.length;   // 양끝 순환
  const o = works[idx];

  // 같은 이미지를 두 번 올리지 않도록 src 비교(쿼리 제거).
  const url = imgSrc(o);
  back.onerror = () => { back.alt = '이미지를 불러오지 못했습니다'; };
  back.alt = o?.title || '';
  back.src = url;

  // 투명도 스왑 → 크로스페이드
  back.style.opacity = '1';
  front.style.opacity = '0';
  [front, back] = [back, front];   // 역할 교대

  renderMeta(o);
}

function next() { show(idx + 1); }
function prev() { show(idx - 1); }

function shuffle() {
  if (works.length < 2) return;
  let r = idx;
  while (r === idx) r = Math.floor(Math.random() * works.length);   // 같은 점 연속 회피
  show(r);
}

// ─── 자동 재생(상영) ──────────────────────────────────────
function tick() { next(); }
function startAutoplay() {
  if (playing || works.length < 2) return;
  playing = true;
  btnPlay.textContent = '멈춤';
  btnPlay.classList.add('active');
  btnPlay.setAttribute('aria-pressed', 'true');
  timer = setInterval(tick, AUTOPLAY_MS);
}
function stopAutoplay() {
  playing = false;
  btnPlay.textContent = '재생';
  btnPlay.classList.remove('active');
  btnPlay.setAttribute('aria-pressed', 'false');
  if (timer) { clearInterval(timer); timer = null; }
}
function toggleAutoplay() { playing ? stopAutoplay() : startAutoplay(); }

// 수동 조작 시 타이머를 되감아 방금 넘긴 점에도 온전한 시간을 준다.
function bumpAutoplay() {
  if (!playing) return;
  clearInterval(timer);
  timer = setInterval(tick, AUTOPLAY_MS);
}

function setStatus(msg) {
  if (msg == null) { statusEl.classList.add('hidden'); return; }
  statusEl.textContent = msg;
  statusEl.classList.remove('hidden');
}

// ─── 입력 ────────────────────────────────────────────────
function wireControls() {
  document.getElementById('prev').addEventListener('click', () => { prev(); bumpAutoplay(); });
  document.getElementById('next').addEventListener('click', () => { next(); bumpAutoplay(); });
  document.getElementById('shuffle').addEventListener('click', () => { shuffle(); bumpAutoplay(); });
  btnPlay.addEventListener('click', toggleAutoplay);

  window.addEventListener('keydown', e => {
    // 입력란 등에 포커스가 있으면 단축키를 가로채지 않는다(현재는 없지만 안전하게).
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); bumpAutoplay(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); bumpAutoplay(); }
    else if (e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); toggleAutoplay(); }
  });

  // 보이지 않는 탭에서는 상영을 멈춰 둔다(되돌아오면 그대로 둠 — 사용자가 다시 켠다).
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopAutoplay(); });
}

// ─── 시작 ────────────────────────────────────────────────
(async () => {
  layA = document.getElementById('layA');
  layB = document.getElementById('layB');
  statusEl = document.getElementById('status');
  metaTitle = document.getElementById('meta-title');
  metaLine = document.getElementById('meta-line');
  counterEl = document.getElementById('counter');
  btnPlay = document.getElementById('play');
  front = layA; back = layB;

  // .layer transition 시간을 CSS 와 일치시킨다(가독성용 — 동작엔 영향 없음).
  layA.style.transitionDuration = layB.style.transitionDuration = FADE_MS + 'ms';

  wireControls();

  try {
    const res = await fetch('/data/works.json');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    works = (Array.isArray(data) ? data : [])
      .filter(o => o && o.image?.local)                 // 이미지 없는 항목 제외
      .sort((a, b) => (a.id || '').localeCompare(b.id || ''));   // 기본 = id 순
  } catch (err) {
    console.warn('[cinema] works.json 로드 실패:', err);
    setStatus('작품을 불러오지 못했습니다. (data/works.json)');
    counterEl.textContent = '—';
    return;
  }

  if (!works.length) { setStatus('표시할 작품이 없습니다.'); return; }

  setStatus(null);
  show(0);
})();
