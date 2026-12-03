import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  scalesFrom, lintNodes, lintLayout, lintConsistency, consensusOf, findSectionStack, shadowSignature, makeBaseline, diffBaseline, violationKey, renderTable, summarize,
} from './ds-runtime-lint-core.mjs';
import { parseArgs, screensForChanges, loadScreens, scopeBaseline, mergeBaseline, run, renderReport } from './ds-runtime-lint.mjs';
import { collectInPage } from './ds-runtime-lint-collect.mjs';

const TOKENS = {
  space: { '--space-1': 4, '--space-2': 8, '--space-3': 12, '--space-4': 16, '--space-5': 20, '--space-6': 24, '--space-7': 28, '--space-8': 32, '--space-10': 40, '--space-12': 48, '--space-16': 64 },
  radius: { '--radius-pill': 999, '--radius-card': 16, '--radius-media': 12, '--radius-small': 8, '--radius-shortform-control': 22 },
  fontSize: { '--fan-h1-size': 26, '--fan-section-size': 18 },
  shadow: { '--shadow-overlay': '0 8px 24px rgb(0 0 0 / 8%)' },
  colors: { '--color-ink': [[17, 17, 17, 1]], '--color-accent': [[209, 27, 98, 1]], '--color-surface-focus': [[255, 240, 246, 1]], '--color-canvas': [[255, 255, 255, 1]], '--color-muted': [[110, 110, 110, 1]] },
  layout: { '--fan-section-gap': 24, '--fan-section-head-gap': 12 },
};
let seq = 0;
const node = (o = {}) => ({
  i: seq++, p: 0, tag: 'div', cls: [], role: '', txt: '', x: 0, y: 0, w: 300, h: 40, fs: 16, fw: 400, lh: 24, col: null, bg: [0, 0, 0, 0], bimg: false, bcol: null, bw: [0, 0, 0, 0],
  br: [0, 0, 0, 0], pd: [0, 0, 0, 0], mg: [0, 0, 0, 0], rg: 0, cg: 0, dsp: 'block', pos: 'static', ox: 'visible', sh: '', fl: '', sw: 0, cw: 0, img: false, disp: false, art: false, inh: false, ...o,
});
const text = (o) => node({ txt: '글자', col: [17, 17, 17, 1], ...o });
const rules = (list) => list.map((v) => `${v.rule}:${v.prop}`);

test('글자: 토큰 밖 크기·굵기·행간만 잡는다', () => {
  const v = lintNodes([text({ fs: 16 }), text({ fs: 15.5, lh: 23.25 }), text({ fs: 17, lh: 25.5 }), text({ fw: 500 }), text({ fw: 700 }), text({ lh: 'normal' }), text({ lh: 30, fs: 16 }), text({ fs: 28, fw: 800, lh: 34 }), text({ fs: 28, fw: 400, lh: 34 })], TOKENS);
  assert.deepEqual(rules(v).sort(), ['RT1:font-size', 'RT1:font-size', 'RT1:font-size', 'RT2:font-weight', 'RT3:line-height', 'RT3:line-height'].sort());
  assert.equal(v.find((x) => x.rule === 'RT1' && x.value === '17px').nearest, '16px');
});

test('글자: 디스플레이 글꼴은 300·600 굵기를 허용하고 글자 스케일 검사에서 빠진다', () => {
  const v = lintNodes([text({ disp: true, fw: 300, fs: 56 }), text({ disp: true, fw: 500, fs: 56 })], TOKENS);
  assert.deepEqual(rules(v), ['RT2:font-weight']);
});

