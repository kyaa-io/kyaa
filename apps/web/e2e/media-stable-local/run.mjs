// Regression gate for the "photos flash" reports (2026-11-12): on the post detail and the notice (아티스트 소식) detail, a click anywhere, the window
// regaining focus (a re-read of the post), a like, and the original/translation switch must keep every photo node mounted and request no media again.
// Real components in a real browser; sign-in and API answers are synthetic. Usage: node apps/web/e2e/media-stable-local/run.mjs [OUT_DIR]
import { listenLocal } from '../listen-local.mjs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import { chromium, expect } from '@playwright/test';
const require = createRequire(import.meta.url);
const { createServer } = await import(createRequire(require.resolve('vitest/package.json')).resolve('vite'));
const here = import.meta.dirname, web = path.resolve(here, '../..'), root = path.resolve(web, '../..');
const out = path.resolve(process.argv[2] ?? path.join(web, 'test-results/media-stable-local')); await mkdir(out, { recursive: true });
const PORT = 4296;
const alias = [
  { find: /.*features\/auth\/client\/cognito-auth$/, replacement: path.join(here, '../kyaa-wave-participation-local/privy.ts') },
  { find: /.*byus-session-provider$/, replacement: path.join(here, '../kyaa-wave-participation-local/session.ts') },
  { find: 'server-only', replacement: path.join(here, '../lounge-local/server-only.ts') },
  ...['link', 'image', 'navigation'].map(name => ({ find: `next/${name}`, replacement: path.join(here, `../mission-local/next-${name}.${name === 'navigation' ? 'ts' : 'tsx'}`) })),
  { find: '@', replacement: web }];
const server = await createServer({ define: { 'process.browser':'false','process.env':{} }, configFile: false, root: here, publicDir: path.join(web, 'public'), cacheDir: path.join(out, 'vite-cache'), esbuild: { jsx: 'automatic' }, resolve: { alias }, server: { watch: null, hmr: false, host: '127.0.0.1', port: PORT, strictPort: true, fs: { allow: [root] } } });
const boundPort = await listenLocal(server);

const png = color => sharp({ create: { width: 960, height: 640, channels: 3, background: color } }).png().toBuffer();
const photos = { a: await png('#f7b6c8'), b: await png('#9fd3c7'), c: await png('#c9b8f0') };
// The point policy as the local catalog answered it on 2026-11-12 (public values), so the P badges draw as they do for a passport holder.
const catalog = JSON.parse(await readFile(path.join(here, 'dukjil-catalog.json'), 'utf8')), open3 = remaining => ({ count: 0, points: 0, remaining, stamped: false });
const pid = '10000000-0000-4000-8000-000000000001', a1 = '20000000-0000-4000-8000-000000000001', a2 = '20000000-0000-4000-8000-000000000002', n1 = '30000000-0000-4000-8000-000000000001';
const author = { nickname: '팬 A', avatarUrl: '/images/avatars/star-pink.webp' };
const state = { reaction: null, likeCount: 3, postLikeRewarded: false, noticeReaction: null, noticeLikes: 2 };
// A new object on every read, like the real API: the screen must not depend on the answer keeping its identity.
const post = () => ({ id: pid, celebritySlug: 'elina', body: '오늘 산책 사진이에요\n날씨가 좋아서 한강에 다녀왔어요 사진 두 장 올려요', visibility: 'public', revision: 1, author, assets: [{ id: a1, width: 960, height: 640 }, { id: a2, width: 960, height: 640 }],
  createdAt: '2026-11-02T00:00:00Z', updatedAt: '2026-11-02T00:00:00Z', isOwner: false, likeCount: state.likeCount, liked: state.reaction === 'like', commentCount: 0, viewCount: 12, reaction: state.reaction, dislikeCount: null,
  bodyDoc: { type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: '날씨가 좋아서 한강에 다녀왔어요' }] }, { type: 'attachment', attrs: { assetId: a1, kind: 'image' } },
    { type: 'paragraph', content: [{ type: 'text', text: '사진 두 장 올려요' }] }, { type: 'attachment', attrs: { assetId: a2, kind: 'image' } }] } });
