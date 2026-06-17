// 무리 — 작품을 3D 깊이 장에 띄워 닮은 것끼리 모인 군집으로 본다.
// 위치 = 작품의 실제 색·명도·질감(PCA 3축). 형태는 정하지 않고 데이터에서 *발견*된다.
// 데이터셋을 토글하면 같은 기법이 각 아카이브의 다른 "형태"를 드러낸다.
//
// 크래프트(README 루브릭): 관성 궤도 + 부드러운 달리 + 호버 시 작품이 떠오름 +
// 안개 깊이 + 진입은 pop 아닌 ease-out 조립 + prefers-reduced-motion 존중.

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { DATASETS, loadDataset } from '../datasets.js';

const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const CAP = 600;        // 데이터셋당 최대 렌더 작품 수(초과 시 균등 표본)
const SPREAD = 6.0;     // PCA 표준화 좌표 → 월드 배율
const BASE = 3.2;       // 작품 판 기본 높이(월드)
const $ = s => document.querySelector(s);

// ── 무대 ─────────────────────────────────────────────────────────────
const canvas = $('#gl');
const stage = canvas.parentElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0xffffff, 1);
const maxAniso = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xffffff, 12, 90);   // 먼 작품은 흰 바탕으로 잦아듦 = 깊이

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);

// 카메라 = 구면 궤도(관성). az 수평, el 상하, dist 거리(달리).
const cam = { az: 0.7, el: 0.18, dist: 48, azV: 0, elV: 0, distTarget: 48, last: 0 };
let dragging = false, px = 0, py = 0, lastInput = 0, pointerSeen = false;

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);
resize();

// ── 상태 ─────────────────────────────────────────────────────────────
let current = null;     // { slug, items }
let buildGen = 0;       // 토글 시 늘려서 in-flight 텍스처/조립을 무효화
let hovered = null, selected = null;
const pickables = [];   // 레이캐스트 대상(이미지 메시)
const texLoader = new THREE.TextureLoader();
let loadSlots = 6;      // 동시 텍스처 로드 한도

const _tp = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _ndc = new THREE.Vector2();
const ray = new THREE.Raycaster();
const clock = new THREE.Clock();
const easeOut = t => 1 - Math.pow(1 - t, 3);

// ── PCA: 작품 시각특징 → 3D 위치 ─────────────────────────────────────
// 특징벡터 [chroma_x, chroma_y, 명도, 질감]. 공분산의 상위 3 고유벡터로 사영하면
// 닮은 작품이 가까이 모이고, 데이터셋마다 군집의 형태(공분산 구조)가 달라진다.
function pca3(items) {
  const F = items.map(it => {
    const hr = (it.hue || 0) * Math.PI / 180, s = it.sat || 0;
    return [Math.cos(hr) * s, Math.sin(hr) * s, it.lum ?? 0.5, Math.min(1, (it.edge || 0) * 4)];
  });
  const n = F.length, d = 4;
  const mean = new Array(d).fill(0);
  for (const f of F) for (let j = 0; j < d; j++) mean[j] += f[j];
  for (let j = 0; j < d; j++) mean[j] /= n;
  const C = Array.from({ length: d }, () => new Array(d).fill(0));
  for (const f of F) for (let a = 0; a < d; a++) for (let b = 0; b < d; b++) C[a][b] += (f[a] - mean[a]) * (f[b] - mean[b]);
  for (let a = 0; a < d; a++) for (let b = 0; b < d; b++) C[a][b] /= n;

  // 거듭제곱 반복 + 디플레이션으로 상위 3 고유벡터
  const M = C.map(r => r.slice()), comps = [];
  for (let k = 0; k < 3; k++) {
    let v = new Array(d).fill(0).map((_, i) => (i === k ? 1 : 0.13));
    for (let it = 0; it < 60; it++) {
      const nv = new Array(d).fill(0);
      for (let a = 0; a < d; a++) for (let b = 0; b < d; b++) nv[a] += M[a][b] * v[b];
      const nm = Math.hypot(...nv) || 1;
      for (let a = 0; a < d; a++) nv[a] /= nm;
      v = nv;
    }
    const Mv = new Array(d).fill(0);
    for (let a = 0; a < d; a++) for (let b = 0; b < d; b++) Mv[a] += M[a][b] * v[b];
    let lam = 0; for (let a = 0; a < d; a++) lam += v[a] * Mv[a];
    comps.push(v);
    for (let a = 0; a < d; a++) for (let b = 0; b < d; b++) M[a][b] -= lam * v[a] * v[b];
  }

  // 사영 후 축마다 표준화(std=1) → 데이터셋 무관하게 화면을 채움
  const proj = F.map(f => {
    const c = f.map((x, j) => x - mean[j]);
    return comps.map(cp => cp.reduce((s, vv, j) => s + vv * c[j], 0));
  });
  for (let ax = 0; ax < 3; ax++) {
    let m = 0; for (const p of proj) m += p[ax]; m /= n;
    let sd = 0; for (const p of proj) sd += (p[ax] - m) ** 2; sd = Math.sqrt(sd / n) || 1;
    for (const p of proj) p[ax] = (p[ax] - m) / sd;
  }
  return proj;
}

