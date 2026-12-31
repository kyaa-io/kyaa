// Browser checks for the stats tiles and the English-only page, at 1440 and 390.
// Usage: node dev-server.mjs 4181 & node browser-check.mjs http://127.0.0.1:4181 [video-dir]
// BROWSER=chromium (default), webkit or firefox picks the engine.
// Both widths run side by side. Every answer from kyaa.io and the explorer is a fixture, so the record that rolls the number is made up.
import assert from 'node:assert/strict';
import * as playwright from 'playwright';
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
// The trend of the total: the block of seven days ago, and what each hub wrote since.
const WEEK_BLOCK = '40000000';
const isTrend = (url) => url.includes(`fromBlock=${WEEK_BLOCK}`);
const HANGUL = /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF]/;

const engine = process.env.BROWSER || 'chromium';
assert.ok(['chromium', 'webkit', 'firefox'].includes(engine), `unknown BROWSER ${engine}`);
const browser = await playwright[engine].launch();
console.log('engine', engine, browser.version());
// Like Safari on a Mac, WebKit's plain Tab passes over buttons and links: Option+Tab walks them.
const TAB = engine === 'webkit' ? 'Alt+Tab' : 'Tab';
const waitForLayout = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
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
  let blockGate; // while pending, the newest block is not answered
  let blockFails = false;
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
    if (url.searchParams.get('action') === 'eth_block_number') {
      asked.push('block');
      await blockGate;
      return route.fulfill(json({ result: blockFails ? null : `0x${(0x2b1b290 + asked.length).toString(16)}` })).catch(() => {});
    }
    asked.push(url.pathname === '/api' ? url.searchParams.get('address') : 'history');
    if (url.searchParams.get('action') === 'getblocknobytime') return route.fulfill(json({ result: { blockNumber: WEEK_BLOCK } }));
    if (isTrend(url.href)) return route.fulfill(json({ result: url.href.includes(FALLBACK_HUB_ADDRESS) ? [at('0xweek', 2, -3600)] : [] }));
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

  const isWatch = (request) => request.url().includes('action=getLogs') && request.url().toLowerCase().includes('0xbd9991a26d') && !isTrend(request.url());
  page.on('request', (request) => { if (isWatch(request)) { open.now += 1; open.most = Math.max(open.most, open.now); } });
  for (const end of ['requestfinished', 'requestfailed']) page.on(end, (request) => { if (isWatch(request)) open.now -= 1; });

  await page.goto(base, { waitUntil: 'load' });
  const total = page.locator('[data-stat="total"]');
  await page.locator('#stats[data-state="live"]').waitFor();
  await page.locator('.stats__tiles').scrollIntoViewIfNeeded();

  // Beside the Live dot: seconds since the figures were confirmed, and the newest GIWA block. Both move on their own.
  const block = page.locator('#stats-block');
  const fresh = page.locator('#stats-block:not([data-empty])').filter({ hasText: /^GIWA block [\d,]+$/ });
  await fresh.waitFor();
  const liveLine = () => page.locator('.live').innerText();
  const firstLine = [await block.textContent(), await page.locator('#stats-badge-text').textContent()];
  await page.waitForTimeout(4200);
  const laterLine = [await block.textContent(), await page.locator('#stats-badge-text').textContent()];
  assert.notEqual(laterLine[0], firstLine[0]);
  assert.match(laterLine[1], /^Live · Updated \d+s ago$/);
  assert.notEqual(laterLine[1], firstLine[1]);
  console.log(width, 'live line', JSON.stringify(firstLine), '->', JSON.stringify(laterLine), (await liveLine()).replace(/\n/g, ' '));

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

  const setVisibility = (state) => page.evaluate((value) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value }); document.dispatchEvent(new Event('visibilitychange')); }, state);
  // The block number keeps its place, and after the stats were left it is not shown until a new answer is in.
  const tops = () => page.locator('#stats-title, a.stat').evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().top + scrollY)));
  const inView = () => page.locator('.stats__tiles').scrollIntoViewIfNeeded();
  const placed = await tops();
  const holdThenAnswer = async (leave, back) => {
    await fresh.waitFor();
    let release;
    blockGate = new Promise((done) => { release = done; });
    await leave();
    await block.waitFor({ state: 'hidden' });
    await back();
    await page.waitForTimeout(3000);
    assert.equal(await block.isVisible(), false, 'no old block number while the new one is out');
    assert.deepEqual(await tops(), placed);
    release();
    await fresh.waitFor();
    assert.deepEqual(await tops(), placed);
  };
  await holdThenAnswer(() => page.evaluate(() => scrollTo(0, document.body.scrollHeight)), inView);
  await holdThenAnswer(() => setVisibility('hidden'), () => setVisibility('visible'));
  blockFails = true;
  await block.waitFor({ state: 'hidden', timeout: 5000 });
  assert.deepEqual(await tops(), placed);
  blockFails = false;
  await fresh.waitFor();
  console.log(width, 'block line: place kept, hidden after leaving, hidden tab and a failed answer');

  // No button is in sight (TG 204366). The keyboard still reaches it: it stops the line, the dot and every request, and
  // starts them again.
  const pause = page.locator('.stats__pause');
  await page.evaluate(() => document.activeElement?.blur());
  assert.equal(await pause.textContent(), 'Pause updates');
  assert.deepEqual(await pause.evaluate((node) => { const style = getComputedStyle(node); return [style.opacity, style.pointerEvents, style.visibility]; }), ['0', 'none', 'visible']);
  // A press on the panel beside its tiles does the same for a mouse or a finger, and the next one undoes it.
  await page.locator('#stats-title').click();
  assert.match(await liveLine(), /^\s*Paused · Updated \d\d:\d\d/);
  assert.notEqual(await page.locator('.live__dot').evaluate((node) => getComputedStyle(node).backgroundColor), 'rgb(180, 35, 24)');
  assert.equal(await page.locator('#stats').evaluate((node) => node.getAnimations({ subtree: true }).filter((a) => a.effect.getTiming().iterations === Infinity).length), 0);
  // The longer words keep the line on its one row, at the right end on PC.
  const row = await page.locator('.live').evaluate((node) => { const box = node.getBoundingClientRect(); const texts = [...node.querySelectorAll('span:not(.live__dot)')].map((text) => text.getBoundingClientRect()); return { level: Math.abs(texts[0].top - texts[1].top) < 2, end: Math.round(node.closest('.stats__head').getBoundingClientRect().right - box.right) }; });
  assert.ok(row.level && (width < 1024 || row.end === 0), JSON.stringify(row));
  await page.locator('#stats-title').click();
  await page.locator('#stats-badge-text').filter({ hasText: /^Live · Updated \d+s ago$/ }).waitFor();
  await fresh.waitFor();
  await page.keyboard.press(TAB);
  assert.deepEqual(await pause.evaluate((node) => [node === document.activeElement, getComputedStyle(node).opacity, node.offsetHeight >= 44]), [true, '1', true]);
  await page.keyboard.press('Enter');
  const still = await liveLine();
  assert.match(still, /^\s*Paused · Updated \d\d:\d\d/);
  await page.waitForTimeout(500);
  asked.length = 0;
  await page.waitForTimeout(4000);
  assert.equal(await liveLine(), still);
  assert.deepEqual(asked, []);
  assert.equal(await page.locator('.live__dot').evaluate((node) => getComputedStyle(node).animationName), 'none');
  assert.equal(await pause.textContent(), 'Resume updates');
  await page.keyboard.press('Enter');
  await page.locator('#stats-badge-text').filter({ hasText: /^Live · Updated \d+s ago$/ }).waitFor();
  await fresh.waitFor();
  await page.evaluate(() => document.activeElement?.blur());
  console.log(width, 'pause:', still.replace(/\n/g, ' '), '-> resumed');

  // Every two seconds, nothing while hidden, and a failing explorer keeps the number.
  watched.length = 0;
  await page.waitForTimeout(10000);
  const gaps = watched.slice(1).map((time, i) => time - watched[i]);
  console.log(width, 'requests in 10 s', watched.length, 'gaps ms', gaps.join(','));
  assert.ok(watched.length >= 5 && watched.length <= 6);
  assert.ok(gaps.every((gap) => gap >= 1000 && gap <= 2000), 'one to two seconds apart');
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
  // Only the tile whose figure changed answers, once: its light, its ring and the end of its chart.
  const answers = await page.locator('.stats__tiles').evaluate((node) => node.getAnimations({ subtree: true }).filter((a) => !/^roll|^enter/.test(a.animationName))
    .map((a) => [a.animationName, a.effect.getTiming().iterations, (a.effect.target.closest('li')).querySelector('[data-stat]').dataset.stat].join()).sort());
  assert.deepEqual(answers, ['glow,1,total', 'ring,1,total', 'shine,1,total']);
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