const notice = () => ({ id: '40000000-0000-4000-8000-000000000001', slug: 'walk', title: '산책 다녀온 날', pinned: false, kind: 'standard', postType: 'artist_post', visibility: 'public', revision: 1, publishedAt: '2026-11-02T00:00:00Z',
  body: { type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: '오늘은 한강을 걸었어요' }] }, { type: 'image', attrs: { src: `/api/content-assets/${n1}`, alt: '한강', width: 960, height: 640 } },
    { type: 'paragraph', content: [{ type: 'text', text: '다음 소식도 기다려 주세요' }] }, { type: 'image', attrs: { src: 'https://media.fixture.test/outside.png', alt: '노을', width: 960, height: 640 } }] } });

const coverHref = 'https://www.instagram.com/reel/DeAbCdEf123/';
const coverImage = '/api/public/notice-media/0b4d2f6c-6d1e-4c34-9a50-2d3f5f8f9a10';
const coverNotice = () => {
  const item = notice();
  item.body.content = [
    item.body.content[0],
    { type: 'paragraph', attrs: { sourceCover: { href: coverHref, image: coverImage } },
      content: [{ type: 'text', text: coverHref, marks: [{ type: 'link', attrs: { href: coverHref } }] }] },
  ];
  return item;
};

async function open(browser, screen, width) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'en-US' }), page = await context.newPage();
  const errors = [], media = [], reads = [], writes = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://media.fixture.test/**', route => { media.push(route.request().url()); return route.fulfill({ status: 200, contentType: 'image/png', body: photos.c }); });
  await page.route('**/api/**', async route => {
    const request = route.request(), url = new URL(request.url()), p = url.pathname, method = request.method(), json = (body, status = 200) => route.fulfill({ status, json: body });
    if (p === coverImage) { media.push(p); return route.fulfill({ status: 200, contentType: 'image/png', body: photos.b }); }
    if (p.startsWith('/api/content-assets/') || p.startsWith('/api/fan-posts/media/') || p.startsWith('/api/media/')) { media.push(p); return route.fulfill({ status: 200, contentType: 'image/png', body: p.endsWith(a2) ? photos.b : photos.a }); }
    if (method !== 'GET') writes.push(`${method} ${p}`); else reads.push(p);
    if (p === '/api/dukjil/catalog') return json(catalog);
    if (p === '/api/me/dukjil/today') return json({ kstDate: '2026-11-12', policyActive: true, totalPoints: 0, actions: { reaction: open3(5), comment: open3(10), share: open3(3) }, attendance: null, hasPassport: true });
    if (p === `/api/posts/${pid}` && method === 'GET') return json({ post: post() });
    if (p === `/api/posts/${pid}/comments`) return json({ items: [], nextCursor: null });
    if (p === `/api/posts/${pid}/like`) { const { reaction } = request.postDataJSON(), first = reaction === 'like' && !state.postLikeRewarded; state.postLikeRewarded ||= first; state.likeCount += (reaction === 'like') - (state.reaction === 'like'); state.reaction = reaction === 'none' ? null : reaction; return json({ reaction: state.reaction, dislikeCount: null, ...(first ? { reward: { points: 1, stamps: 0 } } : {}) }); }
    if (p === '/api/content-translations') return json({ targetType: 'fan_post', targetId: pid, targetLocale: 'en', sourceRevision: 1, cached: true, slots: { title: 'Photos from today\'s walk', article: 'The weather was lovely so I went to the Han River. Two photos.' } });
    if (p === '/api/display-translations') { const body = request.postDataJSON(), texts = body.texts ?? [body.text]; return json(body.texts ? { translatedTexts: texts.map(text => `EN ${text}`), cached: true } : { translatedText: `EN ${body.text}`, cached: true }); }
    if (p === '/api/celebrities/elina/notices/walk') return json(screen === 'cover' ? coverNotice() : notice());
    if (p === '/api/celebrities/elina/notices') return json({ notices: [], nextCursor: null });
    if (p === '/api/celebrities/elina/notices/walk/comments') return json({ total: 0, comments: [], nextCursor: null });
    if (p === '/api/celebrities/elina/notices/walk/reaction') {
      if (method === 'PUT') { const { reaction } = request.postDataJSON(), first = state.noticeReaction === null && reaction !== 'none'; state.noticeLikes += (reaction === 'like') - (state.noticeReaction === 'like'); state.noticeReaction = reaction === 'none' ? null : reaction;
        return json({ reaction: state.noticeReaction, likeCount: state.noticeLikes, dislikeCount: null, ...(first ? { reward: { points: 1, stamps: 0 } } : {}) }); }
      return json({ reaction: state.noticeReaction, likeCount: state.noticeLikes, dislikeCount: null });
    }
    return json({ error: { code: 'NOT_FOUND' } }, 404);
  });
  await page.goto(`http://127.0.0.1:${boundPort}/?screen=${screen}`);
  return { context, page, errors, media, reads, writes };
}

