// 화면 한글 검사용: 예시 데이터만 돌려주는 로컬 PostgREST 대역(FB-1129-I18N-LEAK-LINT). 비밀 값·실제 DB 를 쓰지 않는다.
// 데이터 상태는 사용자 사진 image-54·55 를 그대로 흉내 낸다: 영어 읽기에서도 한국어 크리에이터 이름, 한국어 캡션, 번역 없는 공지 제목.
//   node fixture-rest.mjs 33612
import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 33612);
const uuid = (n) => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const doc = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

const creators = [
  { slug: 'elina', ko: '엘리나', img: '/images/celebrities/elina/guide-blue-beret-20260912.webp' },
  { slug: 'nchive', ko: '엔카이브', img: '/images/celebrities/nchive/official-emblem-20261014.jpg' },
  { slug: 'yuna', ko: '유나', img: '/images/celebrities/yuna/hero-editorial-portrait-20260911.webp' },
  { slug: 'wena', ko: '위나', img: '/images/celebrities/wena/official-logo.jpg' },
  { slug: 'changha', ko: '창하', img: '/images/celebrities/changha/profile-autumn-sharp-20261113.webp' },
  { slug: 'aryeom', ko: '아렴', img: '/images/celebrities/aryeom/hero-portrait.jpg' },
];
const bySlug = Object.fromEntries(creators.map((c) => [c.slug, c]));

const shorts = [
  ['7702746179012005138', 'elina', "얼굴 띵띵 부은날 I'm so puffy today💀"],
  ['7703924109494848788', 'changha', 'my nighttime routine 🌙'],
  ['7704641970446077204', 'yuna', '오랜만에 돌아온 ASMR 🪭 #makeup'],
  ['7706135665011887381', 'wena', '분명 1일차~ 였는데'],
  ['7702886032995339541', 'nchive', 'never hot 🇰🇷🇯🇵🇲🇽 #NCV #엔카이브 #NCHIVE'],
  ['7703196089268129045', 'aryeom', '이 노래 공항에서 꼭 부르고 싶었어요.'],
].map(([videoId, slug, title], i) => ({
  id: uuid(100 + i), platform: 'tiktok', videoId, title,
  creator: { slug, name: bySlug[slug].ko },
  href: `https://www.tiktok.com/@${slug}/video/${videoId}`,
}));

const notices = [
  ['service-guide', 'Start your fan journey', '팬 활동을 시작하는 방법', '2026-11-09T01:00:00+09:00', 1, 0, 1],
  ['kyaa-wave-bloomingbit-1029', "팬덤 플랫폼 꺄, 'KYAA WAVE' 개최…온·오프라인 팬덤 커뮤니티 확장", "팬덤 플랫폼 꺄, 'KYAA WAVE' 개최…온·오프라인 팬덤 커뮤니티 확장", '2026-11-26T03:00:00+09:00', 2, 1, 4],
  ['kyaa-wave-na-pd-video-1117', 'Producer Na Young-seok shares secrets on fandom & content at KYAA WAVE', '나영석 PD, KYAA WAVE에서 팬덤·콘텐츠 이야기', '2026-11-26T02:00:00+09:00', 5, 2, 6],
  ['dukjil-missionbook', 'Fan mission book', '덕질미션북', '2026-11-16T01:00:00+09:00', 0, 4, 16],
  ['guide-start-kyaa', 'kyaa service guide', 'kyaa 서비스 안내', '2026-11-11T01:00:00+09:00', 1, 0, 0],
].map(([slug, en, ko, publishedAt, likeCount, commentCount, viewCount], i) => ({
  slug, en, ko, item: { id: uuid(200 + i), slug, category: 'guide', pinned: i === 0, publishedAt, likeCount, commentCount, viewCount },
}));
const noticeItem = (n, locale) => ({ ...n.item, title: locale === 'ko' ? n.ko : n.en });

const celebrityRow = (c, locale, order) => ({
  slug: c.slug, locale, name: c.ko, summary: locale === 'ko' ? `${c.ko}의 팬페이지입니다.` : `Fan page of ${c.slug}.`,
  image_url: c.img, image_alt: c.slug, image_position: '50% 30%', primary_role: 'creator', website_url: null, ticket_url: null,
  themes: [], social_links: [], display_order: order, fan_count: 12 + order,
});

const rpc = {
  read_curated_home_shortform_page: (a) => ({ items: a.p_offset ? [] : shorts, hasMore: false }),
  read_public_home_shortform_page: (a) => ({ items: a.p_offset ? [] : shorts, hasMore: false }),
  read_public_video_thumbnails: () => ({}),
  read_public_shortform_like_counts: (a) => Object.fromEntries((a.p_video_ids ?? []).map((id) => [id, 3])),
  read_public_home_notices: (a) => ({ items: notices.slice(0, a.p_limit ?? 5).map((n) => noticeItem(n, a.p_locale)), hasMore: false }),
  read_public_home_notice: (a) => { const n = notices.find((x) => x.slug === a.p_slug); return n ? { ...noticeItem(n, a.p_locale), body: doc(n.slug === 'kyaa-wave-bloomingbit-1029' ? '팬덤 플랫폼 꺄가 온·오프라인 팬덤 커뮤니티를 넓힙니다.' : 'Welcome to kyaa.') } : null; },
  list_unlisted_creator_slugs: () => [],
  list_unverified_creators: () => [],
  read_home_gallery_mix: () => ({ items: [], hasMore: false, last: null }),
  read_published_public_image_roles: () => [],
  read_published_home_banners: () => [],
  read_published_slot_banners: () => ({}),
};

createServer((req, res) => {
  let raw = '';
  req.on('data', (chunk) => { raw += chunk; });
  req.on('end', () => {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    const send = (status, value) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
    const call = url.pathname.match(/^\/rpc\/([a-z0-9_]+)$/);
    if (call) {
      const args = raw ? JSON.parse(raw) : Object.fromEntries(url.searchParams);
      if (rpc[call[1]]) return send(200, rpc[call[1]](args));
    }
    if (url.pathname === '/published_celebrities') {
      const eq = (key) => url.searchParams.get(key)?.replace(/^eq\./, '');
      const locale = eq('locale') ?? 'ko';
      const rows = creators.map((c, i) => celebrityRow(c, locale, i)).filter((r) => !eq('slug') || r.slug === eq('slug'));
      const single = req.headers.accept?.includes('vnd.pgrst.object');
      return send(200, single ? rows[0] ?? null : rows);
    }
    if (url.pathname === '/published_celebrity_live_summaries') return send(200, []);
    if (url.pathname === '/health') return send(200, { ok: true });
    return send(404, { code: 'PGRST205', message: 'fixture: not provided' });
  });
}).listen(port, '127.0.0.1', () => console.log(`fixture PostgREST on 127.0.0.1:${port}`));