// ---- Layout and motion states: short, tablet and wide screens. ---------------------------
// Data and pictures arrive late, one figure cannot be read, the service rows get much longer text.
const shots = process.env.SHOTS; // optional folder for the captures of these states
for (const [width, height] of [[390, 844], [390, 450], [390, 650], [375, 553], [768, 1024], [844, 390], [1440, 900], [480, 699], [600, 450], [639, 450]]) {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let release;
  const held = new Promise((done) => { release = done; });
  await context.route('**/api/live-dashboard', async (route) => { await held; return route.fulfill(json(dashboard)); });
  await context.route('**/live/stats-monthly.json', (route) => route.fulfill(json({}, 404)));
  await context.route('https://sepolia-explorer.giwa.io/**', async (route) => { await held; return route.fulfill(json(route.request().url().includes('/api?') ? { result: [] } : { items: [], next_page_params: null })); });
  await context.route(/\.(webp|webm|mp4)$/, async (route) => { await held; return route.continue().catch(() => {}); });

  // While pictures and data are still out, every section already holds its place.
  const places = () => page.evaluate(() => ['.hero__frame', '#stats', '#ecosystem', '#creators', '#community', '.footer']
    .map((selector) => { const r = document.querySelector(selector).getBoundingClientRect(); return `${selector} ${Math.round(r.top + scrollY)}+${Math.round(r.height)}`; }));
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  // Not fonts.ready: WebKit settles that only after load, which the held pictures keep waiting.
  await page.waitForFunction(() => document.fonts.status === 'loaded');
  const loading = await places();
  if (shots) await page.screenshot({ path: `${shots}/loading-${width}x${height}.png` });
  release();
  await page.waitForLoadState('load');
  await page.locator('#stats[data-state="live"]').waitFor();
  await page.locator('[data-stat="monthly"][data-missing]').waitFor();
  const loaded = await places();
  console.log(width, height, 'places while loading', loading.join(' | '));
  assert.deepEqual(loaded, loading);

  // The whole first screen fits, and nothing in it is cut.
  const hero = await page.evaluate(() => {
    const frame = document.querySelector('.hero__frame');
    const box = frame.getBoundingClientRect();
    const inside = [...frame.querySelectorAll('.hero__copy *')].map((node) => node.getBoundingClientRect()).filter((r) => r.height);
    return { top: Math.round(box.top), bottom: Math.round(box.bottom), screen: innerHeight, contentTop: Math.round(Math.min(...inside.map((r) => r.top))), contentBottom: Math.round(Math.max(...inside.map((r) => r.bottom))) };
  });
  console.log(width, height, 'hero', JSON.stringify(hero));
  assert.ok(hero.contentTop >= hero.top && hero.contentBottom <= hero.bottom);
  if (width < 1024) assert.ok(hero.bottom <= hero.screen, 'the phone hero ends inside the screen');
  // Below 1280 the badges close the first screen, under the picture. From 1280 they head the stats (checked below).
  if (width < 1280 && height >= 640 && width !== 844) {
    const badges = await page.locator('.partner:visible').evaluateAll((nodes) => nodes.map((node) => { const r = node.getBoundingClientRect(); return [r.top, r.bottom]; }));
    assert.ok(badges.every(([top, bottom]) => top >= hero.bottom && bottom + 4 <= hero.screen), `badges inside the first screen ${JSON.stringify(badges)}`);
  }
  // On phones nothing covers the face: its brow (320 of the 1280 high picture) is in the frame and its chin (597) is
  // above the copy, or the copy stands beside the picture.
  if (width < 768 || height < 640) {
    const face = await page.evaluate(() => {
      const picture = document.querySelector('.hero__panel--idol img');
      const box = picture.getBoundingClientRect();
      const scale = Math.max(box.width / 720, box.height / 1280);
      const top = box.top + (box.height - 1280 * scale) * parseFloat(getComputedStyle(picture).objectPosition.split(' ')[1]) / 100;
      const copy = document.querySelector('.hero__text').getBoundingClientRect();
      return { frameTop: document.querySelector('.hero__frame').getBoundingClientRect().top, brow: Math.round(top + 320 * scale), chin: Math.round(top + 597 * scale), text: Math.round(copy.top), beside: copy.right <= box.left };
    });
    console.log(width, height, 'face', JSON.stringify(face));
    assert.ok(face.brow > face.frameTop && (face.beside || face.chin <= face.text), 'the copy leaves the face clear');
  }
  if (shots) await page.screenshot({ path: `${shots}/hero-${width}x${height}.png` });

  // The header button is tapped over 48px of height.
  const taps = await page.evaluate(() => { const button = document.querySelector('.nav .btn'); const box = button.getBoundingClientRect(); return Array.from({ length: 160 }, (_, i) => i / 2).filter((y) => button.contains(document.elementFromPoint(box.x + box.width / 2, y))).length / 2; });
  assert.ok(taps >= 48, `header button tap height ${taps}`);

  // The resting page stays inside the type pairs DESIGN.md 8-2 E2 allows: eleven, nine in the 390 frame.
  const pairs = await page.evaluate(() => {
    const found = new Set();
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const node = walk.currentNode.parentElement;
      if (walk.currentNode.textContent.trim() && node.checkVisibility({ opacityProperty: true }) && !node.closest('.sr-only, .skip-link')) found.add(`${getComputedStyle(node).fontSize} ${getComputedStyle(node).fontWeight}`);
    }
    return [...found].sort();
  });
  console.log(width, height, 'type pairs', pairs.length, pairs.join(', '));
  assert.ok(pairs.length <= (width < 1024 ? 9 : 11));

  await page.waitForFunction(() => ![...document.querySelectorAll('.stat__visual')].some((node) => node.textContent === '…'));
  // A figure that cannot be read says so.
  assert.equal(await page.locator('[data-stat="monthly"]').textContent(), 'Not available');
  if (shots) await page.locator('.stats').screenshot({ path: `${shots}/stats-missing-${width}x${height}.png` });

  // The footer logo link is at least 44px tall.
  const logo = await page.locator('.company__logo').boundingBox();
  assert.ok(logo.width >= 44 && logo.height >= 44);

  // Long service text wraps inside its row or card: nothing is cut and the page does not scroll sideways.
  await page.locator('.service__name').evaluateAll((nodes) => nodes.forEach((node) => { node.textContent = 'Collectibles Marketplace'; }));
  await page.locator('.service__line').evaluateAll((nodes) => nodes.forEach((node) => { node.textContent = 'Fandom commerce, experiences, memberships and verified digital ownership for every creator'; }));
  const cut = await page.locator('.service').evaluateAll((nodes) => nodes.filter((node) => {
    const box = node.getBoundingClientRect();
    return [...node.querySelectorAll('.service__name, .service__line')].some((text) => { const r = text.getBoundingClientRect(); return r.left < box.left || r.right > box.right + 0.5 || r.bottom > box.bottom + 0.5 || text.scrollWidth > text.clientWidth + 1; });
  }).length);
  assert.equal(cut, 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'no sideways scroll');
  if (shots) await page.locator('#ecosystem').screenshot({ path: `${shots}/services-long-${width}x${height}.png` });
  console.log(width, height, 'long service text: rows cut', cut);

  // The hero video pauses on a tap and from the keyboard, and there is no visible button.
  const playing = () => page.locator('.hero__video').evaluateAll((nodes) => nodes.filter((node) => !node.paused).length);
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForFunction(() => [...document.querySelectorAll('.hero__video')].some((node) => !node.paused));
  assert.equal(await page.locator('.hero__pause').evaluate((node) => getComputedStyle(node).opacity), '0');
  await page.locator('.hero__frame').click({ position: { x: 40, y: 40 } });
  assert.equal(await playing(), 0);
  await page.locator('.hero__pause').focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => [...document.querySelectorAll('.hero__video')].some((node) => !node.paused));
  await page.keyboard.press('Space');
  assert.equal(await playing(), 0);
  assert.equal(await page.locator('.hero__pause').textContent(), 'Play video');
  if (shots && width === 390 && height === 844) await page.screenshot({ path: `${shots}/pause-focus-${width}.png` });

  // The diagram flows while it is on screen (4.8s cycle) and stops when it leaves; only transform and opacity move.
  await page.locator('.layers').scrollIntoViewIfNeeded();
  await page.locator('.layers.is-flowing').waitFor();
  const flow = await page.evaluate(() => document.querySelector('.layers').getAnimations({ subtree: true }).filter((a) => a.playState === 'running')
    .map((a) => ({ name: a.animationName, cycle: a.effect.getTiming().duration, moves: a.effect.getKeyframes().flatMap((frame) => Object.keys(frame)) })));
  assert.deepEqual([...new Set(flow.map((a) => a.name))].sort(), width < 1024 ? ['lit', 'rise', 'sweep', 'to-down', 'to-up'] : ['lit', 'rise', 'sweep', 'to-down', 'to-left', 'to-right', 'to-up'], 'no bus line on the phone frame');
  assert.ok(flow.every((a) => a.cycle === 4800));
  assert.deepEqual([...new Set(flow.flatMap((a) => a.moves))].filter((key) => !['offset', 'computedOffset', 'easing', 'composite', 'opacity', 'transform'].includes(key)), []);
  // No pill is in sight; from the keyboard it stops the loop for good and starts it again.
  const motion = page.locator('.flow-pause');
  const loops = () => page.evaluate(() => document.querySelector('.layers').getAnimations({ subtree: true }).length);
  assert.equal(await motion.evaluate((node) => getComputedStyle(node).opacity), '0');
  await motion.focus();
  await page.keyboard.press('Enter');
  assert.deepEqual([await motion.textContent(), await motion.getAttribute('aria-pressed'), await loops()], ['Play motion', 'true', 0]);
  await page.keyboard.press('Enter');
  await page.locator('.layers.is-flowing').waitFor();
  assert.deepEqual([await motion.textContent(), await motion.getAttribute('aria-pressed')], ['Pause motion', 'false']);
  assert.ok(await loops() > 0);
  // A press on the diagram beside its services stops it too, and it shows: two grey dots rest on the lines.
  const rests = () => page.locator('.run i').evaluateAll((nodes) => nodes.filter((node) => node.checkVisibility({ opacityProperty: true }) && getComputedStyle(node).opacity === '1').length);
  await page.locator('.layer--proof .layer__name').click();
  assert.deepEqual([await loops(), await rests(), await motion.getAttribute('aria-pressed')], [0, 2, 'true']);
  await page.locator('.service').first().click();
  await page.locator('.panel:visible').first().click();
  assert.equal(await motion.getAttribute('aria-pressed'), 'true', 'a service and its panel are not the switch');
  await page.locator('.service').first().click();
  if (shots) await page.locator('#ecosystem').screenshot({ path: `${shots}/diagram-paused-${width}x${height}.png` });
  await page.locator('.layer--root .layer__name').click();
  await page.locator('.layers.is-flowing').waitFor();
  assert.equal(await motion.getAttribute('aria-pressed'), 'false');
  // A lit card does not cover the keyboard's focus outline.
  await page.locator('.service').first().focus();
  await page.keyboard.press(`Shift+${TAB}`);
  await page.keyboard.press(TAB);
  // A diagram taller than the window counts as already in view after the focus scroll, so put its head at the top.
  await page.locator('.layers').evaluate((node) => node.scrollIntoView({ behavior: 'instant', block: 'start' }));
  await page.locator('.layers.is-flowing').waitFor();
  assert.deepEqual(await page.locator('.service').first().evaluate((node) => [node.matches(':focus-visible'), getComputedStyle(node, '::after').animationName, getComputedStyle(node, '::after').opacity]), [true, 'none', '0']);
  await page.evaluate(() => document.activeElement.blur());
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('.layers:not(.is-flowing)').waitFor();
  assert.equal(await page.evaluate(() => document.querySelector('.layers').getAnimations({ subtree: true }).length), 0);
  console.log(width, height, 'video pauses by tap and keyboard; diagram flows only on screen');

  assert.deepEqual(errors, []);
  await context.close();
}