/** Marks the photo nodes now on screen and counts every photo node removed from the page from here on. */
const watch = (page, selector) => page.evaluate(selector => {
  const nodes = [...document.querySelectorAll(selector)];
  window.__photos = nodes; window.__removed = 0;
  new MutationObserver(records => { for (const record of records) for (const node of record.removedNodes) if (node instanceof Element && (node.matches('img,video') ? nodes.includes(node) : nodes.some(photo => node.contains(photo)))) window.__removed += 1; }).observe(document.body, { childList: true, subtree: true });
  return nodes.length;
}, selector);
const same = (page, selector) => page.evaluate(selector => { const now = [...document.querySelectorAll(selector)]; return { same: now.length === window.__photos.length && now.every((node, index) => node === window.__photos[index] && node.complete && node.naturalWidth > 0), removed: window.__removed }; }, selector);
const reread = async (page, reads, path) => { const before = reads.filter(item => item === path).length; await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await page.waitForFunction(() => true); await assertEventually(() => reads.filter(item => item === path).length > before, `a re-read of ${path} after the window regained focus`); await page.waitForTimeout(400); };
async function assertEventually(check, label, timeout = 8000) { const end = Date.now() + timeout; while (Date.now() < end) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 50)); } assert.fail(`timed out waiting for ${label}`); }