// 결정적 의사난수(작품 겹침 방지 jitter) — id 해시
function hash01(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10000) / 10000;
}

// ── 구름 만들기 ───────────────────────────────────────────────────────
function teardown() {
  if (!current) return;
  for (const it of current.items) {
    it.group.removeFromParent();
    it.imgMat.map?.dispose();
    it.imgMat.dispose();
    it.backMat.dispose();
    it.geo.dispose();
    it.backGeo.dispose();
  }
  pickables.length = 0;
  current = null;
  hovered = selected = null;
  $('#panel').hidden = true;
}

function buildCloud(slug, items) {
  teardown();
  const gen = ++buildGen;

  // 표본 축소(균등) — 큰 데이터셋도 60fps 유지
  let used = items, sampled = false;
  if (items.length > CAP) {
    const step = items.length / CAP;
    used = Array.from({ length: CAP }, (_, i) => items[Math.floor(i * step)]);
    sampled = true;
  }
  const pos = pca3(used);

  const built = [];
  for (let i = 0; i < used.length; i++) {
    const src = used[i];
    const it = { ...src };
    const jx = (hash01(it.id + 'x') - 0.5), jy = (hash01(it.id + 'y') - 0.5), jz = (hash01(it.id + 'z') - 0.5);
    it.home = new THREE.Vector3(pos[i][0] * SPREAD + jx, pos[i][1] * SPREAD + jy, pos[i][2] * SPREAD + jz);

    const ar = Math.min(2.4, Math.max(0.42, it.aspect || 1));   // 극단 비율 클램프
    it.scaleBase = 1;
    const w = BASE * ar, h = BASE;

    const group = new THREE.Group();
    group.position.copy(it.home);

    // 뒤판(#111) — 흰 작품을 흰 바탕에서 떼어 주는 얇은 테두리
    const backGeo = new THREE.PlaneGeometry(w + 0.12, h + 0.12);
    const backMat = new THREE.MeshBasicMaterial({ color: 0x111111, fog: true });
    const back = new THREE.Mesh(backGeo, backMat);
    back.position.z = -0.02;
    group.add(back);

    // 이미지 판 — 처음엔 평균색, 텍스처는 가까운 것부터 스트리밍
    const geo = new THREE.PlaneGeometry(w, h);
    const [r, g, b] = it.rgb;
    const imgMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(r / 255, g / 255, b / 255), fog: true });
    const img = new THREE.Mesh(geo, imgMat);
    img.userData.item = it;
    group.add(img);

    it.group = group; it.img = img; it.imgMat = imgMat; it.geo = geo; it.backMat = backMat; it.backGeo = backGeo;
    it.textured = false; it.loading = false;
    it.appear = REDUCE ? 1 : 0;
    it.delay = REDUCE ? 0 : (i / used.length) * 0.6;   // 조립 stagger
    it.startT = performance.now() / 1000;              // stagger 기준점

    group.scale.setScalar(it.appear);
    scene.add(group);
    pickables.push(img);
    built.push(it);
  }

  // 카메라 자동 맞춤 — 구름 반경을 재서 데이터셋마다 화면에 맞춘다.
  // 프레이밍은 85퍼센타일 반경(이상치 몇 점이 화면을 비우지 않게), 안개는 전체 반경.
  const radii = built.map(it => it.home.length()).sort((a, b) => a - b);
  const frameR = radii[Math.floor(radii.length * 0.72)] || radii[radii.length - 1] || 10;
  const vfov = camera.fov * Math.PI / 180;
  const fit = Math.max(14, Math.min(110, frameR / Math.tan(vfov / 2) / Math.min(1, camera.aspect || 1) * 1.02));
  cam.distTarget = fit;
  if (gen === 1) cam.dist = fit;   // 첫 로드는 줌 애니메이션 없이 바로 맞춤

  current = { slug, items: built, sampled, total: items.length, fogR: frameR };
  updateCaption();
  pumpTextures();
  return gen;
}

