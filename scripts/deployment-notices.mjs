import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const REPOSITORY = 'kyaa-io/kyaa';
export const REPOSITORY_ID = 1307387500;
const REPOSITORY_PATHS = ['ByUs-FanPassport/ByUs', 'ByUs-FanPassport/kyaa', 'kyaa-io/ByUs', REPOSITORY];
// AWS cutover starts after the already-live release verified on 2026-10-26; no historical replay or fake sent receipt.
export const AWS_BOOTSTRAP = { id: 7329076955, sha: 'a9c8a1dafd4aa33420ed22f65d315450801ac534' };
export const CHECK_NAME = 'Telegram deployment notice';
export const WAVE_CHECK_NAME = `${CHECK_NAME} · kyaa wave`;
export const WAVE_BRANCH = 'codex/kyaawave-homepage-20261018';
// First wave notice starts with the already-deployed DHL photo change, without replaying older releases.
export const WAVE_BOOTSTRAP = { id: 7164599709, sha: 'ccefa65a22fd7ec464247350c480aeb1b6d57a85' };
export const PRODUCTION_ENVIRONMENTS = ['Production', 'Production – kyaa', 'Production – kyaawave'];
export const isWaveDeployment = status => status?.environment === 'AWS wave production' || /^https:\/\/kyaawave-[a-z0-9]+-sallylab\.vercel\.app\/?$/.test(status?.environment_url ?? '');
// The last deployment before automatic notices were introduced; never advance this bootstrap.
export const BOOTSTRAP = { id: 6712694578, sha: '401f25159028791b0d680df3c56c1b7e6a354714' };
const SHA = /^[0-9a-f]{40}$/;
const IMAGE = /^release-notes\/images\/[a-z0-9-]+\.png$/;
const git = (...args) => execFileSync(process.env.GIT_EXECUTABLE || 'git', args, { encoding: 'utf8' }).trim();

