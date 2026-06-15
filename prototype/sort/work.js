// 작품 상세 — 메타 + 도미넌트 색 swatch + 면적 비교 + 시리즈 위치 + dataset 라벨 + zoom drag pan

const params = new URLSearchParams(location.search);
const id = params.get('id');
const ds = params.get('ds') || 'ahn';

const DATASET_CONF = {
  ahn:    { works: '../../data/works.json',                              visual: '../../data/visual.json',                                  label: '안상수' },
  sm:     { works: '../../data/masters/sulki-min/works.json',            visual: '../../data/masters/sulki-min/visual.json',                label: '슬기와 민' },
  jp2:    { works: '../../data/masters/jinandpark/works.json',           visual: '../../data/masters/jinandpark/visual.json',               label: '진달래박우혁' },
  hk:     { works: '../../data/masters/hongxkim/works.json',             visual: '../../data/masters/hongxkim/visual.json',                 label: '홍은주 김형재' },
  ep:     { works: '../../data/masters/everyday/works.json',             visual: '../../data/masters/everyday/visual.json',                 label: '일상의실천' },
  typo:   { works: '../../data/masters/typo-masters/works.json',         visual: '../../data/masters/typo-masters/visual.json',             label: '타이포 거장' },
  yokoo:  { works: '../../data/masters/yokoo-tadanori/works.json',       visual: '../../data/masters/yokoo-tadanori/visual.json',           label: '요코오 다다노리' },
  jp:     { works: '../../data/masters/japanese-design/works.json',      visual: '../../data/masters/japanese-design/visual.json',          label: '일본 디자인' },
  prints: { works: '../../data/masters/moma-prints/works.json',          visual: '../../data/masters/moma-prints/visual.json',              label: 'MoMA 포스터' },
  tg:     { works: '../../data/masters/tgposters/works.json',            visual: '../../data/masters/tgposters/visual.json',                label: 'tg/posters' },
};

const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const conf = DATASET_CONF[ds] || DATASET_CONF.ahn;

