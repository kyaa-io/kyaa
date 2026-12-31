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

// ActionHub calls, by selector, as the explorer lists them. Imported history (importHistorical) is in neither list.
const RECORD_METHODS = ['0x2b15daac', '0x7a3256ac']; // recordOnly, recordAndIssue
const LIFECYCLE_METHODS = [...RECORD_METHODS, '0x197c7a41', '0x05affe4c']; // and invalidate, correct

// What each tile opens: the explorer's own list, filtered to the transactions that tile is counted from.
const PASSPORT_CONTRACTS = ['0xb6c5f48d770a732deb374226eda1e5be209b7ed4', '0x17f9fb7658a326dd88db523739c227faf50fca20'];
const explorerList = (filter) => `${EXPLORER_BASE}/advanced-filter?${new URLSearchParams(filter)}`;
const hubCalls = (methods, hubs, age) => explorerList({ transaction_types: 'contract_interaction', methods, to_address_hashes_to_include: hubs, ...(age && { age }) });
const ALL_HUBS = [FALLBACK_HUB_ADDRESS, LEGACY_HUB_ADDRESS];
export const TILE_LINKS = {
  total: hubCalls(LIFECYCLE_METHODS, ALL_HUBS),
  daily: hubCalls(LIFECYCLE_METHODS, [FALLBACK_HUB_ADDRESS], '24h'),
  wallets: hubCalls(RECORD_METHODS, ALL_HUBS),
  weekly: hubCalls(RECORD_METHODS, [FALLBACK_HUB_ADDRESS], '7d'),
  monthly: hubCalls(RECORD_METHODS, [FALLBACK_HUB_ADDRESS], '1m'),
  // Passports minted by a record: transfers from the zero address made by recordAndIssue, on both contracts.
  passports: explorerList({ transaction_types: 'ERC-721', methods: '0x7a3256ac', from_address_hashes_to_include: `0x${'0'.repeat(40)}`, token_contract_address_hashes_to_include: PASSPORT_CONTRACTS }),
};

// The newest GIWA block, for the line beside the Live dot. Null for anything but a block number.
export const LATEST_BLOCK_URL = `${EXPLORER_BASE}/api?module=block&action=eth_block_number`;
export function parseBlockNumber(body) {
  return /^0x[0-9a-f]+$/i.test(body?.result ?? '') && Number.isSafeInteger(Number(body.result)) ? Number(body.result) : null;
}

// 1.8 s from one request to the next, so a number is never older than two seconds.
export const WATCH_MS = 1800;

// The dashboard total counts each transaction that wrote one of these events for a native record
// (apps/worker/src/action-public-snapshot.ts, apps/web/server/onchain/public-aggregate.ts). The page reads the same
// events, so a call that succeeded without recording anything is not counted here either.
const RECORDED_TOPIC = '0x751652e30d86f3fe81465f3ce8c78a239c78668ed67194a53ec733e2a4227961';
const LIFECYCLE_TOPICS = new Set([RECORDED_TOPIC,
  '0x715b27f1fb39ae4614943b2f07a7d16613eda73380af3c03f4c93164877848c6', // FanActionInvalidated
  '0xf433f3d57aa408064129793eda46616f33f89f6c3add6521f56b8a3bca9b4e52']); // FanActionCorrected
// The explorer answers with at most this many events, oldest first, and has no second page.
export const LOG_LIMIT = 1000;

export function hubLogsUrl(hubAddress, fromBlock) {
  return `${EXPLORER_BASE}/api?${new URLSearchParams({ module: 'logs', action: 'getLogs', address: hubAddress, fromBlock, toBlock: 'latest' })}`;
}

export function recordedEventUrl(hubAddress, actionId) {
  return `${hubLogsUrl(hubAddress, 0)}&${new URLSearchParams({ topic0: RECORDED_TOPIC, topic1: actionId, topic0_1_opr: 'and' })}`;
}

// The ninth word of a FanActionRecorded event is the origin: 0 native, 1 imported history. Null when it is not there.
function isNativeEvent(log) {
  const data = log?.data;
  return typeof data === 'string' && data.length >= 2 + 9 * 64 ? Number(`0x${data.slice(2 + 8 * 64, 2 + 9 * 64)}`) === 0 : null;
}