// ---- Face grid: the eyes and chin of every shown face stay in the picture and above the copy. ----
// Poster only (reduced motion). The badges sit under the frame, so the title is what has to stay under the chin.
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await context.route('**/api/live-dashboard', (route) => route.fulfill(json(dashboard)));
  await context.route('https://sepolia-explorer.giwa.io/**', (route) => route.fulfill(json(route.request().url().includes('/api?') ? { result: [] } : { items: [], next_page_params: null })));
  await page.goto(base, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const rows = [];
  const failed = [];
  const grid = [359, 360, 390, 430, 479, 480, 600, 620, 639, 640, 768, 1023, 1024, 1040, 1041, 1105, 1106, 1139, 1140, 1279, 1280, 1366, 1440, 1920]
    .flatMap((width) => [450, 560, 640, 699, 700, 720, 768, 844, 899, 900, 1024, 1080].map((height) => [width, height]));
  // Phones 375 and wider from 640 high keep the large title.
  const kept = ['375x667', '390x664', '414x736', '430x640'];
  for (const [width, height] of [...grid, [375, 667], [390, 664], [414, 736]]) {
    await page.setViewportSize({ width, height });
    // app.js sizes the screens a frame after a resize: measure after it, not with the zoom of the last window.
    await waitForLayout(page);
    // A resize event can arrive after the first frame. Wait for fitScreens to switch modes too.
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-fit') === matchMedia('(min-width: 1280px)').matches);
    const at = await page.evaluate(() => {
      const frame = document.querySelector('.hero__frame').getBoundingClientRect();
      const copy = document.querySelector('.hero__text').getBoundingClientRect();
      // Rows of each 720x1280 picture: the top of the eyes and the chin. The 390 frame shows the middle cut only.
      const faces = Object.entries({ fan: [420, 610], idol: [360, 597], pair: [360, 560] }).flatMap(([name, [eyeRow, chinRow]]) => {
        const picture = document.querySelector(`.hero__panel--${name} img`);
        const box = picture.getBoundingClientRect();
        if (!box.width) return [];
        const scale = Math.max(box.width / 720, box.height / 1280);
        const top = box.top + (box.height - 1280 * scale) * parseFloat(getComputedStyle(picture).objectPosition.split(' ')[1]) / 100;
        return [{ name, eye: Math.round(top + eyeRow * scale), chin: Math.round(top + chinRow * scale), beside: copy.right <= box.left }];
      });
      return { frameTop: Math.round(frame.top), frameBottom: Math.round(frame.bottom), faces, text: Math.round(copy.top),
        // WebKit reports a viewport-sized 58px as 58.000004px.
        title: `${Number(parseFloat(getComputedStyle(document.querySelector('.hero__title')).fontSize).toFixed(2))}px` };
    });
    const clear = at.faces.every((face) => face.eye >= at.frameTop && face.chin <= at.frameBottom && (face.beside || face.chin <= at.text));
    rows.push(`${width}x${height} frame ${at.frameTop}-${at.frameBottom} ${at.faces.map((face) => `${face.name} ${face.eye}-${face.chin}${face.beside ? ' beside' : ''}`).join(' ')} text ${at.text} title ${at.title}`);
    const size = `${width}x${height}`;
    if (kept.includes(size)) assert.equal(at.title, '32px', size);
    // PC: never larger than the frame before 12/30 had at that width.
    if (width >= 1024) assert.equal(at.title, width < 1280 ? '38px' : '58px', size);
    if (!clear) failed.push(rows.at(-1));
  }
  console.log(rows.join('\n'));
  assert.deepEqual(failed, [], 'eyes and chin stay clear');
  await context.close();
}

