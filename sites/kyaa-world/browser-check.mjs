// Browser checks for the stats tiles and the English-only page, at 1440 and 390.
// Usage: node dev-server.mjs 4181 & node browser-check.mjs http://127.0.0.1:4181 [video-dir]
// Every answer from kyaa.io and the explorer is a fixture, so the record that rolls the number is made up.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const [base = 'http://127.0.0.1:4181', videoDir] = process.argv.slice(2);
const now = Date.now();
const dashboard = { onchain: { state: 'available', asOf: new Date(now).toISOString(), blockTimestamp: new Date(now - 60000).toISOString(),
  proof: { blockNumber: '45200000', hubAddress: '0xbd9991A26D0A0Bf744ECdB8Ad4F59f60a9132956' },
  metrics: { lifecycleTransactions: 27414, uniqueActiveWallets: 7413, passportCredentials: 750 } } };
const record = { hash: '0xfeed', blockNumber: '45200001', timeStamp: String(Math.floor(now / 1000)), isError: '0', input: `0x7a3256ac${'0'.repeat(64 * 12)}` };
const HUB = 'https://sepolia-explorer.giwa.io/address/0xbd9991A26D0A0Bf744ECdB8Ad4F59f60a9132956';
// Where each tile goes, in page order (without the utm values the outbound contract appends).
const TILES = [`${HUB}?tab=txs`, `${HUB}?tab=txs`, `${HUB}?tab=logs`, `${HUB}?tab=logs`, `${HUB}?tab=logs`, `${HUB}?tab=logs`];
const UTM = '&utm_source=kyaa&utm_medium=referral&utm_campaign=kyaa-world&utm_content=content.external';
const json = (body, status = 200) => ({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
const HANGUL = /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF]/;

const browser = await chromium.launch();
for (const [width, height] of [[1440, 900], [390, 844]]) {
  const context = await browser.newContext({ viewport: { width, height }, ...(videoDir && width === 390 ? { recordVideo: { dir: videoDir, size: { width, height } } } : {}) });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let answer = 'empty';
  let delay = 0;
  const watched = [];
  const counts = []; // full history walks behind the daily and weekly tiles
  const open = { now: 0, most: 0 };
  await context.route('**/api/live-dashboard', (route) => route.fulfill(json(dashboard)));
  await context.route('**/live/stats-monthly.json', (route) => route.fulfill(json({ monthlyActiveWallets: 4064, aggregatedAt: new Date().toISOString() })));
  await context.route('https://sepolia-explorer.giwa.io/**', async (route) => {
    const url = new URL(route.request().url());
    if (route.request().resourceType() === 'document') return route.fulfill({ contentType: 'text/html', body: '<title>explorer</title>' });
    if (url.pathname !== '/api') { counts.push(Date.now()); return route.fulfill(json({ items: [], next_page_params: null })); }
    // The older hub is asked every 30 s only; the two-second loop is the current one.
    const current = url.searchParams.get('address')?.toLowerCase() === '0xbd9991a26d0a0bf744ecdb8ad4f59f60a9132956';
    if (current) watched.push(Date.now());
    if (answer === 'fail') return route.fulfill(json({ message: 'Too many requests', result: null }, 429));
    const result = current && answer === 'record' ? [record] : current && answer === 'second' ? [record, { ...record, hash: '0xbeef' }] : [];
    if (delay) await new Promise((done) => setTimeout(done, delay));
    // A request the page gave up on can no longer be answered.
    return route.fulfill(json({ result })).catch(() => {});
  });

  const isWatch = (request) => request.url().includes('action=txlist') && request.url().toLowerCase().includes('0xbd9991a26d');
  page.on('request', (request) => { if (isWatch(request)) { open.now += 1; open.most = Math.max(open.most, open.now); } });
  for (const end of ['requestfinished', 'requestfailed']) page.on(end, (request) => { if (isWatch(request)) open.now -= 1; });

  await page.goto(base, { waitUntil: 'load' });
  const total = page.locator('[data-stat="total"]');
  await page.locator('#stats[data-state="live"]').waitFor();
  await page.locator('.stats__tiles').scrollIntoViewIfNeeded();

  // Six tiles, each a link; a click opens its explorer page in a new tab.
  const tiles = page.locator('a.stat');
  assert.equal(await tiles.count(), 6);
  for (let i = 0; i < 6; i += 1) {
    const [popup] = await Promise.all([context.waitForEvent('page'), tiles.nth(i).click()]);
    await popup.waitForLoadState();
    console.log(width, 'tile', await tiles.nth(i).locator('.stat__label').textContent(), '->', popup.url());
    assert.equal(popup.url(), TILES[i] + UTM);
    await popup.close();
  }
  const boxes = await tiles.evaluateAll((nodes) => nodes.map((node) => { const r = node.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height), Math.round(r.width)]; }));
  console.log(width, 'tile top/height/width', JSON.stringify(boxes));
  for (const [top, tall] of boxes) assert.equal(tall, boxes.find(([other]) => other === top)[1]);

  // Hover and keyboard focus show the Figma state (ink border and arrow) without moving anything.
  const look = () => tiles.first().evaluate((node) => ({ border: getComputedStyle(node).borderTopColor, arrow: getComputedStyle(node, '::after').content, cursor: getComputedStyle(node).cursor, height: node.offsetHeight }));
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.activeElement?.blur());
  const rest = await look();
  await tiles.first().hover();
  console.log(width, 'rest', JSON.stringify(rest), 'hover', JSON.stringify(await look()));
  await page.mouse.move(0, 0);

  // Every two seconds, nothing while hidden, and a failing explorer keeps the number.
  watched.length = 0;
  await page.waitForTimeout(10000);
  const gaps = watched.slice(1).map((time, i) => time - watched[i]);
  console.log(width, 'requests in 10 s', watched.length, 'gaps ms', gaps.join(','));
  assert.ok(watched.length >= 5 && watched.length <= 6);
  assert.ok(gaps.every((gap) => gap >= 1000 && gap <= 2000), 'one to two seconds apart');
  const setVisibility = (state) => page.evaluate((value) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value }); document.dispatchEvent(new Event('visibilitychange')); }, state);
  await setVisibility('hidden');
  await page.waitForTimeout(500);
  watched.length = 0;
  await page.waitForTimeout(6000);
  console.log(width, 'requests in 6 s while hidden', watched.length);
  assert.equal(watched.length, 0);
  await setVisibility('visible');
  await page.waitForTimeout(500);
  assert.ok(watched.length >= 1);

  // A slow answer, then hide and show while it is still out: never two requests at once.
  delay = 5000;
  await page.waitForRequest(isWatch);
  open.most = open.now;
  for (let i = 0; i < 3; i += 1) {
    await setVisibility('hidden');
    await setVisibility('visible');
    await page.waitForTimeout(700);
  }
  await page.waitForTimeout(6000);
  console.log(width, 'slow answers with hide/show: most requests at once', open.most);
  assert.equal(open.most, 1);
  delay = 0;
  await page.waitForTimeout(5500);

  answer = 'fail';
  const all = () => page.locator('.stat__visual').allTextContents();
  const before = await all();
  await page.waitForTimeout(4500);
  assert.deepEqual(await all(), before);
  console.log(width, 'failing explorer keeps', before.join(' / '));

  answer = 'record';
  await page.locator('[data-stat="total"] .roll').first().waitFor({ state: 'attached', timeout: 5000 });
  await page.waitForTimeout(2500);
  assert.equal(await total.textContent(), '27,415');
  await page.waitForTimeout(4500);
  assert.equal(await total.textContent(), '27,415', 'the same record is counted once');
  console.log(width, 'one new record: 27,414 -> 27,415');

  // The page counted the history at load, so the record books the next count for one minute after that one.
  // A second record inside the same minute must still reach the daily and weekly tiles.
  if (width === 1440) {
    const loaded = counts.length;
    answer = 'second';
    await page.waitForTimeout(65000);
    assert.equal(await total.textContent(), '27,416');
    console.log(width, 'full counts after two records inside a minute', counts.length - loaded, 'seconds after load', counts.slice(loaded).map((time) => Math.round((time - counts[0]) / 1000)).join(','));
    assert.equal(counts.length - loaded, 1);
    assert.ok(counts.at(-1) - counts[0] >= 59000 && counts.at(-1) - counts[0] <= 66000);
    answer = 'record';
  }

  // English only, also with every panel open; each open ecosystem section against one screen.
  for (const service of await page.locator('.service').all()) {
    await service.click();
    assert.doesNotMatch(await page.evaluate(() => document.body.innerText), HANGUL);
    const name = await service.locator('.service__name').textContent();
    console.log(width, 'open', name, 'ecosystem height', await page.locator('#ecosystem').evaluate((node) => Math.round(node.getBoundingClientRect().height)));
    await service.click();
  }
  assert.doesNotMatch(await page.content(), HANGUL);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'no sideways scroll');
  assert.deepEqual(errors, []);
  await context.close();
}
await browser.close();
console.log('browser check passed');
