// Pure helpers for the kyaa.world landing (no DOM access, covered by test/lib.test.mjs).

const COUNT = new Intl.NumberFormat('en-US');
const STAMP_DATE = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', month: 'short', day: 'numeric', year: 'numeric' });
const STAMP_TIME = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false });

// The figures kyaa.io publishes. Daily transactions and weekly wallets are counted from the explorer below.
export const STAT_KEYS = ['total', 'wallets', 'passports'];
export const FALLBACK_HUB_ADDRESS = '0xbd9991A26D0A0Bf744ECdB8Ad4F59f60a9132956';
export const EXPLORER_BASE = 'https://sepolia-explorer.giwa.io';

export function formatCount(value) {
  return COUNT.format(value);
}

// "Dec 28, 2026" and "21:16" in KST, so the page can drop the year on phones.
export function formatStamp(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const [month, day, year] = STAMP_DATE.format(date).replace(',', '').split(' ');
  return { monthDay: `${month} ${day}`, year, time: STAMP_TIME.format(date) };
}

const isCount = (value) => Number.isSafeInteger(value) && value >= 0;

// Reads kyaa.io /api/public/live-dashboard. Returns null unless every number is real,
// so a partial or unavailable response never replaces a good value with "0" or "—".
export function parseLiveDashboard(body) {
  const onchain = body && body.onchain;
  if (!onchain || onchain.state !== 'available') return null;
  const metrics = onchain.metrics || {};
  const values = {
    total: metrics.lifecycleTransactions,
    wallets: metrics.uniqueActiveWallets,
    passports: metrics.passportCredentials,
  };
  if (!STAT_KEYS.every((key) => isCount(values[key]))) return null;
  const proof = onchain.proof || {};
  const blockNumber = /^\d+$/.test(String(proof.blockNumber || '')) ? Number(proof.blockNumber) : null;
  const asOf = formatStamp(onchain.asOf) ? onchain.asOf : null;
  if (blockNumber === null || asOf === null) return null;
  const hubAddress = /^0x[0-9a-fA-F]{40}$/.test(proof.hubAddress || '') ? proof.hubAddress : FALLBACK_HUB_ADDRESS;
  // The time of the last block the figures cover. Records after it are added by the page from the explorer.
  const blockTimestamp = formatStamp(onchain.blockTimestamp) ? onchain.blockTimestamp : null;
  return { values, blockNumber, blockTimestamp, asOf, hubAddress };
}

// The same internal test wallet the kyaa.io dashboard leaves out (apps/web/server/onchain/public-config.ts).
const QA_WALLETS = new Set(['0x29b000d7791c671a9556a0c83b985b7487364082']);
const DAY_MS = 24 * 60 * 60 * 1000;
export const ACTIVITY_PAGE_LIMIT = 30;

export function explorerActivityUrl(hubAddress, next) {
  const query = new URLSearchParams({ filter: 'to', ...next });
  return `${EXPLORER_BASE}/api/v2/addresses/${hubAddress}/transactions?${query}`;
}

// New ActionHub records only: the answer is a few bytes until a record arrives, so it can be read every two seconds.
export const WATCH_MS = 2000;
export function newRecordsUrl(hubAddress, startBlock) {
  const query = new URLSearchParams({ module: 'account', action: 'txlist', address: hubAddress, startblock: startBlock, sort: 'asc', page: 1, offset: 200 });
  return `${EXPLORER_BASE}/api?${query}`;
}

// The ActionHub record method. The wallet is the sixth word of its request tuple.
const RECORD_METHOD = '0x7a3256ac';

// Successful records of that answer, without the QA wallet. Null when the answer is not a list (rate limit, error).
export function parseNewRecords(body) {
  if (!body || !Array.isArray(body.result)) return null;
  return body.result.flatMap((transaction) => {
    const { hash, input = '', isError } = transaction;
    const block = Number(transaction.blockNumber);
    const time = Number(transaction.timeStamp) * 1000;
    if (!hash || isError !== '0' || !input.startsWith(RECORD_METHOD) || !Number.isSafeInteger(block) || !time) return [];
    const wallet = `0x${input.slice(10 + 5 * 64 + 24, 10 + 6 * 64)}`.toLowerCase();
    return QA_WALLETS.has(wallet) ? [] : [{ hash, block, time }];
  });
}

// The published total plus the records written after the last block it covers. Nothing is estimated.
export function liveTotal(snapshot, records) {
  const covered = Date.parse(snapshot.blockTimestamp);
  if (Number.isNaN(covered)) return snapshot.values.total;
  return snapshot.values.total + records.filter((record) => record.time > covered).length;
}

// The wallet a record was written for: the sixth field of the request tuple of an ActionHub call.
function recipientOf(transaction) {
  const [request] = transaction.decoded_input?.parameters ?? [];
  const wallet = request?.name === 'request' && Array.isArray(request.value) ? request.value[5] : null;
  return /^0x[0-9a-fA-F]{40}$/.test(wallet || '') ? wallet.toLowerCase() : null;
}

// Walks the explorer pages, newest first, up to `days` ago. Returns false rather than stopping part way.
async function walkRecords(fetchPage, hubAddress, now, days, pageLimit, visit) {
  let next = {};
  for (let page = 0; page < pageLimit; page += 1) {
    const body = await fetchPage(explorerActivityUrl(hubAddress, next));
    if (!body || !Array.isArray(body.items)) return false;
    for (const transaction of body.items) {
      const age = now - Date.parse(transaction.timestamp);
      if (Number.isNaN(age)) return false;
      if (age > days * DAY_MS) return true;
      if (transaction.status !== 'ok') continue;
      const wallet = recipientOf(transaction);
      if (wallet && QA_WALLETS.has(wallet)) continue;
      visit(wallet, age);
    }
    if (!body.next_page_params) return true;
    next = body.next_page_params;
  }
  return false;
}