// ---- Less motion: the dot and the live line stand still; the block is read once each time the stats come into view. ----
for (const [width, height] of [[1440, 900], [390, 844]]) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  let blocks = 0;
  await context.route('**/api/live-dashboard', (route) => route.fulfill(json(dashboard)));
  await context.route('https://sepolia-explorer.giwa.io/**', (route) => {
    const url = route.request().url();
    if (url.includes('eth_block_number')) return route.fulfill(json({ result: `0x${(0x2b1b290 + (blocks += 1)).toString(16)}` }));
    return route.fulfill(json(url.includes('/api?') ? { result: [] } : { items: [], next_page_params: null }));
  });
  await page.goto(base, { waitUntil: 'load' });
  await page.locator('#stats[data-state="live"]').waitFor();
  await page.locator('.stats__tiles').scrollIntoViewIfNeeded();
  const fresh = page.locator('#stats-block:not([data-empty])');
  await fresh.waitFor();
  const first = await page.locator('.live').innerText();
  assert.match(first, /^\s*Live · Updated \d\d:\d\d/);
  await page.waitForTimeout(5000);
  assert.equal(await page.locator('.live').innerText(), first);
  assert.equal(blocks, 1);
  assert.equal(await page.locator('.live__dot').evaluate((node) => getComputedStyle(node).animationName), 'none');
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await page.locator('#stats-block').waitFor({ state: 'hidden' });
  await page.locator('.stats__tiles').scrollIntoViewIfNeeded();
  await fresh.waitFor();
  assert.equal(blocks, 2);
  console.log(width, 'less motion: line still at', first.replace(/\n/g, ' '), '| block read once per view');
  await context.close();
}

