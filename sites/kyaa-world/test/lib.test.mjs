import test from 'node:test';
import assert from 'node:assert/strict';
import { decorateOutboundUrl, formatCount, formatStamp, isTrackedOutboundUrl, outboundClickPayload, parseLiveDashboard } from '../lib.mjs';

const live = {
  onchain: {
    state: 'available', asOf: '2026-12-28T12:16:34.912Z',
    proof: { blockNumber: '45080017', hubAddress: '0xbd9991A26D0A0Bf744ECdB8Ad4F59f60a9132956' },
    metrics: { mintedCredentials: 28120, uniqueActiveWallets: 7413, passportCredentials: 750, lifecycleTransactions: 27370 },
  },
};

test('parseLiveDashboard maps the four public metrics', () => {
  const parsed = parseLiveDashboard(live);
  assert.deepEqual(parsed.values, { records: 28120, wallets: 7413, passports: 750, transactions: 27370 });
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
  assert.deepEqual(payload.properties, { destinationHost: 'kyaa.io', campaign: 'kyaa', placement: 'content', linkKind: 'website' });
});
