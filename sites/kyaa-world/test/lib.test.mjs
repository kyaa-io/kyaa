import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { CAMPAIGN, changedDigits, decorateOutboundUrl, formatCount, formatStamp, isNewerOrSameSnapshot, isTrackedOutboundUrl, countMonthlyWallets, loadActivity, outboundClickPayload, parseLiveDashboard, parseMonthlyStats, EXPLORER_BASE, FALLBACK_HUB_ADDRESS, loadNewRecords, RECORD_PAGE_SIZE, liveTotal, newRecordsUrl } from '../lib.mjs';

const live = {
  onchain: {
    state: 'available', asOf: '2026-12-28T12:16:34.912Z',
    proof: { blockNumber: '45080017', hubAddress: '0xbd9991A26D0A0Bf744ECdB8Ad4F59f60a9132956' },
    metrics: { mintedCredentials: 28120, uniqueActiveWallets: 7413, passportCredentials: 750, lifecycleTransactions: 27370 },
  },
};

test('parseLiveDashboard maps the three published metrics', () => {
  const parsed = parseLiveDashboard(live);
  assert.deepEqual(parsed.values, { total: 27370, wallets: 7413, passports: 750 });
  assert.equal(parsed.blockNumber, 45080017);
});

test('parseLiveDashboard refuses anything that could render as 0 or a dash', () => {
  assert.equal(parseLiveDashboard(null), null);
  assert.equal(parseLiveDashboard({ onchain: { state: 'unavailable' } }), null);
  assert.equal(parseLiveDashboard({ onchain: { ...live.onchain, metrics: { ...live.onchain.metrics, passportCredentials: undefined } } }), null);
  assert.equal(parseLiveDashboard({ onchain: { ...live.onchain, metrics: { ...live.onchain.metrics, lifecycleTransactions: -1 } } }), null);
  assert.equal(parseLiveDashboard({ onchain: { ...live.onchain, asOf: 'nope' } }), null);
});

test('parseLiveDashboard falls back to the known hub when the address is malformed', () => {
  const parsed = parseLiveDashboard({ onchain: { ...live.onchain, proof: { blockNumber: '1', hubAddress: 'x' } } });
  assert.match(parsed.hubAddress, /^0xbd9991A2/);
});

test('formatCount groups thousands', () => assert.equal(formatCount(28120), '28,120'));

test('formatStamp renders KST', () => {
  assert.deepEqual(formatStamp('2026-12-28T12:16:34.912Z'), { monthDay: 'Dec 28', year: '2026', time: '21:16' });
  assert.equal(formatStamp('bad'), null);
});

test('decorateOutboundUrl adds only missing utm values and keeps query and hash', () => {
  assert.equal(decorateOutboundUrl('https://kyaa.io/', 'header', 'website'), 'https://kyaa.io/?utm_source=kyaa&utm_medium=referral&utm_campaign=kyaa-world&utm_content=header.website');
  assert.equal(decorateOutboundUrl('https://x.test/a?b=1&utm_source=wave#top', 'footer', 'social'), 'https://x.test/a?b=1&utm_source=wave&utm_medium=referral&utm_campaign=kyaa-world&utm_content=footer.social#top');
  assert.equal(decorateOutboundUrl('https://x.test/?utm_source=a&utm_medium=b&utm_campaign=c&utm_content=d'), 'https://x.test/?utm_source=a&utm_medium=b&utm_campaign=c&utm_content=d');
  assert.match(decorateOutboundUrl('https://x.test/', 'weird', 'weird'), /utm_content=content\.website$/);
});

test('isTrackedOutboundUrl is https only and never the page host', () => {
  assert.equal(isTrackedOutboundUrl('https://kyaa.io/', 'kyaa.world'), true);
  assert.equal(isTrackedOutboundUrl('https://kyaa.world/#a', 'kyaa.world'), false);
  assert.equal(isTrackedOutboundUrl('http://kyaa.io/', 'kyaa.world'), false);
  assert.equal(isTrackedOutboundUrl('mailto:a@b.c', 'kyaa.world'), false);
});

test('click payload carries only host, campaign, placement and kind', () => {
  const payload = outboundClickPayload({ href: 'https://kyaa.io/elina?utm_source=kyaa', placement: 'content', kind: 'website', anonymousSessionId: 's', now: '2026-12-28T00:00:00.000Z', id: 'i' });
  assert.deepEqual(payload.properties, { destinationHost: 'kyaa.io', campaign: 'kyaa-world', placement: 'content', linkKind: 'website' });
  // 'kyaa' is the kyaa.io app's own default (apps/web outboundCampaign), so clicks from here must not use it.
  assert.notEqual(CAMPAIGN, 'kyaa');
});

test('an older answer never replaces a newer snapshot, even when it arrives last', () => {
  const newer = parseLiveDashboard(live);
  const older = parseLiveDashboard({ onchain: { ...live.onchain, asOf: '2026-12-28T12:10:00.000Z', proof: { ...live.onchain.proof, blockNumber: '45079000' } } });
  assert.equal(isNewerOrSameSnapshot(older, newer), false);
  assert.equal(isNewerOrSameSnapshot(newer, older), true);
  assert.equal(isNewerOrSameSnapshot(newer, null), true);
});