// Stats on PC: with the screen's top under the header, nothing of the ecosystem shows.
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await context.route('**/api/live-dashboard', (route) => route.fulfill(json(dashboard)));
  await context.route('https://sepolia-explorer.giwa.io/**', (route) => route.fulfill(json(route.request().url().includes('/api?') ? { result: [] } : { items: [], next_page_params: null })));
  await page.goto(base, { waitUntil: 'load' });
  for (const [width, height] of [[1024, 768], [1280, 720], [1440, 900], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    const next = await page.evaluate(() => {
      scrollTo(0, document.querySelector('.stats-screen').getBoundingClientRect().top + scrollY - document.querySelector('.nav').offsetHeight);
      return document.querySelector('#ecosystem').getBoundingClientRect().top - innerHeight;
    });
    // Firefox lays out in fractions of a pixel (0.05px at 1280x720): under half a pixel nothing shows.
    assert.ok(next > -0.5, `${width}x${height}: the ecosystem shows ${-next}px under the stats`);
  }
  console.log('stats screen: the ecosystem starts below it');

  // From 1280 wide each section is exactly one screen under the header, and the badges share the stats screen.
  for (const [width, height] of [[1280, 640], [1366, 650], [1280, 720], [1280, 760], [1280, 820], [1280, 800], [1366, 768], [1440, 900], [1536, 864], [1920, 1080], [2560, 1440], [1980, 1850]]) {
    await page.setViewportSize({ width, height });
    // The screens are sized a frame after the window changes.
    await page.waitForTimeout(300);
    const at = await page.evaluate(() => {
      // Above and below what a section shows, at most .12 of the window's height is empty.
      const empty = ['.hero', '.stats-screen', '#ecosystem', '#creators', '#community'].map((selector) => {
        const section = document.querySelector(selector), outer = section.getBoundingClientRect();
        const shown = selector === '.hero' ? '.hero__frame' : 'h1, h2, p, a, img, button, .layer, .stat, .stats, .partner';
        const boxes = [...section.querySelectorAll(shown)].filter((node) => node.offsetParent && !node.closest('.sr-only, .panels, .mosaic--narrow')).map((node) => node.getBoundingClientRect()).filter((box) => box.height > 1);
        return [selector, Math.max(Math.min(...boxes.map((box) => box.top)) - outer.top, outer.bottom - Math.max(...boxes.map((box) => box.bottom))) / innerHeight];
      });
      const room = innerHeight - document.querySelector('.nav').offsetHeight;
      const boxes = ['.hero', '.stats-screen', '#ecosystem', '#creators', '#community'].map((selector) => [selector, Math.round(document.querySelector(selector).getBoundingClientRect().height) - room]);
      const badges = [...document.querySelectorAll('.partner')].filter((node) => node.offsetParent);
      const columns = [...document.querySelectorAll('.mosaic--wide .mosaic__column')].map((column) => column.lastElementChild.getBoundingClientRect().bottom);
      return { empty, boxes, badges: badges.map((node) => Boolean(node.closest('.stats-screen'))), columnSpread: Math.max(...columns) - Math.min(...columns) };
    });
    assert.deepEqual(at.boxes.filter(([, over]) => over !== 0), [], `${width}x${height}: a section is not one screen`);
    assert.deepEqual(at.badges, [true, true], `${width}x${height}: the two badges head the stats`);
    // WebKit's columns differ by .02px, which rounding can split: under half a pixel they are level.
    assert.ok(at.columnSpread < 0.5, `${width}x${height}: the mosaic columns end level (${at.columnSpread}px apart)`);
    assert.deepEqual(at.empty.filter(([, share]) => share > 0.12), [], `${width}x${height}: a band of empty space`);
    // An open service panel stays on the same screen.
    for (const name of ['community', 'spot', 'engage', 'collectibles', 'connect']) {
      await page.locator(`.service--${name}`).click();
      const over = await page.evaluate(() => Math.round(document.querySelector('#ecosystem').getBoundingClientRect().height) - (innerHeight - document.querySelector('.nav').offsetHeight));
      assert.equal(over, 0, `${width}x${height}: the open ${name} panel is taller than the screen`);
      await page.locator(`.service--${name}`).click();
    }
  }
  console.log('from 1280 wide: five filled sections of one screen each');

  // A wheel turned one 100px notch at a time goes on down the page and back up: nothing holds it at a section's head.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(300);
  const notches = async (from, delta, times) => {
    await page.evaluate((top) => scrollTo(0, top), from);
    await page.mouse.move(720, 450);
    for (let i = 0; i < times; i++) { await page.mouse.wheel(0, delta); await page.waitForTimeout(600); }
    return page.evaluate(() => scrollY);
  };
  assert.ok(Math.abs(await notches(0, 100, 6) - 600) <= 2, 'six slow notches down move 600px');
  assert.ok(Math.abs(await notches(1656, -100, 4) - 1256) <= 2, 'four slow notches up move 400px');
  // PageDown and PageUp stop at each section's head.
  const heads = await page.evaluate(() => ['.hero', '.stats-screen', '#ecosystem', '#creators', '#community']
    .map((selector) => Math.max(0, Math.round(document.querySelector(selector).getBoundingClientRect().top + scrollY) - document.querySelector('.nav').offsetHeight)));
  await page.evaluate(() => scrollTo(0, 0));
  const paged = async (key) => { await page.keyboard.press(key); await page.waitForTimeout(300); return page.evaluate(() => Math.round(scrollY)); };
  for (const head of heads.slice(1)) assert.equal(await paged('PageDown'), head, 'PageDown stops at the next head');
  await page.keyboard.press('End');
  await page.waitForTimeout(1200);
  for (const head of heads.toReversed()) assert.equal(await paged('PageUp'), head, 'PageUp stops at the head above');
  // Windows where a section is taller than the screen: paging stops at every head and never moves further than the screen shows.
  for (const [width, height] of [[1280, 600], [1920, 800]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(300);
    const { room, tops, end } = await page.evaluate(() => {
      const nav = document.querySelector('.nav').offsetHeight;
      return { room: innerHeight - nav, end: document.documentElement.scrollHeight - innerHeight,
        tops: ['.hero', '.stats-screen', '#ecosystem', '#creators', '#community'].map((selector) => Math.max(0, Math.round(document.querySelector(selector).getBoundingClientRect().top + scrollY) - nav)) };
    });
    for (const [key, from, to] of [['PageDown', 0, tops.at(-1)], ['PageUp', end, 0]]) {
      await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), from);
      const stops = [await page.evaluate(() => Math.round(scrollY))];
      while (stops.length < 20 && stops.at(-1) !== to) stops.push(await paged(key));
      assert.ok(tops.every((top) => stops.includes(top)), `${width}x${height}: ${key} stops at every head (${stops.join(' ')})`);
      assert.ok(stops.slice(1).every((stop, i) => Math.abs(stop - stops[i]) <= room + 2), `${width}x${height}: ${key} skips nothing (${stops.join(' ')})`);
    }
  }
  console.log('from 1280 wide: slow wheel notches move the page, PageDown and PageUp stop at the section heads and skip nothing in low windows');
  // Windows too low to show a step: every PageDown still goes down and every PageUp up (the browser pages under 192px).
  for (const height of [100, 111, 112, 191, 192, 200]) {
    await page.setViewportSize({ width: 1280, height });
    await page.waitForTimeout(300);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    const stops = [await page.evaluate(() => Math.round(scrollY))];
    for (const key of ['PageDown', 'PageDown', 'PageDown', 'PageDown', 'PageUp', 'PageUp', 'PageUp']) {
      await page.keyboard.press(key);
      await page.waitForTimeout(700);
      stops.push(await page.evaluate(() => Math.round(scrollY)));
      assert.ok((stops.at(-1) - stops.at(-2)) * (key === 'PageDown' ? 1 : -1) > 0, `1280x${height}: ${key} moves its own way (${stops.join(' ')})`);
    }
    console.log(`1280x${height}: ${stops.join(' ')}`);
  }
  await context.close();
}

// Autoplay refused until the visitor presses something: the button says so, and the first press or Enter plays.
for (const press of ['tap', 'Enter']) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function refuse() {
      if (navigator.userActivation.hasBeenActive) return play.call(this);
      window.refused = true;
      return Promise.reject(new DOMException('play() needs a user gesture', 'NotAllowedError'));
    };
  });
  const page = await context.newPage();
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => window.refused);
  const button = page.locator('.hero__pause');
  const isPaused = () => page.locator('[data-clip="idol"]').evaluate((node) => node.paused);
  assert.equal(await button.textContent(), 'Play video');
  assert.equal(await isPaused(), true);
  if (press === 'tap') await page.locator('.hero__frame').click({ position: { x: 40, y: 40 } });
  else { await button.focus(); await page.keyboard.press('Enter'); }
  await page.locator('[data-clip="idol"][data-playing="true"]').waitFor({ state: 'attached' });
  assert.equal(await isPaused(), false);
  assert.equal(await button.textContent(), 'Pause video');
  // Stopped by the browser itself: the button follows, and the next press plays again.
  await page.locator('[data-clip="idol"]').evaluate((node) => node.pause());
  await page.waitForFunction(() => document.querySelector('.hero__pause').textContent === 'Play video');
  await button.focus();
  await page.keyboard.press('Enter');
  assert.equal(await isPaused(), false);
  console.log(`autoplay refused: the first ${press} plays the video`);
  await context.close();
}

