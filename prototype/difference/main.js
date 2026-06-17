// 차이 — 두 묶음의 합성(synthesis가 구운 것)을 클라이언트에서 빼서 무엇이 다른지 본다.
// 추가 굽기 없음: ../synthesis/img/<묶음>__<연산>.png 두 장을 canvas 'difference'로 합성.
// 밝은 곳 = 그 자리에서 A와 B가 크게 다름. 어두운 곳 = 둘이 같음(공유 구조).

let M;
const state = { op: null, a: null, b: null };
const $ = s => document.querySelector(s);
const cpath = (sub, op) => `../synthesis/img/${sub}__${op}.png`;
const loadImg = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

function buildControls() {
  $('#ops').innerHTML = M.ops.map(o => `<a data-op="${o.key}">${o.label}</a>`).join('');
  const optHtml = M.subsets.map(s => `<option value="${s.key}">${s.label} (${s.count})</option>`).join('');
  $('#aSel').innerHTML = optHtml; $('#bSel').innerHTML = optHtml;
  $('#aSel').value = state.a; $('#bSel').value = state.b;
  $('#ops').querySelectorAll('a').forEach(a => a.addEventListener('click', () => { state.op = a.dataset.op; update(); }));
  $('#aSel').addEventListener('change', e => { state.a = e.target.value; update(); });
  $('#bSel').addEventListener('change', e => { state.b = e.target.value; update(); });
}

async function update() {
  const op = M.ops.find(o => o.key === state.op);
  const A = M.subsets.find(s => s.key === state.a);
  const B = M.subsets.find(s => s.key === state.b);
  $('#aImg').src = cpath(state.a, state.op); $('#bImg').src = cpath(state.b, state.op);
  $('#aCap').textContent = `${A.label} ${A.count}`; $('#bCap').textContent = `${B.label} ${B.count}`;
  $('#caption').innerHTML = `<b>${A.label}</b> ↔ <b>${B.label}</b> · ${op.label}의 차이`;
  $('#ops').querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.op === state.op));

  const [ia, ib] = await Promise.all([loadImg(cpath(state.a, state.op)), loadImg(cpath(state.b, state.op))]);
  const c = $('#diff');
  const w = ia?.naturalWidth || 500, h = ia?.naturalHeight || 500;
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
  if (ia) ctx.drawImage(ia, 0, 0, w, h);
  if (ib) { ctx.globalCompositeOperation = 'difference'; ctx.drawImage(ib, 0, 0, w, h); }
  ctx.globalCompositeOperation = 'source-over';
  // 차이를 또렷하게 (×2 증폭)
  try {
    const d = ctx.getImageData(0, 0, w, h), p = d.data;
    for (let i = 0; i < p.length; i += 4) { p[i] = Math.min(255, p[i] * 2); p[i + 1] = Math.min(255, p[i + 1] * 2); p[i + 2] = Math.min(255, p[i + 2] * 2); }
    ctx.putImageData(d, 0, 0);
  } catch (e) { /* 동일출처면 문제없음 */ }
}

(async () => {
  try {
    M = await fetch('../synthesis/manifest.json').then(r => r.json());
  } catch (e) {
    $('#caption').textContent = 'manifest를 불러오지 못했습니다 (scripts/synthesis-bake.mjs 실행 필요)';
    return;
  }
  state.op = M.ops[0].key;
  const subs = M.subsets;
  state.a = (subs.find(s => s.key === 't0') || subs[0]).key;  // 홀려라
  state.b = (subs.find(s => s.key === 't1') || subs[subs.length - 1]).key;  // 멋
  buildControls();
  update();
})();