test('간격: 4·8 격자 밖 padding·margin·gap, 가운데 정렬 auto 마진, 인라인·절대 위치는 건너뛴다', () => {
  const v = lintNodes([
    node({ pd: [6, 16, 6, 16] }),
    node({ mg: [0, 0, 28, 0] }),
    node({ dsp: 'flex', rg: 10, cg: 10 }),
    node({ dsp: 'flex', rg: 8, cg: 12 }),
    node({ mg: [0, 190, 0, 190] }),
    node({ dsp: 'inline', pd: [3, 4, 3, 4] }),
    node({ pos: 'absolute', mg: [14, 22, 14, 22] }),
    node({ mg: [0, 0, 70, 0] }),
  ], TOKENS);
  assert.deepEqual(rules(v).sort(), ['RT4:gap', 'RT4:margin-bottom', 'RT4:margin-bottom', 'RT4:padding-bottom', 'RT4:padding-top', 'RT9:margin-bottom'].sort());
  assert.equal(v.find((x) => x.prop === 'margin-bottom' && x.value === '28px').nearest, '24px', '28(--space-7)은 폐기 예정이라 격자에 없다');
});

test('반경: 16·12·8·알약·원은 통과, 20·6은 위반, 칠하지 않은 상자는 보지 않는다', () => {
  const painted = { bg: [255, 255, 255, 1] };
  const v = lintNodes([
    node({ ...painted, br: [16, 16, 16, 16] }), node({ ...painted, br: [8, 8, 8, 8] }), node({ ...painted, w: 100, h: 40, br: [999, 999, 999, 999] }),
    node({ ...painted, w: 32, h: 32, br: [16, 16, 16, 16] }), node({ ...painted, h: 80, br: [20, 20, 20, 20] }), node({ ...painted, br: [6, 0, 0, 0] }), node({ br: [20, 20, 20, 20] }),
  ], TOKENS);
  assert.deepEqual(v.map((x) => x.value), ['20px', '6px']);
});

test('색: 팔레트 밖 글자·바탕·테두리와 회색 면을 잡고 폐기 토큰은 근거로 삼지 않는다', () => {
  const v = lintNodes([
    text({ col: [17, 17, 17, 1] }),
    text({ col: [0, 0, 238, 1] }),
    node({ bg: [232, 232, 232, 1] }),
    node({ bg: [255, 245, 249, 1] }),
    node({ bg: [255, 240, 246, 1] }),
    node({ bg: [255, 255, 255, 1] }),
    node({ bw: [1, 1, 1, 1], bcol: [200, 10, 10, 1] }),
    node({ bg: [18, 18, 18, 1], cls: ['skipLink'] }),
  ], TOKENS);
  const got = rules(v);
  assert.deepEqual(got.sort(), ['RT6:background-color', 'RT6:background-color', 'RT6:border-color', 'RT6:color', 'RT7:background-color', 'RT6:background-color'].sort());
  assert.ok(!v.some((x) => /surface-focus/.test(x.nearest)), '폐기 토큰 이름을 가까운 토큰으로 내지 않는다');
  assert.ok(v.some((x) => x.rule === 'RT7' && x.value === '#e8e8e8'));
});

test('그림자: overlay 토큰과 번짐 없는 1px 고리는 통과, 다른 그림자·필터는 위반, 흐린 사진 여백은 예외', () => {
  assert.equal(shadowSignature('rgba(0, 0, 0, 0.08) 0px 8px 24px 0px'), shadowSignature('0 8px 24px rgb(0 0 0 / 8%)'));
  const v = lintNodes([
    node({ sh: 'rgba(0, 0, 0, 0.08) 0px 8px 24px 0px' }),
    node({ sh: 'lab(88.4 0 0.0000119209) 0px 0px 0px 1px' }),
    node({ sh: 'rgba(0, 0, 0, 0.2) 0px 4px 12px 0px' }),
    node({ fl: 'filter:blur(4px)' }),
    node({ img: true, tag: 'img', fl: 'filter:blur(18px) saturate(1.15)' }),
    node({ fl: ' backdrop:blur(8px)' }),
  ], TOKENS);
  assert.deepEqual(rules(v), ['RT8:box-shadow', 'RT8:filter', 'RT8:filter']);
});

