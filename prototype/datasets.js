// 공용 데이터셋 모듈 — 모든 프로토타입이 같은 데이터셋을 같은 방식으로 로드한다.
// 메뉴 = [기법] × [데이터셋] 매트릭스의 뼈대. 새 프로토타입은 이 모듈만 import 하면
// 11개 아카이브를 토글로 옮겨가며 같은 기법을 비교할 수 있다.
//
// 데이터 규칙(확인됨):
//   works.json  = 배열. 각 항목 { id, year, type, series, title, image:{ local, remote } }
//   visual.json = id로 키된 객체. { [id]: { avgRGB, avgHSL:[h,s,l], avgLuminance,
//                                           edgeDensity, aspectRatio, dominantColors:[{rgb,ratio}] } }
//   image.local = 루트상대 ("data/.../x.jpg") → 로드 시 "/" + local
//
// synthetic-5k 는 이미지가 없어(색만) 사진 기반 기법엔 부적합 → 기본 목록에서 제외.

export const DATASETS = [
  { slug: 'ahn', label: '안상수', works: '/data/works.json', visual: '/data/visual.json' },
];

const _cache = new Map();

// 한 데이터셋을 정규화된 작품 배열로 로드(캐시됨).
// 반환: [{ id, title, year, type, series, image,         // image = 루트상대 URL
//          hue(0~360), sat(0~1), lum(0~1), edge, aspect,  // 시각 특징
//          rgb:[r,g,b], dominant:[[r,g,b]...] }]
export async function loadDataset(slug) {
  if (_cache.has(slug)) return _cache.get(slug);
  const ds = DATASETS.find(d => d.slug === slug);
  if (!ds) throw new Error('unknown dataset: ' + slug);

  const [works, visual] = await Promise.all([
    fetch(ds.works).then(r => r.json()),
    fetch(ds.visual).then(r => r.json()).catch(() => ({})),
  ]);

  const items = [];
  for (const w of works) {
    const v = visual[w.id];
    if (!v) continue;                         // 분석 안 된 항목 제외
    const local = w.image?.local;
    if (!local) continue;                     // 이미지 없는 항목 제외
    const hsl = v.avgHSL || [0, 0, v.avgLuminance ?? 0.5];
    items.push({
      id: w.id,
      title: w.title || w.id,
      year: w.year ?? null,
      type: w.type || '',
      series: w.series || '',
      image: '/' + local.replace(/^\//, ''),
      hue: hsl[0] || 0,
      sat: hsl[1] || 0,
      lum: v.avgLuminance ?? hsl[2] ?? 0.5,
      edge: v.edgeDensity ?? 0,
      aspect: v.aspectRatio || 1,
      rgb: v.avgRGB || [128, 128, 128],
      dominant: (v.dominantColors || []).map(d => d.rgb),
    });
  }
  _cache.set(slug, items);
  return items;
}
