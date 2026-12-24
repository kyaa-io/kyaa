import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { resolveBase, areaOf } from './design-lint.mjs';
import './design-lint-rules.test.mjs'; // 게이트가 이 파일만 실행하므로 규칙 시험도 함께 돈다
import './design-lint-n-rules.test.mjs'; // N1~N19 (261107-2)
import './hangul-lint.test.mjs'; // 화면 코드의 한글 고정값(FB-1129)


const SCRIPT = resolve('scripts/design-lint.mjs');
const OLD_CSS = '.a { color: #ff0000; padding: 13px; }\n.b { margin: var(--space-2); }\n';
const OLD_TSX = 'export const A = () => <button type="button">x</button>;\n';

function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'design-lint-'));
  const g = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  g('init', '-q', '-b', 'work');
  g('config', 'user.email', 't@example.invalid');
  g('config', 'user.name', 't');
  mkdirSync(join(dir, 'apps/web/features/home'), { recursive: true });
  write(dir, 'apps/web/features/home/old.module.css', OLD_CSS);
  write(dir, 'apps/web/features/home/old.tsx', OLD_TSX);
  g('add', '-A');
  g('commit', '-qm', 'base');
  return { dir, g, base: g('rev-parse', 'HEAD').trim() };
}
const write = (dir, rel, text) => writeFileSync(join(dir, rel), text);
const run = (dir, args = [], env = {}) => spawnSync('node', [SCRIPT, ...args], { env: { ...process.env, DESIGN_LINT_ROOT: dir, DESIGN_LINT_BASE: '', ...env }, encoding: 'utf8' });