const browser = await chromium.launch({ headless: true }), evidence = [];
try {
  for (const width of [390, 1440]) {
    const { context, page, media } = await open(browser, 'cover', width);
    const cover = page.locator('[data-lead-media="cover"]');
    const image = cover.locator('img:not([data-media-backdrop])');
    const play = cover.getByRole('button', { name: /play instagram/i });
    await expect(image).toBeVisible();
    await expect(image).toHaveJSProperty('naturalWidth', 960);
    await expect(play).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    const original = await image.elementHandle();
    const loaded = media.length;
    await play.hover();
    await play.evaluate(button => Promise.all(button.getAnimations().map(animation => animation.finished)));
    await expect(play).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(image).toBeVisible();
    await expect(image).toHaveJSProperty('naturalWidth', 960);
    assert.ok(await image.evaluate((node, before) => node === before, original));
    await page.mouse.down();
    await play.evaluate(button => Promise.all(button.getAnimations().map(animation => animation.finished)));
    await expect(play).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.mouse.move(0, 0);
    await page.mouse.up();
    await page.keyboard.press('Shift');
    await play.focus();
    await expect(play).toBeFocused();
    await expect(play).toHaveCSS('outline-style', 'solid');
    await expect(play).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(image).toBeVisible();
    await expect(image).toHaveJSProperty('naturalWidth', 960);
    assert.equal(media.length, loaded);
    evidence.push({ screen: 'cover', width, hover: 'pass', focus: 'pass', naturalWidth: 960 });
    await context.close();
  }
  for (const width of [390, 1440]) for (const screen of ['post', 'notice']) {
    Object.assign(state, { reaction: null, likeCount: 3, postLikeRewarded: false, noticeReaction: null, noticeLikes: 2 });
    const { context, page, errors, media, reads, writes } = await open(browser, screen, width);
    const selector = screen === 'post' ? '[data-post-body] img' : '[data-lead-media] img[width="960"], article img[width="960"]', readPath = screen === 'post' ? `/api/posts/${pid}` : '/api/celebrities/elina/notices/walk';
    await page.waitForFunction(selector => { const nodes = [...document.querySelectorAll(selector)]; return nodes.length === 2 && nodes.every(node => node.complete && node.naturalWidth > 0); }, selector, { timeout: 30000 });
    // The translation arrives by itself for an English reader of Korean text.
    const control = page.locator('[data-translation-control]').first();
    await control.waitFor(); await assertEventually(async () => (await control.getAttribute('aria-pressed')) === 'true', 'the automatic translation');
    // Board posts show point badges for like, share and comment. Notices show them for like, dislike and comment.
    const badges = page.locator('[data-earn-badge="corner"]'), amounts = screen === 'post' ? ['+1', '+10', '+3'] : ['+1', '+1', '+3'];
    await assertEventually(async () => (await badges.count()) === amounts.length, `${screen} ${width}: ${amounts.length} point badges`);
    assert.deepEqual(await badges.allInnerTexts().then(texts => texts.map(text => text.match(/\+\d+/)?.[0])), amounts, `${screen} ${width}: badge amounts`);
    // A comment pays at any length (2026-11-12): no minimum-length note beside the send button.
    assert.doesNotMatch(await page.locator('form').last().innerText(), /characters|자 이상/, `${screen} ${width}: no minimum length note`);
    await page.screenshot({ path: path.join(out, `${screen}-points-${width}.png`), fullPage: true });
    assert.equal(await watch(page, selector), 2);
    const loaded = media.length, steps = [], reactions = () => writes.filter(item => /^PUT .*\/(like|reaction)$/.test(item));
    const step = async (name, act) => { await act(); await page.waitForTimeout(300); const result = await same(page, selector); steps.push({ name, ...result, mediaRequests: media.length - loaded }); assert.deepEqual({ ...result, mediaRequests: media.length - loaded }, { same: true, removed: 0, mediaRequests: 0 }, `${screen} ${width}: ${name}`); };
    await step('click on empty space', () => page.mouse.click(4, 300));
    await step('window focus re-read', () => reread(page, reads, readPath));
    await step('show original', async () => { await control.click(); await assertEventually(async () => (await control.getAttribute('aria-pressed')) === 'false', 'the original'); });
    await step('show translation', async () => { await control.click(); await assertEventually(async () => (await control.getAttribute('aria-pressed')) === 'true', 'the translation'); });
    // The like button must not move while the like is written and the post is read again (CEO 11/13: on production it dropped a few pixels and came back).
    await step('like', async () => {
      await page.evaluate(() => { const find = () => [...document.querySelectorAll('button')].find(node => /^(Like|좋아요)/.test(node.textContent ?? '')); const ys = []; window.__likeYs = ys; const tick = () => { const node = find(); if (node) ys.push(node.getBoundingClientRect().top + window.scrollY); window.__likeRaf = requestAnimationFrame(tick); }; tick(); });
      await page.getByRole('button', { name: /^Like/ }).first().click(); await assertEventually(() => reactions().length === 1, `the like write (writes: ${writes.join(', ')})`); await page.waitForTimeout(900);
      const ys = await page.evaluate(() => { cancelAnimationFrame(window.__likeRaf); return window.__likeYs; });
      assert.ok(ys.length > 20, `${screen} ${width}: sampled the like button (${ys.length} frames)`);
      assert.ok(Math.max(...ys) - Math.min(...ys) < 0.5, `${screen} ${width}: the like button stayed in place (moved ${Math.max(...ys) - Math.min(...ys)}px over ${ys.length} frames)`);
    });
    await step('second re-read (one polling period of the return-visit refresh)', () => reread(page, reads, readPath));
    await step('page became visible again', async () => { await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(600); });
    await step('dislike', async () => { await page.getByRole('button', { name: /Dislike/ }).first().click(); await assertEventually(() => reactions().length === 2, 'the dislike write'); await page.waitForTimeout(600); });
    assert.deepEqual(errors, [], `${screen} ${width}: page errors`);
    await page.screenshot({ path: path.join(out, `${screen}-${width}.png`), fullPage: true });
    evidence.push({ screen, width, photos: 2, mediaLoaded: loaded, steps });
    await context.close();
  }
  // The same notice as a Korean reader sees it (no translation), for the point badges alone.
  { Object.assign(state, { noticeReaction: null, noticeLikes: 2 }); const { context, page } = await open(browser, 'notice&locale=ko', 390); await assertEventually(async () => (await page.locator('[data-earn-badge="corner"]').count()) === 3, 'ko notice: three point badges'); await page.waitForFunction(() => [...document.querySelectorAll('article img[width="960"]')].every(node => node.complete && node.naturalWidth > 0)); await page.screenshot({ path: path.join(out, 'notice-points-ko-390.png'), fullPage: true }); await context.close(); }
  await writeFile(path.join(out, 'evidence.json'), JSON.stringify({ scope: 'Real post detail and notice detail in Chromium; synthetic login and API answers', checks: evidence }, null, 2));
  console.log('PASS post detail and notice detail at 390/1440: click, focus re-read, original/translation switch, like, dislike keep the same photo nodes with 0 new media requests');
} finally { await browser.close(); await server.close(); }