// ---- One screen per section (DESIGN.md 8-2 E10, E11): every phone section fills exactly the height under the header. ----
{
  const context = await browser.newContext({ viewport: { width: 390, height: 664 } });
  await context.route('**/api/live-dashboard', (route) => route.fulfill(json(dashboard)));
  await context.route('**/live/stats-monthly.json', (route) => route.fulfill(json({}, 404)));
  await context.route('https://sepolia-explorer.giwa.io/**', (route) => route.fulfill(json(route.request().url().includes('/api?') ? { result: [] } : { items: [], next_page_params: null })));
  const page = await context.newPage();
  await page.goto(base, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[360, 740], [375, 667], [390, 664], [390, 740], [390, 819], [390, 820], [390, 844], [430, 932]]) {
    await page.setViewportSize({ width, height });
    await waitForLayout(page);
    const sections = await page.evaluate(() => [...document.querySelectorAll('.hero, .stats-screen, .section')].map((node) => Math.round(node.getBoundingClientRect().height)));
    const screen = await page.evaluate(() => innerHeight - document.querySelector('.nav').offsetHeight);
    console.log(width, height, 'sections', sections.join(' '), 'screen', screen);
    assert.ok(sections.every((value) => Math.abs(value - screen) <= 1), `every section is one screen at ${width}x${height}`);
    // Each service row answers a tap over 44px or more, its gap included, and over nobody else's row.
    const taps = await page.evaluate(() => {
      scrollTo({ top: document.querySelector('#ecosystem').offsetTop - document.querySelector('.nav').offsetHeight, behavior: 'instant' });
      return [...document.querySelectorAll('.service')].map((row) => { const box = row.getBoundingClientRect(); return Array.from({ length: 160 }, (_, i) => box.top - 24 + i / 2).filter((y) => row.contains(document.elementFromPoint(box.x + box.width / 4, y))).length / 2; });
    });
    assert.ok(taps.every((tall) => tall >= 43.5), `service rows tapped over ${taps}`);
  }
  for (const [width, height] of [[390, 664], [375, 667], [360, 740]]) {
    await page.setViewportSize({ width, height });
    await waitForLayout(page);
    // Resize can move the diagram out of view. Re-enter it before sampling its animation.
    await page.locator('.layers').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('.service--community').getAnimations()
      .some((animation) => animation.animationName === 'rise'));
    const gaps = await page.evaluate(() => {
      const root = document.querySelector('.layer--root');
      const proof = document.querySelector('.layer--proof');
      const giwa = document.querySelector('.layer--base');
      const community = document.querySelector('.service--community');
      const connect = document.querySelector('.service--connect');
      const rise = community.getAnimations().find((animation) => animation.animationName === 'rise');
      rise.pause();
      const { delay, duration } = rise.effect.getTiming();

      // Pseudo-elements have no DOMRect. Lay out a transparent copy in the same containing block.
      const measure = (host, pseudo, upper, lower) => {
        const style = getComputedStyle(host, pseudo);
        const copy = document.createElement('span');
        for (const property of ['position', 'top', 'bottom', 'left', 'width', 'height', 'transform', 'transform-origin']) {
          copy.style.setProperty(property, style.getPropertyValue(property));
        }
        copy.style.visibility = 'hidden';
        host.append(copy);
        const arrow = copy.getBoundingClientRect();
        copy.remove();
        return [arrow.top - upper.getBoundingClientRect().bottom, lower.getBoundingClientRect().top - arrow.bottom];
      };

      return [0, delay + duration * 0.05].map((time) => {
        rise.currentTime = time;
        return {
          communityLift: new DOMMatrix(getComputedStyle(community).transform).m42,
          gaps: [
            ...measure(root, '::before', root, community),
            ...measure(proof, '::before', connect, proof),
            ...measure(giwa, '::after', proof, giwa),
          ],
        };
      });
    });
    console.log(`${width}x${height} arrowhead gaps (px):`, JSON.stringify(gaps));
    assert.deepEqual(gaps.map(({ communityLift }) => communityLift), [0, -4], 'measure at rest and at the full card lift');
    assert.ok(gaps.every(({ gaps }) => gaps.every((gap) => gap > 0)), `arrowheads stay outside boxes at ${width}x${height}`);
  }
  // A low laptop window keeps the hair of the middle cut and the cheeks of the right one: neither is lifted.
  for (const [width, height, lifted] of [[1280, 639, false], [1280, 839, false], [1439, 700, false], [1280, 840, true], [1440, 700, true]]) {
    await page.setViewportSize({ width, height });
    const tops = await page.evaluate(() => ['idol', 'pair'].map((name) => document.querySelector(`.hero__panel--${name}`).offsetTop));
    assert.ok(tops.every((top) => (top < 0) === lifted), `${width}x${height} cuts ${tops}`);
  }
  console.log('one screen per phone section; low laptop cuts are not lifted');
  await context.close();
}