const section = (y, h, extra = {}) => node({ p: 1, tag: 'section', y, h, ...extra });
const withMain = (items) => {
  seq = 0;
  const html = node({ tag: 'body', p: -1, y: 0, h: 2000 }); // 0
  const main = node({ tag: 'main', p: 0, y: 0, h: 2000 }); // 1
  items.forEach((f, i) => { f.i = 2 + i; f.p = 1; });
  return [html, main, ...items];
};

test('줄기: 구역 사이 간격이 서로 다르면 어긋난 구역을 RC2 로 잡는다', () => {
  const nodes = withMain([section(0, 100), section(124, 100), section(248, 100), section(388, 100), section(512, 100)]);
  const v = lintLayout(nodes, TOKENS, { viewport: { clientW: 390, w: 390, docW: 390 } });
  const rc2 = v.filter((x) => x.rule === 'RC2');
  assert.equal(rc2.length, 1);
  assert.equal(rc2[0].value, '40px');
  assert.match(rc2[0].nearest, /24px/);
});

test('줄기: 모두 같은 간격이면 통과, 격자 밖 같은 간격은 RC2', () => {
  let nodes = withMain([section(0, 100), section(124, 100), section(248, 100)]);
  assert.deepEqual(lintLayout(nodes, TOKENS, {}).filter((x) => x.rule === 'RC2'), []);
  nodes = withMain([section(0, 100), section(118, 100), section(236, 100)]);
  assert.equal(lintLayout(nodes, TOKENS, {}).filter((x) => x.rule === 'RC2').length, 1);
  assert.ok(findSectionStack(nodes));
});

test('줄기: 왼쪽 끝선이 2px 넘게 어긋나면 RC3, 2px 이하는 통과', () => {
  let nodes = withMain([section(0, 100, { x: 16, w: 358 }), section(124, 100, { x: 16, w: 358 }), section(248, 100, { x: 24, w: 342 })]);
  const v = lintLayout(nodes, TOKENS, { viewport: { clientW: 390 } }).filter((x) => x.rule === 'RC3');
  assert.deepEqual(v.map((x) => x.prop).sort(), ['left', 'right']);
  nodes = withMain([section(0, 100, { x: 16, w: 358 }), section(124, 100, { x: 17, w: 357 }), section(248, 100, { x: 16, w: 358 })]);
  assert.deepEqual(lintLayout(nodes, TOKENS, { viewport: { clientW: 390 } }).filter((x) => x.rule === 'RC3'), []);
});

test('격자: 가로·세로 간격이 다르면 RC4, 구역 제목 아래 간격이 12·8이 아니면 RC5, 가로 넘침은 RC6', () => {
  seq = 0;
  const body = node({ tag: 'body', p: -1 });
  const grid = node({ p: 0, dsp: 'grid', rg: 20, cg: 12, y: 0, h: 300 });
  const cells = [0, 1, 2, 3].map((k) => node({ p: grid.i, x: (k % 2) * 160, y: Math.floor(k / 2) * 140, w: 150, h: 120 }));
  const head = node({ p: 0, role: 'section-header', y: 400, h: 44 });
  const body2 = node({ p: 0, y: 460, h: 80 });
  const all = [body, grid, ...cells, head, body2].map((n, i) => ({ ...n, i }));
  all.forEach((n) => { if (n.p === grid.i) n.p = 1; });
  const v = lintLayout(all, TOKENS, { viewport: { docW: 420, clientW: 390 } });
  for (const rule of ['RC4', 'RC5', 'RC6']) assert.ok(v.some((x) => x.rule === rule), `${rule} 가 없다: ${v.map((x) => x.rule)}`);
  assert.equal(v.find((x) => x.rule === 'RC4').value, '20px / 12px');
  assert.equal(v.find((x) => x.rule === 'RC5').value, '16px');
});

