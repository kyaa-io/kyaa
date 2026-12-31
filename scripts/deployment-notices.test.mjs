import { createHash } from 'node:crypto';
// Gate repository overrides must not reach fixture Git, CLI children, or in-process readNotes.
for (const key of Object.keys(process.env)) {
  if (key.startsWith('GIT_')) delete process.env[key];
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { AWS_BOOTSTRAP, BOOTSTRAP, CHECK_NAME, noticeBatches, sendNoticeRequest,WAVE_BOOTSTRAP, WAVE_CHECK_NAME, isWaveDeployment, eligibleDeployment, REPOSITORY, REPOSITORY_ID, createGithubClient, formatNotice, readNotes, checkNotes, validateNote, notifyDeployment, noticeImages, productionNotes, heldNoteFiles, NOTICE_HOLDS_PATH } from './deployment-notices.mjs';

const note = { changes: ['알림 목록의 점을 굵은 제목과 같은 높이에 맞췄어요.'], path: '/notifications' };
const sha = 'c'.repeat(40), priorSha = 'b'.repeat(40);
const deployment = { id: BOOTSTRAP.id + 3, sha, environment: 'Production', creator: { login: 'vercel[bot]' } };
const status = { state: 'success', environment: 'Production', creator: { login: 'vercel[bot]' }, created_at: '2026-09-28T14:40:00Z' };
const receipt = (candidate, conclusion = 'success') => ({ id: candidate.id + 100, head_sha: candidate.sha, external_id: String(candidate.id), name: CHECK_NAME, app: { slug: 'github-actions' }, status: 'completed', conclusion });
test('CLI selects the explicit AWS event without replacing the GitHub webhook event', () => {
  const dir = mkdtempSync(join(tmpdir(), 'notice-event-'));
  try {
    const webhook = join(dir, 'webhook.json'), awsEvent = join(dir, 'aws.json');
    writeFileSync(webhook, JSON.stringify({ repository: { id: REPOSITORY_ID, full_name: REPOSITORY } }));
    writeFileSync(awsEvent, JSON.stringify({ repository: { id: REPOSITORY_ID, full_name: REPOSITORY }, deployment: { environment: 'AWS production' } }));
    const env = { ...process.env, GITHUB_TOKEN: 'test', TELEGRAM_BUG_REPORT_OPERATOR_SECRET: 'test', GITHUB_EVENT_PATH: webhook, DEPLOYMENT_NOTICE_EVENT_PATH: '' };
    const fallback = spawnSync(process.execPath, ['scripts/deployment-notices.mjs', 'send'], { env, encoding: 'utf8' });
    assert.equal(fallback.status, 0);
    assert.deepEqual(JSON.parse(fallback.stdout), { skipped: 'not_production_success' });
    const explicit = spawnSync(process.execPath, ['scripts/deployment-notices.mjs', 'send'], { env: { ...env, DEPLOYMENT_NOTICE_EVENT_PATH: awsEvent }, encoding: 'utf8' });
    assert.equal(explicit.status, 1);
    assert.match(explicit.stderr, /UNTRUSTED_AWS_DEPLOYMENT/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('CLI check batches a release with more than ten images instead of rejecting it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'byus-notice-batch-'));
  const git = (...args) => execFileSync(process.env.GIT_EXECUTABLE || 'git', args, { cwd: dir, encoding: 'utf8' }).trim();
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.from('0000000a0000000a', 'hex'), Buffer.alloc(8)]);
  try {
    git('init', '-q'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid');
    git('commit', '--allow-empty', '-qm', 'base'); const base = git('rev-parse', 'HEAD');
    mkdirSync(join(dir, 'release-notes/images'), { recursive: true });
    for (let index = 0; index < 11; index += 1) {
      const name = `note-${index}`;
      writeFileSync(join(dir, `release-notes/images/${name}.png`), png);
      writeFileSync(join(dir, `release-notes/images/${name}.png.capture`), JSON.stringify({
        tool: 'devshot', mode: 'guest', url: 'https://dev.kyaa.io/', capturedAt: new Date().toISOString(),
        sha256: createHash('sha256').update(png).digest('hex'),
      }));
      writeFileSync(join(dir, `release-notes/${name}.json`), JSON.stringify({ ...note, images: [`release-notes/images/${name}.png`] }));
    }
    git('add', '.'); git('commit', '-qm', 'many notes'); const head = git('rev-parse', 'HEAD');
    const result = spawnSync(process.execPath, [join(process.cwd(), 'scripts/deployment-notices.mjs'), 'check', base, head], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /\n\n---\n\n/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
const localDisclosure = '예시 데이터로 만든 확인용 화면입니다.';
for (const { name, mode, url, disclosures, error } of [
  { name: 'accepts a disclosed guest capture', mode: 'guest', disclosures: [localDisclosure] },
  { name: 'accepts a disclosed login capture', mode: 'login', disclosures: [localDisclosure] },
  { name: 'requires disclosure for a guest capture', mode: 'guest', error: 'INVALID_CAPTURE_DISCLOSURE' },
  { name: 'rejects duplicate disclosure', mode: 'guest', disclosures: [localDisclosure, localDisclosure], error: 'INVALID_CAPTURE_DISCLOSURE' },
  { name: 'rejects a non-loopback guest capture', mode: 'guest', url: 'https://dev.kyaa.io/groups', disclosures: [localDisclosure], error: 'INVALID_CAPTURE_RECEIPT' },
  { name: 'accepts a public screen address with a tab query', mode: 'guest', url: 'http://localhost:3000/groups?tab=board&section=media&locale=ko', disclosures: [localDisclosure] },
  { name: 'rejects a capture address whose query carries a secret name', mode: 'guest', url: 'http://localhost:3000/groups?token=abc', disclosures: [localDisclosure], error: 'INVALID_CAPTURE_RECEIPT' },
  { name: 'rejects a capture address whose query value looks like a credential', mode: 'guest', url: 'http://localhost:3000/groups?tab=eyJhbGciOiJIUzI1NiJ9', disclosures: [localDisclosure], error: 'INVALID_CAPTURE_RECEIPT' },
  { name: 'rejects an admin capture', mode: 'admin', disclosures: [localDisclosure], error: 'INVALID_CAPTURE_RECEIPT' },
]) {
  test(`CLI check ${name}`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'notice-local-capture-'));
    const git = (...args) => execFileSync(process.env.GIT_EXECUTABLE || 'git', args, { cwd: dir, encoding: 'utf8' }).trim();
    const png = Buffer.from('89504e470d0a1a0a0000000d494844520000000a0000000a0000000000000000', 'hex');
    const image = 'release-notes/images/capture.png';
    try {
      git('init', '-q'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid');
      git('commit', '--allow-empty', '-qm', 'base');
      const base = git('rev-parse', 'HEAD');
      mkdirSync(join(dir, 'release-notes/images'), { recursive: true });
      writeFileSync(join(dir, image), png);
      writeFileSync(join(dir, image + '.capture'), JSON.stringify({
        tool: 'local-login', mode, url: url ?? 'http://localhost:3000/groups',
        capturedAt: '2026-11-28T00:00:00Z', sha256: createHash('sha256').update(png).digest('hex'),
      }));
      writeFileSync(join(dir, 'release-notes/capture.json'), JSON.stringify({
        ...note, path: '/groups', changes: [...note.changes, ...(disclosures ?? [])], images: [image],
      }));
      git('add', '.'); git('commit', '-qm', 'capture');
      const head = git('rev-parse', 'HEAD');
      const result = spawnSync(process.execPath, [join(process.cwd(), 'scripts/deployment-notices.mjs'), 'check', base, head], { cwd: dir, encoding: 'utf8' });
      assert.equal(result.status, error ? 1 : 0, result.stderr);
      if (error) assert.match(result.stderr, new RegExp(error));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}
// 정적 사이트 캡처 영수증(site-shot). 받는 두 형식은 2026-12-30 kyaa.world 안내에서 거절됐던 영수증과 같은 칸이다.
const sitePng = (width, height) => {
  const png = Buffer.from('89504e470d0a1a0a0000000d494844520000000a0000000a0000000000000000', 'hex');
  png.writeUInt32BE(width, 16); png.writeUInt32BE(height, 20);
  return png;
};
for (const { name, receipt = {}, size = [1440, 900], tree = 'head', changes = [], error } of [
  { name: 'accepts a static site section capture', receipt: { url: 'http://127.0.0.1:52114/#ecosystem', blockedHosts: ['sepolia-explorer.giwa.io'] } },
  { name: 'accepts a full-page static site capture', receipt: { fullPage: true }, size: [1440, 5200] },
  { name: 'accepts a full-page capture of a page wider than the viewport', receipt: { fullPage: true }, size: [1985, 4388] },
  { name: 'rejects a full-page static site image narrower than the receipt size', receipt: { fullPage: true }, size: [390, 5200], error: 'INVALID_CAPTURE_RECEIPT' },
  { name: 'rejects a viewport static site image taller than the receipt size', size: [1440, 5200], error: 'INVALID_CAPTURE_RECEIPT' },
  { name: 'accepts a static site capture taken before the range changed nothing in the site', tree: 'base' },
  { name: 'rejects a static site receipt whose tree is in no checked commit', tree: 'made-up', error: 'INVALID_CAPTURE_RECEIPT' },
  { name: 'rejects a static site receipt written without a tree', receipt: { siteTree: undefined }, error: 'INVALID_CAPTURE_RECEIPT' },
  { name: 'rejects a static site capture taken with uncommitted files', receipt: { dirty: true }, error: 'INVALID_CAPTURE_RECEIPT' },
  { name: 'rejects a static site image that is not the receipt size', size: [390, 900], error: 'INVALID_CAPTURE_RECEIPT' },
  { name: 'rejects a static site receipt for a deployed address', receipt: { url: 'https://kyaa.world/' }, error: 'INVALID_CAPTURE_RECEIPT' },
  { name: 'rejects a static site receipt for a folder the repository does not have', receipt: { site: 'ghost' }, error: 'INVALID_CAPTURE_RECEIPT' },
  { name: 'rejects a static site receipt whose image was replaced', receipt: { sha256: 'a'.repeat(64) }, error: 'INVALID_CAPTURE_RECEIPT' },
  { name: 'rejects a static site receipt without a capture time', receipt: { capturedAt: undefined }, error: 'INVALID_CAPTURE_RECEIPT' },
  { name: 'rejects a site-shot receipt renamed to an app tool', receipt: { tool: 'local-login' }, error: 'INVALID_CAPTURE_RECEIPT' },
  { name: 'rejects the sample-data sentence on a static site capture', changes: [localDisclosure], error: 'INVALID_CAPTURE_DISCLOSURE' },
  { name: 'accepts a static site capture with made-up answers that says so', receipt: { mock: { file_sha256: 'e'.repeat(64) } }, changes: [localDisclosure] },
  { name: 'requires the sample-data sentence for a static site capture with made-up answers', receipt: { mock: { file_sha256: 'e'.repeat(64) } }, error: 'INVALID_CAPTURE_DISCLOSURE' },
]) {
  test(`CLI check ${name}`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'notice-site-capture-'));
    const git = (...args) => execFileSync(process.env.GIT_EXECUTABLE || 'git', args, { cwd: dir, encoding: 'utf8' }).trim();
    const image = 'release-notes/images/site.png', png = sitePng(...size);
    try {
      git('init', '-q'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid');
      mkdirSync(join(dir, 'sites/demo'), { recursive: true });
      writeFileSync(join(dir, 'sites/demo/index.html'), '<!doctype html><title>before</title>');
      git('add', '.'); git('commit', '-qm', 'base');
      const base = git('rev-parse', 'HEAD');
      if (tree !== 'base') { writeFileSync(join(dir, 'sites/demo/index.html'), '<!doctype html><title>after</title>'); git('commit', '-qam', 'site'); }
      const captured = git('rev-parse', 'HEAD');
      mkdirSync(join(dir, 'release-notes/images'), { recursive: true });
      writeFileSync(join(dir, image), png);
      writeFileSync(join(dir, image + '.capture'), JSON.stringify({
        tool: 'site-shot', site: 'demo', url: 'http://127.0.0.1:51968/', viewport: '1440x900', fullPage: false, head: captured,
        siteTree: tree === 'made-up' ? 'd'.repeat(40) : git('rev-parse', 'HEAD:sites/demo'), dirty: false,
        capturedAt: '2026-12-30T15:33:09.864Z', sha256: createHash('sha256').update(png).digest('hex'), ...receipt,
      }));
      writeFileSync(join(dir, 'release-notes/site.json'), JSON.stringify({ ...note, path: '/', changes: [...note.changes, ...changes], images: [image] }));
      git('add', '.'); git('commit', '-qm', 'notice');
      const result = spawnSync(process.execPath, [join(process.cwd(), 'scripts/deployment-notices.mjs'), 'check', base, git('rev-parse', 'HEAD')], { cwd: dir, encoding: 'utf8' });
      assert.equal(result.status, error ? 1 : 0, result.stderr);
      if (error) assert.match(result.stderr, new RegExp(error));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}

function harness({ existing, prior, sendError, saveError } = {}) {
  const receipts = new Map();
  if (existing) receipts.set(sha, [existing]);
  if (prior) receipts.set(prior.sha, [prior.receipt]);
  const records = { sent: [], notes: [], writes: [] };
  const options = { event: { repository: { id: REPOSITORY_ID, full_name: REPOSITORY }, deployment, deployment_status: status }, assertOnMain: () => {}, runUrl: 'https://github.com/ByUs-FanPassport/ByUs/actions/runs/1',
    notes: (base, head) => { records.notes.push({ base, head }); return [note]; },
    send: async body => { records.sent.push(body); if (sendError) throw sendError; return { messageId: 77, chatId: -5187701508 }; },
    github: async (path, init) => {
      if (init) {
        records.writes.push(init.body);
        if (saveError && init.body.conclusion === 'success') throw new Error('lost receipt write');
        return { id: 99 };
      }
      if (path === `/deployments/${deployment.id}`) return deployment;
      if (path.includes('/statuses?')) return [status];
      if (path.startsWith('/commits/')) return { check_runs: receipts.get(path.split('/')[2]) ?? [] };
      if (path.startsWith('/deployments?')) return [deployment, ...(prior ? [{environment:"Production",...prior}] : []), BOOTSTRAP].sort((a, b) => b.id - a.id);
      throw new Error(`unexpected path ${path}`);
    } };
  return { options, records };
}

test('plain Korean message includes exact change, approved link and Korean completion time', () => {
  const message = formatNotice([note, note], status.created_at);
  assert.match(message, /9월 28일 23:40/);
  assert.equal(message.split(note.changes[0]).length - 1, 1);
  assert.match(message, /https:\/\/kyaa.io\/notifications/);
  for (const invalid of [{ ...note, path: '//evil.test' }, { ...note, changes: ['Use CSS subgrid'] }, { ...note, changes: ['안내 https://evil.test'] }, { ...note, path: '/\\evil.test' }]) assert.throws(() => validateNote(invalid));
  assert.throws(() => formatNotice([], status.created_at), /RELEASE_NOTE_REQUIRED/);
});

for (const serverImports of [false, true]) {
  test(serverImports ? 'a server-imported script still requires a notice' : 'a manual canary-only change needs no notice', () => {
    const cwd = process.cwd(), dir = mkdtempSync(join(tmpdir(), 'notice-canary-'));
    const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
    try {
      process.chdir(dir);
      git('init', '-q'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid');
      mkdirSync('scripts');
      const file = 'scripts/verify-websocket-canary.mjs';
      writeFileSync(file, 'export const limit = 1;');
      if (serverImports) {
        mkdirSync('apps/web/server', { recursive: true });
        writeFileSync('apps/web/server/index.mjs', `import { limit } from '../../../${file}';`);
      }
      git('add', '.'); git('commit', '-qm', 'base');
      const base = git('rev-parse', 'HEAD');
      writeFileSync(file, 'export const limit = 2;');
      git('commit', '-qam', 'change script only');
      const head = git('rev-parse', 'HEAD');
      if (serverImports) assert.throws(() => checkNotes(base, head), /RELEASE_NOTE_REQUIRED/);
      else assert.deepEqual(checkNotes(base, head), []);
    } finally { process.chdir(cwd); rmSync(dir, { recursive: true, force: true }); }
  });
}

test('real git range requires newly added immutable note files', () => {
  const cwd = process.cwd(), dir = mkdtempSync(join(tmpdir(), 'byus-notice-check-'));
  const git = (...args) => execFileSync(process.env.GIT_EXECUTABLE || 'git', args, { cwd: dir, encoding: 'utf8' }).trim();
  try {
    git('init', '-q'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid');
    git('commit', '--allow-empty', '-qm', 'base'); const base = git('rev-parse', 'HEAD');
    git('branch', 'feature'); writeFileSync(join(dir, 'README.md'), 'doc'); git('add', '.'); git('commit', '-qm', 'main advance'); const main = git('rev-parse', 'HEAD');
    process.chdir(dir); assert.deepEqual(readNotes(base, main), []);
    git('checkout', '-q', 'feature');
    mkdirSync(join(dir, 'release-notes')); writeFileSync(join(dir, 'release-notes/fix.json'), JSON.stringify(note));
    git('add', '.'); git('commit', '-qm', 'note'); const head = git('rev-parse', 'HEAD'); process.chdir(dir);
    assert.deepEqual(readNotes(base, head), [note]);
    assert.deepEqual(checkNotes(main, head, true), [note]);
    assert.throws(() => checkNotes(main, head, false));
    writeFileSync(join(dir, 'release-notes/fix.json'), JSON.stringify({ ...note, path: '/' })); git('add', '.'); git('commit', '-qm', 'edit');
    assert.throws(() => readNotes(head, git('rev-parse', 'HEAD')), /IMMUTABLE/);
    const beforeCode = git('rev-parse', 'HEAD'); mkdirSync(join(dir, 'apps/web'), { recursive: true }); writeFileSync(join(dir, 'apps/web/change.ts'), 'export const changed = true;'); git('add', '.'); git('commit', '-qm', 'code without note');
    assert.throws(() => readNotes(beforeCode, git('rev-parse', 'HEAD')), /RELEASE_NOTE_REQUIRED/);
  } finally { process.chdir(cwd); rmSync(dir, { recursive: true, force: true }); }
});

test('code landing after a record-only hotfix commit uses the notes that record put on main', () => {
  // 12/21: the record for production hotfix 4e6a5de85 put the footer notice on main; the footer code followed in a later push.
  const cwd = process.cwd(), dir = mkdtempSync(join(tmpdir(), 'byus-notice-record-'));
  const git = (...args) => execFileSync(process.env.GIT_EXECUTABLE || 'git', args, { cwd: dir, encoding: 'utf8' }).trim();
  const write = (file, text) => { mkdirSync(join(dir, file, '..'), { recursive: true }); writeFileSync(join(dir, file), text); git('add', file); };
  try {
    git('init', '-q', '-b', 'main'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid');
    write('apps/web/footer.css', '.a{gap:4px}'); git('commit', '-qm', 'production'); const production = git('rev-parse', 'HEAD');
    write('release-notes/footer.json', JSON.stringify(note)); write('apps/web/footer.css', '.a{gap:8px}'); git('commit', '-qm', 'candidate');
    const candidate = git('rev-parse', 'HEAD');
    git('checkout', '-q', '-b', 'dev', production); write('README.md', 'main moved'); git('commit', '-qm', 'main'); const main = git('rev-parse', 'HEAD');
    const record = (subject, ...files) => {
      git('read-tree', main); for (const file of files) git('restore', '--source=' + candidate, '--staged', '--', file);
      const commit = git('commit-tree', git('write-tree'), '-p', main, '-p', candidate, '-m', subject); git('reset', '-q', '--hard', main); return commit;
    };
    const land = recorded => {
      git('checkout', '-q', '--detach', recorded); git('restore', '--source=' + candidate, '--staged', '--worktree', '--', 'apps/web/footer.css');
      git('commit', '-qm', 'footer code'); return git('rev-parse', 'HEAD');
    };
    process.chdir(dir);
    const recorded = record(`Record approved production hotfix ${candidate}`, 'release-notes/footer.json');
    assert.deepEqual(readNotes(recorded, land(recorded)), []);
    assert.deepEqual(checkNotes(recorded, land(recorded)), []);
    const misnamed = record(`Record production hotfix ${candidate}`, 'release-notes/footer.json');
    assert.throws(() => readNotes(misnamed, land(misnamed)), /RELEASE_NOTE_REQUIRED/);
    const withCode = record(`Record approved production hotfix ${candidate}`, 'release-notes/footer.json', 'apps/web/footer.css');
    git('checkout', '-q', '--detach', withCode); write('apps/web/other.ts', 'export {}'); git('commit', '-qm', 'more code');
    assert.throws(() => readNotes(withCode, git('rev-parse', 'HEAD')), /RELEASE_NOTE_REQUIRED/);
    const empty = record(`Record approved production hotfix ${candidate}`);
    assert.throws(() => readNotes(empty, land(empty)), /RELEASE_NOTE_REQUIRED/);
  } finally { process.chdir(cwd); rmSync(dir, { recursive: true, force: true }); }
});

test('reserves before sending and records returned message id', async () => {
  const { options, records } = harness();
  assert.equal((await notifyDeployment(options)).messageId, 77);
  assert.equal(records.writes[0].status, 'in_progress');
  assert.equal(records.writes.at(-1).conclusion, 'success');
  assert.equal(records.sent.length, 1);
  assert.equal(records.notes[0].base, BOOTSTRAP.sha);
});

test('screenshots travel with the notice in one send and obey caption and path limits', async () => {
  const illustrated = { ...note, images: ['release-notes/images/notification-after.png'] };
  const { options, records } = harness(); options.notes = () => [illustrated, illustrated];
  await notifyDeployment(options);
  assert.deepEqual(records.sent[0].images, illustrated.images);
  assert.equal(records.sent.length, 1);
  for (const images of [[], ['https://evil.test/a.png'], ['release-notes/images/../a.png'], ['release-notes/images/a.svg'], Array(11).fill(illustrated.images[0])]) {
    assert.throws(() => validateNote({ ...note, images }));
  }
  assert.throws(() => noticeImages(Array.from({ length: 11 }, (_, i) => ({ ...note, images: [`release-notes/images/${i}.png`] }))), /TOO_MANY/);
  const long = { ...illustrated, changes: Array.from({ length: 5 }, (_, i) => `${i}${'가'.repeat(239)}`) };
  assert.throws(() => formatNotice([long], status.created_at), /TOO_LONG/);
  assert.ok(formatNotice([{ ...long, images: undefined }], status.created_at));
});

test('screenshots must exist as PNGs with Telegram-compatible dimensions at the deployed revision', () => {
  const cwd = process.cwd(), dir = mkdtempSync(join(tmpdir(), 'byus-notice-image-'));
  const git = (...args) => execFileSync(process.env.GIT_EXECUTABLE || 'git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try {
    git('init', '-q'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid');
    git('commit', '--allow-empty', '-qm', 'base'); const base = git('rev-parse', 'HEAD');
    mkdirSync(join(dir, 'release-notes/images'), { recursive: true });
    const illustrated = { ...note, images: ['release-notes/images/after.png'] };
    writeFileSync(join(dir, 'release-notes/fix.json'), JSON.stringify(illustrated));
    git('add', '.'); git('commit', '-qm', 'missing image'); process.chdir(dir);
    assert.throws(() => readNotes(base, git('rev-parse', 'HEAD')));
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=', 'base64');
    const path = join(dir, illustrated.images[0]); writeFileSync(path, png); git('add', '.'); git('commit', '-qm', 'image');
    assert.deepEqual(readNotes(base, git('rev-parse', 'HEAD')), [illustrated]);
    png.writeUInt32BE(10000, 16); writeFileSync(path, png); git('add', '.'); git('commit', '-qm', 'oversized dimensions');
    assert.throws(() => readNotes(base, git('rev-parse', 'HEAD')), /DIMENSIONS/);
    writeFileSync(path, 'not a screenshot'); git('add', '.'); git('commit', '-qm', 'bad png');
    assert.throws(() => readNotes(base, git('rev-parse', 'HEAD')), /INVALID_RELEASE_IMAGE/);
  } finally { process.chdir(cwd); rmSync(dir, { recursive: true, force: true }); }
});

test('ignores preview, failure and other repositories without API or send', async () => {
  for (const event of [
    { deployment: { ...deployment, environment: 'Preview' }, deployment_status: status },
    { deployment, deployment_status: { ...status, state: 'failure' } },
    { deployment, deployment_status: status, repository: { full_name: 'other/repo' } },
    { deployment, deployment_status: status, repository: { id: REPOSITORY_ID + 1, full_name: REPOSITORY } },
    { deployment, deployment_status: status, repository: { full_name: REPOSITORY } },
  ]) {
    const { options, records } = harness(); options.event = { repository: { id: REPOSITORY_ID, full_name: REPOSITORY }, ...event };
    options.github = () => { throw new Error('must not call'); };
    assert.ok((await notifyDeployment(options)).skipped); assert.equal(records.sent.length, 0);
  }
});

test('accepts the same repository through each organization and repository rename phase', async () => {
  for (const full_name of ['ByUs-FanPassport/ByUs', 'ByUs-FanPassport/kyaa', 'kyaa-io/ByUs', 'kyaa-io/kyaa']) {
    const { options, records } = harness(); options.event.repository.full_name = full_name;
    assert.equal((await notifyDeployment(options)).sent, true);
    assert.equal(records.sent.length, 1);
  }
});

test('resolves the trusted numeric repository again after GET 301 without following Location', async () => {
  const calls = []; let renamed = false;
  const github = createGithubClient({ token: 'test-token', fetcher: async (url, init) => {
    calls.push({ url, init });
    if (url === `https://api.github.com/repositories/${REPOSITORY_ID}`) return Response.json({ id: REPOSITORY_ID, full_name: REPOSITORY });
    if (!renamed && url === 'https://api.github.com/repos/kyaa-io/kyaa/deployments/1') {
      renamed = true;
      return new Response(null, { status: 301, headers: { location: 'https://evil.test/steal-token' } });
    }
    assert.equal(url, 'https://api.github.com/repos/kyaa-io/kyaa/deployments/1');
    return Response.json({ id: 1 });
  } });
  assert.deepEqual(await github('/deployments/1'), { id: 1 });
  assert.equal(calls.length, 4);
  assert.ok(calls.every(call => call.url.startsWith('https://api.github.com/') && call.init.redirect !== 'follow'));
});

test('rejects reused names and unknown canonical repositories before authenticated mutation', async () => {
  for (const repository of [{ id: REPOSITORY_ID + 1, full_name: REPOSITORY }, { id: REPOSITORY_ID, full_name: 'other/repo' }, ...['ByUs-FanPassport/ByUs', 'ByUs-FanPassport/kyaa', 'kyaa-io/ByUs'].map(full_name => ({ id: REPOSITORY_ID, full_name }))]) {
    const calls = [];
    const github = createGithubClient({ token: 'test-token', fetcher: async (url) => { calls.push(url); return Response.json(repository); } });
    await assert.rejects(github('/check-runs', { method: 'POST', body: {} }), /UNTRUSTED_REPOSITORY/);
    assert.deepEqual(calls, [`https://api.github.com/repositories/${REPOSITORY_ID}`]);
  }
});

test('never retries a GitHub mutation with an uncertain result', async () => {
  for (const timeout of [false, true]) {
    let mutations = 0;
    const github = createGithubClient({ token: 'test-token', fetcher: async (url) => {
      if (url.endsWith(`/repositories/${REPOSITORY_ID}`)) return Response.json({ id: REPOSITORY_ID, full_name: REPOSITORY });
      mutations++;
      if (timeout) throw new Error('timeout');
      return new Response(null, { status: 301 });
    } });
    await assert.rejects(github('/check-runs', { method: 'POST', body: {} }));
    assert.equal(mutations, 1);
  }
});

test('success receipt prevents repeated deployment events from sending again', async () => {
  const { options, records } = harness({ existing: receipt(deployment) });
  assert.equal((await notifyDeployment(options)).skipped, 'already_sent'); assert.equal(records.sent.length, 0);
});

test('current and prior uncertain receipts block automatic attempts', async () => {
  for (const config of [{ existing: receipt(deployment, 'action_required') }, { prior: { id: deployment.id - 1, sha: priorSha, creator: deployment.creator, receipt: receipt({ id: deployment.id - 1, sha: priorSha }, 'action_required') } }]) {
    const { options, records } = harness(config);
    await assert.rejects(notifyDeployment(options), /UNCERTAIN/); assert.equal(records.sent.length, 0);
  }
});

test('last sent notice is baseline; rejected prior notice stays in accumulated changes', async () => {
  for (const conclusion of ['success', 'failure']) {
    const prior = { id: deployment.id - 1, sha: priorSha, creator: deployment.creator }; prior.receipt = receipt(prior, conclusion);
    const { options, records } = harness({ prior }); await notifyDeployment(options);
    assert.equal(records.notes[0].base, conclusion === 'success' ? priorSha : BOOTSTRAP.sha);
  }
});

test('late event after a newer sent notice is skipped', async () => {
  const prior = { id: deployment.id + 1, sha: priorSha, creator: deployment.creator }; prior.receipt = receipt(prior);
  const { options, records } = harness({ prior });
  assert.equal((await notifyDeployment(options)).skipped, 'superseded_by_newer_notice'); assert.equal(records.sent.length, 0);
});

test('send timeout and receipt-write failure are uncertain; definitive rejection is retryable', async () => {
  for (const config of [{ sendError: new Error('timeout') }, { saveError: true }, { sendError: Object.assign(new Error('rejected'), { definitelyNotSent: true }) }]) {
    const { options, records } = harness(config);
    await assert.rejects(notifyDeployment(options));
    assert.equal(records.sent.length, 1);
    assert.equal(records.writes.at(-1).conclusion, config.sendError?.definitelyNotSent ? 'failure' : 'action_required');
  }
});


test('a definitive rejection can reuse its receipt without creation-only PATCH fields', async () => {
  const { options, records } = harness({ existing: receipt(deployment, 'failure') });
  await notifyDeployment(options);
  assert.deepEqual(Object.keys(records.writes[0]).sort(), ['details_url', 'output', 'status']);
  assert.equal(records.sent.length, 1);
});

test('a pre-send rejection preserves its specific cause instead of blaming Telegram', async () => {
  const { options, records } = harness({ sendError: Object.assign(new Error('rejected'), { definitelyNotSent: true, noticeCode: 'RECEIPT_NOT_RESERVED' }) });
  await assert.rejects(notifyDeployment(options), /RECEIPT_NOT_RESERVED/);
  assert.match(records.writes.at(-1).output.summary, /RECEIPT_NOT_RESERVED/);
});

test('redeploying an already announced revision makes no new claim or message', async () => {
  const { options, records } = harness(); options.notes = () => [];
  assert.equal((await notifyDeployment(options)).skipped, 'no_new_changes_to_announce');
  assert.equal(records.sent.length, 0); assert.equal(records.writes.length, 0);
});


test('receipt lookup reads later pages instead of sending a duplicate', async () => {
  const { options, records } = harness(); const original = options.github;
  options.github = async (path, init) => {
    if (path.startsWith(`/commits/${sha}/`)) return { check_runs: path.endsWith('page=1') ? Array.from({length:100}, (_, id) => ({id, name: CHECK_NAME, external_id: String(id), app: {slug:'github-actions'}})) : [receipt(deployment)] };
    return original(path, init);
  };
  assert.equal((await notifyDeployment(options)).skipped, 'already_sent');
  assert.equal(records.sent.length, 0);
});

test('identical completed delivery receipts never resend and remain a valid baseline', async () => {
  for (const current of [true, false]) {
    const candidate = current ? deployment : { id: deployment.id - 1, sha: priorSha, creator: deployment.creator };
    const summary = JSON.stringify({ messageId: 448, messageIds: [448, 449], chatId: -5187701508, deploymentId: candidate.id });
    const checks = [1, 2].map(id => ({ ...receipt(candidate), id, output: { summary } }));
    const { options, records } = harness(current ? {} : { prior: candidate }); const original = options.github;
    options.github = (path, init) => path.startsWith(`/commits/${candidate.sha}/`) ? { check_runs: checks } : original(path, init);
    const result = await notifyDeployment(options);
    assert.equal(records.sent.length, current ? 0 : 1);
    if (current) assert.equal(result.skipped, 'already_sent');
    else assert.equal(records.notes[0].base, priorSha);
  }
});

test('conflicting, uncertain or malformed duplicate receipts still block every send', async () => {
  const delivery = { messageId: 448, messageIds: [448, 449], chatId: -5187701508, deploymentId: deployment.id };
  for (const change of [
    { conclusion: 'action_required' }, { conclusion: 'failure' }, { status: 'in_progress' },
    { output: { summary: JSON.stringify({ ...delivery, messageId: 450 }) } },
  ]) {
    const checks = [receipt(deployment), { ...receipt(deployment), ...change }].map(check => ({ output: { summary: JSON.stringify(delivery) }, ...check }));
    const { options, records } = harness(); const original = options.github;
    options.github = (path, init) => path.startsWith(`/commits/${sha}/`) ? { check_runs: checks } : original(path, init);
    await assert.rejects(notifyDeployment(options), /MULTIPLE_NOTICE_RECEIPTS_REQUIRE_REVIEW/);
    assert.equal(records.sent.length, 0); assert.equal(records.writes.length, 0);
  }
  for (const summary of [undefined, 'not json', '{}', JSON.stringify({ ...delivery, chatId: 1 }), JSON.stringify({ ...delivery, messageId: 0 }), JSON.stringify({ ...delivery, deploymentId: 1 }), JSON.stringify({ ...delivery, messageIds: [449] })]) {
    const checks = [1, 2].map(id => ({ ...receipt(deployment), id, output: { summary } }));
    const { options, records } = harness(); const original = options.github;
    options.github = (path, init) => path.startsWith(`/commits/${sha}/`) ? { check_runs: checks } : original(path, init);
    await assert.rejects(notifyDeployment(options), /MULTIPLE_NOTICE_RECEIPTS_REQUIRE_REVIEW/);
    assert.equal(records.sent.length, 0); assert.equal(records.writes.length, 0);
  }
});


function waveHarness(config = {}) {
 const {options, records} = harness(config);
 const waveDeployment = {...deployment, id: WAVE_BOOTSTRAP.id + 3, environment: config.environment ?? deployment.environment};
 const waveStatus = {...status, environment: waveDeployment.environment, environment_url: 'https://kyaawave-release-sallylab.vercel.app'};
 options.event = {...options.event, deployment: waveDeployment, deployment_status: waveStatus};
 options.assertOnMain = () => { throw new Error('wave must not use main ancestry'); };
 options.assertOnWave = value => { assert.equal(value, sha); records.waveAncestry = true; };
 const original = options.github;
 options.github = (path, init) => {
  if (!init && path === `/deployments/${waveDeployment.id}`) return waveDeployment;
  if (!init && path.includes('/statuses?')) return [waveStatus];
  if (!init && path.startsWith('/deployments?')) return [waveDeployment, ...(config.prior ? [{environment:"Production",...config.prior}] : []), WAVE_BOOTSTRAP];
  return original(path, init);
 };
 return {options, records, waveDeployment};
}

test('wave uses its source branch, separate receipt and bootstrap, and the real wave link', async () => {
 const {options, records} = waveHarness();
 assert.equal((await notifyDeployment(options)).sent, true);
 assert.equal(records.waveAncestry, true);
 assert.equal(records.writes[0].name, WAVE_CHECK_NAME);
 assert.equal(records.notes[0].base, WAVE_BOOTSTRAP.sha);
 assert.equal(records.sent[0].site, 'wave');
 assert.match(records.sent[0].text, /^✅ kyaa wave 수정사항/);
 assert.match(records.sent[0].text, /https:\/\/kyaawave.com\/notifications/);
 assert.doesNotMatch(records.sent[0].text, /https:\/\/kyaa.io/);
 for(const url of ['http://kyaawave-release-sallylab.vercel.app','https://kyaawave-release-sallylab.vercel.app.evil.test','https://kyaa-release-sallylab.vercel.app','https://evil.test/kyaawave-release-sallylab.vercel.app']) assert.equal(isWaveDeployment({environment_url:url}),false);
});

test('wave duplicate and uncertain receipts retain the same no-resend protections', async () => {
 const candidate = {...deployment, id: WAVE_BOOTSTRAP.id + 3};
 for(const conclusion of ['success','action_required']) {
  const existing = {...receipt(candidate,conclusion),name:WAVE_CHECK_NAME};
  const {options,records} = waveHarness({existing});
  if(conclusion === 'success') assert.equal((await notifyDeployment(options)).skipped,'already_sent');
  else await assert.rejects(notifyDeployment(options),/UNCERTAIN/);
  assert.equal(records.sent.length,0);
 }
});

test('each site ignores the other site receipt when choosing its last sent baseline', async () => {
 const prior = {id:WAVE_BOOTSTRAP.id+1,sha:priorSha,creator:deployment.creator};
 for(const name of [CHECK_NAME,WAVE_CHECK_NAME]) {
  prior.receipt = {...receipt(prior),name};
  const {options,records} = waveHarness({prior});
  await notifyDeployment(options);
  assert.equal(records.notes[0].base,name===WAVE_CHECK_NAME?priorSha:WAVE_BOOTSTRAP.sha);
 }
 const corePrior = {id:deployment.id-1,sha:priorSha,creator:deployment.creator};
 corePrior.receipt = {...receipt(corePrior,'action_required'),name:WAVE_CHECK_NAME};
 const {options,records} = harness({prior:corePrior});
 await notifyDeployment(options);
 assert.equal(records.notes[0].base,BOOTSTRAP.sha);
});


test('legacy and named production environments require the same trusted success environment', () => {
 for(const environment of ['Production','Production – kyaa','Production – kyaawave']) {
  assert.equal(eligibleDeployment({...deployment,environment},{...status,environment}),true);
  assert.equal(eligibleDeployment({...deployment,environment},{...status,environment:'Preview'}),false);
 }
 for(const environment of ['Preview','Production – other','Production - kyaawave']) assert.equal(eligibleDeployment({...deployment,environment},{...status,environment}),false);
});


test('named deployments retain legacy and named sent baselines across mixed Preview history', async () => {
 for(const wave of [false,true])for(const legacy of [false,true]) {
  const environment=wave?'Production – kyaawave':'Production – kyaa';
  const prior={id:(wave?WAVE_BOOTSTRAP.id:BOOTSTRAP.id)+1,sha:priorSha,creator:deployment.creator,environment:legacy?'Production':environment};
  prior.receipt={...receipt(prior),name:wave?WAVE_CHECK_NAME:CHECK_NAME};
  const {options,records}=wave?waveHarness({prior,environment}):harness({prior});
  const current={...options.event.deployment,environment};
  const currentStatus={...options.event.deployment_status,environment};
  options.event={...options.event,deployment:current,deployment_status:currentStatus};
  const original=options.github;
  options.github=(path,init)=>{
   if(!init && path===`/deployments/${current.id}`)return current;
   if(!init && path.includes('/statuses?'))return [currentStatus];
   if(!init && path.startsWith('/deployments?')) {
    assert.ok(!path.includes('environment='),'old and new production names must share history');
    return [{...current,id:current.id+1,sha:'d'.repeat(40),environment:'Preview'},current,prior,BOOTSTRAP];
   }
   assert.ok(!path.startsWith(`/commits/${'d'.repeat(40)}/`),'Preview must be skipped without reading its receipts');
   return original(path,init);
  };
  assert.equal((await notifyDeployment(options)).sent,true);
  assert.equal(records.notes[0].base,priorSha);
 }
});

test('AWS notices require the exact trusted production workflow and the public release SHA', async () => {
  const { eligibleAwsDeployment, verifyAwsNotice } = await import('./deployment-notices.mjs');
  const aws = { ...deployment, environment: 'AWS production', creator: { login: 'github-actions[bot]' }, payload: { provider:'aws',schemaVersion:1,environment:'prod',sourceSha:sha,imageDigest:`sha256:${'a'.repeat(64)}`,sourceRunId:123,workflowRunId:124,workflowPath:'.github/workflows/aws-platform.yml',publicLive:true } };
  const success = { ...status, environment: aws.environment, creator: aws.creator, log_url:`https://github.com/${REPOSITORY}/actions/runs/124` };
  assert(eligibleAwsDeployment(aws,success)); assert(!eligibleDeployment(aws,success));
  for(const payload of [{...aws.payload,publicLive:false},{...aws.payload,environment:'staging'},{...aws.payload,workflowPath:'.github/workflows/other.yml'}])assert(!eligibleAwsDeployment({...aws,payload},success));
  const run={id:124,path:aws.payload.workflowPath,head_branch:'main',head_sha:sha,event:'workflow_dispatch',status:'in_progress',repository:{id:REPOSITORY_ID,full_name:REPOSITORY}};
  await verifyAwsNotice(aws,success,async()=>run,async()=>Response.json({status:'ok',revision:sha}));
  await assert.rejects(verifyAwsNotice(aws,success,async()=>({...run,head_branch:'feature'}),async()=>Response.json({status:'ok',revision:sha})),/UNTRUSTED/);
  await assert.rejects(verifyAwsNotice(aws,success,async()=>run,async()=>Response.json({status:'ok',revision:priorSha})),/NOT_LIVE/);
});

test('AWS cutover announces only changes after the verified live release and retains delivery receipts', async () => {
 const deployment={id:AWS_BOOTSTRAP.id+1,sha,environment:'AWS production',creator:{login:'github-actions[bot]'},payload:{provider:'aws',schemaVersion:1,environment:'prod',sourceSha:sha,imageDigest:`sha256:${'a'.repeat(64)}`,sourceRunId:123,workflowRunId:124,workflowPath:'.github/workflows/aws-platform.yml',publicLive:true}};
 const status={state:'success',environment:deployment.environment,creator:deployment.creator,log_url:`https://github.com/${REPOSITORY}/actions/runs/124`,created_at:'2026-10-26T10:20:00Z'};
 const event={repository:{id:REPOSITORY_ID,full_name:REPOSITORY},deployment,deployment_status:status};
 const calls=[];let sent=0;let stored;
 const options={event,assertOnMain:()=>{},runUrl:status.log_url,fetcher:async()=>Response.json({status:'ok',revision:sha}),notes:(base,head)=>{calls.push({base,head});return[note];},send:async()=>{sent++;return{messageId:77,chatId:-5187701508};},github:async(path,init)=>{
  if(init){if(init.body.conclusion==='success')stored={...receipt(deployment),output:init.body.output};return{id:99};}
  if(path===`/deployments/${deployment.id}`)return deployment;
  if(path.includes('/statuses?'))return[status];
  if(path==='/actions/runs/124')return{id:124,path:deployment.payload.workflowPath,head_branch:'main',head_sha:sha,event:'workflow_dispatch',status:'in_progress',repository:event.repository};
  if(path.startsWith('/commits/'))return{check_runs:stored?[stored]:[]};
  if(path.startsWith('/deployments?'))return[deployment,AWS_BOOTSTRAP];
  throw Error(path);
 }};
 assert.equal((await notifyDeployment(options)).sent,true);
 assert.deepEqual(calls,[{base:AWS_BOOTSTRAP.sha,head:sha}]);
 assert.deepEqual(await notifyDeployment(options),{skipped:'already_sent'});assert.equal(sent,1);
 await assert.rejects(notifyDeployment({...options,event:{...event,deployment:{...deployment,payload:{}}}}),/UNTRUSTED_AWS_DEPLOYMENT/);
});

test('accumulated notices can use one caption per album image without dropping changes',()=>{
 const notes=[{changes:Array.from({length:5},(_,i)=>`${i}. ${'변경 안내입니다. '.repeat(20)}`),path:'/gggi',images:['release-notes/images/a.png','release-notes/images/b.png']}];
 const text=formatNotice(notes,new Date().toISOString());assert(text.length>1024);assert(text.length<=2048);
 for(const change of notes[0].changes)assert(text.includes(change));
 assert.throws(()=>formatNotice([{...notes[0],images:['release-notes/images/a.png']}],new Date().toISOString()),/TOO_LONG/);
});

test('backlog batches preserve every note and image within Telegram limits', async () => {
  const { noticeBatches } = await import('./deployment-notices.mjs');
  const notes = Array.from({ length: 13 }, (_, i) => ({ changes: [`누적 변경 ${i}번의 안내 내용을 확인할 수 있어요.`], path: `/page-${i}`, images: [`release-notes/images/screen-${i}.png`] }));
  const batches = noticeBatches(notes, status.created_at);
  assert.equal(batches.length, 2);
  assert.equal(batches.flatMap(batch => batch.images).length, 13);
  notes.forEach(note => assert.equal(batches.filter(batch => batch.text.includes(note.changes[0])).length, 1));
  batches.forEach(batch => assert.ok(batch.images.length <= 10 && batch.text.length <= Math.min(3900, 1024 * batch.images.length)));
  const { options, records } = harness();
  options.notes = () => notes;
  await notifyDeployment(options);
  assert.equal(records.sent.length, 2);
  assert.equal(records.writes.at(-1).conclusion, 'success');
  assert.equal(JSON.parse(records.writes.at(-1).output.summary).delivered.length, 2);
});

test('partial batch rejection never becomes retryable and preserves delivered message IDs', async () => {
  const { options, records } = harness();
  options.notes = () => Array.from({ length: 11 }, (_, i) => ({ ...note, images: [`release-notes/images/screen-${i}.png`] }));
  let calls = 0;
  options.send = async () => {
    if (++calls === 2) throw Object.assign(new Error('rejected'), { definitelyNotSent: true, noticeCode: 'TELEGRAM_NOTICE_REJECTED' });
    return { messageId: 77, messageIds: [77,78], chatId: -5187701508 };
  };
  await assert.rejects(notifyDeployment(options), /NOTICE_DELIVERY_UNCERTAIN/);
  assert.equal(records.writes.at(-1).conclusion, 'action_required');
  assert.deepEqual(JSON.parse(records.writes.at(-1).output.summary).delivered[0].messageIds, [77,78]);
});

test('transport diagnostics retain safe codes without assuming an HTML error is unsent', async () => {
  const { sendNoticeRequest } = await import('./deployment-notices.mjs');
  await assert.rejects(sendNoticeRequest({}, 'secret', async () => new Response('<html>private</html>', { status: 403 })), error => error.noticeCode === 'NOTICE_HTTP_403_NOT_JSON' && !error.definitelyNotSent && !error.message.includes('private'));
  await assert.rejects(sendNoticeRequest({}, 'secret', async () => Response.json({error:{code:'TELEGRAM_NOTICE_REJECTED'}}, {status:502})), error => error.noticeCode === 'TELEGRAM_NOTICE_REJECTED' && error.definitelyNotSent);
  await assert.rejects(sendNoticeRequest({}, 'secret', async () => { throw new Error('token=secret'); }), error => error.noticeCode === 'NOTICE_TRANSPORT_FAILED' && !error.message.includes('secret'));
});

test('a verification failure keeps its step and status, sanitized, and still counts as not sent', async () => {
  const { sendNoticeRequest } = await import('./deployment-notices.mjs');
  const failure = error => sendNoticeRequest({}, 'secret', async () => Response.json({ error }, { status: 503 }));
  await assert.rejects(failure({ code: 'DEPLOYMENT_VERIFICATION_UNAVAILABLE', step: 'receipt', kind: 'http', status: 404, rateLimited: false }),
    error => error.noticeCode === 'DEPLOYMENT_VERIFICATION_UNAVAILABLE' && error.definitelyNotSent === true &&
      JSON.stringify(error.noticeDetail) === JSON.stringify({ step: 'receipt', kind: 'http', status: 404, rateLimited: false }));
  await assert.rejects(failure({ code: 'TELEGRAM_OPERATOR_UNAVAILABLE', step: 'env', errorName: 'EnvironmentValidationError' }),
    error => error.definitelyNotSent === true && JSON.stringify(error.noticeDetail) === JSON.stringify({ step: 'env', errorName: 'EnvironmentValidationError' }));
  // Anything that is not a short word or a plausible HTTP status is dropped; other codes carry no detail.
  await assert.rejects(failure({ code: 'DEPLOYMENT_VERIFICATION_UNAVAILABLE', step: 'Bearer ghp_x y', kind: { a: 1 }, status: 9999, rateLimited: 'yes', url: 'https://x' }), error => error.noticeDetail === undefined);
  await assert.rejects(failure({ code: 'TELEGRAM_NOTICE_REJECTED', step: 'receipt' }), error => error.noticeDetail === undefined);
});

test('a second lookup after a 404 is kept in the failure detail and in the delivered summary, sanitized', async () => {
  const { sendNoticeRequest } = await import('./deployment-notices.mjs');
  await assert.rejects(sendNoticeRequest({}, 'secret', async () => Response.json({ error: { code: 'DEPLOYMENT_VERIFICATION_UNAVAILABLE', step: 'receipt', kind: 'http', status: 404, rateLimited: false, retried: true } }, { status: 503 })),
    error => JSON.stringify(error.noticeDetail) === JSON.stringify({ step: 'receipt', kind: 'http', status: 404, rateLimited: false, retried: true }));
  await assert.rejects(sendNoticeRequest({}, 'secret', async () => Response.json({ error: { code: 'DEPLOYMENT_VERIFICATION_UNAVAILABLE', step: 'receipt', retried: 'yes' } }, { status: 503 })),
    error => JSON.stringify(error.noticeDetail) === JSON.stringify({ step: 'receipt' }));
  const sent = await sendNoticeRequest({}, 'secret', async () => Response.json({ ok: true, messageId: 5, chatId: -5187701508, lookupRetried: [{ step: 'receipt', status: 404, url: 'https://x' }, { step: 'Bearer x y', status: 404 }, { step: 'deployment', status: 9999 }] }));
  assert.deepEqual(sent.lookupRetried, [{ step: 'receipt', status: 404 }]);
  assert.equal((await sendNoticeRequest({}, 'secret', async () => Response.json({ ok: true, messageId: 5, chatId: -5187701508 }))).lookupRetried, undefined);
  const { options, records } = harness();
  options.send = async () => ({ messageId: 5, chatId: -5187701508, lookupRetried: [{ step: 'receipt', status: 404 }] });
  await notifyDeployment(options);
  const summary = JSON.parse(records.writes.at(-1).output.summary);
  assert.deepEqual(summary.delivered[0].lookupRetried, [{ step: 'receipt', status: 404 }]);
});

test('the receipt summary of a not-sent verification failure carries the detail', async () => {
  const detail = { step: 'receipt', kind: 'http', status: 404, rateLimited: false };
  const { options, records } = harness({ sendError: Object.assign(new Error('rejected'), { definitelyNotSent: true, noticeCode: 'DEPLOYMENT_VERIFICATION_UNAVAILABLE', noticeDetail: detail }) });
  await assert.rejects(notifyDeployment(options), /DEPLOYMENT_VERIFICATION_UNAVAILABLE/);
  const summary = JSON.parse(records.writes.at(-1).output.summary);
  assert.equal(records.writes.at(-1).conclusion, 'failure');
  assert.equal(summary.reason, 'DEPLOYMENT_VERIFICATION_UNAVAILABLE');
  assert.deepEqual(summary.detail, detail);
});

const waveAws = { ...deployment, id: WAVE_BOOTSTRAP.id + 10, environment: 'AWS wave production', creator: { login: 'github-actions[bot]' }, payload: { provider:'aws',schemaVersion:1,environment:'prod',site:'wave',sourceSha:sha,artifactDigest:`sha256:${'a'.repeat(64)}`,workflowRunId:125,workflowPath:'.github/workflows/kyaawave-aws.yml',publicLive:true } };
const waveAwsStatus = { ...status, environment:waveAws.environment,creator:waveAws.creator,environment_url:'https://kyaawave.com',log_url:`https://github.com/${REPOSITORY}/actions/runs/125` };
const waveAwsRun = {id:125,repository:{id:REPOSITORY_ID,full_name:REPOSITORY},path:waveAws.payload.workflowPath,head_branch:'codex/kyaawave-homepage-20261018',head_sha:sha,event:'push',status:'in_progress'};
const waveMarker = {schemaVersion:1,sourceSha:sha,artifactDigest:waveAws.payload.artifactDigest};
test('AWS Wave verifies exact payload, Actions source, and public artifact independently', async () => {
 const {eligibleAwsWaveDeployment,verifyAwsNotice}=await import('./deployment-notices.mjs');
 assert(eligibleAwsWaveDeployment(waveAws,waveAwsStatus)); assert(isWaveDeployment(waveAwsStatus));
 for(const payload of [{...waveAws.payload,site:'kyaa'},{...waveAws.payload,sourceSha:priorSha},{...waveAws.payload,artifactDigest:'bad'},{...waveAws.payload,workflowPath:'.github/workflows/aws-platform.yml'},{...waveAws.payload,extra:true}]) assert(!eligibleAwsWaveDeployment({...waveAws,payload},waveAwsStatus));
 for(const change of [{environment_url:'https://kyaawave.com/'},{creator:{login:'vercel[bot]'}},{environment:'AWS production'},{log_url:'https://evil.test'}]) assert(!eligibleAwsWaveDeployment(waveAws,{...waveAwsStatus,...change}));
 await verifyAwsNotice(waveAws,waveAwsStatus,async()=>waveAwsRun,async(url,init)=>{assert.equal(url,'https://kyaawave.com/.well-known/kyaa-wave-release.json');assert.equal(init.cache,'no-store');assert.equal(init.redirect,'error');return Response.json(waveMarker);});
 for(const change of [{path:'other.yml'},{head_branch:'main'},{head_sha:priorSha},{repository:{id:1,full_name:REPOSITORY}},{status:'completed',conclusion:'failure'}]) await assert.rejects(verifyAwsNotice(waveAws,waveAwsStatus,async()=>({...waveAwsRun,...change}),async()=>Response.json(waveMarker)),/UNTRUSTED/);
 for(const change of [{sourceSha:priorSha},{artifactDigest:`sha256:${'b'.repeat(64)}`},{schemaVersion:2}]) await assert.rejects(verifyAwsNotice(waveAws,waveAwsStatus,async()=>waveAwsRun,async()=>Response.json({...waveMarker,...change})),/NOT_LIVE/);
});
test('AWS Wave keeps Vercel and second AWS sent baselines without replay and blocks uncertain receipts', async () => {
 for(const aws of [false,true]) {
  const prior={id:waveAws.id-1,sha:priorSha,environment:aws?waveAws.environment:'Production – kyaawave',creator:aws?waveAws.creator:deployment.creator,...(aws?{payload:{...waveAws.payload,sourceSha:priorSha}}:{})};
  const priorReceipt={...receipt(prior),name:WAVE_CHECK_NAME};
  const {options,records}=waveHarness({prior:{...prior,receipt:priorReceipt}});
  options.event={...options.event,deployment:waveAws,deployment_status:waveAwsStatus};
  options.fetcher=async()=>Response.json(waveMarker);
  const original=options.github;
  options.github=async(path,init)=>{
   if(!init&&path===`/deployments/${waveAws.id}`)return waveAws;
   if(!init&&path.includes('/statuses?'))return[waveAwsStatus];
   if(!init&&path==='/actions/runs/125')return waveAwsRun;
   if(!init&&path.startsWith('/deployments?'))return[waveAws,prior,WAVE_BOOTSTRAP];
   return original(path,init);
  };
  assert.equal((await notifyDeployment(options)).sent,true); assert.equal(records.notes[0].base,priorSha);assert.equal(records.sent[0].site,'wave');assert.equal(records.writes[0].name,WAVE_CHECK_NAME);
  priorReceipt.conclusion='action_required';
  await assert.rejects(notifyDeployment(options),/PRIOR_NOTICE_DELIVERY_UNCERTAIN/);assert.equal(records.sent.length,1);
 }
});

test('summary-superseded deployment is never resent and must reference a confirmed summary',async()=>{
 for(const confirmed of [true,false]){
  const source=receipt(deployment,'neutral');
  source.output={summary:JSON.stringify({replacedBySummary:{planHash:'a'.repeat(64),deploymentId:deployment.id+1,receiptId:12345,messageId:88,chatId:-5187701508,suppressedBatches:25}})};
  const {options,records}=harness({existing:source}),original=options.github;
  options.github=async(path,init)=>path==='/check-runs/12345'?{id:12345,name:CHECK_NAME,app:{slug:'github-actions'},external_id:String(deployment.id+1),status:'completed',conclusion:confirmed?'success':'action_required',output:{summary:JSON.stringify({planHash:'a'.repeat(64),replacesSourceReceiptId:source.id,messageId:88,chatId:-5187701508})}}:original(path,init);
  if(confirmed)assert.deepEqual(await notifyDeployment(options),{skipped:'already_superseded_by_summary'});
  else await assert.rejects(notifyDeployment(options),/SUMMARY_REPLACEMENT_NOT_CONFIRMED/);
  assert.equal(records.sent.length,0);
 }
});
test('later automatic notice starts after the delivered summary and same deployment is skipped',async()=>{
 const existing=receipt(deployment);existing.output={summary:JSON.stringify({text:'[운영] 요약',messageId:88,chatId:-5187701508})};
 const same=harness({existing});assert.deepEqual(await notifyDeployment(same.options),{skipped:'already_sent'});assert.equal(same.records.sent.length,0);
 const prior={id:deployment.id-1,sha:priorSha,creator:{login:'vercel[bot]'}};prior.receipt=receipt(prior);prior.receipt.output=existing.output;
 const next=harness({prior});await notifyDeployment(next.options);assert.equal(next.records.notes[0].base,priorSha);assert.equal(next.records.sent.length,1);
});

test('held notes skip the production room until their hold is removed, while DEV still reads them', () => {
  const cwd = process.cwd(), dir = mkdtempSync(join(tmpdir(), 'byus-notice-hold-'));
  const git = (...args) => execFileSync(process.env.GIT_EXECUTABLE || 'git', args, { cwd: dir, encoding: 'utf8' }).trim();
  const held = { changes: ['찐팬 100 배너를 홈에 넣었어요.'], path: '/' };
  const later = { changes: ['알림 목록 글자를 키웠어요.'], path: '/notifications' };
  const write = (file, value) => writeFileSync(join(dir, file), typeof value === 'string' ? value : JSON.stringify(value));
  try {
    git('init', '-q'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid');
    git('commit', '--allow-empty', '-qm', 'base'); const base = git('rev-parse', 'HEAD');
    mkdirSync(join(dir, 'release-notes')); mkdirSync(join(dir, 'scripts'));
    write('release-notes/a-fix.json', note); write('release-notes/b-jjinfan.json', held);
    write(NOTICE_HOLDS_PATH, { jjinfan: ['release-notes/b-jjinfan.json'] });
    git('add', '.'); git('commit', '-qm', 'hold'); const holding = git('rev-parse', 'HEAD');
    process.chdir(dir);
    assert.deepEqual(productionNotes(base, holding), [note]);
    assert.deepEqual(readNotes(base, holding), [note, held]);
    assert.deepEqual([...heldNoteFiles(holding)], ['release-notes/b-jjinfan.json']);
    assert.deepEqual([...heldNoteFiles(base)], []);
    write('release-notes/c-later.json', later); git('add', '.'); git('commit', '-qm', 'still held'); const stillHeld = git('rev-parse', 'HEAD');
    assert.deepEqual(productionNotes(holding, stillHeld), [later]);
    rmSync(join(dir, NOTICE_HOLDS_PATH)); write('release-notes/d-release.json', { changes: ['찐팬 100 챌린지를 열었어요.'], path: '/' });
    git('add', '-A'); git('commit', '-qm', 'release hold'); const released = git('rev-parse', 'HEAD');
    assert.deepEqual(productionNotes(stillHeld, released), [held, { changes: ['찐팬 100 챌린지를 열었어요.'], path: '/' }]);
    assert.deepEqual(productionNotes(base, released).length, 4);
    write(NOTICE_HOLDS_PATH, { jjinfan: ['release-notes/missing.json'] }); write('release-notes/e-typo.json', later);
    git('add', '.'); git('commit', '-qm', 'typo'); const typo = git('rev-parse', 'HEAD');
    assert.throws(() => productionNotes(released, typo), /HELD_NOTE_NOT_FOUND/);
    for (const holds of [[], { jjinfan: [] }, { Bad: ['release-notes/a-fix.json'] }, { jjinfan: ['release-notes/a-fix.json', 'release-notes/a-fix.json'] }]) {
      write(NOTICE_HOLDS_PATH, holds); git('add', '.'); git('commit', '-qm', 'bad');
      assert.throws(() => heldNoteFiles(git('rev-parse', 'HEAD')), /INVALID_NOTICE_HOLDS/);
    }
  } finally { process.chdir(cwd); rmSync(dir, { recursive: true, force: true }); }
});

test('new Chemi notices require the chemi-tab hold by filename or route', () => {
  const cwd = process.cwd(), dir = mkdtempSync(join(tmpdir(), 'chemi-notice-'));
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  try {
    process.chdir(dir);
    git('init', '-q');
    git('config', 'user.name', 'Test');
    git('config', 'user.email', 'test@example.invalid');
    git('commit', '--allow-empty', '-qm', 'base');
    mkdirSync('scripts');
    mkdirSync('release-notes');
    for (const [filename, path] of [['chemi-news', '/'], ['reading', '/chemi/star'], ['home', '/chemi']]) {
      const base = git('rev-parse', 'HEAD');
      const file = 'release-notes/' + filename + '.json';
      writeFileSync(file, JSON.stringify({ ...note, path }));
      git('add', file);
      git('commit', '-qm', 'add notice');
      assert.throws(() => checkNotes(base, git('rev-parse', 'HEAD')), /CHEMI_NOTICE_HOLD_REQUIRED/);
      writeFileSync(NOTICE_HOLDS_PATH, JSON.stringify({ 'chemi-tab': [file] }));
      git('add', NOTICE_HOLDS_PATH);
      git('commit', '-qm', 'hold notice');
      assert.deepEqual(checkNotes(base, git('rev-parse', 'HEAD')), [{ ...note, path }]);
    }
  } finally {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('production notices default to the hold-aware note reader and the repository hold list resolves', () => {
  assert.match(notifyDeployment.toString(), /notes = productionNotes/);
  heldNoteFiles(execFileSync(process.env.GIT_EXECUTABLE || 'git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim());
});

test('DEV and production use the same disclosure for old and new notes', async () => {
  const { devNoticeBatches } = await import('./dev-deployment-notices.mjs');
  const current = '예시 데이터로 만든 확인용 화면입니다.';
  const legacy = '예시 데이터로 만든 로컬 화면입니다.';
  const notes = [legacy, current].map(change => ({ ...note, changes: [change] }));
  const messages = [formatNotice(notes, status.created_at), ...devNoticeBatches(notes, status.created_at).map(batch => batch.text)];
  for (const message of messages) {
    assert.equal(message.split(current).length - 1, 1);
    assert.ok(!message.includes(legacy));
  }
});

// Resuming a partially delivered notice: the operator names the messages that reached the room, only the rest is sent.
const resumeNotes = Array.from({ length: 25 }, (_, i) => ({ changes: [`이어 보내기 시험 ${i}번 화면의 여백을 맞췄어요.`], path: `/resume-${i}`, images: [`release-notes/images/resume-${i}.png`] }));
const resumeEvidence = 'Inspected room -5187701508 at 16:20. Messages 5886-5909 are the first two notice albums; nothing newer is from this deployment.';
async function resumeCase({ summary, conclusion = 'action_required', notes = resumeNotes, sendError, messageIds = '5886-5909', evidence = resumeEvidence, base } = {}) {
  const { noticeBatches } = await import('./deployment-notices.mjs');
  const planned = noticeBatches(resumeNotes, status.created_at, 'kyaa');
  assert.equal(planned.length, 3);
  const deliveredFirstTwo = [
    { ...planned[0], messageId: 5886, messageIds: Array.from({ length: 10 }, (_, i) => 5886 + i) },
    { ...planned[1], messageId: 5900, messageIds: Array.from({ length: 10 }, (_, i) => 5900 + i) },
  ];
  const prior = { deploymentId: deployment.id, ...(base ? { base } : {}), delivered: deliveredFirstTwo, batchCount: 3, reason: 'TELEGRAM_NOTICE_REJECTED' };
  const existing = { ...receipt(deployment, conclusion), output: { summary: summary ?? JSON.stringify(prior) } };
  const { options, records } = harness({ existing });
  options.notes = () => notes;
  if (sendError) options.send = async body => { records.sent.push(body); throw sendError; };
  else options.send = async body => { records.sent.push(body); return { messageId: 6000, messageIds: Array.from({ length: body.images.length }, (_, i) => 6000 + i), chatId: -5187701508 }; };
  options.resume = { messageIds, evidence };
  return { options, records, planned, deliveredFirstTwo };
}

test('resume sends only the batches after the inspected delivered ones and keeps their message IDs', async () => {
  const { options, records, planned } = await resumeCase();
  const result = await notifyDeployment(options);
  assert.equal(result.sent, true);
  assert.deepEqual(records.sent.map(body => body.text), [planned[2].text]);
  assert.deepEqual(records.sent[0].images, planned[2].images);
  assert.equal(records.writes[0].status, 'in_progress');
  assert.equal(JSON.parse(records.writes[0].output.summary).delivered.length, 2);
  const done = records.writes.at(-1);
  assert.equal(done.conclusion, 'success');
  const summary = JSON.parse(done.output.summary);
  assert.equal(summary.delivered.length, 3);
  assert.equal(summary.messageIds.length, 25);
  assert.deepEqual(summary.messageIds.slice(0, 2), [5886, 5887]);
  assert.equal(summary.resumedAfter, 2);
  assert.equal(summary.inspectionEvidence, resumeEvidence);
  // The same receipt is now a normal sent receipt: a repeat event neither resends nor resumes.
  assert.equal(records.sent.length, 1);
});

test('resume accepts single IDs and several ranges when they cover every recorded message', async () => {
  const ids = ['5886-5895 5900-5909', '5886, 5887, 5888, 5889, 5890, 5891, 5892, 5893, 5894, 5895, 5900-5909'];
  for (const messageIds of ids) {
    const { options, records } = await resumeCase({ messageIds });
    await notifyDeployment(options);
    assert.equal(records.sent.length, 1);
  }
});

test('resume refuses message IDs that do not match the receipt before any write or send', async () => {
  for (const messageIds of ['5886-5895', '5886-5910', '5885-5909', '5886-5909 7000', '5900-5909 5886', '', 'abc', '5909-5886', '1-99999']) {
    const { options, records } = await resumeCase({ messageIds });
    await assert.rejects(notifyDeployment(options), /RESUME_MESSAGE_IDS/);
    assert.equal(records.sent.length, 0); assert.equal(records.writes.length, 0);
  }
});

test('resume needs inspection evidence and a partial action_required receipt for the same plan', async () => {
  const cases = [
    [{ evidence: 'short' }, /ROOM_INSPECTION_EVIDENCE_REQUIRED/],
    [{ conclusion: 'failure' }, /RESUME_RECEIPT_NOT_PARTIAL/],
    [{ summary: 'Inspect the room' }, /RESUME_RECEIPT_NOT_PARTIAL/],
    [{ summary: JSON.stringify({ delivered: [], batchCount: 3 }) }, /RESUME_RECEIPT_NOT_PARTIAL/],
    [{ base: 'd'.repeat(40) }, /RESUME_BASE_CHANGED/],
    [{ notes: resumeNotes.map((n, i) => (i === 0 ? { ...n, changes: ['바뀐 첫 번째 안내 문장이에요, 다시 확인해 주세요.'] } : n)) }, /RESUME_BATCHES_CHANGED/],
    [{ notes: resumeNotes.slice(0, 20) }, /RESUME_RECEIPT_NOT_PARTIAL/],
  ];
  for (const [config, error] of cases) {
    const { options, records } = await resumeCase(config);
    await assert.rejects(notifyDeployment(options), error);
    assert.equal(records.sent.length, 0); assert.equal(records.writes.length, 0);
  }
});

test('resume does nothing for a sent or missing receipt and never turns a plain uncertain receipt into a resend', async () => {
  const sent = await resumeCase({ conclusion: 'success' });
  assert.equal((await notifyDeployment(sent.options)).skipped, 'already_sent');
  assert.equal(sent.records.sent.length, 0);
  const fresh = harness();
  fresh.options.resume = { messageIds: '5886', evidence: resumeEvidence };
  await assert.rejects(notifyDeployment(fresh.options), /RESUME_RECEIPT_NOT_PARTIAL/);
  assert.equal(fresh.records.sent.length, 0);
  // Without `resume` the same receipt still blocks.
  const blocked = await resumeCase();
  delete blocked.options.resume;
  await assert.rejects(notifyDeployment(blocked.options), /NOTICE_DELIVERY_UNCERTAIN/);
  assert.equal(blocked.records.sent.length, 0);
});

test('a resumed send that fails again keeps every delivered batch and blocks retries', async () => {
  const { options, records } = await resumeCase({ sendError: Object.assign(new Error('rejected'), { definitelyNotSent: true, noticeCode: 'TELEGRAM_NOTICE_REJECTED' }) });
  await assert.rejects(notifyDeployment(options), /NOTICE_DELIVERY_UNCERTAIN/);
  assert.equal(records.sent.length, 1);
  const last = records.writes.at(-1);
  assert.equal(last.conclusion, 'action_required');
  assert.equal(JSON.parse(last.output.summary).delivered.length, 2);
});

test('an album photo the route skipped is recorded in the receipt', async () => {
  const { options, records } = await resumeCase();
  options.send = async body => { records.sent.push(body); return { messageId: 6000, messageIds: [6000, 6001, 6002, 6003, 6004], skippedImages: [body.images[4]], chatId: -5187701508 }; };
  await notifyDeployment(options);
  const summary = JSON.parse(records.writes.at(-1).output.summary);
  assert.deepEqual(summary.delivered[2].skippedImages, [records.sent[0].images[4]]);
});

// A GitHub request limit hit while the server verifies the deployment is waited out, and only the unsent batch is sent again.
const limitNotes = Array.from({ length: 100 }, (_, i) => ({ changes: [`요청 제한 시험 ${i}번 화면의 여백을 맞췄어요.`], path: `/limit-${i}`, images: [`release-notes/images/limit-${i}.png`] }));
const verificationFailure = (status, detail, code = 'DEPLOYMENT_VERIFICATION_UNAVAILABLE', httpStatus = 503) =>
  Response.json({ error: { code, ...(code === 'DEPLOYMENT_VERIFICATION_UNAVAILABLE' ? { step: 'deployment', kind: 'http', status, ...detail } : {}) } }, { status: httpStatus });
// A fake endpoint through the real sendNoticeRequest: `script[n]` answers the n-th request (0-based) with a failure, every other request is accepted by Telegram.
function limitedEndpoint(script) {
  const accepted = [], requests = [];
  const fetcher = async (url, init) => {
    const body = JSON.parse(init.body);
    const failure = script[requests.length];
    requests.push(body.text);
    if (failure) return failure;
    accepted.push(body.text);
    const first = 8000 + accepted.length * 20;
    return Response.json({ ok: true, messageId: first, messageIds: body.images.map((_, i) => first + i), chatId: -5187701508 });
  };
  return { accepted, requests, send: body => sendNoticeRequest(body, 'secret', fetcher) };
}
async function limitCase(script, { rateLimitWaitSeconds } = {}) {
  const planned = noticeBatches(limitNotes, status.created_at, 'kyaa');
  assert.equal(planned.length, 10);
  const endpoint = limitedEndpoint(script);
  const { options, records } = harness();
  const sleeps = [];
  options.notes = () => limitNotes;
  options.send = endpoint.send;
  options.sleep = async ms => { sleeps.push(ms); };
  if (rateLimitWaitSeconds !== undefined) options.rateLimitWaitSeconds = rateLimitWaitSeconds;
  return { options, records, planned, endpoint, sleeps };
}

test('a request limit on the 10th batch is waited out and only that batch is sent, once', async () => {
  const { options, records, planned, endpoint, sleeps } = await limitCase({ 9: verificationFailure(403, { rateLimited: true, retryAfterSeconds: 90 }) });
  const result = await notifyDeployment(options);
  assert.equal(result.sent, true);
  assert.deepEqual(sleeps, [91_000]);
  assert.deepEqual(endpoint.accepted, planned.map(batch => batch.text), 'every batch reaches the room exactly once, in order');
  assert.equal(endpoint.requests.length, 11);
  assert.equal(endpoint.requests[9], endpoint.requests[10]);
  const done = records.writes.at(-1);
  assert.equal(done.conclusion, 'success');
  const summary = JSON.parse(done.output.summary);
  assert.equal(summary.delivered.length, 10);
  assert.equal(new Set(summary.messageIds).size, summary.messageIds.length);
});

test('a deployment that stops being live while waiting sends nothing more and leaves the receipt for inspection', async () => {
  const notLive = verificationFailure(undefined, {}, 'DEPLOYMENT_NOT_READY', 409);
  const { options, records, endpoint, sleeps } = await limitCase({ 9: verificationFailure(403, { rateLimited: true, retryAfterSeconds: 30 }), 10: notLive });
  await assert.rejects(notifyDeployment(options), /NOTICE_DELIVERY_UNCERTAIN/);
  assert.deepEqual(sleeps, [31_000]);
  assert.equal(endpoint.accepted.length, 9);
  assert.equal(endpoint.requests.length, 11, 'no request after the verification said the deployment is not live');
  const last = records.writes.at(-1);
  assert.equal(last.conclusion, 'action_required');
  const summary = JSON.parse(last.output.summary);
  assert.equal(summary.delivered.length, 9);
  assert.equal(summary.reason, 'DEPLOYMENT_NOT_READY');
});

test('a permission 403 fails at once with no wait and no second request', async () => {
  const { options, records, endpoint, sleeps } = await limitCase({ 9: verificationFailure(403, { rateLimited: false }) });
  await assert.rejects(notifyDeployment(options), /NOTICE_DELIVERY_UNCERTAIN/);
  assert.deepEqual(sleeps, []);
  assert.equal(endpoint.requests.length, 10);
  const last = records.writes.at(-1);
  assert.equal(last.conclusion, 'action_required');
  const summary = JSON.parse(last.output.summary);
  assert.equal(summary.delivered.length, 9);
  assert.deepEqual(summary.detail, { step: 'deployment', kind: 'http', status: 403, rateLimited: false });
});

test('waiting stops at the budget and the receipt records how long it waited', async () => {
  const limited = () => verificationFailure(403, { rateLimited: true, retryAfterSeconds: 300 });
  const { options, records, endpoint, sleeps } = await limitCase({ 9: limited(), 10: limited(), 11: limited() });
  await assert.rejects(notifyDeployment(options), /NOTICE_DELIVERY_UNCERTAIN/);
  assert.deepEqual(sleeps, [301_000]);
  assert.equal(endpoint.accepted.length, 9);
  assert.equal(endpoint.requests.length, 11);
  const summary = JSON.parse(records.writes.at(-1).output.summary);
  assert.equal(records.writes.at(-1).conclusion, 'action_required');
  assert.deepEqual(summary.detail, { step: 'deployment', kind: 'http', status: 403, rateLimited: true, retryAfterSeconds: 300, waitedSeconds: 301 });
});

test('a limit that asks for longer than the whole budget is not waited for', async () => {
  const { options, endpoint, sleeps } = await limitCase({ 9: verificationFailure(403, { rateLimited: true, retryAfterSeconds: 3600 }) });
  await assert.rejects(notifyDeployment(options), /NOTICE_DELIVERY_UNCERTAIN/);
  assert.deepEqual(sleeps, []);
  assert.equal(endpoint.requests.length, 10);
});

test('a limit with no hint waits a default minute, and a 429 counts the same as a 403', async () => {
  const { options, endpoint, sleeps } = await limitCase({ 3: verificationFailure(429, { rateLimited: true }) });
  const result = await notifyDeployment(options);
  assert.equal(result.sent, true);
  assert.deepEqual(sleeps, [61_000]);
  assert.equal(endpoint.accepted.length, 10);
});

test('the wait wrapper retries nothing that may already have reached Telegram', async () => {
  const { withRateLimitWait } = await import('./deployment-notices.mjs');
  const limited = { definitelyNotSent: true, noticeCode: 'DEPLOYMENT_VERIFICATION_UNAVAILABLE', noticeDetail: { step: 'deployment', kind: 'http', status: 403, rateLimited: true, retryAfterSeconds: 1 } };
  for (const error of [new Error('timeout'), { ...limited, definitelyNotSent: false }, { ...limited, noticeCode: 'TELEGRAM_NOTICE_REJECTED' }, { ...limited, noticeDetail: { ...limited.noticeDetail, status: 502 } }]) {
    let calls = 0;
    const sleeps = [];
    const send = withRateLimitWait(async () => { calls++; throw error; }, { sleep: async ms => { sleeps.push(ms); }, log: () => {} });
    await assert.rejects(send({}), thrown => thrown === error);
    assert.equal(calls, 1);
    assert.deepEqual(sleeps, []);
  }
});
