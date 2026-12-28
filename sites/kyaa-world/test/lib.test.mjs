import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAMPAIGN, changedDigits, decorateOutboundUrl, formatCount, formatStamp, isNewerOrSameSnapshot, isTrackedOutboundUrl, loadActivity, outboundClickPayload, parseLiveDashboard } from '../lib.mjs';

const live = {
  onchain: {
    state: 'available', asOf: '2026-12-28T12:16:34.912Z',
    proof: { blockNumber: '45080017', hubAddress: '0xbd9991A26D0A0Bf744ECdB8Ad4F59f60a9132956' },
    metrics: { mintedCredentials: 28120, uniqueActiveWallets: 7413, passportCredentials: 750, lifecycleTransactions: 27370 },
  },
};

test('parseLiveDashboard maps the three published metrics', () => {
  const parsed = parseLiveDashboard(live);
  assert.deepEqual(parsed.values, { records: 28120, wallets: 7413, passports: 750 });
  assert.equal(parsed.blockNumber, 45080017);
});

test('parseLiveDashboard refuses anything that could render as 0 or a dash', () => {
  assert.equal(parseLiveDashboard(null), null);
  assert.equal(parseLiveDashboard({ onchain: { state: 'unavailable' } }), null);
  assert.equal(parseLiveDashboard({ onchain: { ...live.onchain, metrics: { ...live.onchain.metrics, passportCredentials: undefined } } }), null);
  assert.equal(parseLiveDashboard({ onchain: { ...live.onchain, metrics: { ...live.onchain.metrics, mintedCredentials: -1 } } }), null);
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

test('no two links in the page body go to the same address', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  // The explorer link is in the markup twice, one per width; only one of them is ever displayed.
  const hrefs = [...main.matchAll(/<a [^>]*href="(https:[^"]+)"[^>]*>/g)].filter(([tag]) => !tag.includes('data-explorer-link')).map(([, href]) => new URL(href).href);
  assert.ok(hrefs.length >= 7);
  assert.deepEqual(hrefs.filter((href, index) => hrefs.indexOf(href) !== index), []);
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

test('loadActivity counts 24 h transactions and distinct 7 day wallets over pages, leaving out QA and failures', async () => {
  const pages = [
    { items: [tx(1, wallet('a')), tx(2, wallet('a')), tx(3, wallet('b'), 'error'), tx(4, '0x29b000d7791c671a9556a0c83b985b7487364082')], next_page_params: { block_number: 2 } },
    { items: [tx(30, wallet('c')), tx(200, wallet('d'))], next_page_params: { block_number: 1 } },
  ];
  const asked = [];
  const result = await loadActivity(async (url) => { asked.push(url); return pages[asked.length - 1]; }, wallet('f'), NOW);
  assert.deepEqual(result, { daily: 2, weekly: 2 });
  assert.equal(asked.length, 2);
  assert.match(asked[1], /filter=to&block_number=2$/);
});

test('loadActivity returns nothing instead of a partial count', async () => {
  assert.equal(await loadActivity(async () => null, wallet('f'), NOW), null);
  assert.equal(await loadActivity(async () => ({ items: [tx(1, wallet('a'))], next_page_params: { block_number: 1 } }), wallet('f'), NOW), null);
});