// Every lifecycle transaction of one hub from `fromBlock` that is not in `known` yet. `fromBlock` in the answer is
// where to ask next. Null when any part could not be read (rate limit, error), so nothing is half counted.
// `coveredTime` is the time of the last block the published figures cover.
export async function loadNewRecords(fetchJson, hubAddress, fromBlock, known, coveredTime) {
  const found = new Map();
  let from = fromBlock;
  for (;;) {
    const body = await fetchJson(hubLogsUrl(hubAddress, from));
    if (!body || !Array.isArray(body.result)) return null;
    let last = from;
    for (const log of body.result) {
      const { transactionHash: hash, topics } = log;
      const block = Number(log.blockNumber);
      const time = Number(log.timeStamp) * 1000;
      if (!hash || !topics || !Number.isSafeInteger(block) || !time) return null;
      last = Math.max(last, block);
      if (!LIFECYCLE_TOPICS.has(topics[0]) || known.has(hash)) continue;
      const record = found.get(hash) ?? { hash, block, time, actionId: topics[1], native: null };
      if (topics[0] === RECORDED_TOPIC) record.native = isNativeEvent(log);
      found.set(hash, record);
    }
    if (body.result.length < LOG_LIMIT) {
      from = last;
      break;
    }
    // A full answer may stop inside its last block, so that block is read again. One block that fills an answer on
    // its own cannot be read whole: nothing is added until the published figures cover it, and then it is passed over.
    if (last === from) {
      if (!(Number(body.result[0].timeStamp) * 1000 <= coveredTime)) return null;
      for (const { hash, block } of found.values()) if (block === from) found.delete(hash);
      last += 1;
    }
    from = last;
  }
  const records = [];
  for (const { hash, time, actionId, native } of found.values()) {
    // An invalidation carries no origin of its own: it is that of the record it ends. One that the published figures
    // already cover is never added to them, so its origin is not asked for and cannot hold up the records after it.
    let origin = native;
    if (origin === null && !(time <= coveredTime)) {
      origin = isNativeEvent((await fetchJson(recordedEventUrl(hubAddress, actionId)))?.result?.[0]);
      if (origin === null) return null;
    }
    records.push({ hash, time, native: origin });
  }
  return { records, fromBlock: from };
}

// The published total plus the native transactions written after the last block it covers. Nothing is estimated.
export function liveTotal(snapshot, records) {
  const covered = Date.parse(snapshot.blockTimestamp);
  if (Number.isNaN(covered)) return snapshot.values.total;
  return snapshot.values.total + records.filter((record) => record.native && record.time > covered).length;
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
      if (transaction.status !== 'ok' || !LIFECYCLE_METHODS.includes(transaction.raw_input?.slice(0, 10))) continue;
      visit(recipientOf(transaction), age);
    }
    if (!body.next_page_params) return true;
    next = body.next_page_params;
  }
  return false;
}

// The slot an age falls in, counted back from now; an age on the far edge belongs to the oldest slot.
const slot = (list, age, span) => Math.min(list.length - 1, Math.max(0, list.length - 1 - Math.floor(age / span)));

// Successful record, invalidate and correct transactions of the last 24 hours, and the distinct wallets written to in the
// last 7 days. The same walk gives their history, oldest first: transactions by hour (24) and the distinct wallets of each
// day (7).
export async function loadActivity(fetchPage, hubAddress, now = Date.now()) {
  let daily = 0;
  const weekly = new Set();
  const hours = Array(24).fill(0);
  const dayWallets = Array.from({ length: 7 }, () => new Set());
  const complete = await walkRecords(fetchPage, hubAddress, now, 7, ACTIVITY_PAGE_LIMIT, (wallet, age) => {
    if (age <= DAY_MS) {
      daily += 1;
      hours[slot(hours, age, DAY_MS / 24)] += 1;
    }
    if (!wallet) return;
    weekly.add(wallet);
    dayWallets[slot(dayWallets, age, DAY_MS)].add(wallet);
  });
  return complete ? { daily, weekly: weekly.size, hours, dayWallets: dayWallets.map((wallets) => wallets.size) } : null;
}

// The last block written before a moment.
export function blockBeforeUrl(time) {
  return `${EXPLORER_BASE}/api?${new URLSearchParams({ module: 'block', action: 'getblocknobytime', timestamp: Math.floor(time / 1000), closest: 'before' })}`;
}

// How the total grew in the last 7 days, by quarter day (28), oldest first: the native transactions of both hubs, read
// from the same events and judged the same way as the total itself. Null when any part could not be read: the first
// block must come as a block number (a missing one is not block 0), and a week without one such transaction is null
// too, as an empty answer cannot be told from an explorer that has not caught up.
export async function loadTotalTrend(fetchJson, now = Date.now()) {
  const answer = (await fetchJson(blockBeforeUrl(now - 7 * DAY_MS)))?.result?.blockNumber;
  if (typeof answer !== 'string' || !/^[1-9]\d*$/.test(answer) || !Number.isSafeInteger(Number(answer))) return null;
  const from = Number(answer);
  const records = new Map();
  for (const hub of ALL_HUBS) {
    const found = await loadNewRecords(fetchJson, hub, from, records);
    if (!found) return null;
    for (const record of found.records) records.set(record.hash, record);
  }
  const quarterDays = Array(28).fill(0);
  for (const { native, time } of records.values()) {
    if (native && now - time <= 7 * DAY_MS) quarterDays[slot(quarterDays, now - time, DAY_MS / 4)] += 1;
  }
  return quarterDays.some(Boolean) ? quarterDays : null;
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