// Successful ActionHub transactions of the last 24 hours, and the distinct wallets written to in the last 7 days.
export async function loadActivity(fetchPage, hubAddress, now = Date.now()) {
  let daily = 0;
  const weekly = new Set();
  const complete = await walkRecords(fetchPage, hubAddress, now, 7, ACTIVITY_PAGE_LIMIT, (wallet, age) => {
    if (age <= DAY_MS) daily += 1;
    if (wallet) weekly.add(wallet);
  });
  return complete ? { daily, weekly: weekly.size } : null;
}

// 30 days are a few hundred explorer pages, too many for a visitor's browser: stats-job/ counts them hourly.
export const MONTHLY_PAGE_LIMIT = 2000;
export async function countMonthlyWallets(fetchPage, hubAddress, now = Date.now()) {
  const wallets = new Set();
  const complete = await walkRecords(fetchPage, hubAddress, now, 30, MONTHLY_PAGE_LIMIT, (wallet) => { if (wallet) wallets.add(wallet); });
  return complete ? wallets.size : null;
}

export const MONTHLY_STATS_PATH = '/live/stats-monthly.json';
const MONTHLY_MAX_AGE_MS = 3 * 60 * 60 * 1000;

// The hourly file. A missing, malformed or more than three hours old count is no count.
export function parseMonthlyStats(body, now = Date.now()) {
  const value = body && body.monthlyActiveWallets;
  const age = now - Date.parse(body && body.aggregatedAt);
  return isCount(value) && age <= MONTHLY_MAX_AGE_MS ? value : null;
}

// A response may only replace what is on screen when it is not older than it. Two requests can
// overlap (tab revisit + 30 s timer), and the slower one must never win.
export function isNewerOrSameSnapshot(candidate, current) {
  if (!current) return true;
  const candidateTime = Date.parse(candidate.asOf);
  const currentTime = Date.parse(current.asOf);
  if (candidateTime !== currentTime) return candidateTime > currentTime;
  return candidate.blockNumber >= current.blockNumber;
}

// Splits a new number into characters and marks, right-aligned, the ones that differ from the old number.
// The characters always join back to exactly `next`, so what is read out or copied is the real value.
export function changedDigits(previous, next) {
  const offset = next.length - previous.length;
  return [...next].map((char, index) => {
    const before = previous[index - offset] ?? '';
    return { char, previous: before, changed: before !== char && /\d/.test(char) };
  });
}

export function explorerUrl(hubAddress) {
  return `${EXPLORER_BASE}/address/${hubAddress}`;
}

// The shared outbound-link contract (apps/web/features/analytics/README.md): add only the
// utm values that are missing, keep every existing query byte and the hash as written.
// The same campaign goes into the stored click. 'kyaa' is what the kyaa.io app itself sends, so it could not be told apart.
export const CAMPAIGN = 'kyaa-world';
export const OUTBOUND_UTM = { utm_source: 'kyaa', utm_medium: 'referral', utm_campaign: CAMPAIGN };
const PLACEMENTS = ['header', 'content', 'footer', 'fanpage_hero'];
const KINDS = ['ticket', 'website', 'social', 'external'];

export function decorateOutboundUrl(href, placement = 'content', kind = 'website') {
  const hashAt = href.indexOf('#');
  const base = hashAt === -1 ? href : href.slice(0, hashAt);
  const hash = hashAt === -1 ? '' : href.slice(hashAt);
  const queryAt = base.indexOf('?');
  const present = new Set(queryAt === -1 ? [] : base.slice(queryAt + 1).split('&').map((pair) => decodeURIComponent(pair.split('=')[0] || '')));
  const safePlacement = PLACEMENTS.includes(placement) ? placement : 'content';
  const safeKind = KINDS.includes(kind) ? kind : 'website';
  const wanted = { ...OUTBOUND_UTM, utm_content: `${safePlacement}.${safeKind}` };
  const added = Object.entries(wanted).filter(([key]) => !present.has(key)).map(([key, value]) => `${key}=${encodeURIComponent(value)}`);
  if (added.length === 0) return href;
  return `${base}${queryAt === -1 ? '?' : '&'}${added.join('&')}${hash}`;
}

export function isTrackedOutboundUrl(href, currentHost) {
  try {
    const url = new URL(href);
    return url.protocol === 'https:' && url.hostname !== currentHost;
  } catch {
    return false;
  }
}

export function outboundClickPayload({ href, placement, kind, anonymousSessionId, now, id }) {
  return {
    schemaVersion: 1,
    eventName: 'outbound_link_click',
    source: 'web.outbound',
    idempotencyKey: `outbound:${id}`,
    occurredAt: now,
    anonymousSessionId,
    celebrityId: null,
    liveEventId: null,
    missionId: null,
    benefitId: null,
    properties: {
      destinationHost: new URL(href).hostname,
      campaign: CAMPAIGN,
      placement: PLACEMENTS.includes(placement) ? placement : 'content',
      linkKind: KINDS.includes(kind) ? kind : 'website',
    },
  };
}
