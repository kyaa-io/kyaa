import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildMaps, lintKeys, mapMath, readTokens, selectFiles, transform, transformDeep } from './design-lint-codemod.mjs';

const tokens = readTokens(readFileSync(new URL('../apps/web/app/globals.css', import.meta.url), 'utf8'));
const maps = buildMaps(tokens);
const run = (css) => transform(css, maps);

test('토큰과 값이 같은 간격·반경·행간만 바꾼다', () => {
  const r = run('.a{gap:8px;padding:0 16px;margin-bottom:24px;border-radius:12px;line-height:1.5}');
  assert.equal(r.css, '.a{gap:var(--space-2);padding:0 var(--space-4);margin-bottom:var(--space-6);border-radius:var(--radius-media);line-height:var(--fan-body-leading)}');
  assert.equal(r.changed, 5);
});

test('토큰에 없는 값·음수·calc·변수·글자·색은 그대로 둔다', () => {
  const css = '.a{gap:6px;padding:10px 14px;margin:-8px;margin-top:calc(8px + 4px);font-size:16px;color:#fff;--local:16px;border-radius:var(--radius-card);top:16px;line-height:1.6}';
  const r = run(css);
  assert.equal(r.css, css);
  assert.equal(r.changed, 0);
});

test('!important 와 슬래시 반경을 지킨다', () => {
  assert.equal(run('.a{padding:16px!important}').css, '.a{padding:var(--space-4)!important}');
  assert.equal(run('.a{border-radius:16px / 8px}').changed, 0);
});

test('토큰 없는 길이가 섞인 선언은 통째로 둔다(기준선 키가 바뀌지 않게)', () => {
  const css = '.a{padding:4px 2px;border-radius:16px 16px 16px 4px;margin:8px -4px;gap:8px 6px}';
  assert.equal(run(css).css, css);
  assert.equal(run('.a{padding:0 16px;margin:0 auto 8px;border-radius:16px}').changed, 3);
  const mixed = '.a{padding:0px 16px;padding-bottom:max(24px, env(safe-area-inset-bottom));margin:8px calc(24px + 2px)}';
  assert.equal(run(mixed).css, mixed);
  assert.equal(run('.a{border-radius:0 12px 12px 0;padding-bottom:64px}').changed, 0);
});

test('폐기 예정 --space-7(28px)로는 바꾸지 않는다', () => {
  assert.equal(run('.a{gap:28px}').changed, 0);
});

test('바꾼 값을 토큰 값으로 되돌리면 원본과 같다(화면 변화 0의 정적 증명)', () => {
  const css = '.a{gap:8px 12px;padding:4px 20px 64px;border-radius:999px;margin:0 auto 40px;line-height:1.2}\n@media (min-width:48rem){.a{row-gap:32px;column-gap:48px;border-top-left-radius:8px}}';
  const back = run(css).css.replace(/var\((--[\w-]+)\)/g, (_, name) => tokens.get(name));
  const norm = (s) => s.replace(/\s+/g, '');
  assert.equal(norm(back), norm(css));
});

test('--except 로 지정한 경로는 변환 대상에서 빠진다', () => {
  const files = ['apps/web/components/admin/a.module.css', 'apps/web/components/fan-shell/b.module.css', 'apps/web/components/fan-ui/c.module.css', 'apps/web/features/x/d.css'];
  assert.deepEqual(selectFiles(files, ['apps/web/components/']), ['apps/web/components/admin/a.module.css', 'apps/web/components/fan-shell/b.module.css']);
  assert.deepEqual(selectFiles(files, ['apps/web/components/'], ['apps/web/components/fan-shell/']), ['apps/web/components/admin/a.module.css']);
});

const deep = (css) => transformDeep(css, maps, lintKeys);

test('--deep: 수학 함수 안의 토큰 값 px 를 바꾸고, 음수·소수·var() 대체값·calc 안 0px 는 그대로 둔다', () => {
  assert.equal(mapMath('calc(100vw - 32px)', maps.space), 'calc(100vw - var(--space-8))');
  assert.equal(mapMath('max(24px, env(safe-area-inset-bottom))', maps.space), 'max(var(--space-6), env(safe-area-inset-bottom))');
  assert.equal(mapMath('calc(-8px + 1.5px + var(--x, 16px) + 0px)', maps.space), 'calc(-8px + 1.5px + var(--x, 16px) + 0px)');
  assert.equal(mapMath('translateY(16px) calc((100% - 16px) / 2)', maps.space), 'translateY(16px) calc((100% - var(--space-4)) / 2)');
});

test('--deep: 선언이 린트에 하나도 안 걸리게 될 때만 바꾼다', () => {
  const r = deep('.a{max-width:calc(100vw - 32px);padding-bottom:max(24px, env(safe-area-inset-bottom));top:calc(var(--h) + 64px)}');
  assert.equal(r.css, '.a{max-width:calc(100vw - var(--space-8));padding-bottom:max(var(--space-6), env(safe-area-inset-bottom));top:calc(var(--h) + var(--space-16))}');
  assert.equal(r.changed, 3);
  const kept = '.a{max-height:calc(100dvh - 128px - 16px);padding:10px calc(8px + 16px);margin-top:calc(var(--h) + 64px);gap:calc(8px * 2);font-size:calc(16px + 1vw)}';
  assert.equal(deep(kept).css, kept); // 토큰 없는 값이 남음 · 여백의 64px(N4) · 숫자 곱셈(D2) · 글자 크기
});

test('--deep: 999rem 알약 반경과 font-weight 400 은 토큰으로, 짝이 안 맞는 굵기는 그대로', () => {
  assert.equal(deep('.a{border-radius:999rem;font-weight:400}').css, '.a{border-radius:var(--radius-pill);font-weight:var(--fan-body-weight)}');
  const kept = '.a{font-size:var(--fan-section-size);font-weight:400}.b{border-radius:999rem 999rem 0 0;font-weight:700}';
  assert.equal(deep(kept).css, kept);
});
