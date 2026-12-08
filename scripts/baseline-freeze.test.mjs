// 기준선 동결 검사의 기준 커밋 정하기: main 끝에서 도는 예약·수동 실행도 기준을 찾고, 못 찾으면 조용히 통과하지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const SCRIPT = resolve('scripts/baseline-freeze.mjs');
const DESIGN = 'scripts/design-lint-baseline.json';

const git = (dir, ...args) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd: dir, encoding: 'utf8' }).trim();
const designBaseline = (n) => JSON.stringify({ rules: { r: 'x' }, files: { 'a.css': { 'r|x': n } } });

function repoWith(counts) {
  const dir = mkdtempSync(join(tmpdir(), 'freeze-'));
  git(dir, 'init', '-q', '-b', 'main');
  mkdirSync(join(dir, 'scripts'));
  for (const n of counts) {
    writeFileSync(join(dir, DESIGN), designBaseline(n));
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '--allow-empty', '-m', `c${n}`);
  }
  // 예약 실행의 체크아웃처럼 origin/main 이 HEAD 와 같다(origin 원격은 없다).
  git(dir, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  return dir;
}

const run = (dir, env = {}) => spawnSync('node', [SCRIPT], {
  encoding: 'utf8',
  env: { ...process.env, BASELINE_FREEZE_ROOT: dir, DESIGN_LINT_BASE: '', ...env },
});

test('예약 실행(기준 값 없음, HEAD 가 main 끝): 직전 커밋을 기준으로 잡고 통과한다', () => {
  const dir = repoWith([1, 1]);
  const parent = git(dir, 'rev-parse', 'HEAD^');
  const r = run(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, new RegExp(`기준 ${parent.slice(0, 12)} · 올라간 키 0개`));
});

test('예약 실행에서도 직전 커밋이 기준선을 올렸으면 막는다', () => {
  const dir = repoWith([1, 2]);
  const r = run(dir);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /1 → 2/);
});

test('기준 커밋이 없으면(부모 없는 단일 커밋) 조용히 통과하지 않고 도구 오류(2)', () => {
  const r = run(repoWith([1]));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /기준 커밋을 찾지 못했다/);
});

test('PR·push 처럼 기준 값이 주어지면 그 값이 먼저다', () => {
  const dir = repoWith([1, 1, 2]);
  const base = git(dir, 'rev-parse', 'HEAD~2');
  const r = run(dir, { DESIGN_LINT_BASE: base });
  assert.equal(r.status, 1);
  assert.match(r.stdout, new RegExp(`기준 ${base.slice(0, 12)}`));
});
