import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { judge, scanSource, scanned } from './hangul-lint.mjs';

const texts = (source, file = 'apps/web/features/x/ui.tsx') => scanSource(file, source).map((hit) => hit.text);

test('hardcoded Korean on a screen is found', () => {
  assert.deepEqual(texts('export const A = () => <p>안녕</p>;'), ['안녕']);
  assert.deepEqual(texts('export const A = () => <button aria-label="닫기" />;'), ['닫기']);
  assert.deepEqual(texts('const label = locale === "en" ? "Close" : "닫기";'), ['닫기']);
  assert.deepEqual(texts('const title = `${name}의 소식`;'), ['의 소식']);
  assert.deepEqual(texts('const names = { en: "창하" };'), ['창하']);
});

test('Korean-only places pass', () => {
  for (const source of [
    'const copy = { ko: { title: "공지" }, en: { title: "Notices" } };',
    'const labelsKo = { gold: "골드" };',
    'const label = locale === "ko" ? "닫기" : t("close");',
    'const label = !locale || locale === "ko" ? "kyaa 홈" : t("home");',
    'const label = locale !== "ko" ? t("close") : "닫기";',
    'function f(ko) { if (ko) return "닫기"; return "Close"; }',
    'function f(locale, value) { if (locale !== "ko") return value; return { gold: "골드" }[value]; }',
    'switch (locale) { case "ko": title = "공지"; break; }',
    'const isSurvey = value === "설문" || value.includes("설문"); const re = /[가-힣]/;',
    'const re2 = value.replace(`${day} 밤 12시`, "");',
    '// 한국어 주석\nconst a = 1;',
  ]) assert.deepEqual(texts(source), [], source);
});

test('an inline mark needs a reason', () => {
  assert.deepEqual(texts('// hangul-ok: 법정 상호 원문\nconst name = "주식회사 셀리랩";'), []);
  assert.deepEqual(texts('const name = "주식회사 셀리랩"; // hangul-ok: 법정 상호 원문'), []);
  assert.deepEqual(texts('// hangul-ok:\nconst name = "주식회사 셀리랩";'), ['주식회사 셀리랩']);
});

test('messages, tests and tools are not screen code', () => {
  assert.equal(scanned('apps/web/features/home/ui/notice-card.tsx'), true);
  assert.equal(scanned('apps/web/proxy.ts'), true);
  assert.equal(scanned('apps/web/i18n/catalogs/a.ts'), false);
  assert.equal(scanned('apps/web/features/home/ui/notice-card.test.tsx'), false);
  assert.equal(scanned('apps/web/e2e/hangul-screen/hangul.spec.ts'), false);
});

test('the allowlist is a ceiling per file and every entry needs a reason', () => {
  const hits = { 'apps/web/a.ts': [{ line: 1, text: '가' }, { line: 2, text: '나' }] };
  const allow = (count, reason = 'admin') => ({ version: 1, reasons: { admin: '관리자 화면' }, files: { 'apps/web/a.ts': { count, reason } } });
  assert.equal(judge(hits, allow(2)).violations.length, 0);
  assert.equal(judge(hits, allow(1)).violations.length, 1);
  assert.equal(judge(hits, { version: 1, reasons: {}, files: {} }).violations.length, 1);
  assert.equal(judge(hits, allow(2, 'unknown')).violations.length, 1);
  assert.deepEqual(judge(hits, allow(3)).loose, [{ file: 'apps/web/a.ts', allowed: 3, actual: 2 }]);
});

test('design-lint fails on one fake Korean line when the tree has an allowlist', () => {
  const root = mkdtempSync(join(tmpdir(), 'hangul-lint-'));
  const put = (file, body) => { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), body); };
  const run = (script) => spawnSync(process.execPath, [resolve(script)], { env: { ...process.env, DESIGN_LINT_ROOT: root }, encoding: 'utf8' });
  try {
    execFileSync('git', ['init', '-q'], { cwd: root });
    put('scripts/hangul-lint-allow.json', JSON.stringify({ version: 1, reasons: {}, files: {} }));
    put('scripts/design-lint-baseline.json', JSON.stringify({ version: 1, files: {} }));
    put('apps/web/features/x/ui.tsx', 'export const A = () => <p>Hello</p>;\n');
    assert.equal(run('scripts/hangul-lint.mjs').status, 0);
    assert.equal(run('scripts/design-lint.mjs').status, 0, run('scripts/design-lint.mjs').stderr);
    put('apps/web/features/x/ui.tsx', 'export const A = () => <p>가짜 위반</p>;\n');
    for (const script of ['scripts/hangul-lint.mjs', 'scripts/design-lint.mjs']) {
      const result = run(script);
      assert.equal(result.status, 1, script);
      assert.match(result.stderr, /apps\/web\/features\/x\/ui\.tsx:1\s+가짜 위반/, script);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});
