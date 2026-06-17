// 공용 실험 네비 — 모든 프로토타입 상단에 메뉴 바 주입. 여기 한 곳만 고치면 전체 반영.
// 정렬(아카이브 도구) + 실험_01~04 단계. 단계 사이는 구분선(│). (먹은 메뉴에서 제외 — ink/ 파일은 보존)
const ARCHIVE = { slug: 'sort', label: '정렬' };
const PHASES = [
  [ { slug: 'cluster', label: '무리' }, { slug: 'throw', label: '던지기' }, { slug: 'type', label: '글' } ],                                   // 실험_01 새 기법
  [ { slug: 'mosaic', label: '모자이크' }, { slug: 'lens', label: '렌즈' }, { slug: 'variation', label: '변주' }, { slug: 'difference', label: '차이' } ], // 실험_02 배열·견주기
  [ { slug: 'synthesis', label: '합성' }, { slug: 'unfold', label: '풀어보기' }, { slug: 'layers', label: '쌓기' }, { slug: 'between', label: '사이' } ],   // 실험_03 합성·만지기
  [ { slug: 'cinema', label: '한 점' }, { slug: 'palette', label: '팔레트' }, { slug: 'measurements', label: '측정' } ],                          // 실험_04 감상·환원·측정
];

const cur = location.pathname.match(/\/prototype\/([^/]+)\//)?.[1];
const link = p => `<a href="/prototype/${p.slug}/"${p.slug === cur ? ' class="active"' : ''}>${p.label}</a>`;

const style = document.createElement('style');
style.textContent = `
.proto-nav{display:flex;align-items:baseline;gap:8px 12px;flex-wrap:wrap;
  padding:10px 16px;border-bottom:1px solid #111;background:#fff;
  font-family:"agchoijeongho-screen","Noto Serif KR","Apple SD Gothic Neo",-apple-system,serif;font-size:14px;}
.proto-nav .home{color:#999;margin-right:8px;}
.proto-nav .sep{color:#ddd;}
.proto-nav a{color:#999;text-decoration:none;white-space:nowrap;}
.proto-nav a.active{color:#111;text-decoration:underline;text-underline-offset:4px;}
.proto-nav a:hover{color:#111;}
`;
document.head.appendChild(style);

const nav = document.createElement('nav');
nav.className = 'proto-nav';
nav.innerHTML =
  `<a class="home" href="/prototype/">안상수 아카이브 · 실험</a>` +
  link(ARCHIVE) +
  PHASES.map(group => `<span class="sep">│</span>` + group.map(link).join('')).join('');
document.body.prepend(nav);
