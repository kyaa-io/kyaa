import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanFontSizeRoles, scanCardInCard, scanMascots, scanPatternFile, loadMascotAssets, PATTERN_RULES } from './design-lint-pattern-rules.mjs';
import { scanNFile, RULES_N } from './design-lint-n-rules.mjs';

const SCREEN_CSS = 'apps/web/features/example/ui/example.module.css';
const SCREEN_TSX = 'apps/web/features/example/ui/example.tsx';
const keys = (m) => [...m.keys()];

test('규칙 세 개가 RULES_N 에 실려 있다', () => {
  for (const id of ['N37', 'N38', 'N39']) {
    assert.equal(RULES_N[id], PATTERN_RULES[id]);
    assert.equal(PATTERN_RULES[id].sev, 'fail');
  }
});

// N37 — 글자 크기 3가지
test('N37 실패: 화면 CSS 가 부품 소유·옛 크기 토큰을 고른다', () => {
  for (const token of ['--fan-description-size', '--fan-number-size', '--fan-heading-size', '--fan-chip-size', '--fan-badge-size']) {
    const m = scanFontSizeRoles(`.x{font-size:var(${token})}`, SCREEN_CSS);
    assert.deepEqual(keys(m), [`N37|font-size: var(${token})`], token);
  }
});

test('N37 실패: calc 안에 섞인 비허용 토큰도 잡고, 같은 값이 둘이면 개수 2', () => {
  const m = scanFontSizeRoles('.a{font-size:calc(var(--fan-body-size) + var(--fan-description-size))}.b{font-size:calc(var(--fan-body-size) + var(--fan-description-size))}', SCREEN_CSS);
  assert.equal([...m.values()][0], 2);
});

test('N37 통과: 18·16·13·h1 역할 토큰과 상속', () => {
  const css = ['--fan-section-size', '--fan-body-size', '--fan-body-size-wide', '--fan-item-title-size', '--fan-metadata-size', '--fan-h1-size']
    .map((t, i) => `.a${i}{font-size:var(${t})}`).join('') + '.b{font-size:inherit}.c{font-size:1em}';
  assert.equal(scanFontSizeRoles(css, SCREEN_CSS).size, 0);
});

test('N37 통과: 원시 px 는 D1 의 몫이라 여기서 세지 않는다, 사용자 정의 속성 선언도 제외', () => {
  assert.equal(scanFontSizeRoles('.x{font-size:16px}.y{--local-size:var(--fan-description-size)}', SCREEN_CSS).size, 0);
});

test('N37 대상 밖: fan-ui·globals·관리자·guide·캘린더 부품', () => {
  const css = '.x{font-size:var(--fan-description-size)}';
  for (const file of ['apps/web/components/fan-ui/fan-action.module.css', 'apps/web/app/globals.css', 'apps/web/app/admin/x/page.module.css', 'apps/web/app/guide/g.module.css', 'apps/web/components/fan-calendar/c.module.css']) {
    assert.equal(scanFontSizeRoles(css, file).size, 0, file);
  }
});

// N38 — 카드 안 카드
test('N38 실패: FanSurface 안에 FanSurface', () => {
  const code = 'export const A = () => (<FanSurface><p>x</p><FanSurface appearance="list"><li/></FanSurface></FanSurface>);';
  assert.deepEqual(keys(scanCardInCard(code, SCREEN_TSX)), ['N38|<FanSurface> inside <FanSurface>']);
});

test('N38 실패: 한 단계 건너 중첩(div 를 사이에 둠)과 셀프클로징도 센다', () => {
  const code = 'export const A = () => (<FanSurface><div><section><FanSurface /></section></div></FanSurface>);';
  assert.equal([...scanCardInCard(code, SCREEN_TSX).values()][0], 1);
});

test('N38 통과: 나란한 카드, plain 래퍼, 계산된 appearance', () => {
  assert.equal(scanCardInCard('const A = () => (<><FanSurface>a</FanSurface><FanSurface>b</FanSurface></>);', SCREEN_TSX).size, 0);
  assert.equal(scanCardInCard('const A = () => (<FanSurface appearance="plain"><FanSurface>b</FanSurface></FanSurface>);', SCREEN_TSX).size, 0);
  assert.equal(scanCardInCard('const A = () => (<FanSurface><FanSurface appearance={flat ? "plain" : "card"}>b</FanSurface></FanSurface>);', SCREEN_TSX).size, 0);
});