test('a raw color in a new file fails and the token version passes', () => {
  const { dir, base } = repo();
  try {
    write(dir, 'apps/web/features/home/new.module.css', '.c { color: #123456; }\n');
    const bad = run(dir, ['--base', base]);
    assert.equal(bad.status, 1, bad.stderr + bad.stdout);
    assert.match(bad.stderr, /color-no-hex/);
    write(dir, 'apps/web/features/home/new.module.css', '.c { color: var(--color-ink); padding: var(--space-3); border-radius: var(--radius-pill); }\n');
    assert.equal(run(dir, ['--base', base]).status, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('raw spacing, radius and font-size values fail; tokens, 0, auto and percentages pass', () => {
  const { dir, base } = repo();
  try {
    write(dir, 'apps/web/features/home/new.module.css', '.c { padding: 10px; border-radius: 9px; font-size: 15px; }\n');
    const bad = run(dir, ['--base', base]);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /declaration-strict-value/);
    write(dir, 'apps/web/features/home/new.module.css', '.c { margin: 0 auto; width: 50%; padding: var(--space-3); }\n');
    assert.equal(run(dir, ['--base', base]).status, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('editing an unrelated line or shifting lines in a file with existing violations does not fail', () => {
  const { dir, base } = repo();
  try {
    write(dir, 'apps/web/features/home/old.module.css', '/* note */\n\n' + OLD_CSS.replace('var(--space-2)', 'var(--space-3)'));
    const r = run(dir, ['--base', base]);
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.match(r.stdout, /existing CSS violations \(counted only\)/);
    // a second copy of an already-violating declaration is a new violation
    write(dir, 'apps/web/features/home/old.module.css', OLD_CSS + '.d { color: #ff0000; }\n');
    assert.equal(run(dir, ['--base', base]).status, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the common-button rule catches a new arbitrary button but not an existing one', () => {
  const { dir, base } = repo();
  try {
    write(dir, 'apps/web/features/home/old.tsx', OLD_TSX + 'export const Same = 1;\n');
    assert.equal(run(dir, ['--base', base]).status, 0);
    write(dir, 'apps/web/features/home/new.tsx', 'export const B = () => <button className="x">y</button>;\n');
    const bad = run(dir, ['--base', base]);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /FanAction/);
    write(dir, 'apps/web/features/home/new.tsx', 'export const B = () => <FanAction onClick={go}>y</FanAction>;\n');
    assert.equal(run(dir, ['--base', base]).status, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('committed changes are compared against the given base, including a parent fallback', () => {
  const { dir, g, base } = repo();
  try {
    write(dir, 'apps/web/features/home/new.module.css', '.c { color: rgb(1 2 3); }\n');
    g('add', '-A'); g('commit', '-qm', 'bad');
    assert.equal(run(dir, ['--base', base]).status, 1);
    assert.equal(run(dir, [], { DESIGN_LINT_BASE: base }).status, 1);
    // base missing (force-pushed away) and an all-zero base fall back to the parent commit
    assert.equal(run(dir, ['--base', 'f'.repeat(40)]).status, 1);
    assert.equal(run(dir, ['--base', '0'.repeat(40)]).status, 1);
    write(dir, 'apps/web/features/home/other.md', 'unrelated\n');
    g('add', '-A'); g('commit', '-qm', 'unrelated');
    assert.equal(run(dir, ['--base', 'f'.repeat(40)]).status, 0); // parent has no changes in CSS/TSX
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('no resolvable base is a loud tool error (exit 2), never a silent pass', () => {
  const { dir } = repo(); // single commit, no origin, no parent
  try {
    write(dir, 'apps/web/features/home/new.module.css', '.c { color: var(--color-ink); }\n');
    const r = run(dir, ['--base', '0'.repeat(40)]);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /no comparison base/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('resolveBase order: given, fetched, merge-base, parent, none', () => {
  const mk = (known, out = {}) => ({ hasCommit: (s) => known.includes(s), tryGit: (a) => out[a[0]] ?? '' });
  assert.deepEqual(resolveBase('aaa', mk(['aaa'])), { sha: 'aaa', via: 'given' });
  let fetched = false;
  const io = { hasCommit: (s) => s === 'aaa' && fetched, tryGit: (a) => { if (a[0] === 'fetch' && a.at(-1) === 'aaa') fetched = true; return ''; } };
  assert.deepEqual(resolveBase('aaa', io), { sha: 'aaa', via: 'fetched' });
  assert.deepEqual(resolveBase('zzz', mk(['mb'], { 'merge-base': 'mb', 'rev-parse': 'head' })), { sha: 'mb', via: 'merge-base' });
  assert.equal(resolveBase('', mk(['HEAD^'], { 'rev-parse': 'p1' })).via, 'parent');
  assert.equal(resolveBase('0'.repeat(40), mk([])).sha, '');
});

test('editing a safe property on a minified one-line rule that already violates does not fail', () => {
  const { dir, g, base } = repo();
  try {
    write(dir, 'apps/web/features/home/min.module.css', '.r{display:grid;gap:12px;padding:12px 0;color:#eeecef}\n');
    g('add', '-A'); g('commit', '-qm', 'min');
    const b2 = g('rev-parse', 'HEAD').trim();
    write(dir, 'apps/web/features/home/min.module.css', '.r{display:flex;gap:12px;padding:12px 0;color:#eeecef;margin:var(--space-2)}\n');
    const ok = run(dir, ['--base', b2]);
    assert.equal(ok.status, 0, ok.stderr);
    write(dir, 'apps/web/features/home/min.module.css', '.r{display:flex;gap:12px;padding:12px 0;color:#eeecef;margin:7px}\n');
    assert.equal(run(dir, ['--base', b2]).status, 1);
    assert.ok(base);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('appending a declaration after the last one on a minified line does not split the key (M2)', () => {
  const { dir, g } = repo();
  try {
    write(dir, 'apps/web/features/home/m2.module.css', '.r{margin:var(--space-1);padding:7px}\n');
    g('add', '-A'); g('commit', '-qm', 'm2');
    const b2 = g('rev-parse', 'HEAD').trim();
    write(dir, 'apps/web/features/home/m2.module.css', '.r{margin:var(--space-1);padding:7px;color:var(--color-ink)}\n');
    const r = run(dir, ['--base', b2]);
    assert.equal(r.status, 0, r.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('<button inside comments is not counted (M3)', () => {
  const { dir, base } = repo();
  try {
    write(dir, 'apps/web/features/home/c.tsx', '// <button old\n/* <button x */\nexport const C = () => <div>{/* <button y */}</div>;\n');
    const r = run(dir, ['--base', base]);
    assert.equal(r.status, 0, r.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a pure rename passes, a rename that adds a violation fails, a split only passes the renamed half (M1)', () => {
  const { dir, g } = repo();
  try {
    const big = Array.from({ length: 12 }, (_, i) => `.k${i} { color: #11${i}${i}22; padding: ${13 + i}px; }`).join('\n') + '\n';
    write(dir, 'apps/web/features/home/old.module.css', big);
    g('add', '-A'); g('commit', '-qm', 'big');
    const b2 = g('rev-parse', 'HEAD').trim();
    g('mv', 'apps/web/features/home/old.module.css', 'apps/web/features/home/moved.module.css');
    assert.equal(run(dir, ['--base', b2]).status, 0, 'pure rename');
    write(dir, 'apps/web/features/home/moved.module.css', big + '.z { color: #abcdef; }\n');
    assert.equal(run(dir, ['--base', b2]).status, 1, 'rename plus new violation');
    // split: half stays renamed (detected), the other half is a new file and is judged as new
    const half = big.split('\n').slice(0, 6).join('\n') + '\n';
    const rest = big.split('\n').slice(6).join('\n');
    write(dir, 'apps/web/features/home/moved.module.css', half);
    write(dir, 'apps/web/features/home/part2.module.css', rest);
    const split = run(dir, ['--base', b2]);
    assert.equal(split.status, 1, 'the new half has no base, so its existing violations count as new (known limit)');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('areas are split into home, groups, dukjil and other', () => {
  assert.equal(areaOf('apps/web/features/dukjil/ui/a.css'), 'dukjil');
  assert.equal(areaOf('apps/web/features/groups/ui/a.css'), 'groups');
  assert.equal(areaOf('apps/web/features/home/ui/a.css'), 'home');
  assert.equal(areaOf('apps/web/components/x.css'), 'other');
});

test('baseline mode: only violations beyond the baseline fail, count-only rules warn, and --update-baseline regenerates it', () => {
  const { dir, g } = repo();
  const bl = join(dir, 'scripts/design-lint-baseline.json');
  try {
    mkdirSync(join(dir, 'scripts'), { recursive: true });
    write(dir, 'apps/web/features/home/old.module.css', OLD_CSS + '.t { z-index: 999; line-height: 1.37; }\n');
    g('add', '-A'); g('commit', '-qm', 'old rules');
    const upd = run(dir, ['--update-baseline']);
    assert.equal(upd.status, 0, upd.stderr + upd.stdout);
    assert.match(upd.stdout, /baseline written/);
    // the existing violations are accepted; no base commit is needed
    const same = run(dir, [], { DESIGN_LINT_BASE: 'f'.repeat(40) });
    assert.equal(same.status, 0, same.stderr + same.stdout);
    assert.match(same.stdout, /baseline/);
    const spacing = 'apps/web/features/home/new.module.css';
    write(dir, spacing, '.n { inset-inline-end: calc(var(--space-2) + .5rem); }');
    const addedSpacing = run(dir, []);
    assert.equal(addedSpacing.status, 1);
    assert.match(addedSpacing.stderr, /N40.*inset-inline-end/);
    write(dir, spacing, '.n { inset-inline-end: var(--space-2); }');
    assert.equal(run(dir, []).status, 0);
    // a new fail-level violation in any file fails even though the file is not changed in git terms
    write(dir, 'apps/web/features/home/new.module.css', '.n { z-index: 777; }\n');
    const bad = run(dir, []);
    assert.equal(bad.status, 1, bad.stderr);
    assert.match(bad.stderr, /T8/);
    // a count-only rule warns but passes
    write(dir, 'apps/web/features/home/new.module.css', '.n { transition: opacity 180ms ease; }\n');
    const warn = run(dir, []);
    assert.equal(warn.status, 0, warn.stderr);
    assert.match(warn.stderr, /warning.*T7/);
    // regenerating never raises the baseline: a new violation is refused and the file stays as it was
    write(dir, 'apps/web/features/home/new.module.css', '.n { z-index: 777; }\n');
    const before = readFileSync(bl, 'utf8');
    const refused = run(dir, ['--update-baseline']);
    assert.equal(refused.status, 1, refused.stdout);
    assert.match(refused.stderr, /기준선을 올릴 수 없다.*new\.module\.css/);
    assert.equal(readFileSync(bl, 'utf8'), before);
    assert.equal(run(dir, []).status, 1, 'the new violation still fails');
    // fixing a violation lowers the baseline
    write(dir, 'apps/web/features/home/old.module.css', OLD_CSS.replace('color: #ff0000;', '').replace('padding: 13px;', '') + '.t { line-height: 1.37; }\n');
    write(dir, 'apps/web/features/home/new.module.css', '.n { z-index: 1; }\n');
    assert.equal(run(dir, ['--update-baseline']).status, 0);
    const lowered = JSON.parse(readFileSync(bl, 'utf8'));
    assert.ok(!lowered.files['apps/web/features/home/new.module.css']);
    assert.ok(!Object.keys(lowered.files['apps/web/features/home/old.module.css'] ?? {}).some((k) => /color-no-hex|strict-value/.test(k)), 'fixed keys leave the baseline');
    assert.equal(run(dir, []).status, 0);
    // a TSX rule and a copy rule go through the same baseline
    write(dir, 'apps/web/features/home/new.tsx', 'export const A = () => <h2>x</h2>;\n');
    assert.equal(run(dir, []).status, 1);
    write(dir, 'apps/web/features/home/new.tsx', 'export const A = () => <FanHeading>x</FanHeading>;\n');
    write(dir, 'apps/web/features/home/new-source.ts', 'export const s = { a: { ko: "특별한 순간", en: "x" } } as const;\n');
    const copy = run(dir, []);
    assert.equal(copy.status, 1);
    assert.match(copy.stderr, /S12/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- W3(CHEMI-GROW-W3-LINT-1206): 성장 탭 CSS fixture. 역할 밖 크기·간격은 실패, 정상 토큰과 의도된 도트 픽셀 경계는 통과 ----
const GROWTH = 'apps/web/app/chemi/growth';
function growthRepo() {
  const r = repo();
  mkdirSync(join(r.dir, GROWTH), { recursive: true });
  return r;
}

// 역할 밖 값(글자 스케일·간격 격자·반경에 없는 raw px). 각각 신규 위반이다.
const OUT_OF_ROLE = [
  ['font-size 17px (글자 스케일 밖)', '.a { font-size: 17px; }', /declaration-strict-value.*font-size/],
  ['gap 7px (간격 격자 밖)', '.a { display: flex; gap: 7px; }', /declaration-strict-value.*gap/],
  ['padding 6px 10px', '.a { padding: 6px 10px; }', /declaration-strict-value.*padding/],
  ['margin-top 28px (폐기된 --space-7 값을 직접 씀)', '.a { margin-top: 28px; }', /declaration-strict-value.*margin-top/],
  ['border-radius 6px', '.a { border-radius: 6px; }', /declaration-strict-value.*border-radius/],
  ['line-height 1.37 (행간 스케일 밖)', '.a { line-height: 1.37; }', /T9|line-height/],
  ['calc 안 px 우회', '.a { padding: calc(10px + var(--space-1)); }', /T4/],
  ['모듈 지역 변수로 px 우회', '.a { --gap: 7px; gap: var(--gap); }', /T5/],
];
for (const [name, css, expected] of OUT_OF_ROLE) {
  test(`growth fixture fails: ${name}`, () => {
    const { dir, base } = growthRepo();
    try {
      write(dir, `${GROWTH}/new.module.css`, `${css}\n`);
      const bad = run(dir, ['--base', base]);
      assert.equal(bad.status, 1, bad.stderr + bad.stdout);
      assert.match(bad.stderr, expected);
      assert.match(bad.stderr, new RegExp(`${GROWTH}/new\\.module\\.css`), '실패 줄에 파일이 적힌다');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}

test('growth fixture passes: 정상 토큰과 의도된 도트 픽셀 경계', () => {
  const { dir, base } = growthRepo();
  try {
    write(dir, `${GROWTH}/new.module.css`, [
      '.room { display: grid; gap: var(--space-3); padding: var(--space-4) var(--space-3); border-radius: var(--radius-card); }',
      '.name { margin: 0 auto; color: var(--color-ink); }', // 글자 크기·굵기는 화면 CSS 에 쓰지 않는다(N33, FanText·FanHeading 로)
      // 도트 방: 1px 헤어라인 경계, 도트를 번지지 않게 그리는 선언, 좌표는 퍼센트·토큰 곱, 한 칸은 토큰 크기
      '.sprite { image-rendering: pixelated; border: 1px solid var(--color-line); width: var(--space-12); height: var(--space-12); }',
      '.effect { position: absolute; left: calc(var(--px) * 1%); top: calc(var(--py) * 1%); translate: -50% -100%; }',
      '.heart { transform: translateY(calc(var(--space-6) * -1)); }',
      '.floor { width: 100%; padding-bottom: 0; }',
    ].join('\n') + '\n');
    const ok = run(dir, ['--base', base]);
    assert.equal(ok.status, 0, ok.stderr + ok.stdout);
    assert.match(ok.stdout, /no new violations/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('growth baseline: 기존 위반은 파일별 키로 동결되고 한 건 더 생기면 실패, 고치면 기준선이 낮아진다', () => {
  const { dir, g } = growthRepo();
  const bl = join(dir, 'scripts/design-lint-baseline.json');
  try {
    mkdirSync(join(dir, 'scripts'), { recursive: true });
    const file = `${GROWTH}/growth.module.css`;
    write(dir, file, '.photo { padding: 7px; }\n');
    g('add', '-A'); g('commit', '-qm', 'growth debt');
    assert.equal(run(dir, ['--update-baseline']).status, 0);
    const keys = JSON.parse(readFileSync(bl, 'utf8')).files[file];
    assert.ok(Object.keys(keys).some((k) => /declaration-strict-value/.test(k)) && Object.values(keys).every((n) => n === 1), '기존 부채는 이 파일의 키로 동결');
    assert.equal(run(dir, []).status, 0, '같은 상태는 통과');
    write(dir, file, '.photo { padding: 7px; }\n.other { padding: 7px; }\n');
    assert.equal(run(dir, []).status, 1, '같은 키가 하나 더 생기면 실패');
    // 기준선을 올려서 가릴 수 없다
    const refused = run(dir, ['--update-baseline']);
    assert.equal(refused.status, 1);
    assert.deepEqual(JSON.parse(readFileSync(bl, 'utf8')).files[file], keys, '기준선은 그대로');
    // 고치면 낮아진다
    write(dir, file, '.photo { padding: var(--space-2); }\n');
    assert.equal(run(dir, ['--update-baseline']).status, 0);
    assert.equal(JSON.parse(readFileSync(bl, 'utf8')).files[file], undefined);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('ratchet: a fixed violation prints the baseline-lowering notice, and a count-only increase does not block lowering (UI-SPEC-LINT-1214)', () => {
  const { dir, g } = repo();
  const bl = join(dir, 'scripts/design-lint-baseline.json');
  const file = 'apps/web/features/home/spec.module.css';
  try {
    mkdirSync(join(dir, 'scripts'), { recursive: true });
    // 규격 밖 간격 2개·글자 크기 1개, 집계 전용 T7 1개를 기준선에 동결한다
    write(dir, file, '.a { padding: 10px; }\n.b { padding: 10px; }\n.c { font-size: 11px; }\n.d { transition: opacity 180ms ease; }\n');
    g('add', '-A'); g('commit', '-qm', 'spec');
    assert.equal(run(dir, ['--update-baseline']).status, 0);
    const frozen = JSON.parse(readFileSync(bl, 'utf8')).files[file];
    assert.equal(frozen['N40|padding: 10px'], 2);
    assert.equal(frozen['D1|font-size: 11px'], 1);
    assert.equal(run(dir, []).status, 0, '동결한 값은 통과');
    // 개수 증가는 실패, 새 값도 실패
    write(dir, file, '.a { padding: 10px; }\n.b { padding: 10px; }\n.e { padding: 10px; }\n.c { font-size: 11px; }\n.d { transition: opacity 180ms ease; }\n');
    const more = run(dir, []);
    assert.equal(more.status, 1, more.stderr);
    assert.match(more.stderr, /N40.*padding: 10px/);
    write(dir, file, '.a { padding: 10px; }\n.b { padding: 10px; }\n.c { font-size: 12px; }\n.d { transition: opacity 180ms ease; }\n');
    assert.equal(run(dir, []).status, 1, '다른 규격 밖 글자 크기도 새 위반');
    // 하나 고치면 통과하고 기준선을 낮추라고 알린다. 집계 전용 T7 이 하나 늘어도 낮추기는 막히지 않는다.
    write(dir, file, '.a { padding: 10px; }\n.b { padding: var(--space-3); }\n.c { font-size: 11px; }\n.d { transition: opacity 180ms ease; }\n.f { transition: opacity 240ms ease; }\n');
    const fixed = run(dir, []);
    assert.equal(fixed.status, 0, fixed.stderr);
    assert.match(fixed.stderr, /기준선보다 줄어든 키 3개/);
    assert.match(fixed.stderr, /--update-baseline/);
    const lowered = run(dir, ['--update-baseline']);
    assert.equal(lowered.status, 0, lowered.stderr);
    assert.equal(JSON.parse(readFileSync(bl, 'utf8')).files[file]['N40|padding: 10px'], 1);
    assert.doesNotMatch(run(dir, []).stderr, /기준선보다 줄어든 키/);
    // 낮춘 뒤 줄어든 만큼 다시 넣으면 실패한다(여유 없음)
    write(dir, file, '.a { padding: 10px; }\n.b { padding: 10px; }\n.c { font-size: 11px; }\n.d { transition: opacity 180ms ease; }\n');
    assert.equal(run(dir, []).status, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('N40 scopes TS styles and reads exceptions at the property declaration', async () => {
  const { scanSpacing, spacingEligible } = await import('./design-lint-spacing.mjs');
  const file = 'apps/web/features/home/styles.ts';
  assert.ok(spacingEligible(file));
  assert.equal(spacingEligible(file.replace('.ts', '.d.ts')), false);
  const code = [
    'type Layout = { padding: "20px" };',
    'const serverOptions = { margin: 4 };',
    'const style: React.CSSProperties = {',
    '  /* spacing-allow: align icon */',
    '  padding:',
    '    "8px",',
    '  ["marginTop"]: "12px",',
    '  gap:',
    '    /* spacing-allow: misplaced */',
    '    6,',
    '};',
  ].join('\n');
  assert.deepEqual([...scanSpacing(file, code)], [['N40|margin-top: 12px', 1], ['N40|gap: 6px', 1]]);
});

// ---- 2026-12-24: 예외 주석(이유·만료일) · 집계 → 막음 승격 ----
test('design-lint-allow: a dated exception covers one line; expired, undated, reasonless, too-far and unused exceptions fail', () => {
  const { dir, g } = repo();
  const file = 'apps/web/features/home/spine.module.css';
  const today = { DESIGN_LINT_TODAY: '2026-12-24' };
  const css = (comment) => `.spine {\n  ${comment}\n  border-radius: 4px;\n}\n.other { border-radius: 4px; }\n`;
  try {
    mkdirSync(join(dir, 'scripts'), { recursive: true });
    assert.equal(run(dir, ['--update-baseline']).status, 0);
    g('add', '-A'); g('commit', '-qm', 'baseline');
    // 예외가 없으면 새 위반 2건
    write(dir, file, css(''));
    const plain = run(dir, [], today);
    assert.equal(plain.status, 1);
    assert.match(plain.stderr, /N27[^\n]*border-radius: 4px/);
    // 기한 안의 예외는 그 한 줄만 덮는다: 아래 .other 의 같은 값은 여전히 실패
    write(dir, file, css('/* design-lint-allow N27,D3,scale-unlimited/declaration-strict-value until=2027-01-31: 책등 모양이라 4px */'));
    const one = run(dir, [], today);
    assert.equal(one.status, 1, one.stderr + one.stdout);
    assert.match(one.stderr, /new rule violation x1: N27/);
    write(dir, file, css('/* design-lint-allow N27,D3,scale-unlimited/declaration-strict-value until=2027-01-31: 책등 모양이라 4px */').replace('.other { border-radius: 4px; }', '.other { border-radius: var(--radius-small); }'));
    const ok = run(dir, [], today);
    assert.equal(ok.status, 0, ok.stderr + ok.stdout);
    // 만료일이 지나면 같은 파일이 실패한다
    const later = run(dir, [], { DESIGN_LINT_TODAY: '2027-02-01' });
    assert.equal(later.status, 1);
    assert.match(later.stderr, /예외 표기 오류: 만료됐다\(2027-01-31\)/);
    assert.match(later.stderr, /N27/, '만료된 예외가 덮던 위반도 다시 나온다');
    const bad = (comment, pattern) => {
      write(dir, file, css(comment).replace('.other { border-radius: 4px; }', ''));
      const r = run(dir, [], today);
      assert.equal(r.status, 1, comment);
      assert.match(r.stderr, pattern, comment);
    };
    bad('/* design-lint-allow N27: 책등 모양 */', /만료일 until=YYYY-MM-DD 가 없다/);
    bad('/* design-lint-allow N27 until=2027-01-31 */', /이유가 없다/);
    bad('/* design-lint-allow N27 until=2028-01-01: 영원히 */', /180일보다 멀다/);
    bad('/* design-lint-allow N26 until=2027-01-31: 그림자 예외인데 그 줄에 그림자가 없다 */', /쓸모없는 예외\(N26\)/);
    // 기준 커밋 비교(--base) 방식에서도 같다
    write(dir, file, css('/* design-lint-allow N27,D3,scale-unlimited/declaration-strict-value until=2027-01-31: 책등 모양이라 4px */').replace('.other { border-radius: 4px; }', ''));
    assert.equal(run(dir, ['--base', 'HEAD'], today).status, 0);
    assert.equal(run(dir, ['--base', 'HEAD'], { DESIGN_LINT_TODAY: '2027-02-01' }).status, 1);
    // TSX: 원시 button 예외
    write(dir, 'apps/web/features/home/widget.tsx', 'export const W = () => (\n  <div>\n    {/* design-lint-allow C1 until=2027-01-31: 서드파티 위젯이 button 을 요구 */}\n    <button type="button">x</button>\n  </div>\n);\n');
    const tsx = run(dir, [], today);
    assert.equal(tsx.status, 0, tsx.stderr + tsx.stdout);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('promotion: radius, shadow and static-font rules now fail on a new violation, and --promote-rule refreezes a rule only once', () => {
  const { dir, g } = repo();
  const bl = join(dir, 'scripts/design-lint-baseline.json');
  const file = 'apps/web/features/home/card.module.css';
  try {
    mkdirSync(join(dir, 'scripts'), { recursive: true });
    // 승격 전 상태를 만든다: 같은 선언의 다른 규칙(D3·D5)은 이미 기준선에 있고, 집계만 하던 N26·N27 은 기준선에 없다.
    write(dir, file, '.card { border-radius: var(--local-radius); box-shadow: var(--local-shadow); }\n');
    assert.equal(run(dir, ['--update-baseline']).status, 0);
    const before = JSON.parse(readFileSync(bl, 'utf8'));
    for (const key of Object.keys(before.files[file])) if (/^N2[67]\|/.test(key)) delete before.files[file][key];
    delete before.rules.N26; delete before.rules.N27;
    writeFileSync(bl, JSON.stringify(before, null, 1) + '\n');
    g('add', '-A'); g('commit', '-qm', 'baseline');
    const bad = run(dir);
    assert.equal(bad.status, 1, bad.stderr + bad.stdout);
    assert.match(bad.stderr, /new rule violation x1: N27/);
    assert.match(bad.stderr, /new rule violation x1: N26/);
    // 기준선은 올릴 수 없다 …
    assert.equal(run(dir, ['--update-baseline']).status, 1);
    // … 집계에서 막음으로 올린 규칙의 한 번뿐인 재동결만 빼고
    const once = run(dir, ['--update-baseline', '--promote-rule', 'N26', '--promote-rule', 'N27']);
    assert.equal(once.status, 0, once.stderr + once.stdout);
    const json = JSON.parse(readFileSync(bl, 'utf8'));
    assert.deepEqual(Object.keys(json.promoted), ['N26', 'N27']);
    assert.equal(json.files[file]['N27|border-radius: var(--local-radius)'], 1);
    assert.equal(run(dir).status, 0);
    const again = run(dir, ['--update-baseline', '--promote-rule', 'N27']);
    assert.equal(again.status, 1);
    assert.match(again.stderr, /--promote-rule 을 쓸 수 없다: N27/);
    assert.equal(run(dir, ['--update-baseline', '--promote-rule', 'T9']).status, 1, '아직 집계인 규칙은 승격 표시를 할 수 없다');
    // 승격 기록은 이후 갱신에도 남는다
    assert.equal(run(dir, ['--update-baseline']).status, 0);
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(bl, 'utf8')).promoted), ['N26', 'N27']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