test('역할 일관성: 같은 폭에서 다른 화면의 최빈값과 다른 카드 안쪽 여백을 RC1 로 잡는다', () => {
  const mk = (pd) => { seq = 0; return [node({ tag: 'body', p: -1 }), node({ role: 'card:card', p: 0, pd, br: [16, 16, 16, 16], bw: [1, 1, 1, 1] })]; };
  const pages = [
    { screen: 'a', width: 390, nodes: mk([16, 16, 16, 16]) },
    { screen: 'b', width: 390, nodes: mk([16, 16, 16, 16]) },
    { screen: 'c', width: 390, nodes: mk([16, 16, 16, 16]) },
    { screen: 'd', width: 390, nodes: mk([20, 20, 20, 20]) },
    { screen: 'a', width: 1440, nodes: mk([20, 20, 20, 20]) },
    { screen: 'b', width: 1440, nodes: mk([20, 20, 20, 20]) },
    { screen: 'c', width: 1440, nodes: mk([20, 20, 20, 20]) },
  ];
  const v = lintConsistency(pages);
  assert.equal(v.length, 1);
  assert.equal(v[0].screen, 'd');
  assert.match(v[0].prop, /card:card · padding/);
  assert.match(v[0].nearest, /16 16 16 16 \(3\/4곳, 4화면\)/);
});

test('역할 일관성: 일부 화면만 돌려도 저장해 둔 전체 화면의 합의로 견주므로 가짜 위반이 생기지 않는다', () => {
  const mk = (pd) => { seq = 0; return [node({ tag: 'body', p: -1 }), node({ role: 'card:card', p: 0, pd, br: [16, 16, 16, 16], bw: [1, 1, 1, 1] })]; };
  const all = ['a', 'b', 'c', 'd'].map((screen, i) => ({ screen, width: 390, nodes: mk(i === 3 ? [20, 20, 20, 20] : [16, 16, 16, 16]) }));
  const consensus = consensusOf(all);
  const gk = '390|div:card:card|padding';
  assert.equal(consensus[gk].mode, '16 16 16 16');
  assert.equal(consensus[gk].n, 3);
  // 일부(d 와 a)만 돌리면 이번 화면들만의 최빈값은 없다(2곳이 갈림) → 저장된 합의가 없으면 아무것도 말하지 않고, 있으면 d 만 잡는다.
  const subset = [all[0], all[3]];
  assert.deepEqual(lintConsistency(subset), []);
  assert.deepEqual(lintConsistency(subset, consensus).map((v) => v.screen), ['d']);
  // a 만 돌리면 합의와 같으므로 위반 0
  assert.deepEqual(lintConsistency([all[0]], consensus), []);
});

test('기준선: 있던 위반은 통과, 새 키와 크게 늘어난 개수만 새 위반, 줄어든 키는 센다', () => {
  const mkv = (o) => ({ screen: 'home', width: 390, rule: 'RT4', key: 'div.x', prop: 'padding-top', value: '6px', el: 'div.x', nearest: '4px', ...o });
  const base = makeBaseline([mkv({}), mkv({}), mkv({ prop: 'gap', value: '10px' })]);
  assert.equal(base.total, 3);
  assert.deepEqual(diffBaseline([mkv({}), mkv({}), mkv({ prop: 'gap', value: '10px' })], base).added, []);
  assert.equal(diffBaseline([mkv({ value: '5px' })], base).added.length, 1);
  assert.equal(diffBaseline([mkv({})], base).fixed, 1, 'gap 키는 사라졌다');
  const many = Array.from({ length: 11 }, () => mkv({})); // 기준 2개 → max(2×2, 2+8)=10개까지는 같은 위반
  assert.equal(diffBaseline(many.slice(0, 10), base).worse.length, 0);
  assert.equal(diffBaseline(many, base).worse.length, 1);
  assert.equal(violationKey(mkv({})), 'home|390|RT4|div.x|padding-top|6px');
});

