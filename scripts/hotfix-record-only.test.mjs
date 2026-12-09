import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { shouldBuild } from './aws-release-queue.mjs';

const script = fileURLToPath(new URL('./hotfix-record-only.sh', import.meta.url));

test('hotfix record push selection', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'hotfix-record-only-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));

  const git = (...args) => execFileSync('git', [
    '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args,
  ], { cwd, encoding: 'utf8' }).trim();
  git('init', '--quiet', '--object-format=sha1');
  const tree = execFileSync('git', ['mktree'], { cwd, input: '', encoding: 'utf8' }).trim();
  const first = git('commit-tree', tree, '-m', 'main');
  const candidate = git('commit-tree', tree, '-p', first, '-m', 'hotfix');
  const record = (recordTree, title) =>
    git('commit-tree', recordTree, '-p', first, '-p', candidate, '-m', `${title} ${candidate}`);
  const approved = record(tree, 'Record approved production hotfix');
  const recordOnly = record(tree, 'Record production hotfix');

  function selectStatus(sha, overrides = {}) {
    const env = {
      ...process.env,
      GITHUB_EVENT_NAME: 'push',
      GITHUB_REF: 'refs/heads/main',
      GITHUB_SHA: sha,
      PUSH_BEFORE: first,
      ...overrides,
    };
    const result = spawnSync('bash', [script], { cwd, env, encoding: 'utf8' });
    assert.ifError(result.error);
    assert.equal(result.stderr, '');
    return result.status;
  }

  await t.test('approved record with the same tree skips the build', () => {
    assert.equal(selectStatus(approved), 0);
  });

  await t.test('record-only push at the main tip selects build=true', async () => {
    assert.equal(selectStatus(recordOnly), 1);
    const build = await shouldBuild({
      GITHUB_EVENT_NAME: 'push',
      GITHUB_REF: 'refs/heads/main',
      GITHUB_SHA: recordOnly,
    }, async (path) => {
      assert.equal(path, '/git/ref/heads/main');
      return { object: { sha: recordOnly } };
    });
    assert.equal(build, true);
  });

  await t.test('workflow_dispatch with empty PUSH_BEFORE does not skip', () => {
    assert.equal(selectStatus(approved, { GITHUB_EVENT_NAME: 'workflow_dispatch', PUSH_BEFORE: '' }), 1);
  });

  await t.test('changes outside release-notes do not skip', () => {
    const blob = execFileSync('git', ['hash-object', '-w', '--stdin'], {
      cwd, input: 'changed', encoding: 'utf8',
    }).trim();
    git('update-index', '--add', '--cacheinfo', `100644,${blob},changed.txt`);
    const changedTree = git('write-tree');
    assert.equal(selectStatus(record(changedTree, 'Record approved production hotfix')), 1);
  });

  await t.test('a first parent different from PUSH_BEFORE does not skip', () => {
    assert.equal(selectStatus(approved, { PUSH_BEFORE: candidate }), 1);
  });
});