test('N38 통과: plain 래퍼 안 카드 속 plain 은 카드로 세지 않고, 그 안쪽 카드는 바깥 카드 때문에 센다', () => {
  const code = 'const A = () => (<FanSurface><FanSurface appearance="plain"><FanSurface>b</FanSurface></FanSurface></FanSurface>);';
  assert.equal([...scanCardInCard(code, SCREEN_TSX).values()][0], 1);
});

test('N38 끄기: 이유가 있는 disable 주석만 통과', () => {
  const withReason = 'const A = () => (<FanSurface>{/* design-lint-disable N38 -- 값 하나를 담은 카드가 아니라 사진 틀 */}<FanSurface>b</FanSurface></FanSurface>);';
  assert.equal(scanCardInCard(withReason, SCREEN_TSX).size, 0);
  const noReason = 'const A = () => (<FanSurface>{/* design-lint-disable N38 -- */}<FanSurface>b</FanSurface></FanSurface>);';
  assert.equal(scanCardInCard(noReason, SCREEN_TSX).size, 1);
});

test('N38 대상 밖: fan-ui·테스트·css 는 보지 않는다', () => {
  const code = 'const A = () => (<FanSurface><FanSurface>b</FanSurface></FanSurface>);';
  assert.equal(scanCardInCard(code, 'apps/web/components/fan-ui/fan-x.tsx').size, 0);
  assert.equal(scanCardInCard(code, 'apps/web/features/x/y.ts').size, 0);
});

// N39 — 마스코트
const ASSETS = ['/images/m/a.webp', '/images/m/b.webp', '/images/m/c.webp'];
test('N39 실패: 한 파일이 등록 마스코트를 2종 이상 쓰면 쓴 애셋마다 1건', () => {
  const code = 'const a = "/images/m/a.webp"; const b = "/images/m/b.webp"; const again = "/images/m/a.webp";';
  assert.deepEqual(keys(scanMascots(code, SCREEN_TSX, ASSETS)).sort(), ['N39|mascot art /images/m/a.webp', 'N39|mascot art /images/m/b.webp']);
});

test('N39 통과: 1종만 쓰거나 등록되지 않은 그림', () => {
  assert.equal(scanMascots('const a = "/images/m/a.webp";', SCREEN_TSX, ASSETS).size, 0);
  assert.equal(scanMascots('const a = "/images/real/photo.webp"; const b = "/images/real/photo2.webp";', SCREEN_TSX, ASSETS).size, 0);
  assert.equal(scanMascots('x "/images/m/a.webp" "/images/m/b.webp"', SCREEN_TSX, []).size, 0);
});

test('N39 등록부 읽기: 없거나 깨졌으면 조용히 끄지 않고 오류, 실제 등록부는 문자열 목록', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mascot-'));
  assert.throws(() => loadMascotAssets(join(dir, 'none.json')));
  writeFileSync(join(dir, 'bad.json'), '{');
  assert.throws(() => loadMascotAssets(join(dir, 'bad.json')));
  writeFileSync(join(dir, 'noassets.json'), '{}');
  assert.throws(() => loadMascotAssets(join(dir, 'noassets.json')), /no assets list/);
  writeFileSync(join(dir, 'ok.json'), JSON.stringify({ assets: ['/a.webp', 3, ''] }));
  assert.deepEqual(loadMascotAssets(join(dir, 'ok.json')), ['/a.webp']);
  const real = loadMascotAssets();
  assert.ok(real.length >= 2 && real.every((a) => a.startsWith('/images/')));
});

// 묶음: scanNFile 이 세 규칙을 함께 돌린다
test('scanNFile 이 N37·N38·N39 를 기존 규칙과 함께 센다', () => {
  assert.ok(scanNFile(SCREEN_CSS, '.x{font-size:var(--fan-description-size)}').has('N37|font-size: var(--fan-description-size)'));
  assert.ok(scanNFile(SCREEN_TSX, 'export const A = () => (<FanSurface><FanSurface>b</FanSurface></FanSurface>);').has('N38|<FanSurface> inside <FanSurface>'));
  const both = scanPatternFile(SCREEN_TSX, 'x "/images/m/a.webp" "/images/m/b.webp"', ASSETS);
  assert.equal(both.size, 2);
});