test('기준선 병합: 실행한 화면·폭만 바꾸고 나머지는 보존한다', () => {
  const old = { keys: { 'home|390|RT4|a|p|1px': 2, 'groups|390|RT4|b|p|2px': 1, 'home|1440|RT4|a|p|1px': 4 } };
  const fresh = [{ screen: 'home', width: 390, rule: 'RT4', key: 'a', prop: 'p', value: '3px' }];
  const merged = mergeBaseline(old, fresh, ['home'], [390], { generatedAt: 'x' });
  assert.deepEqual(Object.keys(merged.keys).sort(), ['groups|390|RT4|b|p|2px', 'home|1440|RT4|a|p|1px', 'home|390|RT4|a|p|3px']);
  assert.equal(merged.total, 1 + 4 + 1);
  assert.deepEqual(Object.keys(scopeBaseline(old, ['home'], [390]).keys), ['home|390|RT4|a|p|1px']);
});

test('화면 선택: 공통 파일이 바뀌면 전체, 화면 코드만 바뀌면 그 화면만, 무관하면 건너뜀', () => {
  const config = loadScreens();
  assert.equal(config.screens.length, 20);
  assert.deepEqual(config.widths, [390, 1440]);
  assert.equal(screensForChanges(config, ['apps/web/components/fan-ui/fan-surface.module.css']).ids.length, 20);
  assert.equal(screensForChanges(config, ['apps/web/app/globals.css']).why, 'shared');
  assert.deepEqual(screensForChanges(config, ['apps/web/features/chemi/x.tsx', 'apps/web/app/benefits/page.tsx']).ids.sort(), ['benefits', 'chemi']);
  assert.deepEqual(screensForChanges(config, ['apps/web/server/a.ts', 'README.md']), { ids: [], why: 'none' });
  const ids = new Set(config.screens.map((s) => s.id));
  assert.equal(ids.size, 20, '화면 id 가 겹치지 않는다');
});

test('인자 해석', () => {
  const o = parseArgs(['--base-url', 'http://127.0.0.1:3000/', '--screens', 'home, groups', '--widths', '390', '--update-baseline', '--warn-only']);
  assert.equal(o.baseUrl, 'http://127.0.0.1:3000');
  assert.deepEqual(o.screens, ['home', 'groups']);
  assert.deepEqual(o.widths, [390]);
  assert.ok(o.update && o.warnOnly);
  assert.throws(() => parseArgs(['--nope']), /알 수 없는 옵션/);
  assert.throws(() => parseArgs(['--screens']), /값이 없다/);
});

