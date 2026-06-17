// 변주 — 한 낱말의 변주 세트를 비교한다.
// 검증으로 도달한 구조: 이 oeuvre의 자연 단위 = "낱말 × 그 낱말의 변주들"(홀려라 23, 멋 7…).
// 배열이 아니라 '비교' — 같은 말이 시간 따라 어떻게 달라지나를 스크럽으로 본다.
// 재료: 제목 + 이미지 + 날짜 (전부 확보된 데이터, 새 콘텐츠 0).

let WORDS = [];          // [{ title, works: [작품...] (날짜순) }]
let cur = null;          // 현재 낱말의 works
let layA, layB, scrub, strip, meta;

async function load() {
  const [w, v] = await Promise.all([
    fetch('/data/works.json').then(r => r.json()),
    fetch('/data/visual.json').then(r => r.json()),
  ]);
  const by = {};
  for (const o of w) {
    const key = o.title || '—';
    (by[key] = by[key] || []).push(o);
  }
  WORDS = Object.entries(by).map(([title, works]) => ({
    title,
    works: works.sort((a, b) => ((a.year || 0) * 12 + (a.month || 0)) - ((b.year || 0) * 12 + (b.month || 0)) || a.id.localeCompare(b.id)),
  })).sort((a, b) => b.works.length - a.works.length || a.title.localeCompare(b.title, 'ko'));
}

function buildLexicon() {
  const el = document.getElementById('lexicon');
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

const escapeHtml = s => (s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const imgSrc = o => '/' + (o.image?.local || '');

function selectWord(word) {
  cur = word.works;
  WORDS.forEach(w => w._el.classList.toggle('active', w === word));
  document.getElementById('word-title').textContent = word.title;
  document.getElementById('word-count').textContent = word.works.length + '점';
  document.getElementById('empty').style.display = 'none';

  const n = cur.length;
  scrub.min = 0; scrub.max = Math.max(0, n - 1); scrub.value = 0;
  scrub.disabled = n <= 1;

  // 필름스트립
  strip.innerHTML = '';
  cur.forEach((o, i) => {
    const t = document.createElement('img');
    t.src = imgSrc(o); t.alt = '';
    t.addEventListener('click', () => { scrub.value = i; setScrub(i); });
    strip.appendChild(t);
  });

  layA._i = layB._i = -1;
  setScrub(0);
}

function setScrub(v) {
  if (!cur) return;
  const n = cur.length;
  v = Math.max(0, Math.min(n - 1, v));
  const i = Math.floor(v), next = Math.min(i + 1, n - 1), f = v - i;
  if (layA._i !== i) { layA.src = imgSrc(cur[i]); layA._i = i; }
  if (layB._i !== next) { layB.src = imgSrc(cur[next]); layB._i = next; }
  layA.style.opacity = (1 - f).toFixed(3);
  layB.style.opacity = f.toFixed(3);

  const focus = cur[Math.round(v)];
  const s = focus.size?.raw || (focus.size?.widthCm ? `${focus.size.widthCm}×${focus.size.heightCm}cm` : '');
  meta.textContent = [focus.yearMonth, s, focus.material, focus.collection].filter(Boolean).join('  ·  ');
  // 스트립 활성
  const fi = Math.round(v);
  [...strip.children].forEach((c, idx) => c.classList.toggle('on', idx === fi));
}

(async () => {
  layA = document.getElementById('layA');
  layB = document.getElementById('layB');
  scrub = document.getElementById('scrub');
  strip = document.getElementById('strip');
  meta = document.getElementById('meta');
  document.getElementById('count').textContent = '낱말 한 점부터 스무 점 넘게까지';
  scrub.addEventListener('input', e => setScrub(parseFloat(e.target.value)));
  await load();
  buildLexicon();
  if (WORDS.length) selectWord(WORDS[0]); // 가장 많은 낱말(홀려라)부터
})();
