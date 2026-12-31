import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { CAMPAIGN, changedDigits, decorateOutboundUrl, formatCount, formatStamp, isNewerOrSameSnapshot, isTrackedOutboundUrl, countMonthlyWallets, loadActivity, loadTotalTrend, outboundClickPayload, parseLiveDashboard, parseMonthlyStats, FALLBACK_HUB_ADDRESS, LEGACY_HUB_ADDRESS, hubLogsUrl, loadNewRecords, LOG_LIMIT, liveTotal, TILE_LINKS, parseBlockNumber } from '../lib.mjs';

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
test('both mosaics link 24 photos of 14 creators, each to the fanpage its alt text names', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const slugs = { Changha: 'changha', 'We;Na': 'wena', Yuna: 'yuna', 'Jenny Jeong': 'jenny-jeong', NCHIVE: 'nchive', Elina: 'elina', Hyunji: 'hyunji', Jaehee: 'thisisj-official', ARYEOM: 'aryeom', 'Myungho Park': 'park-myungho', 'Kim Minju': 'mmnoo-s', ifew: 'ifewknow', Hiroro: 'hiroro', 'Lee Yoonmi': 'leeyoonmi' };
  for (const name of ['wide', 'narrow']) {
    const list = html.slice(html.indexOf(`mosaic mosaic--${name}`), html.indexOf('\n      </ul>', html.indexOf(`mosaic mosaic--${name}`)));
    const cells = [...list.matchAll(/href="([^"]+)"[^>]*><img src="([^"]+)"[^>]*alt="(.+?) fanpage"/g)];
    assert.equal(cells.length, 24);
    assert.equal(new Set(cells.map(([, , src]) => src)).size, 24);
    assert.equal(new Set(cells.map(([, , , alt]) => alt)).size, 14);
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

const tx = (hoursAgo, wallet, status = 'ok') => ({ timestamp: new Date(Date.parse('2026-12-28T00:00:00Z') - hoursAgo * 3600000).toISOString(), status, raw_input: '0x7a3256ac', decoded_input: { parameters: [{ name: 'request', value: ['0x', '1', '10', '1', '1', wallet] }] } });
const wallet = (digit) => `0x${digit.repeat(40)}`;
const NOW = Date.parse('2026-12-28T00:00:00Z');

test('loadActivity counts 24 h transactions and distinct 7 day wallets over pages, every wallet, leaving out failures and imported history', async () => {
  const pages = [
    { items: [tx(1, wallet('a')), tx(2, wallet('a')), tx(3, wallet('b'), 'error'), tx(4, '0x29b000d7791c671a9556a0c83b985b7487364082'), { ...tx(5, wallet('e')), raw_input: '0x742688de' }], next_page_params: { block_number: 2 } },
    { items: [tx(30, wallet('c')), tx(200, wallet('d'))], next_page_params: { block_number: 1 } },
  ];
  const asked = [];
  const result = await loadActivity(async (url) => { asked.push(url); return pages[asked.length - 1]; }, wallet('f'), NOW);
  const at = (length, counts) => Array.from({ length }, (_, i) => counts[i] ?? 0);
  assert.deepEqual(result, { daily: 3, weekly: 3,
    hours: at(24, { 22: 1, 21: 1, 19: 1 }), // 1, 2 and 4 hours ago
    dayWallets: at(7, { 6: 2, 5: 1 }) });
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

test('each of the six stat tiles is one new-tab link to the explorer list it is counted from', () => {
  const tiles = [...page.matchAll(/<li><a class="stat [^"]*" href="([^"]+)" target="_blank" rel="noopener noreferrer"[^>]*>.*?data-stat="(\w+)"/g)];
  const links = Object.fromEntries(tiles.map(([, href, key]) => [key, href.replaceAll('&amp;', '&')]));
  assert.deepEqual(links, TILE_LINKS);
  assert.equal(new Set(Object.values(links)).size, 6, 'no two tiles share a page');
  const filter = (key) => Object.fromEntries(new URL(links[key]).searchParams);
  const record = '0x2b15daac,0x7a3256ac';
  const hubs = `${FALLBACK_HUB_ADDRESS},${LEGACY_HUB_ADDRESS}`;
  const calls = (methods, to, age) => ({ transaction_types: 'contract_interaction', methods, to_address_hashes_to_include: to, ...(age && { age }) });
  assert.deepEqual(filter('total'), calls(`${record},0x197c7a41,0x05affe4c`, hubs));
  assert.deepEqual(filter('daily'), calls(`${record},0x197c7a41,0x05affe4c`, FALLBACK_HUB_ADDRESS, '24h'));
  assert.deepEqual(filter('wallets'), calls(record, hubs));
  assert.deepEqual(filter('weekly'), calls(record, FALLBACK_HUB_ADDRESS, '7d'));
  assert.deepEqual(filter('monthly'), calls(record, FALLBACK_HUB_ADDRESS, '1m'));
  assert.equal(filter('passports').token_contract_address_hashes_to_include, '0xb6c5f48d770a732deb374226eda1e5be209b7ed4,0x17f9fb7658a326dd88db523739c227faf50fca20');
});

const RECORDED = '0x751652e30d86f3fe81465f3ce8c78a239c78668ed67194a53ec733e2a4227961';
const INVALIDATED = '0x715b27f1fb39ae4614943b2f07a7d16613eda73380af3c03f4c93164877848c6';
const CORRECTED = '0xf433f3d57aa408064129793eda46616f33f89f6c3add6521f56b8a3bca9b4e52';
const LINKED = '0x2e7c0cc6dae89c0bfb9a705c6b2e746775b8e3d16e890e8c593597942706fd35';
const hex = (value) => `0x${value.toString(16)}`;
const log = (transactionHash, block, topic = RECORDED, { origin = 0, id = '0xid' } = {}) => ({
  transactionHash, blockNumber: hex(block), timeStamp: hex(block), topics: [topic, id],
  data: topic === RECORDED ? `0x${'0'.repeat(64 * 8)}${String(origin).padStart(64, '0')}${'0'.repeat(64)}` : '0x',
});
// Answers like the explorer: events from the asked block on, oldest first, never more than its limit.
const explorer = (logs, origins = {}) => {
  const asked = [];
  const fetchJson = async (url) => {
    const query = new URL(url).searchParams;
    asked.push(query);
    if (query.has('topic1')) return { result: query.get('topic1') in origins ? [log('0xold', 1, RECORDED, { origin: origins[query.get('topic1')] })] : null };
    return { result: logs.filter((entry) => Number(entry.blockNumber) >= Number(query.get('fromBlock'))).slice(0, LOG_LIMIT) };
  };
  return { fetchJson, asked };
};

test('new records: transactions with a record, invalidation or correction event, as the dashboard counts them', async () => {
  const { fetchJson } = explorer([
    log('0x1', 1), log('0x1', 1, LINKED), log('0x1', 1), // one transaction, several events
    log('0x2', 2, LINKED), // nothing recorded
    log('0x3', 3, RECORDED, { origin: 1 }), // imported history
    log('0x4', 4, INVALIDATED, { id: '0xnative' }),
    log('0x5', 5, INVALIDATED, { id: '0ximported' }),
    log('0x6', 6, CORRECTED, { id: '0xnative' }), log('0x6', 6),
  ], { '0xnative': 0, '0ximported': 1 });
  const found = await loadNewRecords(fetchJson, '0xabc', 1, new Map());
  assert.deepEqual(found.records.map(({ hash, native }) => [hash, native]), [['0x1', true], ['0x3', false], ['0x4', true], ['0x5', false], ['0x6', true]]);
  assert.equal(found.fromBlock, 6);
  const again = await loadNewRecords(fetchJson, '0xabc', 1, new Map(found.records.map((record) => [record.hash, record])));
  assert.deepEqual(again, { records: [], fromBlock: 6 }, 'what is known is neither counted nor looked up again');
});

test('a call that succeeded without an event adds nothing: only events are asked for', async () => {
  const { fetchJson, asked } = explorer([]);
  assert.deepEqual(await loadNewRecords(fetchJson, '0xabc', 7, new Map()), { records: [], fromBlock: 7 });
  assert.deepEqual(asked.map((query) => query.get('action')), ['getLogs']);
});

test('new records are read to the end however many there are, and a transaction split between two answers counts once', async () => {
  // Three events a transaction, so an answer of 1,000 ends inside one.
  const logs = Array.from({ length: 4001 }, (_, i) => [log(hex(i + 1), i + 1), log(hex(i + 1), i + 1, LINKED), log(hex(i + 1), i + 1, LINKED)]).flat();
  const { fetchJson, asked } = explorer(logs);
  const found = await loadNewRecords(fetchJson, '0xabc', 1, new Map());
  assert.equal(found.records.length, 4001);
  assert.equal(found.fromBlock, 4001);
  assert.ok(asked.length > 12);
});

test('the trend of the total: native transactions of both hubs in the last 7 days, once each, as the total counts them', async () => {
  const second = Date.parse('2026-12-31T00:00:00Z') / 1000;
  const hoursAgo = (hours) => second - hours * 3600;
  const hubs = {
    [FALLBACK_HUB_ADDRESS]: [log('0xold', hoursAgo(169)), log('0x1', hoursAgo(100)), log('0x2', hoursAgo(1)), log('0x3', hoursAgo(1), RECORDED, { origin: 1 }), log('0x4', hoursAgo(1), LINKED)],
    [LEGACY_HUB_ADDRESS]: [log('0x5', hoursAgo(1), CORRECTED, { id: '0xnative' }), log('0x6', hoursAgo(1), INVALIDATED, { id: '0ximported' })],
  };
  const fetchJson = async (url) => {
    const query = new URL(url).searchParams;
    if (query.get('action') === 'getblocknobytime') return { result: { blockNumber: String(query.get('timestamp') - 3600 * 2) } };
    if (query.has('topic1')) return { result: [log('0x0', 1, RECORDED, { origin: query.get('topic1') === '0xnative' ? 0 : 1 })] };
    return { result: hubs[query.get('address')] };
  };
  const trend = await loadTotalTrend(fetchJson, second * 1000);
  assert.equal(trend.length, 28);
  assert.deepEqual(trend.flatMap((count, i) => (count ? [[i, count]] : [])), [[11, 1], [27, 2]]);
  // One hub unread, or the first block unknown: no trend rather than half of one.
  assert.equal(await loadTotalTrend(async (url) => (url.includes(LEGACY_HUB_ADDRESS) ? null : fetchJson(url)), second * 1000), null);
  assert.equal(await loadTotalTrend(async (url) => (url.includes('getblocknobytime') ? { result: null } : fetchJson(url)), second * 1000), null);
  // A first block that is not a block number is never read as block 0: neither hub is asked from the beginning.
  for (const blockNumber of [null, undefined, '', '0', 0, 40000000, '0x2b1b282', 'latest', '-1']) {
    const asked = [];
    assert.equal(await loadTotalTrend(async (url) => { asked.push(url); return url.includes('getblocknobytime') ? { result: { blockNumber } } : { result: [] }; }, second * 1000), null, String(blockNumber));
    assert.equal(asked.length, 1, `nothing asked after a first block of ${blockNumber}`);
  }
  // Empty answers from both hubs are no flat line: no trend.
  assert.equal(await loadTotalTrend(async (url) => (url.includes('getblocknobytime') ? fetchJson(url) : { result: [] }), second * 1000), null);
  // Only imported history and an older record in the week: no trend either.
  assert.equal(await loadTotalTrend(async (url) => (url.includes('getblocknobytime') ? fetchJson(url) : { result: url.includes(FALLBACK_HUB_ADDRESS) ? [log('0xold', hoursAgo(169)), log('0x3', hoursAgo(1), RECORDED, { origin: 1 })] : [] }), second * 1000), null);
});

test('an answer that cannot be complete counts nothing', async () => {
  const many = Array.from({ length: LOG_LIMIT }, (_, i) => log(hex(i + 1), i + 1));
  const second = explorer(many);
  assert.equal(await loadNewRecords(async (url) => second.asked.length ? null : second.fetchJson(url), '0xabc', 1, new Map()), null, 'a later answer failed');
  assert.equal(await loadNewRecords(explorer(Array.from({ length: LOG_LIMIT }, (_, i) => log(hex(i), 9))).fetchJson, '0xabc', 9, new Map()), null, 'one block fills the answer');
  assert.equal(await loadNewRecords(explorer([log('0x4', 4, INVALIDATED)]).fetchJson, '0xabc', 1, new Map()), null, 'the origin is unknown');
  assert.equal(await loadNewRecords(async () => ({ result: null }), '0xabc', 1, new Map()), null);
});

test('one block that fills an answer: nothing is added until the figures cover it, then later records count again', async () => {
  // Invalidations, whose origin cannot be looked up here: a block that is passed over is not looked up either.
  const full = Array.from({ length: LOG_LIMIT + 200 }, (_, i) => log(hex(i + 100), 9, INVALIDATED, { id: '0xunknown' }));
  const logs = [log('0x5', 5), ...full, log('0xa', 10)];
  const { fetchJson, asked } = explorer(logs);
  const known = new Map();
  const read = (from, coveredSecond) => loadNewRecords(fetchJson, '0xabc', from, known, coveredSecond * 1000);
  assert.equal(await read(5, 4), null);
  assert.equal(await read(5, 8), null, 'figures that end before the block');
  const found = await read(5, 9);
  assert.deepEqual(found.records.map((record) => record.hash), ['0x5', '0xa']);
  assert.equal(found.fromBlock, 10);
  assert.ok(asked.every((query) => !query.has('topic1')));
  for (const record of found.records) known.set(record.hash, record);
  const snapshot = { values: { total: 1300 }, blockTimestamp: new Date(9000).toISOString() };
  assert.equal(liveTotal(snapshot, [...known.values()]), 1301, 'only the record after the block is added to the figures');
  logs.push(log('0xb', 11));
  const next = await read(found.fromBlock, 9);
  assert.deepEqual(next, { records: [{ hash: '0xb', time: 11000, native: true }], fromBlock: 11 });
  // The full block is the newest one: the next question starts after it.
  assert.deepEqual(await loadNewRecords(explorer(full).fetchJson, '0xabc', 9, new Map(), 9000), { records: [], fromBlock: 10 });
});

test('a correction or invalidation the figures cover never holds up the records after it, also before a block that fills an answer', async () => {
  const full = Array.from({ length: LOG_LIMIT }, (_, i) => log(hex(i + 100), 9));
  const { fetchJson, asked } = explorer([log('0x4', 4, INVALIDATED, { id: '0xlost' }), log('0x5', 5, CORRECTED, { id: '0xlost' }), ...full, log('0xa', 10)]);
  // The explorer has no answer about the first record: an empty list.
  const noOrigin = async (url) => (new URL(url).searchParams.has('topic1') ? (await fetchJson(url), { result: [] }) : fetchJson(url));
  assert.equal(await loadNewRecords(noOrigin, '0xabc', 4, new Map(), 8000), null, 'the full block is not covered yet');
  const found = await loadNewRecords(noOrigin, '0xabc', 4, new Map(), 9000);
  assert.equal(found?.fromBlock, 10);
  assert.ok(asked.every((query) => !query.has('topic1')), 'a covered origin is not asked for');
  assert.equal(liveTotal({ values: { total: 1300 }, blockTimestamp: new Date(9000).toISOString() }, found.records), 1301);
  // One that the figures do not cover still has to be known before anything is added.
  assert.equal(await loadNewRecords(noOrigin, '0xabc', 4, new Map(), 4000), null);
  const late = explorer([log('0x5', 5, CORRECTED, { id: '0xlost' })]);
  assert.equal(await loadNewRecords(late.fetchJson, '0xabc', 4, new Map(), 4000), null);
  assert.equal(late.asked.at(-1).get('topic1'), '0xlost');
});

test('the total adds only the native transactions written after the last block the figures cover', () => {
  const snapshot = { values: { total: 100 }, blockTimestamp: new Date(2000 * 1000).toISOString() };
  const records = [{ time: 1999000, native: true }, { time: 2000000, native: true }, { time: 2001000, native: true }, { time: 2002000, native: false }];
  assert.equal(liveTotal(snapshot, records), 101);
  assert.equal(liveTotal({ values: { total: 100 }, blockTimestamp: null }, records), 100);
  assert.match(hubLogsUrl('0xabc', 7), /module=logs&action=getLogs&address=0xabc&fromBlock=7&toBlock=latest$/);
});

test('the newest block is read as a number, and anything else is no block', () => {
  assert.equal(parseBlockNumber({ result: '0x2b2b2bf' }), 45265599);
  for (const body of [null, {}, { result: null }, { result: 'pending' }, { message: 'Too many requests', result: null }]) assert.equal(parseBlockNumber(body), null);
});