test('심볼릭 링크 경로로 실행해도 main 이 돈다(예전엔 아무 출력 없이 0 으로 끝났다)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ds-rt-link-'));
  try {
    const link = join(dir, 'link.mjs');
    symlinkSync(resolve(fileURLToPath(import.meta.url), '../ds-runtime-lint.mjs'), link);
    const out = execFileSync(process.execPath, [link, '--list-screens'], { encoding: 'utf8' });
    assert.match(out, /^home\t\/\t홈/m);
    assert.equal(out.trim().split('\n').length, 20);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('화면 변경이 없으면 브라우저를 열지 않고 건너뛴다', async () => {
  const r = await run({ baseUrl: 'http://x', changedFrom: 'abc', widths: [390] }, { changedFiles: () => ['README.md'], loadPlaywright: () => { throw new Error('열면 안 된다'); } });
  assert.equal(r.none, true);
  await assert.rejects(run({ baseUrl: 'http://x', screens: ['nope'] }, { loadPlaywright: () => { throw new Error('x'); } }), /알 수 없는 화면 nope/);
});

test('보고 표: 간격·배치가 먼저, 같은 위반은 한 줄로 묶는다', () => {
  const mk = (rule, prop, value) => ({ screen: 'home', width: 390, rule, key: 'k', el: 'div', prop, value, nearest: 'n', y: 0 });
  const list = [mk('RT1', 'font-size', '17px'), mk('RC2', 'gap-above', '40px'), mk('RC2', 'gap-above', '40px')];
  const table = renderTable(list, { limit: 10 });
  const lines = table.split('\n');
  assert.match(lines[2], /RC2.*\| 2 \|/);
  assert.match(lines[3], /RT1/);
  const md = renderReport({ violations: list, skipped: [{ screen: 'x', width: 390, reason: '404' }], widths: [390], screens: ['home'], pages: [{ screen: 'home', width: 390 }] }, null, { baseUrl: 'http://x', limit: 10, date: '2026-12-03' });
  assert.match(md, /^# 화면 린트 \(2026-12-03\)/);
  assert.match(md, /못 연 화면: x@390\(404\)/);
  assert.equal(summarize(list).byRule.RC2, 2);
});

test('역할 일관성: 제목은 단계(page·section)별로, 같은 역할도 태그별로 묶어 다른 단계끼리 견주지 않는다', () => {
  const mk = (cls, fs, tag = 'h2') => { seq = 0; return [node({ tag: 'body', p: -1 }), node({ tag, role: 'heading:standard', cls: ['heading', cls], p: 0, fs, fw: 700, lh: fs * 1.2, txt: '제목' })]; };
  const pages = [
    { screen: 'a', width: 390, nodes: mk('page', 26, 'h1') }, { screen: 'b', width: 390, nodes: mk('page', 26, 'h1') }, { screen: 'c', width: 390, nodes: mk('page', 26, 'h1') },
    { screen: 'a', width: 390, nodes: mk('section', 18) }, { screen: 'b', width: 390, nodes: mk('section', 18) }, { screen: 'c', width: 390, nodes: mk('section', 18) },
  ];
  assert.deepEqual(lintConsistency(pages), []);
  pages.push({ screen: 'd', width: 390, nodes: mk('section', 20) });
  const v = lintConsistency(pages).filter((x) => x.prop.includes('font-size'));
  assert.deepEqual(v.map((x) => [x.screen, x.value]), [['d', '20']]);
});

test('보고 표: 같은 위반이 여러 화면에 있으면 한 줄로 묶고, 8px 미만 안쪽 간격은 보조 표로 간다', () => {
  const mk = (screen, o = {}) => ({ screen, width: 390, rule: 'RT4', key: 'footer', el: 'footer', prop: 'padding-top', value: '6px', nearest: '4px', y: 0, ...o });
  const table = renderTable(['a', 'b', 'c', 'd', 'e'].map((s) => mk(s)), { limit: 10 });
  const rows = table.split('\n').filter((l) => l.startsWith('| RT4'));
  assert.equal(rows.length, 1);
  assert.match(rows[0], /a, b, c 외 2/);
  assert.match(rows[0], /\| 5 \|$/);
  const md = renderReport({ violations: [mk('a', { micro: true }), mk('a', { prop: 'margin-top', value: '28px', micro: false })], skipped: [], widths: [390], screens: ['a'], pages: [{ screen: 'a', width: 390 }] }, null, { limit: 10, date: '2026-12-03' });
  const [first, second] = md.split('### ').filter((x) => /^(간격|8px)/.test(x));
  assert.match(first, /^간격·배치 위반\(1순위\)[\s\S]*28px/);
  assert.doesNotMatch(first, /6px/);
  assert.match(second, /^8px 미만[\s\S]*6px/);
});

// ---- 실제 브라우저로 수집기까지 거치는 시험. 크로미움이 없으면 건너뛴다.
async function chromium() {
  const root = resolve(fileURLToPath(import.meta.url), '../..');
  for (const spec of ['playwright', resolve(root, 'node_modules/playwright/index.mjs')]) {
    try { const m = await import(spec); const b = await m.chromium.launch(); return { m, b }; } catch { /* 다음 */ }
  }
  return null;
}

const FIXTURE = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
:root{--space-1:4px;--space-2:8px;--space-3:12px;--space-4:16px;--space-6:24px;--space-10:40px;--radius-card:16px;--radius-small:8px;--color-ink:oklch(18% 0 0);--color-canvas:#fff;--color-accent:#d11b62;--fan-section-gap:var(--space-6);--fan-section-head-gap:var(--space-3);--fan-section-size:18px;--shadow-overlay:0 8px 24px rgb(0 0 0 / 8%)}
body{margin:0;font:400 16px/1.5 sans-serif;color:var(--color-ink);background:#fff}
main{padding:16px;display:flex;flex-direction:column}
.card{border:1px solid #e5e5e5;border-radius:var(--radius-card);padding:16px;background:#fff}
.bad{padding:6px 10px;border-radius:20px;background:#e8e8e8;font-size:17px;border:1px solid #ccc;min-height:80px}
</style></head><body><main>
<section class="card" data-fan-surface-card data-appearance="card"><p>첫 카드</p></section>
<section class="card" data-fan-surface-card data-appearance="card" style="margin-top:24px"><p>둘째 카드</p></section>
<section class="card" data-fan-surface-card data-appearance="card" style="margin-top:40px"><p>셋째 카드</p></section>
<div class="bad" style="margin-top:24px">토큰 밖 상자</div>
<div data-art="print" style="padding:3px;background:#e8e8e8">소품</div>
</main></body></html>`;

test('실제 크로미움: 수집기가 계산된 스타일·토큰을 읽고 어긋난 값을 잡는다', async (t) => {
  const pw = await chromium();
  if (!pw) { t.skip('크로미움 없음'); return; }
  const server = createServer((req, res) => { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(FIXTURE); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const ctx = await pw.b.newContext({ viewport: { width: 390, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const got = await page.evaluate(collectInPage);
    assert.equal(got.tokens.space['--space-3'], 12);
    assert.equal(got.tokens.radius['--radius-card'], 16);
    assert.equal(got.tokens.layout['--fan-section-gap'], 24);
    assert.deepEqual(got.tokens.colors['--color-canvas'][0], [255, 255, 255, 1]);
    const ink = got.tokens.colors['--color-ink'][0];
    assert.ok(ink[0] === ink[1] && ink[1] === ink[2] && ink[0] < 40, 'oklch 색을 rgb 로 바꾼다');
    assert.ok(got.nodes.filter((n) => n.txt === '소품').every((n) => n.art), 'data-art 소품은 art 로 표시된다');
    const cards = got.nodes.filter((n) => n.role === 'card:card');
    assert.equal(cards.length, 3);
    assert.deepEqual(cards[0].pd, [16, 16, 16, 16]);

    const v = [
      ...lintNodes(got.nodes, got.tokens, { viewport: got.viewport }),
      ...lintLayout(got.nodes, got.tokens, { viewport: got.viewport }),
    ];
    const bad = v.filter((x) => x.el.includes('토큰 밖 상자'));
    assert.deepEqual([...new Set(bad.map((x) => x.rule))].sort(), ['RT1', 'RT4', 'RT5', 'RT6', 'RT7'].sort(), JSON.stringify(bad));
    const rc2 = v.filter((x) => x.rule === 'RC2');
    assert.ok(rc2.length >= 1, '카드 사이 간격 24·40 이 섞이면 RC2: ' + JSON.stringify(v.map((x) => x.rule)));
    assert.ok(!v.some((x) => x.el.includes('소품')), 'data-art 소품은 판정하지 않는다');

    // 같은 입력을 같은 결과로(결정성)
    const again = lintNodes(got.nodes, got.tokens, { viewport: got.viewport });
    assert.deepEqual(again.map(violationKey), v.filter((x) => x.rule.startsWith('RT')).map(violationKey));
  } finally {
    await pw.b.close();
    server.close();
  }
});