export function validateNote(note) {
  if (!note || Object.keys(note).some(key => !['changes', 'path', 'images'].includes(key)) ||
      !Array.isArray(note.changes) || note.changes.length < 1 || note.changes.length > 5 ||
      note.changes.some(line => typeof line !== 'string' || line.length < 6 || line.length > 240 ||
        !/[가-힣]/.test(line) || /[\r\n\x00-\x1f\x7f]|https?:\/\//.test(line)) ||
      typeof note.path !== 'string' || !/^\/[a-zA-Z0-9/_-]*$/.test(note.path) || note.path.startsWith('//') ||
      (note.images !== undefined && (!Array.isArray(note.images) || !note.images.length || note.images.length > 10 ||
        note.images.some(path => typeof path !== 'string' || !IMAGE.test(path))))) {
    throw new Error('INVALID_RELEASE_NOTE: use 1–5 short Korean changes and a kyaa site path');
  }
  return note;
}

const NOTE_FILE = /^release-notes\/[a-z0-9-]+\.json$/;
// Notes for a feature that production keeps switched off. They stay in the repository and leave the production room's queue
// until their hold is removed; the first production release after that removal sends them. DEV notices ignore holds.
export const NOTICE_HOLDS_PATH = 'scripts/deployment-notice-holds.json';

// Only reviewed, unbundled checks qualify. Never exempt scripts by filename prefix.
function isCheckOnlyScript(file, head) {
  if (file !== 'scripts/verify-websocket-canary.mjs') return false;
  try {
    git('grep', '-l', '-F', '-e', 'verify-websocket-canary', '-e', 'security:ws-canary',
      head, '--', 'apps/', 'packages/', 'sites/');
    return false;
  } catch (error) {
    if (error.status === 1) return true; // git grep found no references
    throw error;
  }
}

function readNoteEntries(base, head) {
  if (!SHA.test(base) || !SHA.test(head)) throw new Error('INVALID_COMMIT');
  git('merge-base', '--is-ancestor', base, head);
  const entries = git('diff', '--name-status', '--no-renames', base, head, '--', 'release-notes/*.json').split('\n').filter(Boolean);
  if (entries.some(line => !line.startsWith('A\t'))) throw new Error('RELEASE_NOTES_ARE_IMMUTABLE');
  const notes = entries.map(line => {
    const file = line.slice(2);
    if (!NOTE_FILE.test(file)) throw new Error('INVALID_NOTE_FILENAME');
    return { file, note: validateNote(JSON.parse(git('show', `${head}:${file}`))) };
  });
  validateImages(head, notes.map(entry => entry.note));
  const changedFiles = git('diff', '--name-only', '--no-renames', base, head).split('\n');
  const runtimeChanged = changedFiles.some(file =>
    /^(apps\/|sites\/kyaa-wave\/|scripts\/|supabase\/migrations\/|contracts\/src\/|\.github\/workflows\/|package(?:-lock)?\.json$|vercel\.json$)/.test(file) &&
    file !== NOTICE_HOLDS_PATH && file !== 'scripts/deployment-notices.mjs' && !isCheckOnlyScript(file, head) &&
    !/(?:\.(?:test|spec)\.|\.md$|(?:^|\/)(?:tests?|e2e|__tests__)\/)/.test(file));
  if (!notes.length && runtimeChanged && !pendingRecordNotes(base).length) throw new Error('RELEASE_NOTE_REQUIRED');
  return notes;
}

// Notes that record-only commits (the shape scripts/hotfix-record-only.sh accepts) placed directly before `base`.
// Such a push builds and deploys nothing, so its notes still describe production code that reaches main in a later push;
// the DEV notice of that later deployment sends them once, and production already sent them with the hotfix.
function pendingRecordNotes(base) {
  const files = [];
  for (let sha = base; ;) {
    const [first, candidate, extra] = git('show', '-s', '--format=%P', sha).split(' ');
    if (extra !== undefined || !SHA.test(candidate ?? '') ||
        git('show', '-s', '--format=%s', sha) !== `Record approved production hotfix ${candidate}`) return files;
    const changed = git('diff', '--name-status', '--no-renames', first, sha).split('\n').filter(Boolean);
    if (changed.some(line => !line.slice(2).startsWith('release-notes/'))) return files;
    files.push(...changed.filter(line => line.startsWith('A\t') && NOTE_FILE.test(line.slice(2))).map(line => line.slice(2)));
    sha = first;
  }
}

function validateImages(head, notes) {
  for (const path of new Set(notes.flatMap(note => note.images ?? []))) {
    const size = Number(git('cat-file', '-s', `${head}:${path}`));
    if (size > 5_000_000) throw new Error('RELEASE_IMAGE_TOO_LARGE');
    const png = execFileSync(process.env.GIT_EXECUTABLE || 'git', ['show', `${head}:${path}`], { maxBuffer: 5_000_000 });
    if (png.length < 24 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || png.toString('ascii', 12, 16) !== 'IHDR') throw new Error('INVALID_RELEASE_IMAGE');
    const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
    if (!width || !height || width + height > 10000 || Math.max(width / height, height / width) > 20) throw new Error('INVALID_RELEASE_IMAGE_DIMENSIONS');
  }
}

export function readNotes(base, head) {
  return readNoteEntries(base, head).map(entry => entry.note);
}

/** Held note files at a commit: `{ "<hold>": ["release-notes/<file>.json", ...] }`. A commit without the file holds nothing. */
export function heldNoteFiles(sha) {
  if (!SHA.test(sha)) throw new Error('INVALID_COMMIT');
  if (!git('ls-tree', '--name-only', sha, '--', NOTICE_HOLDS_PATH)) return new Set();
  const holds = JSON.parse(git('show', `${sha}:${NOTICE_HOLDS_PATH}`));
  if (!holds || typeof holds !== 'object' || Array.isArray(holds)) throw new Error('INVALID_NOTICE_HOLDS');
  const files = new Set();
  for (const [name, list] of Object.entries(holds)) {
    if (!/^[a-z0-9-]+$/.test(name) || !Array.isArray(list) || !list.length) throw new Error('INVALID_NOTICE_HOLDS');
    for (const file of list) {
      if (typeof file !== 'string' || !NOTE_FILE.test(file) || files.has(file)) throw new Error('INVALID_NOTICE_HOLDS');
      if (!git('ls-tree', '--name-only', sha, '--', file)) throw new Error(`HELD_NOTE_NOT_FOUND: ${file}`);
      files.add(file);
    }
  }
  return files;
}

/** Production room queue: new notes minus those still held, plus held notes whose hold was removed in this range. */
export function productionNoteEntries(base, head) {
  const added = readNoteEntries(base, head);
  const heldAtHead = heldNoteFiles(head);
  const addedFiles = new Set(added.map(entry => entry.file));
  const released = [...heldNoteFiles(base)].filter(file => !heldAtHead.has(file) && !addedFiles.has(file))
    .map(file => ({ file, note: validateNote(JSON.parse(git('show', `${head}:${file}`))) }));
  validateImages(head, released.map(entry => entry.note));
  return [...released, ...added.filter(entry => !heldAtHead.has(entry.file))];
}

export function productionNotes(base, head) {
  return productionNoteEntries(base, head).map(entry => entry.note);
}

export function noticeImages(notes) {
  const images = [...new Set(notes.flatMap(note => note.images ?? []))];
  if (images.length > 10) throw new Error('TOO_MANY_RELEASE_IMAGES');
  return images;
}

const LOCAL_CAPTURE_MODES = ['login', 'guest']; // LOCAL_GUEST_CAPTURE
// 캡처 영수증 주소의 쿼리는 공개 화면을 고르는 값(tab·section·locale 등)만 허용한다. 비밀·식별자 이름이거나 긴 토큰·메일·JWT 꼴 값이면 거부한다.
const SENSITIVE_QUERY_NAME = /token|secret|passw|auth|session|code|key|sig|jwt|email|phone|user|member|account|uid|otp|ticket|credential/i;
const SENSITIVE_QUERY_VALUE = /@|^eyJ|^[A-Za-z0-9_-]{24,}$/;
function captureQueryAllowed(search) {
  return [...new URLSearchParams(search)].every(([name, value]) => !SENSITIVE_QUERY_NAME.test(name) && !SENSITIVE_QUERY_VALUE.test(value));
}
// 정적 사이트(sites/<이름>) 캡처 영수증(tool: site-shot). 저장소의 그 폴더를 로컬 서버로 띄워 찍은 것이라 mode 가 없고 주소에 #구역이 붙을 수 있다.
// 대신 영수증의 siteTree 가 검사 범위(base~head) 어느 커밋의 sites/<이름> 트리와 같아야 하고, 그림 크기가 영수증의 화면 크기와 맞아야 한다
// (전체 화면 캡처는 화면보다 길고, 가로로 넘치는 페이지는 더 넓게 찍히므로 화면 크기 이상이면 받는다).
function siteCaptureAllowed(meta, address, png, commits, head) {
  const size = /^(\d{3,4})x(\d{3,4})$/.exec(meta.viewport ?? '');
  if (address.protocol !== 'http:' || !/^(?:#[\w-]{1,64})?$/.test(address.hash) || typeof meta.site !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(meta.site) ||
      meta.dirty !== false || typeof meta.fullPage !== 'boolean' || !size || !SHA.test(meta.siteTree ?? '') ||
      [16, 20].some((at, i) => meta.fullPage ? png.readUInt32BE(at) < Number(size[i + 1]) : png.readUInt32BE(at) !== Number(size[i + 1])) ||
      !git('ls-tree', head, '--', `sites/${meta.site}/index.html`)) return false;
  return commits().some(sha => git('ls-tree', sha, '--', `sites/${meta.site}`).split(/\s/)[2] === meta.siteTree);
}
const disclosure = '예시 데이터로 만든 확인용 화면입니다.';
const legacyDisclosure = '예시 데이터로 만든 로컬 화면입니다.';

function formatNoticeChange(line) {
  return line === legacyDisclosure ? disclosure : line;
}

export function checkNotes(base, head, pullRequest = false) {
  if (!SHA.test(base) || !SHA.test(head)) throw new Error('INVALID_COMMIT');
  const from = pullRequest ? git('merge-base', base, head) : base;
  const entries = readNoteEntries(from, head);
  let range;
  const commits = () => range ??= [from, ...git('rev-list', `${from}..${head}`).split('\n').filter(Boolean)];
  const chemiEntries = entries.filter(({ file, note }) => file.includes('chemi') || /^\/chemi(?:\/|$)/.test(note.path));
  if (chemiEntries.length) {
    const holds = git('ls-tree', '--name-only', head, '--', NOTICE_HOLDS_PATH)
      ? JSON.parse(git('show', head + ':' + NOTICE_HOLDS_PATH)) : {};
    for (const { file } of chemiEntries) {
      if (!holds['chemi-tab']?.includes(file)) throw new Error('CHEMI_NOTICE_HOLD_REQUIRED: ' + file);
    }
  }
  const notes = entries.map(entry => entry.note);
  for (const note of notes) {
    const changes = note.changes.map(formatNoticeChange);
    let local = false;
    for (const path of note.images ?? []) {
      const meta = JSON.parse(git('show', head + ':' + path + '.capture'));
      const address = new URL(meta.url);
      const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(address.hostname);
      const png = execFileSync(process.env.GIT_EXECUTABLE || 'git', ['show', head + ':' + path], {maxBuffer: 5_000_000});
      const site = meta.tool === 'site-shot';
      if (!['https:', 'http:'].includes(address.protocol) || address.username || address.password || !captureQueryAllowed(address.search) ||
          (site ? !loopback || !siteCaptureAllowed(meta, address, png, commits, head)
            : address.hash || !LOCAL_CAPTURE_MODES.includes(meta.mode) || !['devshot', 'local-login'].includes(meta.tool) ||
              (meta.tool === 'devshot' && address.origin !== 'https://dev.kyaa.io') ||
              (meta.tool === 'local-login' && !loopback)) ||
          !Number.isFinite(Date.parse(meta.capturedAt)) || createHash('sha256').update(png).digest('hex') !== meta.sha256)
        throw new Error('INVALID_CAPTURE_RECEIPT: ' + path);
      // 정적 사이트 캡처는 커밋된 파일 그대로를 띄운 화면이라 예시 데이터 안내 문장을 요구하지 않는다. 영수증에 mock(고정 응답) 표시가 있으면 요구한다.
      local ||= site ? meta.mock !== undefined : loopback;
    }
    if (note.images?.length && (changes.filter(line => line === disclosure).length !== Number(local) ||
        changes.some(line => line !== disclosure && /(?:예시|로컬).*화면|화면.*(?:예시|로컬)/.test(line))))
      throw new Error('INVALID_CAPTURE_DISCLOSURE');
  }
  return notes;
}

export function formatNotice(notes, completedAt, site = 'kyaa') {
  if (!notes.length) throw new Error('RELEASE_NOTE_REQUIRED');
  notes.forEach(validateNote);
  const time = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(completedAt));
  const changes = [...new Set(notes.flatMap(note => note.changes.map(formatNoticeChange)))];
  const links = [...new Set(notes.map(note => `${site === 'wave' ? 'https://kyaawave.com' : 'https://kyaa.io'}${note.path}`))];
  const text = `✅ ${site === 'wave' ? 'kyaa wave' : 'kyaa'} 수정사항이 반영됐어요\n\n${changes.map(line => `• ${line}`).join('\n')}\n\n확인하기\n${links.join('\n')}\n\n반영 시각: ${time} (한국 시간)`;
  if (text.length > (noticeImages(notes).length ? Math.min(3900, 1024 * noticeImages(notes).length) : 3900)) throw new Error('RELEASE_NOTICE_TOO_LONG');
  return text;
}

// Each batch is validated before any send; an uncertain partial delivery still stops the queue.
// `format` must throw TOO_MANY_RELEASE_IMAGES or RELEASE_NOTICE_TOO_LONG for a batch that does not fit.
export function noticeBatches(notes, completedAt, site = 'kyaa', format = batch => formatNotice(batch, completedAt, site)) {
  const batches = [];
  let current = [];
  for (const sourceNote of notes) {
    const note = { ...sourceNote, changes: sourceNote.changes.map(formatNoticeChange) };
    try { format([...current, note]); }
    catch (error) {
      if (!current.length || !['TOO_MANY_RELEASE_IMAGES', 'RELEASE_NOTICE_TOO_LONG'].includes(error.message)) throw error;
      batches.push(current);
      current = [];
      format([note]);
    }
    current.push(note);
  }
  if (current.length) batches.push(current);
  return batches.map(batch => ({ text: format(batch), images: noticeImages(batch) }));
}

/** Operator-typed message IDs: single IDs and `first-last` ranges. A range spans room messages that are not ours, so only its two ends are checked. */
export function parseInspectedMessageIds(value) {
  const tokens = String(value ?? '').split(/[\s,]+/).filter(Boolean);
  if (!tokens.length || tokens.length > 100) throw new Error('RESUME_MESSAGE_IDS_REQUIRED');
  return tokens.map(token => {
    const match = /^(\d{1,15})(?:-(\d{1,15}))?$/.exec(token);
    const first = Number(match?.[1]), last = Number(match?.[2] ?? match?.[1]);
    if (!match || !Number.isSafeInteger(first) || first <= 0 || last < first || last - first > 1000) throw new Error('RESUME_MESSAGE_IDS_INVALID');
    return { first, last };
  });
}

/**
 * Batches that already reached the room, taken from a partially delivered receipt, once the operator names the same message IDs.
 * The planned batches must start with exactly those texts and images, so a resume sends only what follows and never one batch twice.
 */
export function resumeDeliveredBatches({ receipt, batches, base, inspection }) {
  const { messageIds, evidence } = inspection ?? {};
  if (typeof evidence !== 'string' || evidence.length < 40 || evidence.length > 2000) throw new Error('ROOM_INSPECTION_EVIDENCE_REQUIRED');
  if (receipt?.status !== 'completed' || receipt.conclusion !== 'action_required') throw new Error('RESUME_RECEIPT_NOT_PARTIAL');
  let prior;
  try { prior = JSON.parse(receipt.output?.summary); } catch { prior = null; }
  const delivered = prior?.delivered;
  if (!Array.isArray(delivered) || !delivered.length || delivered.length >= batches.length || prior.batchCount !== batches.length) throw new Error('RESUME_RECEIPT_NOT_PARTIAL');
  if (prior.base !== undefined && prior.base !== base) throw new Error('RESUME_BASE_CHANGED');
  const confirmed = delivered.map(batch => batch.messageIds ?? [batch.messageId]);
  const receiptIds = confirmed.flat();
  if (receiptIds.some(id => !Number.isSafeInteger(id) || id <= 0)) throw new Error('RESUME_RECEIPT_NOT_PARTIAL');
  const typed = parseInspectedMessageIds(messageIds);
  const covered = id => typed.some(({ first, last }) => id >= first && id <= last);
  // Everything the receipt recorded must be confirmed, and every typed entry must start and end on a recorded message.
  if (!receiptIds.every(covered) || typed.some(({ first, last }) => !receiptIds.includes(first) || !receiptIds.includes(last))) throw new Error('RESUME_MESSAGE_IDS_MISMATCH');
  delivered.forEach((batch, index) => {
    if (batch.text !== batches[index].text || JSON.stringify(batch.images ?? []) !== JSON.stringify(batches[index].images)) throw new Error('RESUME_BATCHES_CHANGED');
  });
  return delivered;
}

// The server says which read-only lookup failed; keep only short, well-formed fields for the receipt summary.
function noticeFailureDetail(error) {
  if (!['DEPLOYMENT_VERIFICATION_UNAVAILABLE', 'TELEGRAM_OPERATOR_UNAVAILABLE'].includes(error?.code)) return undefined;
  const word = value => typeof value === 'string' && /^[A-Za-z]{1,40}$/.test(value) ? value : undefined;
  const detail = { step: word(error.step), kind: word(error.kind), errorName: word(error.errorName),
    status: Number.isSafeInteger(error.status) && error.status >= 100 && error.status <= 599 ? error.status : undefined,
    rateLimited: typeof error.rateLimited === 'boolean' ? error.rateLimited : undefined, retried: error.retried === true ? true : undefined,
    retryAfterSeconds: Number.isSafeInteger(error.retryAfterSeconds) && error.retryAfterSeconds >= 0 && error.retryAfterSeconds <= 3600 ? error.retryAfterSeconds : undefined };
  const kept = Object.fromEntries(Object.entries(detail).filter(([, value]) => value !== undefined));
  return Object.keys(kept).length ? kept : undefined;
}

// Lookups the server asked a second time after a 404, kept as short step/status pairs for the receipt.
function lookupRetriedDetail(value) {
  if (!Array.isArray(value)) return undefined;
  const kept = value.slice(0, 8).filter(item => /^[A-Za-z]{1,40}$/.test(item?.step) && Number.isSafeInteger(item?.status) && item.status >= 100 && item.status <= 599)
    .map(item => ({ step: item.step, status: item.status }));
  return kept.length ? kept : undefined;
}

export async function sendNoticeRequest(body, secret, fetcher = fetch, origin = 'https://kyaa.io') {
  if (!['https://kyaa.io', 'https://dev.kyaa.io'].includes(origin)) throw new Error('UNTRUSTED_NOTICE_ORIGIN');
  let response;
  try {
    response = await fetcher(origin + '/api/internal/telegram/deployment-notices', { method: 'POST', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(75_000) });
  } catch { throw Object.assign(new Error('NOTICE_TRANSPORT_FAILED'), { noticeCode: 'NOTICE_TRANSPORT_FAILED' }); }
  let result;
  try { result = await response.json(); }
  catch { throw Object.assign(new Error('NOTICE_RESPONSE_NOT_JSON'), { noticeCode: `NOTICE_HTTP_${response.status}_NOT_JSON` }); }
  if (!response.ok || !result.ok || !Number.isSafeInteger(result.messageId) || result.chatId !== -5187701508) {
    const code = result.error?.code;
    const definitelyNotSent = ['UNAUTHORIZED', 'INVALID_REQUEST', 'DEPLOYMENT_NOT_READY', 'DEPLOYMENT_VERIFICATION_UNAVAILABLE', 'TELEGRAM_OPERATOR_UNAVAILABLE', 'RECEIPT_NOT_RESERVED', 'TELEGRAM_NOTICE_REJECTED'].includes(code);
    throw Object.assign(new Error('NOTICE_ENDPOINT_FAILED'), { definitelyNotSent, noticeDetail: noticeFailureDetail(result.error),
      noticeCode: typeof code === 'string' && /^[A-Z_]{1,80}$/.test(code) ? code : `NOTICE_HTTP_${response.status}_INVALID_RESPONSE` });
  }
  const lookupRetried = lookupRetriedDetail(result.lookupRetried);
  return { ...result, lookupRetried };
}

// Total time one run may spend waiting out GitHub request limits. The notice jobs run with a 20 minute timeout.
export const RATE_LIMIT_WAIT_BUDGET_SECONDS = 600;
const RATE_LIMIT_DEFAULT_WAIT_SECONDS = 60;
const RATE_LIMIT_MIN_WAIT_SECONDS = 5;

/**
 * Wraps one batch send so a GitHub request limit hit while the server verifies the deployment is waited out and the same batch is sent again.
 * Only DEPLOYMENT_VERIFICATION_UNAVAILABLE with rateLimited on a 403/429 qualifies: the server stops before Telegram, so nothing was sent and the retry cannot repeat a batch.
 * Every retry is verified again by the server, so a deployment that is no longer live fails with its own code instead of sending.
 * A permission 403, any other error, or a wait that would exceed the budget is thrown unchanged.
 */
export function withRateLimitWait(send, { sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), budgetSeconds = RATE_LIMIT_WAIT_BUDGET_SECONDS, log = console.log } = {}) {
  let remaining = budgetSeconds, waited = 0;
  return async body => {
    for (;;) {
      try { return await send(body); }
      catch (error) {
        const detail = error?.noticeDetail;
        const rateLimited = error?.noticeCode === 'DEPLOYMENT_VERIFICATION_UNAVAILABLE' && error.definitelyNotSent === true &&
          detail?.rateLimited === true && [403, 429].includes(detail.status);
        if (!rateLimited) throw error;
        // One extra second so the retry lands after the limit is lifted, never a tight loop.
        const seconds = Math.max(RATE_LIMIT_MIN_WAIT_SECONDS, (detail.retryAfterSeconds ?? RATE_LIMIT_DEFAULT_WAIT_SECONDS) + 1);
        if (seconds > remaining) {
          if (waited) error.noticeDetail = { ...detail, waitedSeconds: waited };
          throw error;
        }
        remaining -= seconds; waited += seconds;
        log(`NOTICE_RATE_LIMIT_WAIT step=${detail.step ?? 'unknown'} status=${detail.status} seconds=${seconds} waited=${waited} budgetLeft=${remaining}`);
        await sleep(seconds * 1000);
      }
    }
  };
}