// ---- The figures' dress and the lowest layer (DESIGN.md 8-2 E12), with a made-up history of four transactions. ----
{
  const sent = (hours, digit) => ({ timestamp: new Date(now - hours * 3600e3 - 60e3).toISOString(), status: 'ok', raw_input: '0x7a3256ac', decoded_input: { parameters: [{ name: 'request', value: ['0x', '1', '10', '1', '1', `0x${digit.repeat(40)}`] }] } });
  // `explorer` is what the explorer does next; a test changes it while its page is open. trend: 'ok', 'hub' (the older
  // hub refuses), 'block' (the block of seven days ago is null and both hubs answer with nothing) or 'quiet' (a real
  // block, nothing written since). `trendGate` and `historyGate`, while pending, hold back the trend and the history.
  const open = async (reducedMotion, trend = 'ok', viewport = { width: 1440, height: 900 }) => {
    const explorer = { trend, trendGate: null, historyGate: null, fromBlocks: [] };
    const context = await browser.newContext({ viewport, reducedMotion });
    await context.route('**/api/live-dashboard', (route) => route.fulfill(explorer.down ? json({}, 500) : json(dashboard)));
    await context.route('**/live/stats-monthly.json', (route) => route.fulfill(json({ monthlyActiveWallets: 4064, aggregatedAt: new Date().toISOString() })));
    // Every ring the Live dot sends out, as it starts.
    await context.addInitScript(() => { window.rings = []; document.addEventListener('animationstart', (event) => { if (event.animationName === 'beacon') window.rings.push(event.target.getAnimations().map((a) => [a.effect.getTiming().iterations, a.effect.getTiming().duration])); }, true); });
    let block = 0x2b1b290;
    await context.route('https://sepolia-explorer.giwa.io/**', async (route) => {
      const url = route.request().url();
      const fulfill = (answer) => route.fulfill(answer).catch(() => {});
      if (url.includes('eth_block_number')) return fulfill(json({ result: `0x${(block += 1).toString(16)}` }));
      if (url.includes('getblocknobytime')) {
        await explorer.trendGate;
        return fulfill(json({ result: { blockNumber: explorer.trend === 'block' ? null : WEEK_BLOCK } }));
      }
      if (url.includes('getLogs')) explorer.fromBlocks.push(new URL(url).searchParams.get('fromBlock'));
      // One record of each hub, five days and one hour ago.
      if (isTrend(url)) {
        if (explorer.trend === 'hub' && !url.includes(FALLBACK_HUB_ADDRESS)) return fulfill(json({ message: 'Too many requests', result: null }, 429));
        return fulfill(json({ result: explorer.trend === 'quiet' ? [] : [url.includes(FALLBACK_HUB_ADDRESS) ? at('0xone', 2, -3600) : at('0xtwo', 1, -5 * 86400)] }));
      }
      if (url.includes('/api?')) return fulfill(json({ result: [] }));
      await explorer.historyGate;
      return fulfill(json({ items: [sent(1, 'a'), sent(5, 'b'), sent(30, 'a'), sent(100, 'c')], next_page_params: null }));
    });
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'load' });
    await page.locator('#stats[data-state="live"]').waitFor();
    return { context, page, explorer };
  };
  const shown = (page) => page.locator('.stat__visual').allTextContents();
  // The tile of the total: how many shapes its chart has, whether its span is in sight, and how strong the patterns of
  // the total, the day (a chart tile) and the wallets (never a chart) are.
  const totalTile = (page) => page.evaluate(() => [document.querySelector('[data-chart="total"]').children.length, document.querySelector('.stat__range').checkVisibility({ visibilityProperty: true }),
    ...['total', 'daily', 'wallets'].map((key) => getComputedStyle(document.querySelector(`.stat__art--${key}`)).opacity)]);
  const DRAWN = [3, true, '0', '0', '0.4'];
  const PATTERN = [0, false, '0.4', '0', '0.4'];
  const setVisibility = (page, state) => page.evaluate((value) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value }); document.dispatchEvent(new Event('visibilitychange')); }, state);
  const until = async (page, want, ms, why) => {
    const end = Date.now() + ms;
    while (JSON.stringify(await totalTile(page)) !== JSON.stringify(want) && Date.now() < end) await page.waitForTimeout(500);
    assert.deepEqual(await totalTile(page), want, why);
  };
  const real = ['27,414', '2', '7,413', '3', '4,064', '750'];
  const { context, page, explorer } = await open('no-preference');
  await page.locator('[data-chart="weekly"] path').first().waitFor({ state: 'attached' });
  await page.locator('[data-chart="total"] path').first().waitFor({ state: 'attached' });
  await page.locator('.stats__tiles').scrollIntoViewIfNeeded();
  // The figures come in whole, never as other numbers on the way, and only opacity and transform move.
  assert.deepEqual(await page.locator('.stat__visual').evaluateAll((nodes) => [...new Set(nodes.flatMap((node) => node.getAnimations()).flatMap((a) => a.effect.getKeyframes().flatMap((frame) => Object.keys(frame))))].filter((key) => !['offset', 'computedOffset', 'easing', 'composite', 'opacity', 'transform'].includes(key))), []);
  await page.waitForFunction((want) => [...document.querySelectorAll('.stat__visual')].map((node) => node.textContent).join() === want, real.join(), { timeout: 8000 }).catch(async () => assert.deepEqual(await shown(page), real));
  assert.deepEqual(await page.locator('.stat__text').allTextContents(), real);
  // Charts stand only where a history exists: one bar an hour, one a day, the total as a line. The rest have a pattern.
  assert.deepEqual(await page.locator('[data-chart]').evaluateAll((nodes) => nodes.map((node) => [node.dataset.chart, node.children.length])), [['total', 3], ['daily', 24], ['weekly', 7]]);
  assert.deepEqual(await page.locator('.stat__range').evaluateAll((nodes) => nodes.map((node) => [node.textContent, node.checkVisibility({ visibilityProperty: true })])), [['7-day trend', true], ['Last 24 hours', true], ['Last 7 days', true]]);
  const sizes = await page.locator('[data-chart="daily"] path').evaluateAll((nodes) => nodes.map((node) => node.getBBox().height));
  assert.deepEqual(sizes.flatMap((size, hour) => (size > 1 ? [hour] : [])), [18, 22], 'the two transactions of today stand at their hours');
  // The line of the total rises at the records of both hubs.
  const line = await page.locator('[data-chart="total"] .chart__line').getAttribute('d');
  const rises = line.slice(1).split('L').map((point) => Number(point.split(' ')[1])).flatMap((y, i, all) => (i && y < all[i - 1] ? [i - 1] : []));
  assert.deepEqual(rises, [7, 27]);
  // Every bar stands 3:1 or better against its tile, also at the darker end of the slope.
  const contrast = await page.evaluate(() => {
    const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const light = (colour) => {
      paint.fillStyle = colour; paint.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    return Object.entries({ daily: '--kw-bg-service-lavender', weekly: '--kw-bg-service-mint' }).map(([key, tone]) => {
      const bar = getComputedStyle(document.querySelector(`[data-chart="${key}"] .chart__bar`));
      return bar.opacity === '1' ? (light(getComputedStyle(document.documentElement).getPropertyValue(tone)) + 0.05) / (light(bar.fill) + 0.05) : 0;
    });
  });
  console.log('bars against their tiles', contrast.map((value) => value.toFixed(2)).join(' '));
  assert.ok(contrast.every((value) => value >= 3));
  assert.equal(await page.locator('.stat__icon').evaluateAll((nodes) => nodes.filter((node) => node.naturalWidth).length), 6);
  const dress = await page.evaluate(() => {
    const box = (selector) => document.querySelector(selector).getBoundingClientRect();
    const layers = document.querySelector('.layers');
    return {
      live: Math.abs(Math.round(box('.stats__head').right - box('.live').right)), liveWeight: getComputedStyle(document.querySelector('.live')).fontWeight,
      names: new Set([...document.querySelectorAll('.service__name')].map((node) => Math.round(node.getBoundingClientRect().top))).size,
      giwa: layers.querySelectorAll('.giwa').length, builtOn: /built on/i.test(layers.innerText),
      copyright: Math.abs(Math.round(box('.footer__bottom').right - box('.footer__copyright').right)), text: document.querySelector('.footer__copyright').textContent,
    };
  });
  assert.deepEqual(dress, { live: 0, liveWeight: '400', names: 1, giwa: 1, builtOn: false, copyright: 0, text: '© 2027 KYAA Protocol' });
  // A tile has its chart or its pattern, never both.
  assert.deepEqual(await totalTile(page), DRAWN);
  // The Live dot sends out one short ring when the figures connect, never for the blocks after it, and nothing of the
  // tiles moves when no figure changed.
  const rings = () => page.evaluate(() => window.rings);
  const nextBlock = async () => { const seen = await page.locator('#stats-block').textContent(); await page.waitForFunction((before) => document.querySelector('#stats-block').textContent !== before, seen); };
  await page.waitForFunction(() => window.rings.length);
  await nextBlock();
  await nextBlock();
  assert.deepEqual(await rings(), [[[1, 200]]]);
  // It connects again after the figures could not be confirmed: one more.
  explorer.down = true;
  await setVisibility(page, 'hidden');
  await setVisibility(page, 'visible');
  await page.locator('#stats[data-state="stale"]').waitFor();
  explorer.down = false;
  await setVisibility(page, 'hidden');
  await setVisibility(page, 'visible');
  await page.waitForFunction(() => window.rings.length === 2);
  await nextBlock();
  assert.equal((await rings()).length, 2);
  await page.waitForTimeout(1500);
  assert.deepEqual(await page.locator('.stats__tiles').evaluate((node) => node.getAnimations({ subtree: true }).length), 0);
  // The line was drawn, and then the older hub cannot be read again (the tab comes back, so both counts run again as
  // soon as a minute has passed): the line and its span go, the pattern stands, and the figure and the other charts stay.
  explorer.trend = 'hub';
  await setVisibility(page, 'hidden');
  await setVisibility(page, 'visible');
  await until(page, PATTERN, 70000, 'a line that could not be read again is taken away');
  assert.deepEqual([(await shown(page))[0], await page.locator('[data-chart="daily"] path').count(), await page.locator('[data-chart="weekly"] path').count()], ['27,414', 24, 7]);
  if (shots) await page.locator('.stats-screen').screenshot({ path: `${shots}/trend-lost-1440x900.png` });
  // The failed count is booked again a minute later; once both hubs answer, the line is back.
  explorer.trend = 'ok';
  await until(page, DRAWN, 70000, 'the line returns with the next full count');
  // The same when the first block comes back empty and the hubs with nothing: no line from block 0.
  explorer.trend = 'block';
  explorer.fromBlocks.length = 0;
  await setVisibility(page, 'hidden');
  await setVisibility(page, 'visible');
  await until(page, PATTERN, 70000, 'a null first block draws nothing');
  assert.ok(!explorer.fromBlocks.includes('0'), 'no hub is read from block 0');
  await context.close();
  // Never read at all, for each way it can fail: the pattern only, as strong as the tiles that never have a chart.
  for (const trend of ['hub', 'block', 'quiet']) {
    const bare = await open('no-preference', trend);
    await bare.page.locator('[data-chart="weekly"] path').first().waitFor({ state: 'attached' });
    await bare.page.waitForTimeout(1500);
    assert.deepEqual(await totalTile(bare.page), PATTERN, trend);
    assert.ok(!bare.explorer.fromBlocks.includes('0'), `${trend}: no hub is read from block 0`);
    await bare.context.close();
  }
  // Neither count waits for the other. The day and the week stand while the trend is still out ...
  for (const slow of ['trendGate', 'historyGate']) {
    let release;
    const gate = new Promise((done) => { release = done; });
    const early = await open('no-preference');
    early.explorer[slow] = gate;
    await setVisibility(early.page, 'hidden'); // the counts of the first load are dropped: the next ones meet the gate
    await early.page.evaluate(() => { for (const key of ['total', 'daily', 'weekly']) document.querySelector(`[data-chart="${key}"]`).replaceChildren(); });
    await setVisibility(early.page, 'visible');
    const charts = () => early.page.locator('[data-chart]').evaluateAll((nodes) => nodes.map((node) => node.children.length));
    const want = slow === 'trendGate' ? [0, 24, 7] : [3, 0, 0];
    const end = Date.now() + 70000;
    while (JSON.stringify(await charts()) !== JSON.stringify(want) && Date.now() < end) await early.page.waitForTimeout(500);
    assert.deepEqual(await charts(), want, `${slow}: the other count is on screen while this one is out`);
    if (slow === 'trendGate') assert.deepEqual((await shown(early.page)).filter((_, i) => i === 1 || i === 3), ['2', '3']);
    release();
    await early.page.waitForFunction(() => [...document.querySelectorAll('[data-chart]')].every((node) => node.children.length));
    await early.context.close();
  }
  // ... also on the very first load: the figures of the day and the week are in before a trend that is still out.
  {
    let release;
    const first = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await first.route('**/api/live-dashboard', (route) => route.fulfill(json(dashboard)));
    await first.route('**/live/stats-monthly.json', (route) => route.fulfill(json({ monthlyActiveWallets: 4064, aggregatedAt: new Date().toISOString() })));
    const gate = new Promise((done) => { release = done; });
    await first.route('https://sepolia-explorer.giwa.io/**', async (route) => {
      const url = route.request().url();
      const fulfill = (answer) => route.fulfill(answer).catch(() => {});
      if (url.includes('eth_block_number')) return fulfill(json({ result: '0x2b1b290' }));
      if (url.includes('getblocknobytime')) { await gate; return fulfill(json({ result: { blockNumber: WEEK_BLOCK } })); }
      if (isTrend(url)) return fulfill(json({ result: [url.includes(FALLBACK_HUB_ADDRESS) ? at('0xone', 2, -3600) : at('0xtwo', 1, -5 * 86400)] }));
      return fulfill(json(url.includes('/api?') ? { result: [] } : { items: [sent(1, 'a'), sent(5, 'b'), sent(30, 'a'), sent(100, 'c')], next_page_params: null }));
    });
    const phone = await first.newPage();
    await phone.goto(base, { waitUntil: 'load' });
    await phone.locator('[data-chart="weekly"] path').first().waitFor({ state: 'attached' });
    assert.deepEqual([(await shown(phone))[1], (await shown(phone))[3], await phone.locator('[data-chart="total"] path').count()], ['2', '3', 0]);
    // Phone, no line yet: the patterns keep to the corner, 48 clear of the left edge where a chart would start.
    const corner = await phone.locator('.stat__art').evaluateAll((nodes) => nodes.filter((node) => getComputedStyle(node).opacity !== '0').map((node) => Math.round(node.getBoundingClientRect().left - node.closest('.stat').getBoundingClientRect().left - node.closest('.stat').clientLeft)));
    assert.deepEqual(corner, [48, 48, 48, 48]);
    release();
    await phone.locator('[data-chart="total"] path').first().waitFor({ state: 'attached' });
    // With its line, the total says the span under its name; the bars are named by their figures.
    assert.deepEqual(await phone.locator('.stat__range').evaluateAll((nodes) => nodes.map((node) => [node.textContent, node.checkVisibility()])), [['7-day trend', true], ['Last 24 hours', false], ['Last 7 days', false]]);
    const under = await phone.evaluate(() => { const box = (selector) => document.querySelector(`.stat ${selector}`).getBoundingClientRect(); return [box('.stat__range').top >= box('.stat__label').bottom, box('.stat__chart').top >= box('.stat__range').bottom]; });
    assert.deepEqual(under, [true, true]);
    // A short phone has no height under the words: the line stands to the right of them, whatever its shape.
    for (const [width, height] of [[320, 568], [375, 667], [390, 664], [430, 700]]) {
      await phone.setViewportSize({ width, height });
      assert.ok(await phone.evaluate(() => { const words = document.createRange(); words.selectNodeContents(document.querySelector('.stat__range')); return document.querySelector('[data-chart="total"]').getBoundingClientRect().left >= words.getBoundingClientRect().right; }), `${width}x${height}: the line keeps off "7-day trend"`);
    }
    await first.close();
  }
  // Reduced motion: the same figures and charts at once, and nothing of the stats moves.
  const still = await open('reduce');
  await still.page.locator('[data-chart="weekly"] path').first().waitFor({ state: 'attached' });
  await still.page.locator('.stats__tiles').scrollIntoViewIfNeeded();
  assert.deepEqual(await shown(still.page), real);
  assert.equal(await still.page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length), 0);
  await still.context.close();
  console.log('the figures come in as they were read; charts only from a history, that of the total from both hubs and gone when it cannot be read again; neither count waits for the other; GIWA once; still under reduced motion');
}

// Reduced motion: no video, no control, no diagram movement.
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto(base, { waitUntil: 'load' });
  await page.locator('.layers').scrollIntoViewIfNeeded();
  await page.locator('.layers.is-flowing').waitFor();
  assert.equal(await page.locator('.hero__video source').count(), 0);
  assert.equal(await page.locator('.hero__pause').isHidden(), true);
  assert.equal(await page.locator('.flow-pause').isHidden(), true);
  assert.equal(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length), 0);
  console.log('reduced motion: poster only, diagram still');
  await context.close();
}
await browser.close();
console.log('browser check passed');