test('same time: a lower block number is older, an equal one is accepted', () => {
  const base = parseLiveDashboard(live);
  assert.equal(isNewerOrSameSnapshot({ ...base, blockNumber: base.blockNumber - 1 }, base), false);
  assert.equal(isNewerOrSameSnapshot({ ...base }, base), true);
});

// R7: each of the 24 photos opens its creator's fanpage, in the wide and in the phone mosaic.
test('both mosaics link 24 photos of 13 creators, each to the fanpage its alt text names', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const slugs = { Changha: 'changha', 'We;Na': 'wena', Yuna: 'yuna', 'Jenny Jeong': 'jenny-jeong', NCHIVE: 'nchive', Elina: 'elina', Hyunji: 'hyunji', Jaehee: 'thisisj-official', ARYEOM: 'aryeom', 'Myungho Park': 'park-myungho', 'Kim Minju': 'mmnoo-s', ifew: 'ifewknow', Hiroro: 'hiroro' };
  for (const name of ['wide', 'narrow']) {
    const list = html.slice(html.indexOf(`mosaic mosaic--${name}`), html.indexOf('\n      </ul>', html.indexOf(`mosaic mosaic--${name}`)));
    const cells = [...list.matchAll(/href="([^"]+)"[^>]*><img src="([^"]+)"[^>]*alt="(.+?) fanpage"/g)];
    assert.equal(cells.length, 24);
    assert.equal(new Set(cells.map(([, , src]) => src)).size, 24);
    assert.equal(new Set(cells.map(([, , , alt]) => alt)).size, 13);
    for (const [, href, , alt] of cells) assert.equal(href, `https://kyaa.io/${slugs[alt]}`);
  }
});

test('every file the page points at is in the site', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const [, path] of html.matchAll(/(?:src|href)="(\/[^"#]+)"/g)) assert.ok(existsSync(new URL(`..${path}`, import.meta.url)), path);
});

test('the monthly count is shown only while the hourly file is at most three hours old', () => {
  const now = Date.parse('2026-12-29T12:00:00Z');
  const file = { monthlyActiveWallets: 4042, aggregatedAt: '2026-12-29T09:00:00.000Z' };
  assert.equal(parseMonthlyStats(file, now), 4042);
  assert.equal(parseMonthlyStats({ ...file, aggregatedAt: '2026-12-29T08:59:59.000Z' }, now), null);
  assert.equal(parseMonthlyStats({ ...file, monthlyActiveWallets: -1 }, now), null);
  assert.equal(parseMonthlyStats({ monthlyActiveWallets: 4042 }, now), null);
  assert.equal(parseMonthlyStats(null, now), null);
});

test('the monthly count covers 30 days of distinct wallets and is never partial', async () => {
  const pages = [{ items: [tx(1, wallet('a')), tx(2, wallet('a')), tx(700, wallet('c')), tx(721, wallet('d'))], next_page_params: { block_number: 1 } }];
  assert.equal(await countMonthlyWallets(async () => pages[0], wallet('f'), NOW), 2);
  assert.equal(await countMonthlyWallets(async () => null, wallet('f'), NOW), null);
});

test('only digits that changed roll, and the characters still spell the new number', () => {
  const parts = changedDigits('28,120', '28,123');
  assert.equal(parts.map((part) => part.char).join(''), '28,123');
  assert.deepEqual(parts.filter((part) => part.changed), [{ char: '3', previous: '0', changed: true }]);
  const longer = changedDigits('999', '1,000');
  assert.equal(longer.map((part) => part.char).join(''), '1,000');
  assert.deepEqual(longer.map((part) => part.changed), [true, false, true, true, true]);
  assert.equal(changedDigits('750', '750').some((part) => part.changed), false);
});

const tx = (hoursAgo, wallet, status = 'ok') => ({ timestamp: new Date(Date.parse('2026-12-28T00:00:00Z') - hoursAgo * 3600000).toISOString(), status, decoded_input: { parameters: [{ name: 'request', value: ['0x', '1', '10', '1', '1', wallet] }] } });
const wallet = (digit) => `0x${digit.repeat(40)}`;
const NOW = Date.parse('2026-12-28T00:00:00Z');

test('loadActivity counts 24 h transactions and distinct 7 day wallets over pages, every wallet, leaving out failures', async () => {
  const pages = [
    { items: [tx(1, wallet('a')), tx(2, wallet('a')), tx(3, wallet('b'), 'error'), tx(4, '0x29b000d7791c671a9556a0c83b985b7487364082')], next_page_params: { block_number: 2 } },
    { items: [tx(30, wallet('c')), tx(200, wallet('d'))], next_page_params: { block_number: 1 } },
  ];
  const asked = [];
  const result = await loadActivity(async (url) => { asked.push(url); return pages[asked.length - 1]; }, wallet('f'), NOW);
  assert.deepEqual(result, { daily: 3, weekly: 3 });
  assert.equal(asked.length, 2);
  assert.match(asked[1], /filter=to&block_number=2$/);
});

