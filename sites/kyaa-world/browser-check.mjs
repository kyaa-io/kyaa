// Browser checks for the stats tiles and the English-only page, at 1440 and 390.
// Usage: node dev-server.mjs 4181 & node browser-check.mjs http://127.0.0.1:4181 [video-dir]
// Both widths run side by side. Every answer from kyaa.io and the explorer is a fixture, so the record that rolls the number is made up.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { FALLBACK_HUB_ADDRESS, TILE_LINKS } from './lib.mjs';

const [base = 'http://127.0.0.1:4181', videoDir] = process.argv.slice(2);
const now = Date.now();
const dashboard = { onchain: { state: 'available', asOf: new Date(now).toISOString(), blockTimestamp: new Date(now - 60000).toISOString(),
  proof: { blockNumber: '45200000', hubAddress: '0xbd9991A26D0A0Bf744ECdB8Ad4F59f60a9132956' },
  metrics: { lifecycleTransactions: 27414, uniqueActiveWallets: 7413, passportCredentials: 750 } } };
// One recorded transaction: its event, as the explorer lists it (the ninth word, the origin, is 0 for a native record).
const record = (hash, topic = '0x751652e30d86f3fe81465f3ce8c78a239c78668ed67194a53ec733e2a4227961') => ({ transactionHash: hash, blockNumber: '0x2b1b281', timeStamp: `0x${Math.floor(now / 1000).toString(16)}`, topics: [topic, '0xid'], data: `0x${'0'.repeat(64 * 10)}` });
// Where each tile goes, in page order (without the utm values the outbound contract appends).
const TILES = ['total', 'daily', 'wallets', 'weekly', 'monthly', 'passports'].map((key) => TILE_LINKS[key]);
const UTM = '&utm_source=kyaa&utm_medium=referral&utm_campaign=kyaa-world&utm_content=content.external';
const json = (body, status = 200) => ({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
// 'linked' is a transaction that recorded nothing: only another event of the hub.
const RECORDS = { linked: [record('0xdead', '0x2e7c0cc6dae89c0bfb9a705c6b2e746775b8e3d16e890e8c593597942706fd35')], record: [record('0xfeed')], second: [record('0xfeed'), record('0xbeef')] };
// An invalidation whose first record the explorer cannot find, one block with more events than an answer holds, and one
// record in the block after it.
const FULL_BLOCK = 0x2b1b282;
const at = (hash, block, seconds) => ({ ...record(hash), blockNumber: `0x${block.toString(16)}`, timeStamp: `0x${(Math.floor(now / 1000) + seconds).toString(16)}` });
RECORDS.full = [at('0xended', FULL_BLOCK - 1, 0), ...Array.from({ length: 1000 }, (_, i) => at(`0xf${i}`, FULL_BLOCK, 1)), at('0xafter', FULL_BLOCK + 1, 2)];
RECORDS.full[0].topics = ['0x715b27f1fb39ae4614943b2f07a7d16613eda73380af3c03f4c93164877848c6', '0xlost'];
const HANGUL = /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF]/;

const browser = await chromium.launch();
await Promise.all([[1440, 900], [390, 844]].map(async ([width, height]) => {
  const context = await browser.newContext({ viewport: { width, height }, ...(videoDir && width === 390 ? { recordVideo: { dir: videoDir, size: { width, height } } } : {}) });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let answer = 'empty';
  let delay = 0;
  let legacyDelay = 0;
  let dashboardDelay = 0;
  let figures = dashboard;
  const asked = []; // every request the numbers cause, whoever answers it
  const watched = [];
  const counts = []; // full history walks behind the daily and weekly tiles
  const open = { now: 0, most: 0 };
  await context.route('**/api/live-dashboard', async (route) => {
    asked.push('dashboard');
    const answered = figures;
    if (dashboardDelay) await new Promise((done) => setTimeout(done, dashboardDelay));
    return route.fulfill(json(answered)).catch(() => {});
  });
  await context.route('**/live/stats-monthly.json', (route) => { asked.push('monthly'); return route.fulfill(json({ monthlyActiveWallets: 4064, aggregatedAt: new Date().toISOString() })); });
  await context.route('https://sepolia-explorer.giwa.io/**', async (route) => {
    const url = new URL(route.request().url());
    if (route.request().resourceType() === 'document') return route.fulfill({ contentType: 'text/html', body: '<title>explorer</title>' });
    asked.push(url.pathname === '/api' ? url.searchParams.get('address') : 'history');
    if (url.pathname !== '/api') { counts.push(Date.now()); return route.fulfill(json({ items: [], next_page_params: null })); }
    // The older hub is asked every 30 s only; the two-second loop is the current one.
    const current = url.searchParams.get('address')?.toLowerCase() === FALLBACK_HUB_ADDRESS.toLowerCase();
    if (current) watched.push(Date.now());
    if (answer === 'fail') return route.fulfill(json({ message: 'Too many requests', result: null }, 429));
    const events = current && answer !== 'empty' && !url.searchParams.has('topic1') ? RECORDS[answer] : [];
    const result = answer === 'full' ? events.filter((event) => Number(event.blockNumber) >= Number(url.searchParams.get('fromBlock'))).slice(0, 1000) : events;
    const wait = current ? delay : legacyDelay;
    if (wait) await new Promise((done) => setTimeout(done, wait));
    // A request the page gave up on can no longer be answered.
    return route.fulfill(json({ result })).catch(() => {});
  });

  const isWatch = (request) => request.url().includes('action=getLogs') && request.url().toLowerCase().includes('0xbd9991a26d');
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
    assert.equal(popup.url(), TILES[i] + UTM);
    console.log(width, 'tile', await tiles.nth(i).locator('.stat__label').textContent(), '->', popup.url());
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
  // Hidden while the dashboard answer is out: nothing at all is asked for, and the late answer is not shown.
  const values = () => page.locator('.stat__visual').allTextContents();
  const shownBefore = await values();
  dashboardDelay = 2000;
  figures = structuredClone(dashboard);
  Object.assign(figures.onchain, { asOf: new Date(Date.now() + 60000).toISOString() });
  figures.onchain.metrics = { lifecycleTransactions: 99999, uniqueActiveWallets: 88888, passportCredentials: 7777 };
  await Promise.all([page.waitForRequest('**/api/live-dashboard'), setVisibility('hidden').then(() => setVisibility('visible'))]);
  figures = dashboard;
  await setVisibility('hidden');
  await page.waitForTimeout(500);
  asked.length = 0;
  await page.waitForTimeout(6000);
  console.log(width, 'requests of any kind in 6 s while hidden', asked.length, 'late dashboard answer shown', (await values()).join() !== shownBefore.join());
  assert.deepEqual(asked, []);
  assert.deepEqual(await values(), shownBefore);
  dashboardDelay = 0;
  watched.length = 0;
  await setVisibility('visible');
  await page.waitForTimeout(500);
  assert.ok(watched.length >= 1);

  // The old hub never answers in time: the current one is still asked every two seconds.
  legacyDelay = 9000;
  await setVisibility('hidden');
  await setVisibility('visible');
  await page.waitForTimeout(300);
  watched.length = 0;
  await page.waitForTimeout(9500);
  const besideSlow = watched.slice(1).map((time, i) => time - watched[i]);
  console.log(width, 'gaps ms while the old hub hangs', besideSlow.join(','));
  assert.ok(besideSlow.length >= 4 && besideSlow.every((gap) => gap >= 1000 && gap <= 2000));
  legacyDelay = 0;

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

  answer = 'linked';
  await page.waitForTimeout(4000);
  assert.equal(await total.textContent(), '27,414', 'a transaction without a record event is not counted');
  console.log(width, 'a transaction that recorded nothing: still 27,414');

  answer = 'record';
  await page.locator('[data-stat="total"] .roll').first().waitFor({ state: 'attached', timeout: 5000 });
  await page.waitForTimeout(2500);
  assert.equal(await total.textContent(), '27,415');
  await page.waitForTimeout(4500);
  assert.equal(await total.textContent(), '27,415', 'the same record is counted once');
  console.log(width, 'one new record: 27,414 -> 27,415');

  // At most one full count a minute. The first record has its count; a second one inside the same minute must still
  // reach the daily and weekly tiles, one minute after that count.
  if (width === 1440) {
    while (counts.length < 2) await page.waitForTimeout(500);
    const done = counts.length;
    answer = 'second';
    await page.waitForTimeout(Math.max(0, counts.at(-1) + 64000 - Date.now()));
    assert.equal(await total.textContent(), '27,416');
    console.log(width, 'full counts at seconds after load', counts.map((time) => Math.round((time - counts[0]) / 1000)).join(','));
    assert.equal(counts.length, done + 1);
    assert.ok(counts.every((time, k) => k === 0 || time - counts[k - 1] >= 59000));
  }

  // One block fills an answer: the total waits for figures that cover it, then counts the records after it again.
  answer = 'full';
  const beforeFull = await total.textContent();
  await page.waitForTimeout(4500);
  assert.equal(await total.textContent(), beforeFull);
  figures = { onchain: { ...dashboard.onchain, asOf: new Date().toISOString(), blockTimestamp: new Date((Math.floor(now / 1000) + 1) * 1000).toISOString(),
    metrics: { ...dashboard.onchain.metrics, lifecycleTransactions: 28500 } } };
  await setVisibility('hidden');
  await setVisibility('visible');
  await page.waitForTimeout(4500);
  assert.equal(await total.textContent(), '28,501');
  console.log(width, `an invalidation without its record, then a block of 1,000 events: ${beforeFull} until the figures cover it, then 28,500 + 1`);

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
}));
await browser.close();
console.log('browser check passed');