// 텍스처 스트리밍 — 카메라에 가까운 미텍스처 작품부터
function pumpTextures() {
  if (!current) return;
  const gen = buildGen;
  const pend = current.items.filter(it => !it.textured && !it.loading && it.image);
  if (!pend.length) return;
  pend.sort((a, b) => a.group.position.distanceToSquared(camera.position) - b.group.position.distanceToSquared(camera.position));
  while (loadSlots > 0 && pend.length) {
    const it = pend.shift();
    it.loading = true; loadSlots--;
    texLoader.load(it.image,
      tex => {
        loadSlots++;
        if (gen !== buildGen) { tex.dispose(); return; }   // 토글로 폐기됨
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = maxAniso;
        it.imgMat.map = tex;
        it.imgMat.color.setHex(0xffffff);
        it.imgMat.needsUpdate = true;
        it.textured = true; it.loading = false;
      },
      undefined,
      () => { loadSlots++; it.loading = false; it.textured = true; }  // 실패 시 평균색 유지
    );
  }
}
setInterval(pumpTextures, 250);

// ── 캡션 / 패널 ──────────────────────────────────────────────────────
function updateCaption() {
  if (!current) return;
  const ds = DATASETS.find(d => d.slug === current.slug);
  const cnt = current.sampled ? `${current.items.length}/${current.total} 표본` : `${current.items.length}점`;
  let h = `<b>${ds.label}</b> ${cnt}`;
  if (hovered) h += ` &nbsp; <span class="hv">${hovered.title}${hovered.year ? ' · ' + hovered.year : ''}</span>`;
  $('#cap').innerHTML = h;
}

function showPanel(it) {
  const ds = DATASETS.find(d => d.slug === current.slug);
  const row = (k, v) => v ? `<div class="pr"><span class="k">${k}</span><span class="v">${v}</span></div>` : '';
  $('#panel').innerHTML =
    `<div class="pt">${it.title}</div>` +
    row('연도', it.year) + row('종류', it.type) + row('계열', it.series) +
    row('아카이브', ds.label) + row('id', it.id) +
    `<div class="px" id="px">닫기</div>`;
  $('#panel').hidden = false;
  $('#px').onclick = () => deselect();
}
function deselect() { selected = null; $('#panel').hidden = true; }

// ── 입력 ─────────────────────────────────────────────────────────────
canvas.addEventListener('pointerdown', e => {
  dragging = true; px = e.clientX; py = e.clientY; lastInput = performance.now();
  canvas.classList.add('grabbing'); canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  pointerSeen = true;
  const rect = canvas.getBoundingClientRect();
  _ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  _ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  if (dragging) {
    const dx = e.clientX - px, dy = e.clientY - py; px = e.clientX; py = e.clientY;
    cam.az -= dx * 0.005; cam.el += dy * 0.005;
    cam.el = Math.max(-1.35, Math.min(1.35, cam.el));
    cam.azV = -dx * 0.005; cam.elV = dy * 0.005;       // 놓을 때 관성으로 이어감
    lastInput = performance.now();
  }
});
canvas.addEventListener('pointerleave', () => {
  pointerSeen = false;
  if (hovered) { hovered = null; updateCaption(); canvas.classList.remove('pickable'); }
});
addEventListener('pointerup', e => {
  if (!dragging) return;
  dragging = false; canvas.classList.remove('grabbing');
  // 거의 안 움직였으면 클릭으로 간주 → 선택/해제
  if (Math.abs(e.clientX - px) < 4 && Math.abs(e.clientY - py) < 4) {
    if (hovered) { selected = hovered; showPanel(selected); }
    else deselect();
  }
});
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  cam.distTarget = Math.max(14, Math.min(120, cam.distTarget * (1 + e.deltaY * 0.0012)));
  lastInput = performance.now();
}, { passive: false });
addEventListener('keydown', e => { if (e.key === 'Escape') deselect(); });