export function eligibleDeployment(deployment, status) {
  return Number.isSafeInteger(deployment?.id) && deployment.id > BOOTSTRAP.id && SHA.test(deployment.sha ?? '') &&
    PRODUCTION_ENVIRONMENTS.includes(deployment.environment) && deployment.creator?.login === 'vercel[bot]' &&
    status?.state === 'success' && status.environment === deployment.environment && status.creator?.login === 'vercel[bot]';
}

export function eligibleAwsDeployment(deployment, status) {
  const payload = deployment?.payload;
  return Number.isSafeInteger(deployment?.id) && deployment.id > BOOTSTRAP.id && SHA.test(deployment.sha ?? '') &&
    deployment.environment === 'AWS production' && deployment.creator?.login === 'github-actions[bot]' &&
    status?.state === 'success' && status.environment === deployment.environment && status.creator?.login === 'github-actions[bot]' &&
    payload && Object.keys(payload).every(key => ['provider','schemaVersion','environment','sourceSha','imageDigest','sourceRunId','workflowRunId','workflowPath','publicLive'].includes(key)) &&
    payload.provider === 'aws' && payload.schemaVersion === 1 && payload.environment === 'prod' && payload.sourceSha === deployment.sha &&
    /^sha256:[a-f0-9]{64}$/.test(payload.imageDigest ?? '') && Number.isSafeInteger(payload.sourceRunId) && payload.sourceRunId > 0 &&
    Number.isSafeInteger(payload.workflowRunId) && payload.workflowRunId > 0 && payload.workflowPath === '.github/workflows/aws-platform.yml' && payload.publicLive === true &&
    status.log_url === `https://github.com/${REPOSITORY}/actions/runs/${payload.workflowRunId}`;
}
export function eligibleAwsWaveDeployment(deployment, status) {
  const payload = deployment?.payload;
  return Number.isSafeInteger(deployment?.id) && deployment.id > WAVE_BOOTSTRAP.id && SHA.test(deployment.sha ?? '') &&
    deployment.environment === 'AWS wave production' && deployment.creator?.login === 'github-actions[bot]' &&
    status?.state === 'success' && status.environment === deployment.environment && status.creator?.login === 'github-actions[bot]' &&
    status.environment_url === 'https://kyaawave.com' && payload && Object.keys(payload).length === 9 &&
    Object.keys(payload).every(key => ['provider','schemaVersion','environment','site','sourceSha','artifactDigest','workflowRunId','workflowPath','publicLive'].includes(key)) &&
    payload.provider === 'aws' && payload.schemaVersion === 1 && payload.environment === 'prod' && payload.site === 'wave' &&
    payload.sourceSha === deployment.sha && /^sha256:[a-f0-9]{64}$/.test(payload.artifactDigest ?? '') &&
    Number.isSafeInteger(payload.workflowRunId) && payload.workflowRunId > 0 && payload.workflowPath === '.github/workflows/kyaawave-aws.yml' && payload.publicLive === true &&
    status.log_url === `https://github.com/${REPOSITORY}/actions/runs/${payload.workflowRunId}`;
}
const eligibleNoticeDeployment = (deployment, status) => eligibleDeployment(deployment, status) || eligibleAwsDeployment(deployment, status) || eligibleAwsWaveDeployment(deployment, status);
export async function verifyAwsNotice(deployment, status, github, fetcher = fetch) {
  const wave = eligibleAwsWaveDeployment(deployment, status);
  if (!wave && !eligibleAwsDeployment(deployment, status)) throw new Error('UNTRUSTED_AWS_DEPLOYMENT');
  const run = await github(`/actions/runs/${deployment.payload.workflowRunId}`);
  if (run.id !== deployment.payload.workflowRunId || run.repository?.id !== REPOSITORY_ID || run.repository?.full_name !== REPOSITORY || run.path !== deployment.payload.workflowPath || run.head_branch !== (wave ? WAVE_BRANCH : 'main') || (wave && run.head_sha !== deployment.sha) || !SHA.test(run.head_sha ?? '') || !['push','workflow_dispatch'].includes(run.event) || !['in_progress','completed'].includes(run.status) || (run.status === 'completed' && run.conclusion !== 'success')) throw new Error('UNTRUSTED_AWS_WORKFLOW_RUN');
  const response = await fetcher(wave ? 'https://kyaawave.com/.well-known/kyaa-wave-release.json' : 'https://kyaa.io/api/health/live', { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10_000) });
  const live = await response.json();
  if (!response.ok || (wave ? live.schemaVersion !== 1 || live.sourceSha !== deployment.sha || live.artifactDigest !== deployment.payload.artifactDigest : live.status !== 'ok' || live.revision !== deployment.sha)) throw new Error('AWS_PUBLIC_RELEASE_NOT_LIVE');
}

