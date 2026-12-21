import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTokens, renderCss, lintTables, replaceRegion, staleOutputs } from './design-tokens.mjs';

const fake = (files) => (name) => files[name] ?? (name === 'retired' ? { tokens: [] } : {});

test('저장소의 생성물(globals.css 토큰 구역·tokens.json·lint-catalog.json)이 원본과 같다', async () => {
  assert.deepEqual(await staleOutputs(), []);
});

test('토큰은 --<그룹>-<이름> 으로, 넓은 폭 값은 폭 순서의 @media 로 나간다', () => {
  const { tokens } = loadTokens(fake({
    space: { space: { $description: '무시', 4: { $value: '16px' }, 6: { $value: '24px' } } },
    fan: { fan: { 'section-gap': { $value: 'var(--space-6)', $description: '구역 사이', $extensions: { 'io.kyaa': { media: { '80rem': '40px', '48rem': 'var(--space-4)' } } } } } },
  }));
  const css = renderCss(tokens);
  assert.match(css, /:root \{\n {2}--space-4: 16px;\n {2}--space-6: 24px;\n {2}\/\* 구역 사이 \*\/\n {2}--fan-section-gap: var\(--space-6\);\n\}/);
  assert.ok(css.indexOf('(width >= 48rem)') < css.indexOf('(width >= 80rem)'));
  assert.match(css, /@media \(width >= 48rem\) \{ :root \{ --fan-section-gap: var\(--space-4\); \} \}/);
});

test('없는 토큰을 참조하거나 이름이 겹치면 생성하지 않는다', () => {
  assert.throws(() => loadTokens(fake({ fan: { fan: { gap: { $value: 'var(--space-9)' } } } })), /없는 토큰 --space-9/);
  assert.throws(() => loadTokens(fake({ space: { space: { 4: { $value: '16px' } } }, layout: { space: { 4: { $value: '16px' } } } })), /두 번/);
  assert.throws(() => loadTokens(fake({ space: { space: { 4: { $value: '16px' } } }, retired: { tokens: [{ name: '--space-4', use: 'x', lint: 'D2' }] } })), /retired/);
});

test('린트 표: 폐기 간격과 화면 전용 반경은 단계에서 빠지고, 폐기·삭제 토큰은 규칙과 함께 나간다', () => {
  const { tokens, retired } = loadTokens(fake({
    space: { space: { 6: { $value: '24px' }, 7: { $value: '28px', $deprecated: '대신 --space-6', $extensions: { 'io.kyaa': { lint: 'D2' } } } } },
    radius: { radius: { card: { $value: '16px' }, 'shortform-control': { $value: '22px', $extensions: { 'io.kyaa': { scope: 'shortform' } } } } },
    retired: { tokens: [{ name: '--radius-hero', use: '--radius-card', lint: 'D3' }] },
  }));
  const lint = lintTables(tokens, retired);
  assert.deepEqual(lint.space, { 6: 24 });
  assert.deepEqual(lint.radius, { '--radius-card': 16 });
  assert.deepEqual(lint.deprecated.map((d) => `${d.name}:${d.lint}`), ['--space-7:D2', '--radius-hero:D3']);
});

test('표시 사이만 바꾸고 나머지 CSS 는 그대로 둔다', () => {
  const css = 'a{}\n/* design-tokens:start old */\n:root{--x:1}\n/* design-tokens:end */\nb{}';
  assert.equal(replaceRegion(css, 'NEW'), 'a{}\nNEW\nb{}');
  assert.throws(() => replaceRegion('a{}', 'NEW'), /표시가 없다/);
});