test('loadActivity returns nothing instead of a partial count', async () => {
  assert.equal(await loadActivity(async () => null, wallet('f'), NOW), null);
  assert.equal(await loadActivity(async () => ({ items: [tx(1, wallet('a'))], next_page_params: { block_number: 1 } }), wallet('f'), NOW), null);
});

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('the page is English only: no Hangul in anything it serves', () => {
  for (const file of ['index.html', 'app.js', 'lib.mjs', 'styles.css']) {
    assert.doesNotMatch(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF]/, file);
  }
  assert.match(page, /<html lang="en">/);
});

test('each of the six stat tiles is one new-tab link to its explorer page', () => {
  const hub = `${EXPLORER_BASE}/address/${FALLBACK_HUB_ADDRESS}`;
  const expected = {
    total: `${hub}?tab=txs`,
    daily: `${hub}?tab=txs`,
    wallets: `${hub}?tab=logs`,
    weekly: `${hub}?tab=logs`,
    monthly: `${hub}?tab=logs`,
    passports: `${hub}?tab=logs`,
  };
  const tiles = [...page.matchAll(/<li><a class="stat [^"]*" href="([^"]+)" target="_blank" rel="noopener noreferrer"[^>]*>.*?data-stat="(\w+)"/g)];
  assert.deepEqual(Object.fromEntries(tiles.map(([, href, key]) => [key, href])), expected);
});

const record = (hash, seconds, extra = {}) => ({
  hash, blockNumber: String(45200000 + seconds), timeStamp: String(seconds), isError: '0', input: `0x7a3256ac${'0'.repeat(64 * 12)}`, ...extra,
});
const recordedEvent = (origin) => ({ result: [{ data: `0x${'0'.repeat(64 * 8)}${String(origin).padStart(64, '0')}${'0'.repeat(64)}` }] });

test('new records: every successful record, correction and invalidation of a native record, as the dashboard counts them', async () => {
  const native = '1'.repeat(64);
  const imported = '2'.repeat(64);
  const rows = [
    record('0x1', 1),
    record('0x2', 2, { input: `0x2b15daac${'0'.repeat(64 * 12)}` }), // recordOnly
    record('0x3', 3, { isError: '1' }),
    record('0x4', 4, { input: `0x742688de${native}` }), // imported history
    record('0x5', 5, { input: `0x197c7a41${native}${'0'.repeat(64)}` }), // invalidate a native record
    record('0x6', 6, { input: `0x05affe4c${imported}` }), // correct an imported record
    record('0x7', 7, { input: '0x12345678' }),
  ];
  const fetchJson = async (url) => url.includes('getLogs') ? recordedEvent(url.includes(imported) ? 1 : 0) : { result: rows };
  const found = await loadNewRecords(fetchJson, '0xabc', 45200000, new Map());
  assert.deepEqual(found.records.map(({ hash }) => hash), ['0x1', '0x2', '0x5']);
  assert.equal(found.fromBlock, 45200007, 'the cursor passes transactions that do not count');
  assert.deepEqual((await loadNewRecords(fetchJson, '0xabc', 45200000, new Map([['0x1', 1], ['0x5', 1]]))).records.map(({ hash }) => hash), ['0x2']);
});

test('new records are read to the last page, even when one block fills a page, and a failed part counts nothing', async () => {
  const full = Array.from({ length: RECORD_PAGE_SIZE }, (_, i) => record(`0xa${i}`, 1));
  const asked = [];
  const found = await loadNewRecords(async (url) => { asked.push(url); return { result: asked.length === 1 ? full : [record('0xb', 1)] }; }, '0xabc', 7, new Map());
  assert.equal(found.records.length, RECORD_PAGE_SIZE + 1);
  assert.match(asked[1], /startblock=7&sort=asc&page=2&/);
  assert.equal(await loadNewRecords(async (url) => url.includes('page=2') ? { result: null } : { result: full }, '0xabc', 7, new Map()), null);
  assert.equal(await loadNewRecords(async (url) => url.includes('getLogs') ? { result: null } : { result: [record('0x5', 5, { input: `0x197c7a41${'1'.repeat(64)}` })] }, '0xabc', 7, new Map()), null);
  assert.deepEqual(await loadNewRecords(async () => ({ message: 'No transactions found', result: [] }), '0xabc', 7, new Map()), { records: [], fromBlock: 7 });
});

test('the total adds only the records written after the last block the figures cover', () => {
  const snapshot = { values: { total: 100 }, blockTimestamp: new Date(2000 * 1000).toISOString() };
  const records = [{ time: 1999000 }, { time: 2000000 }, { time: 2001000 }];
  assert.equal(liveTotal(snapshot, records), 101);
  assert.equal(liveTotal({ values: { total: 100 }, blockTimestamp: null }, records), 100);
  assert.match(newRecordsUrl('0xabc', 7), /action=txlist&address=0xabc&startblock=7&sort=asc&page=1&offset=200$/);
});