(async () => {
  // 데이터셋 로드 — visual.json 부재(미분석 데이터셋) 시 빈 객체로 안전하게 진행
  const [works, visual] = await Promise.all([
    fetch(conf.works).then(r => r.ok ? r.json() : []).catch(() => []),
    fetch(conf.visual).then(r => r.ok ? r.json() : {}).catch(() => ({})),
  ]);

  if (!works.length) {
    document.querySelector('main').textContent = `데이터셋을 불러올 수 없습니다: ${conf.label || ds}`;
    return;
  }

  const sortedAll = [...works].sort((a, b) => a.id.localeCompare(b.id));
  const idx = sortedAll.findIndex(w => w.id === id);
  if (idx < 0) {
    document.querySelector('main').textContent = `작품을 찾을 수 없습니다: ${id}`;
    return;
  }
  const w = { ...sortedAll[idx], v: visual[id] || {} };

  document.title = `${w.id} — ${w.title || ''} — 안상수 아카이브`;
  document.getElementById('here').textContent = `${w.id} · ${w.title || '—'}`;
  // dataset 라벨
  const dsEl = document.getElementById('ds-label');
  if (dsEl) dsEl.textContent = conf.label;

  // hero 이미지 — image 메타 부재 시 placeholder div로 대체
  const hero = document.getElementById('hero');
  const imgPath = w.image?.local;
  if (imgPath) {
    hero.src = '../../' + imgPath;
    hero.alt = w.title || w.id;
  } else {
    const placeholder = document.createElement('div');
    placeholder.id = 'hero';
    placeholder.className = 'hero-empty';
    placeholder.textContent = '이미지 없음';
    hero.replaceWith(placeholder);
  }

  // ─── 메타 보강 ─────────────────────────────────────
  // 면적 비교: 데이터셋 평균 면적 대비 ___배
  const areas = works.map(x => (x.size?.widthCm || 0) * (x.size?.heightCm || 0)).filter(a => a > 0);
  const avgArea = areas.length ? areas.reduce((s, a) => s + a, 0) / areas.length : 0;
  const myArea = (w.size?.widthCm || 0) * (w.size?.heightCm || 0);
  const areaCompare = (avgArea > 0 && myArea > 0)
    ? `${(myArea / avgArea).toFixed(2)}배 (평균 ${Math.round(avgArea)}cm²)`
    : '—';

  // 시리즈 위치: 같은 시리즈 작품 중 ID 순 위치
  let seriesPos = '—';
  if (w.series) {
    const same = sortedAll.filter(x => x.series === w.series);
    const seriesIdx = same.findIndex(x => x.id === w.id);
    if (seriesIdx >= 0 && same.length > 1) {
      seriesPos = `${w.series} ${seriesIdx + 1} / ${same.length}`;
    } else if (same.length === 1) {
      seriesPos = `${w.series} (단독)`;
    } else {
      seriesPos = w.series;
    }
  }

  // 종류 안 위치
  let typePos = '—';
  if (w.type) {
    const same = sortedAll.filter(x => x.type === w.type);
    const typeIdx = same.findIndex(x => x.id === w.id);
    if (typeIdx >= 0) typePos = `${w.type} ${typeIdx + 1} / ${same.length}`;
    else typePos = w.type;
  }

  // 도미넌트 색 swatch
  const dom = w.v?.dominantColors || [];
  const swatchHtml = dom.length
    ? `<dd class="swatch">${dom.map(c =>
        `<span style="flex:${c.ratio}; background:rgb(${c.rgb.join(',')})" title="${(c.ratio*100).toFixed(0)}%"></span>`
      ).join('')}</dd>`
    : '<dd>—</dd>';

  const FIELDS = [
    ['ID',     `<dd>${escapeHtml(w.id)}</dd>`],
    ['제목',   `<dd>${escapeHtml(w.title || '—')}</dd>`],
    ['작가',   `<dd>${escapeHtml(w.artist || '—')}</dd>`],
    ['시기',   `<dd>${escapeHtml(w.yearMonth || w.year || '—')}</dd>`],
    ['종류',   `<dd class="note">${escapeHtml(typePos)}</dd>`],
    ['시리즈', `<dd class="note">${escapeHtml(seriesPos)}</dd>`],
    ['크기',   `<dd>${escapeHtml(w.size?.raw || '—')}</dd>`],
    ['면적',   `<dd class="note">${escapeHtml(areaCompare)}</dd>`],
    ['재료',   `<dd>${escapeHtml(w.material || '—')}</dd>`],
    ['이력',   `<dd>${escapeHtml(w.history || '—')}</dd>`],
    ['명도',   `<dd>${w.v?.avgLuminance != null ? w.v.avgLuminance.toFixed(3) : '—'}</dd>`],
    ['색상',   `<dd>${w.v?.avgHSL ? `${Math.round(w.v.avgHSL[0])}° ${w.v.avgHSL[1].toFixed(2)} ${w.v.avgHSL[2].toFixed(2)}` : '—'}</dd>`],
    ['엣지',   `<dd>${w.v?.edgeDensity != null ? w.v.edgeDensity.toFixed(3) : '—'}</dd>`],
    ['주색',   swatchHtml],
  ];

  document.getElementById('meta').innerHTML = FIELDS.map(([k, ddHtml]) =>
    `<dt>${k}</dt>${ddHtml}`
  ).join('');

  // ─── zoom 토글 + drag pan (B3) ─ 이미지 있을 때만 ─
  const main = document.querySelector('main');
  if (imgPath) {
    hero.addEventListener('click', e => {
      const zoomed = main.classList.toggle('zoomed');
      if (zoomed) {
        requestAnimationFrame(() => {
          main.scrollLeft = (hero.naturalWidth - main.clientWidth) / 2;
          main.scrollTop  = (hero.naturalHeight - main.clientHeight) / 2;
        });
      } else {
        main.scrollLeft = 0; main.scrollTop = 0;
      }
    });

    // drag-to-pan (zoom 모드일 때만)
    let dragging = false, dragX = 0, dragY = 0, scrollX0 = 0, scrollY0 = 0;
    main.addEventListener('mousedown', e => {
      if (!main.classList.contains('zoomed')) return;
      if (e.target !== hero) return;
      e.preventDefault();
      dragging = true;
      dragX = e.clientX; dragY = e.clientY;
      scrollX0 = main.scrollLeft; scrollY0 = main.scrollTop;
      main.classList.add('grabbing');
    });
    window.addEventListener('mousemove', e => {
      if (!dragging) return;
      main.scrollLeft = scrollX0 - (e.clientX - dragX);
      main.scrollTop  = scrollY0 - (e.clientY - dragY);
    });
    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      main.classList.remove('grabbing');
    });
  }

  // ─── prev/next — 전체 + alt+arrow는 시리즈 안에서 (B4) ───
  const prev = sortedAll[idx - 1];
  const next = sortedAll[idx + 1];
  const prevEl = document.getElementById('prev');
  const nextEl = document.getElementById('next');
  const dsParam = `&ds=${encodeURIComponent(ds)}`;
  if (prev) prevEl.href = `work.html?id=${encodeURIComponent(prev.id)}${dsParam}`;
  else prevEl.style.visibility = 'hidden';
  if (next) nextEl.href = `work.html?id=${encodeURIComponent(next.id)}${dsParam}`;
  else nextEl.style.visibility = 'hidden';
  document.querySelector('.back').href = `index.html#${ds}:id.asc`;

  // 시리즈 안에서의 prev/next
  let seriesPrev = null, seriesNext = null;
  if (w.series) {
    const same = sortedAll.filter(x => x.series === w.series);
    const sIdx = same.findIndex(x => x.id === w.id);
    seriesPrev = same[sIdx - 1] || null;
    seriesNext = same[sIdx + 1] || null;
  }

  document.addEventListener('keydown', e => {
    const inSeriesNav = e.altKey;
    if (e.key === 'ArrowLeft') {
      const target = inSeriesNav ? seriesPrev : prev;
      if (target) location.href = `work.html?id=${encodeURIComponent(target.id)}${dsParam}`;
    } else if (e.key === 'ArrowRight') {
      const target = inSeriesNav ? seriesNext : next;
      if (target) location.href = `work.html?id=${encodeURIComponent(target.id)}${dsParam}`;
    } else if (e.key === 'Escape') {
      if (main.classList.contains('zoomed')) {
        main.classList.remove('zoomed');
        main.scrollLeft = 0; main.scrollTop = 0;
      } else {
        location.href = `index.html#${ds}:id.asc`;
      }
    }
  });
})();