export function receiptState(receipt) {
  if (!receipt) return 'new';
  if (receipt.status === 'completed' && receipt.conclusion === 'success') return 'sent';
  if (receipt.status === 'completed' && receipt.conclusion === 'failure') return 'rejected';
  if (receipt.status === 'completed' && receipt.conclusion === 'neutral' && receipt.name === CHECK_NAME && receipt.app?.slug === 'github-actions') {
    try {
      const replacement = JSON.parse(receipt.output.summary).replacedBySummary;
      if (/^[a-f0-9]{64}$/.test(replacement?.planHash) && replacement.chatId === -5187701508 &&
          [replacement.deploymentId, replacement.receiptId, replacement.messageId, replacement.suppressedBatches].every(id => Number.isSafeInteger(id) && id > 0)) return 'superseded';
    } catch { /* Unrecognised receipt remains blocked. */ }
  }
  return 'uncertain';
}

export function createGithubClient({ token, fetcher = fetch }) {
  const headers = { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'X-GitHub-Api-Version': '2022-11-28' };
  async function canonicalRepository() {
    const response = await fetcher(`https://api.github.com/repositories/${REPOSITORY_ID}`, { headers, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`GITHUB_HTTP_${response.status}`);
    const repository = await response.json();
    if (repository.id !== REPOSITORY_ID || repository.full_name !== REPOSITORY) throw new Error('UNTRUSTED_REPOSITORY');
    return repository.full_name;
  }
  return async (path, { method = 'GET', body } = {}) => {
    let repository = await canonicalRepository();
    for (let attempt = 0; ; attempt++) {
      const response = await fetcher(`https://api.github.com/repos/${repository}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
      // Re-resolve only a renamed read; never follow Location or replay an uncertain write.
      if (response.status === 301 && method === 'GET' && attempt === 0) { repository = await canonicalRepository(); continue; }
      if (!response.ok) throw new Error(`GITHUB_HTTP_${response.status}`);
      return response.json();
    }
  };
}

export async function notifyDeployment({ event, github, send, notes = productionNotes, assertOnMain = sha => git('merge-base', '--is-ancestor', sha, 'origin/main'), fetcher = fetch, assertOnWave = sha => git('merge-base', '--is-ancestor', sha, `origin/${WAVE_BRANCH}`), runUrl, resume, sleep, rateLimitWaitSeconds }) {
  if (event.repository?.id !== REPOSITORY_ID || !REPOSITORY_PATHS.includes(event.repository.full_name)) return { skipped: 'not_production_success' };
  if (!eligibleNoticeDeployment(event.deployment, event.deployment_status)) {
    if (['AWS production', 'AWS wave production'].includes(event.deployment?.environment)) throw new Error('UNTRUSTED_AWS_DEPLOYMENT');
    return { skipped: 'not_production_success' };
  }
  const deployment = await github(`/deployments/${event.deployment.id}`);
  const [status] = await github(`/deployments/${deployment.id}/statuses?per_page=100`);
  if (!eligibleNoticeDeployment(deployment, status) || deployment.sha !== event.deployment.sha) return { skipped: 'deployment_no_longer_successful' };
  if (eligibleAwsDeployment(deployment, status) || eligibleAwsWaveDeployment(deployment, status)) await verifyAwsNotice(deployment, status, github, fetcher);
  const wave = isWaveDeployment(status);
  const checkName = wave ? WAVE_CHECK_NAME : CHECK_NAME;
  const bootstrap = wave ? WAVE_BOOTSTRAP : eligibleAwsDeployment(deployment, status) ? AWS_BOOTSTRAP : BOOTSTRAP;
  if (wave) assertOnWave(deployment.sha); else assertOnMain(deployment.sha);

  async function receiptFor(candidate) {
    const matches = [];
    for (let page = 1; ; page++) {
      const result = await github(`/commits/${candidate.sha}/check-runs?check_name=${encodeURIComponent(checkName)}&filter=all&per_page=100&page=${page}`);
      matches.push(...result.check_runs.filter(check => check.app?.slug === 'github-actions' && check.external_id === String(candidate.id) && check.name === checkName));
      if (result.check_runs.length < 100) break;
    }
    if (matches.length > 1) {
      const summary = matches[0].output?.summary;
      let delivery;
      try { delivery = JSON.parse(summary); } catch { delivery = null; }
      const sameDelivery = delivery?.deploymentId === candidate.id && delivery.chatId === -5187701508
        && Number.isSafeInteger(delivery.messageId) && delivery.messageId > 0
        && (delivery.messageIds === undefined || (Array.isArray(delivery.messageIds)
          && delivery.messageIds.every(id => Number.isSafeInteger(id) && id > 0) && delivery.messageIds.includes(delivery.messageId)))
        && matches.every(check => receiptState(check) === 'sent' && check.output?.summary === summary);
      if (!sameDelivery) throw new Error('MULTIPLE_NOTICE_RECEIPTS_REQUIRE_REVIEW');
    }
    const receipt = matches[0];
    if (receiptState(receipt) === 'superseded') {
      const replacement = JSON.parse(receipt.output.summary).replacedBySummary;
      const confirmed = await github(`/check-runs/${replacement.receiptId}`);
      const delivery = JSON.parse(confirmed.output?.summary ?? '{}');
      if (confirmed.name !== CHECK_NAME || confirmed.app?.slug !== 'github-actions' || receiptState(confirmed) !== 'sent' ||
          confirmed.external_id !== String(replacement.deploymentId) || delivery.planHash !== replacement.planHash ||
          delivery.replacesSourceReceiptId !== receipt.id || delivery.messageId !== replacement.messageId || delivery.chatId !== replacement.chatId) throw new Error('SUMMARY_REPLACEMENT_NOT_CONFIRMED');
    }
    return receipt;
  }
  const existing = await receiptFor(deployment);
  if (receiptState(existing) === 'superseded') return { skipped: 'already_superseded_by_summary' };
  if (receiptState(existing) === 'sent') return { skipped: 'already_sent' };
  // Only a named, inspected partial delivery may continue; every other uncertain receipt still blocks.
  if (receiptState(existing) === 'uncertain' && !resume) throw new Error('NOTICE_DELIVERY_UNCERTAIN: inspect the Telegram room before retrying');
  if (resume && receiptState(existing) !== 'uncertain') throw new Error('RESUME_RECEIPT_NOT_PARTIAL');

  let base;
  for (let page = 1; !base; page++) {
    const deployments = await github(`/deployments?per_page=100&page=${page}`);
    if (!deployments.length) throw new Error('NOTICE_BASELINE_NOT_FOUND');
    for (const candidate of deployments) {
      if (candidate.id <= bootstrap.id) { base = bootstrap.sha; break; }
      if (candidate.id === deployment.id || !((candidate.creator?.login === 'vercel[bot]' && PRODUCTION_ENVIRONMENTS.includes(candidate.environment)) || (candidate.creator?.login === 'github-actions[bot]' && ['AWS production', 'AWS wave production'].includes(candidate.environment) && candidate.payload?.publicLive === true))) continue;
      const receipt = await receiptFor(candidate);
      const state = receiptState(receipt);
      if (state === 'uncertain') throw new Error('PRIOR_NOTICE_DELIVERY_UNCERTAIN');
      if (candidate.id > deployment.id && state === 'sent') return { skipped: 'superseded_by_newer_notice' };
      if (candidate.id < deployment.id && state === 'sent') { base = candidate.sha; break; }
    }
  }
  const pendingNotes = notes(base, deployment.sha);
  if (!pendingNotes.length) return { skipped: 'no_new_changes_to_announce' };
  const batches = noticeBatches(pendingNotes, status.created_at, wave ? 'wave' : 'kyaa');
  const delivered = resume ? [...resumeDeliveredBatches({ receipt: existing, batches, base, inspection: resume })] : [];
  const resumedAfter = delivered.length;
  const claim = { name: checkName, head_sha: deployment.sha, external_id: String(deployment.id), status: 'in_progress', details_url: runUrl,
    output: resume ? { title: 'Telegram delivery resumed', summary: JSON.stringify({ deploymentId: deployment.id, base, delivered, batchCount: batches.length, resumedAfter }) }
      : { title: 'Telegram delivery reserved', summary: 'Automatic retry is blocked until this receipt has a definitive outcome.' } };
  const receipt = existing
    ? await github(`/check-runs/${existing.id}`, { method: 'PATCH', body: { status: claim.status, details_url: claim.details_url, output: claim.output } })
    : await github('/check-runs', { method: 'POST', body: claim });
  const sendBatch = withRateLimitWait(send, { sleep, budgetSeconds: rateLimitWaitSeconds });
  try {
    for (const { text, images } of batches.slice(resumedAfter)) {
      const result = await sendBatch({ ...(wave ? { site: 'wave' } : {}), deploymentId: deployment.id, receiptId: receipt.id, text, ...(images.length ? { images } : {}) });
      delivered.push({ text, images, messageId: result.messageId, messageIds: result.messageIds ?? [result.messageId], ...(result.skippedImages?.length ? { skippedImages: result.skippedImages } : {}), ...(result.lookupRetried?.length ? { lookupRetried: result.lookupRetried } : {}) });
      // Preserve confirmed message IDs before attempting another batch.
      if (delivered.length < batches.length) await github(`/check-runs/${receipt.id}`, { method: 'PATCH', body: {
        output: { title: 'Telegram notice partially delivered', summary: JSON.stringify({ deploymentId: deployment.id, base, delivered, batchCount: batches.length }) } } });
    }
    await github(`/check-runs/${receipt.id}`, { method: 'PATCH', body: { status: 'completed', conclusion: 'success',
      output: { title: 'Telegram notice delivered', summary: JSON.stringify({ messageId: delivered[0].messageId,
        messageIds: delivered.flatMap(batch => batch.messageIds), chatId: -5187701508, deploymentId: deployment.id, base,
        text: delivered.map(batch => batch.text).join('\n\n'), images: delivered.flatMap(batch => batch.images), delivered,
        ...(resume ? { resumedAfter, inspectedMessageIds: resume.messageIds, inspectionEvidence: resume.evidence } : {}) }) } } });
    return { sent: true, deploymentId: deployment.id, messageId: delivered[0].messageId };
  } catch (error) {
    const safeToRetry = error.definitelyNotSent && delivered.length === 0;
    await github(`/check-runs/${receipt.id}`, { method: 'PATCH', body: { status: 'completed', conclusion: safeToRetry ? 'failure' : 'action_required',
      output: { title: safeToRetry ? 'Notice was not sent' : 'Telegram delivery needs manual inspection',
        summary: JSON.stringify({ deploymentId: deployment.id, base, delivered, batchCount: batches.length,
          reason: error.noticeCode ?? 'NOTICE_DELIVERY_UNCERTAIN', ...(error.noticeDetail ? { detail: error.noticeDetail } : {}),
          instruction: safeToRetry ? 'No message was accepted; rerunning is safe.' : 'Inspect the room before retrying. Confirmed batches must not be resent.' }) } } }).catch(() => {});
    throw new Error(safeToRetry ? (error.noticeCode ?? 'NOTICE_REJECTED') : 'NOTICE_DELIVERY_UNCERTAIN');
  }
}

async function main() {
  if (process.argv[2] === 'check') {
    const notes = checkNotes(process.argv[3], process.argv[4], process.env.GITHUB_EVENT_NAME === 'pull_request');
    const held = heldNoteFiles(process.argv[4]);
    if (held.size) console.log(`Held from the production room until released in ${NOTICE_HOLDS_PATH}: ${[...held].join(', ')}`);
    // Send splits large releases into batches; validate with the same batching so a promotion with more than ten images is not rejected.
    console.log(notes.length ? noticeBatches(notes, new Date().toISOString()).map(batch => batch.text).join('\n\n---\n\n') : 'No runtime changes requiring a notice');
    return;
  }
  if (process.argv[2] !== 'send') throw new Error('Usage: deployment-notices.mjs check <base-sha> <head-sha> | send');
  if (!process.env.GITHUB_TOKEN || !process.env.TELEGRAM_BUG_REPORT_OPERATOR_SECRET) throw new Error('NOTICE_CREDENTIALS_MISSING');
  const github = createGithubClient({ token: process.env.GITHUB_TOKEN });
  const event = JSON.parse(readFileSync(process.env.DEPLOYMENT_NOTICE_EVENT_PATH || process.env.GITHUB_EVENT_PATH, 'utf8'));
  const result = await notifyDeployment({ event, github, runUrl: `https://github.com/${event.repository?.full_name}/actions/runs/${process.env.GITHUB_RUN_ID}`,
    send: body => sendNoticeRequest(body, process.env.TELEGRAM_BUG_REPORT_OPERATOR_SECRET) });
  console.log(JSON.stringify(result));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(error => { console.error(error.message); process.exitCode = 1; });
