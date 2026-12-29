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

const DAY_MS = 24 * 60 * 60 * 1000;
export const ACTIVITY_PAGE_LIMIT = 30;

export function explorerActivityUrl(hubAddress, next) {
  const query = new URLSearchParams({ filter: 'to', ...next });
  return `${EXPLORER_BASE}/api/v2/addresses/${hubAddress}/transactions?${query}`;
}

// The older hub takes no new records, only corrections of its own, so the page asks it far less often.
export const LEGACY_HUB_ADDRESS = '0xba3d8f804a316ef0675083e0ed6a1b5435b7bf0d';

// Only transactions from a block on: the answer is a few bytes until one arrives, so it can be read every two seconds.
// 1.8 s from one request to the next, so a number is never older than two seconds.
export const WATCH_MS = 1800;
export const RECORD_PAGE_SIZE = 200;
const RECORD_PAGE_LIMIT = 20;
export function newRecordsUrl(hubAddress, startBlock, page = 1) {
  const query = new URLSearchParams({ module: 'account', action: 'txlist', address: hubAddress, startblock: startBlock, sort: 'asc', page, offset: RECORD_PAGE_SIZE });
  return `${EXPLORER_BASE}/api?${query}`;
}

// ActionHub calls, by selector. The dashboard total counts every transaction that wrote, corrected or
// invalidated a native record (apps/web/server/onchain/public-aggregate.ts); imported history is left out.
const NEW_RECORD = new Set(['0x2b15daac', '0x7a3256ac']); // recordOnly, recordAndIssue
const CHANGE = new Set(['0x197c7a41', '0x05affe4c']); // invalidate, correct: the first argument is the record they change
const RECORDED_TOPIC = '0x751652e30d86f3fe81465f3ce8c78a239c78668ed67194a53ec733e2a4227961';

// Whether a record was native, from the event written when it was recorded. A correction keeps that origin.
export function recordOriginUrl(hubAddress, actionId) {
  const query = new URLSearchParams({ module: 'logs', action: 'getLogs', address: hubAddress, fromBlock: 0, toBlock: 'latest', topic0: RECORDED_TOPIC, topic1: actionId, topic0_1_opr: 'and' });
  return `${EXPLORER_BASE}/api?${query}`;
}

async function isNativeRecord(fetchJson, hubAddress, actionId) {
  const body = await fetchJson(recordOriginUrl(hubAddress, actionId));
  const data = body?.result?.[0]?.data;
  // The ninth word of the event data is the origin: 0 native, 1 imported history.
  return typeof data === 'string' && data.length >= 2 + 9 * 64 ? Number(`0x${data.slice(2 + 8 * 64, 2 + 9 * 64)}`) === 0 : null;
}

// Every transaction of one hub from `fromBlock`, all pages, that is not in `known` yet. `fromBlock` in the answer is
// where to ask next. Null when any part could not be read (rate limit, error), so nothing is half counted.
export async function loadNewRecords(fetchJson, hubAddress, fromBlock, known) {
  const records = [];
  let last = fromBlock;
  for (let page = 1; page <= RECORD_PAGE_LIMIT; page += 1) {
    const body = await fetchJson(newRecordsUrl(hubAddress, fromBlock, page));
    if (!body || !Array.isArray(body.result)) return null;
    for (const transaction of body.result) {
      const { hash, input = '', isError } = transaction;
      const block = Number(transaction.blockNumber);
      const time = Number(transaction.timeStamp) * 1000;
      if (!hash || !Number.isSafeInteger(block) || !time) continue;
      last = Math.max(last, block);
      if (isError !== '0' || known.has(hash)) continue;
      const method = input.slice(0, 10);
      if (NEW_RECORD.has(method)) records.push({ hash, block, time });
      else if (CHANGE.has(method)) {
        const native = await isNativeRecord(fetchJson, hubAddress, `0x${input.slice(10, 74)}`);
        if (native === null) return null;
        if (native) records.push({ hash, block, time });
      }
    }
    if (body.result.length < RECORD_PAGE_SIZE) break;
  }
  return { records, fromBlock: last };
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
      visit(recipientOf(transaction), age);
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
