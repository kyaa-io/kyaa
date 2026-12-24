// 합성 fixture: 채팅방 메시지와 응원 댓글·답글에서 크리에이터 행(표시 1개, 등급 0)과 일반 팬 행(등급만)을 390·1440에서 촬영·측정. 운영 증거 아님.
// 사용: node chat-cheer-run.mjs OUT_DIR PREFIX   (이 워크트리의 부품을 그린다. 수정 전 트리에서도 같은 파일로 돌린다)
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createServer } = await import(createRequire(require.resolve('vitest/package.json')).resolve('vite'));
import { chromium } from '@playwright/test';
const here = import.meta.dirname, web = path.resolve(here, '../..'), root = path.resolve(web, '../..');
const out = process.argv[2], prefix = process.argv[3] ?? 'after'; await mkdir(out, { recursive: true });
const server = await createServer({ define: { 'process.browser':'false','process.env':{} }, configFile: false, root: here, publicDir: path.join(web, 'public'), cacheDir: path.join(out, 'vite'), esbuild: { jsx: 'automatic' }, resolve: { alias: [
  { find: /.*features\/auth\/client\/cognito-auth$/, replacement: path.join(here, '../kyaa-wave-participation-local/privy.ts') },
  { find: /.*byus-session-provider$/, replacement: path.join(here, '../kyaa-wave-participation-local/session.ts') },
  { find: '@', replacement: web }, { find: 'server-only', replacement: path.join(here, '../lounge-local/server-only.ts') },
  { find: 'next/navigation', replacement: path.join(here, 'navigation.ts') },
  { find: 'next/link', replacement: path.join(here, '../mission-local/next-link.tsx') }, { find: 'next/image', replacement: path.join(here, '../mission-local/next-image.tsx') }] },
  server: { host: '127.0.0.1', port: 4191, strictPort: true, fs: { allow: [root] } } });
await server.listen();
const av = '/images/avatars/star-pink.webp', LONG = '아주아주긴이름을가진크리에이터계정ArtistLongNameForMarkCheck', FANLONG = '아주아주긴이름을가진일반팬계정FanLongNameForMarkCheck';
const PID = 'e9900000-0000-4000-8000-000000000001', uu = n => `e9900000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`;
// 같은 사람 4명: 일반 팬, 크리에이터, 긴 이름 크리에이터, 긴 이름 일반 팬. 서버는 등급 조회(/api/member-tiers)에 모두 Gold 로 답한다 — 크리에이터 행에서 등급이 숨는지 보려는 것.
const people = [['일반 팬', false], ['엘리나', true], [LONG, true], [FANLONG, false]];
const browser = await chromium.launch({ headless: true });
const results = [];
for (const w of [390, 1440]) for (const view of ['chat', 'cheer', 'replies']) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 } }), page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.route('**/api/**', route => { const u = new URL(route.request().url()), p = u.pathname, json = b => route.fulfill({ status: 200, json: b });
    if (p === '/api/member-tiers') return json({ tiers: u.searchParams.getAll('ref').map(ref => ({ ref, tier: 'Gold', stage: 'gold-2' })) });
    if (p === `/api/groups/${PID}/chat`) return route.request().method() === 'GET' ? json({ canSend: true, artist: false, onlineCount: 4, firstUnreadId: null, items: people.map(([nick, a], i) => ({ id: uu(i + 1), body: a ? '크리에이터가 남긴 합성 메시지입니다' : '일반 팬이 남긴 합성 메시지입니다', profileId: uu(50 + i), nickname: nick, avatarUrl: av, createdAt: `2026-12-22T0${i + 1}:00:00.000Z`, mine: false, artist: a })) }) : json({});
    if (p === '/api/celebrities/elina/cheers') return json({ total: 4, nextCursor: null, comments: people.map(([nick, a], i) => ({ id: uu(10 + i), body: '합성 응원 댓글입니다', nickname: nick, avatarUrl: av, createdAt: '2026-12-22T00:00:00.000Z', isOwner: false, clapCount: 0, viewerClapped: false, replyCount: 0, artist: a })) });
    if (p.endsWith('/replies')) return json({ total: 4, nextCursor: null, replies: people.map(([nick, a], i) => ({ id: uu(20 + i), body: '합성 응원 답글입니다', nickname: nick, avatarUrl: av, createdAt: '2026-12-22T00:00:00.000Z', isOwner: false, clapCount: 0, viewerClapped: false, artist: a })) });
    return json({ items: [], nextCursor: null }); });
  await page.goto(`http://127.0.0.1:4191/chat-cheer.html?view=${view}`); await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(out, `${prefix}-${view}-${w}.png`), fullPage: true });
  const geo = await page.evaluate(() => {
    const marks = [...document.querySelectorAll('[data-fan-tag="artist"]')], tiers = [...document.querySelectorAll('[data-author-tier]')], emblems = [...document.querySelectorAll('[data-emblem]')];
    const rows = marks.map(m => { const b = m.getBoundingClientRect(), prev = m.previousElementSibling, pb = prev?.getBoundingClientRect(); return { text: m.textContent, h: Math.round(b.height * 10) / 10, gap: pb ? Math.round((b.left - pb.right) * 10) / 10 : null, right: Math.round(b.right), inside: b.left >= 0 && b.right <= innerWidth, nameClipped: prev ? prev.scrollWidth > prev.clientWidth + 1 : null, prev: prev?.textContent?.slice(0, 10) }; });
    return { marks: rows, markCount: marks.length, tierBadges: tiers.length, emblems: emblems.length, hOverflow: document.documentElement.scrollWidth > innerWidth, names: [...document.querySelectorAll('strong')].map(e => e.textContent.slice(0, 10)).slice(0, 8) };
  });
  if (process.env.DBG && view === process.env.DBG && w === 390) console.log(await page.evaluate(() => { const m = [...document.querySelectorAll('[data-fan-tag="artist"]')].at(-1); const out = []; for (let e = m; e && e !== document.body; e = e.parentElement) { const c = getComputedStyle(e), r = e.getBoundingClientRect(); out.push(`${e.tagName}.${e.className.toString().slice(0, 40)} w=${Math.round(r.width)} l=${Math.round(r.left)} disp=${c.display} minw=${c.minWidth} maxw=${c.maxWidth} flex=${c.flex} ov=${c.overflow}`); } return out.join('\n'); }));
  results.push({ view, w, errs, ...geo }); await ctx.close();
}
await writeFile(path.join(out, `${prefix}-measure.json`), JSON.stringify(results, null, 1));
console.log(JSON.stringify(results.map(r => ({ view: r.view, w: r.w, marks: r.markCount, tierBadges: r.tierBadges, emblems: r.emblems, hOverflow: r.hOverflow, errs: r.errs.length })), null, 0));
await browser.close(); await server.close();
