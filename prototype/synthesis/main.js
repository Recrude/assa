// 합성 — 작품 묶음을 한 장에 포갠 집합적 합성을 본다.
// 굽기 결과(prototype/synthesis/img/<묶음>__<연산>.png) + manifest.json 만 읽음. 런타임 연산 0.
// 연산: 중앙값 / 먹 밀도 / 윤곽 · 묶음: 전체 + 제목별. 데이터 갱신 시 scripts/synthesis-bake.mjs 재실행.

let M;
const state = { op: null, subset: null };
const $ = s => document.querySelector(s);

function buildToggles() {
  $('#ops').innerHTML = M.ops.map(o => `<a data-op="${o.key}">${o.label}</a>`).join('');
  $('#subsets').innerHTML = M.subsets.map(s => `<a data-sub="${s.key}">${s.label} <span class="n">${s.count}</span></a>`).join('');
  $('#ops').querySelectorAll('a').forEach(a => a.addEventListener('click', () => { state.op = a.dataset.op; update(); }));
  $('#subsets').querySelectorAll('a').forEach(a => a.addEventListener('click', () => { state.subset = a.dataset.sub; update(); }));
}

function update() {
  const sub = M.subsets.find(s => s.key === state.subset);
  const op = M.ops.find(o => o.key === state.op);
  const img = $('#composite');
  img.style.opacity = 0;
  const probe = new Image();
  probe.onload = () => { img.src = probe.src; img.style.opacity = 1; };
  probe.src = `img/${state.subset}__${state.op}.png`;
  img.alt = `${sub.label} ${op.label} 합성`;
  $('#caption').innerHTML = `<b>${sub.label}</b> ${sub.count}점을 겹친 <b>${op.label}</b>`;
  $('#contrib').innerHTML = sub.images.map(p => `<img src="/${p}" alt="" loading="lazy">`).join('');
  $('#ops').querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.op === state.op));
  $('#subsets').querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.sub === state.subset));
}

(async () => {
  try {
    M = await fetch('manifest.json').then(r => r.json());
  } catch (e) {
    $('#caption').textContent = 'manifest를 불러오지 못했습니다 (scripts/synthesis-bake.mjs 실행 필요)';
    return;
  }
  state.op = M.ops[0].key;
  state.subset = M.subsets[0].key;
  $('#composite').style.transition = 'opacity .4s';
  buildToggles();
  update();
})();