// ── 데이터셋 토글 ─────────────────────────────────────────────────────
function buildDsBar() {
  $('#ds-list').innerHTML = DATASETS.map(d => `<a data-slug="${d.slug}">${d.label}</a>`).join('  ');
  $('#ds-list').querySelectorAll('a').forEach(a =>
    a.addEventListener('click', () => switchDataset(a.dataset.slug)));
}
function markActive(slug) {
  $('#ds-list').querySelectorAll('a').forEach(a => a.classList.toggle('active', a.dataset.slug === slug));
}
async function switchDataset(slug) {
  if (current && current.slug === slug) return;
  markActive(slug);
  $('#loading').hidden = false;
  $('#cap').innerHTML = '';
  try {
    const items = await loadDataset(slug);
    if (!items.length) { $('#loading').textContent = '이미지가 있는 작품이 없습니다'; return; }
    buildCloud(slug, items);   // 카메라는 buildCloud의 오토핏이 데이터셋에 맞춰 잡음
  } catch (err) {
    $('#loading').textContent = '불러오기 실패: ' + slug;
    console.error(err); return;
  }
  $('#loading').hidden = true;
}

// ── 렌더 루프 ────────────────────────────────────────────────────────
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  const now = performance.now();

  // 카메라 관성 + 달리(ease)
  if (!dragging) {
    cam.az += cam.azV; cam.el += cam.elV;
    cam.azV *= 0.94; cam.elV *= 0.94;
    cam.el = Math.max(-1.35, Math.min(1.35, cam.el));
    // 유휴 시 은은한 자동 표류(reduced-motion이면 끔)
    if (!REDUCE && now - lastInput > 2600) cam.azV += 0.00018;
  }
  cam.dist += (cam.distTarget - cam.dist) * 0.10;
  const ce = Math.cos(cam.el), se = Math.sin(cam.el);
  camera.position.set(cam.dist * ce * Math.sin(cam.az), cam.dist * se, cam.dist * ce * Math.cos(cam.az));
  camera.lookAt(0, 0, 0);

  // 안개를 카메라 거리·구름 반경에 묶어 깊이감 유지(고정 안개가 구름을 통째로 날리는 화이트아웃 방지)
  if (current) {
    scene.fog.near = Math.max(1, cam.dist - current.fogR * 1.3);
    scene.fog.far = cam.dist + current.fogR * 2.6;
  }

  // 호버 레이캐스트 (실제 포인터가 움직인 뒤에만 — 중앙 유령호버 방지)
  if (current && !dragging && pointerSeen) {
    ray.setFromCamera(_ndc, camera);
    const hit = ray.intersectObjects(pickables, false)[0];
    const h = hit ? hit.object.userData.item : null;
    if (h !== hovered) { hovered = h; updateCaption(); canvas.classList.toggle('pickable', !!h); }
  }

  // 작품 갱신 — 조립 / 호버 떠오름 / 선택 / 빌보드
  if (current) {
    for (const it of current.items) {
      if (it.appear < 1) {
        const t = (now / 1000) - it.startT - it.delay;
        it.appear = t <= 0 ? 0 : Math.min(1, t / 0.7);
      }
      const e = it.appear < 1 ? easeOut(it.appear) : 1;

      _tp.copy(it.home);
      let ts = it.scaleBase;
      if (e < 1) { _tp.multiplyScalar(0.72 + 0.28 * e); ts *= e; }

      if (it === selected) {
        _tp.lerp(camera.position, 0.16);     // 강하게 떠오름
        ts = it.scaleBase * 2.1;
      } else if (it === hovered) {
        _tp.lerp(camera.position, 0.06);
        ts = it.scaleBase * 1.32;
      } else if (selected) {
        ts = it.scaleBase * 0.9;             // 선택 중 나머지는 살짝 물러남
      }

      it.group.position.lerp(_tp, REDUCE ? 1 : 0.16);
      const cs = it.group.scale.x + (ts - it.group.scale.x) * (REDUCE ? 1 : 0.16);
      it.group.scale.setScalar(cs);
      it.group.quaternion.copy(camera.quaternion);  // 빌보드(항상 카메라를 봄)
    }
  }

  renderer.render(scene, camera);
}

// ── 시작 ─────────────────────────────────────────────────────────────
buildDsBar();
frame();
switchDataset('ahn');
