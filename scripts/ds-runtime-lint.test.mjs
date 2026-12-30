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

test('색: 그림 가장자리에서 뽑은 채움색(data-ds-image-sampled)은 바탕색 검사에서 뺀다', () => {
  const v = lintNodes([
    node({ bg: [254, 238, 225, 1], sampled: true }),
    node({ bg: [232, 232, 232, 1], sampled: true }),
    node({ bg: [254, 238, 225, 1] }),
  ], TOKENS);
  assert.deepEqual(rules(v), ['RT6:background-color']);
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

// body > main > [머리 > 칸 4개 > 줄 4개(8·4·8px), 본문 > 구역 gaps]. 본문 구역이 4개 이하면 머리 칸이 뽑힌다.
const withHead = (head, gaps = []) => {
  seq = 0;
  const html = node({ tag: 'body', p: -1, h: 2000 });
  const main = node({ tag: 'main', p: 0, h: 2000 });
  const top = node({ p: 1, y: 0, h: 184, ...head });
  const wraps = [0, 1, 2, 3].map(() => node({ p: top.i, y: 0, h: 184 })); // 사진 칸·정보 칸처럼 자식이 여럿인 머리
  const rows = [0, 48, 92, 140].map((y) => node({ p: wraps[0].i, cls: ['actions'], y, h: 40 }));
  const body = node({ p: 1, y: 208, h: 600 });
  let y = 208;
  const sections = [0, ...gaps].map((g) => { const s = node({ p: body.i, tag: 'section', y: y + g, h: 100 }); y += g + 100; return s; });
  return [html, main, top, ...wraps, ...rows, body, ...sections];
};

test('줄기: 머리(<header>·banner·공용 머리) 안의 줄은 구역으로 세지 않는다', () => {
  for (const head of [{ tag: 'header' }, { head: true }, { role: 'site-header' }]) {
    const nodes = withHead(head);
    assert.equal(findSectionStack(nodes), null, JSON.stringify(head));
    assert.deepEqual(lintLayout(nodes, TOKENS, {}).filter((x) => x.rule === 'RC2'), []);
  }
});

test('줄기: 머리 칸이 뽑히는 화면에서 다른 칸을 대신 줄기로 고르지 않는다', () => {
  const nodes = withHead({ tag: 'header' }, [12, 12]); // 구역 하나의 안쪽(제목→표→설명 12px). 구역 간격이 아니다
  assert.equal(findSectionStack(nodes), null);
  assert.deepEqual(lintLayout(nodes, TOKENS, {}).filter((x) => x.rule === 'RC2'), []);
});

test('줄기: 머리가 있어도 본문 칸이 뽑히면 머리 밖 구역의 간격 위반은 그대로 잡는다', () => {
  const nodes = withHead({ tag: 'header' }, [24, 40, 24, 24]);
  const rc2 = lintLayout(nodes, TOKENS, {}).filter((x) => x.rule === 'RC2');
  assert.deepEqual(rc2.map((x) => x.value), ['40px']);
});

test('줄기: 머리는 바깥 줄기의 한 구역으로는 센다', () => {
  const nodes = withMain([section(0, 100, { tag: 'header' }), section(140, 100), section(264, 100), section(388, 100)]);
  const rc2 = lintLayout(nodes, TOKENS, {}).filter((x) => x.rule === 'RC2');
  assert.deepEqual(rc2.map((x) => x.value), ['40px']);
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
  assert.equal(config.screens.length, 24); // 20 + 케미 성장 2(비로그인·세션) + 엘리나 팬페이지 홈(FB-1221) + 일상
  assert.deepEqual(config.widths, [390, 1440]);
  assert.equal(screensForChanges(config, ['apps/web/components/fan-ui/fan-surface.module.css']).ids.length, 24);
  assert.equal(screensForChanges(config, ['apps/web/app/globals.css']).why, 'shared');
  assert.deepEqual(screensForChanges(config, ['apps/web/features/chemi/x.tsx', 'apps/web/app/benefits/page.tsx']).ids.sort(), ['benefits', 'chemi']);
  assert.deepEqual(screensForChanges(config, ['apps/web/server/a.ts', 'README.md']), { ids: [], why: 'none' });
  const ids = new Set(config.screens.map((s) => s.id));
  assert.equal(ids.size, 24, '화면 id 가 겹치지 않는다');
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
    assert.equal(out.trim().split('\n').length, 24);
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

// ---- W3(CHEMI-GROW-W3-LINT-1206): 성장 탭 등록, 경로 누락·인증 우회·측정 0개·낮추기 전용 기준선 ----
import { validateScreenConfig, judgeCapture, splitByAuth, widthsFor, lowerOnlyKeys, lowerOnlyFiles, raisedKeys } from './ds-runtime-lint-guard.mjs';
import { lowerBaseline, trackedFiles } from './ds-runtime-lint.mjs';
import { designRaised, runtimeRaised } from './baseline-freeze.mjs';

const growth = (id) => loadScreens().screens.find((s) => s.id === id);

test('성장 탭: /chemi?tab=growth 가 두 폭 엄격 화면으로 등록되고 성장 소스 변경이 그 화면을 연다', () => {
  const config = loadScreens();
  const g = growth('chemi-growth');
  assert.equal(g.path, '/chemi?tab=growth');
  assert.deepEqual(g.widths, [390, 1440]);
  assert.equal(g.strict, true);
  assert.ok(g.expect.length >= 2, '방과 앨범의 고유 요소를 둘 다 확인한다');
  const s = growth('chemi-growth-session');
  assert.equal(s.auth, 'session');
  assert.equal(s.path, g.path);
  for (const f of ['apps/web/app/chemi/growth/growth.module.css', 'apps/web/app/chemi/growth/room-stage.tsx', 'apps/web/public/chemi/grow/album-yuna-2-v1.webp']) {
    const ids = screensForChanges(config, [f]).ids;
    assert.ok(ids.includes('chemi-growth') && ids.includes('chemi-growth-session'), f);
  }
  assert.equal(screensForChanges(config, ['apps/web/app/benefits/page.tsx']).ids.includes('chemi-growth'), false);
  // 화면이 폭을 정했으면 실행 옵션으로 줄이지 못한다
  assert.deepEqual(widthsFor(g, [390], [390, 1440]), [390, 1440]);
  assert.deepEqual(widthsFor({ id: 'x' }, [390], [390, 1440]), [390]);
});

test('경로 누락: 실제 저장소의 화면 목록은 모든 sources·shared 경로에 파일이 있다', () => {
  assert.deepEqual(validateScreenConfig(loadScreens(), trackedFiles()), []);
});

test('경로 누락: 없는 폴더·겹친 id·잘못된 auth·expect 없는 strict 화면은 실패', () => {
  const files = ['apps/web/app/chemi/growth/growth.tsx'];
  const ok = { id: 'a', path: '/a?tab=x', sources: ['apps/web/app/chemi/'], strict: true, expect: [{ selector: 'main' }] };
  const base = { widths: [390, 1440], shared: [], screens: [ok] };
  assert.deepEqual(validateScreenConfig(base, files), []);
  const kinds = (screens, extra = {}) => validateScreenConfig({ ...base, ...extra, screens }, files).map((p) => p.kind);
  assert.deepEqual(kinds([{ ...ok, sources: ['apps/web/app/chemi/grwoth/'] }]), ['missing-path']);
  assert.deepEqual(kinds([ok, ok]), ['config']);
  assert.deepEqual(kinds([{ ...ok, auth: 'cookie' }]), ['config']);
  assert.deepEqual(kinds([{ ...ok, expect: [] }]), ['config']);
  assert.deepEqual(kinds([{ ...ok, path: 'chemi' }]), ['config']);
  assert.deepEqual(kinds([ok], { shared: ['apps/web/app/gone.css'] }), ['missing-path']);
});

const good = { finalUrl: 'http://x/chemi?tab=growth', status: 200, nodeCount: 120, expectFound: [{ selector: 'a', min: 1, found: 1 }, { selector: 'b', min: 6, found: 6 }], textMissing: [] };
const S = { id: 'chemi-growth', path: '/chemi?tab=growth', strict: true };

test('화면 판정: 정상은 통과, 방·앨범 요소가 안 뜨면 expect-missing', () => {
  assert.deepEqual(judgeCapture(S, 390, good), { problems: [], measurable: true });
  const noAlbum = judgeCapture(S, 390, { ...good, expectFound: [good.expectFound[0], { selector: 'b', label: '성장 앨범 6칸', min: 6, found: 2 }] });
  assert.deepEqual(noAlbum.problems.map((p) => p.kind), ['expect-missing']);
  assert.match(noAlbum.problems[0].msg, /성장 앨범 6칸/);
  assert.equal(noAlbum.measurable, true);
  assert.deepEqual(judgeCapture(S, 1440, { ...good, textMissing: ['\\d+ / 6'] }).problems.map((p) => p.kind), ['expect-missing']);
});

test('화면 판정: 측정 0개와 로그인 화면으로 넘어간 화면(인증 우회)은 실패하고 값을 재지 않는다', () => {
  const zero = judgeCapture(S, 390, { ...good, nodeCount: 0 });
  assert.deepEqual(zero.problems.map((p) => p.kind), ['zero-measure']);
  assert.equal(zero.measurable, false);
  const bypass = judgeCapture({ id: 'my', path: '/my' }, 390, { ...good, finalUrl: 'http://x/login?returnTo=%2Fmy' });
  assert.deepEqual(bypass.problems.map((p) => p.kind), ['auth-bypass']);
  assert.equal(bypass.measurable, false);
  assert.match(bypass.problems[0].msg, /auth: "session"/);
  // 로그인 화면 자체를 여는 화면은 해당 없음
  assert.equal(judgeCapture({ id: 'login', path: '/login' }, 390, { ...good, finalUrl: 'http://x/login' }).problems.length, 0);
});

test('화면 판정: 정해진 폭이 열리지 않으면 strict 화면만 실패, 나머지는 보고만', () => {
  assert.deepEqual(judgeCapture(S, 1440, { skipped: '상태 404' }).problems.map((p) => p.kind), ['not-opened']);
  assert.equal(judgeCapture({ id: 'home', path: '/' }, 390, { skipped: '상태 404' }).problems.length, 0);
});

test('세션 화면: 세션이 없으면 열지 않고(로그인 화면을 재지 않는다), 있으면 연다', () => {
  const screens = [{ id: 'a' }, { id: 'b', auth: 'session' }];
  assert.deepEqual(splitByAuth(screens, false).authSkipped.map((s) => s.id), ['b']);
  assert.deepEqual(splitByAuth(screens, false).runnable.map((s) => s.id), ['a']);
  assert.deepEqual(splitByAuth(screens, true).authSkipped, []);
});

test('run: 세션 없이 세션 화면을 직접 고르면 session-missing, 화면 안 열고 건너뛴 것은 authSkipped 로 남는다', async () => {
  const io = { loadPlaywright: () => { throw new Error('열면 안 된다'); } };
  const r = await run({ baseUrl: 'http://x', screens: ['chemi-growth-session'], requireSession: false }, io);
  assert.deepEqual(r.failures.map((f) => f.kind), ['session-missing']);
  assert.deepEqual(r.authSkipped, ['chemi-growth-session']);
  assert.equal(r.none, false);
});

test('run: 가짜 브라우저로 두 폭을 모두 열고 잰 주소·요소 수를 남긴다. 한 폭이 안 열리면 실패', async () => {
  const fakePw = { chromium: { launch: async () => ({ newContext: async () => ({ close: async () => {} }), close: async () => {} }) } };
  const page = (finalUrl) => ({ collected: { nodes: [node({ txt: '글자', col: [17, 17, 17, 1] })], tokens: TOKENS, viewport: { w: 390 } }, finalUrl, status: 200, nodeCount: 1, expectFound: [{ selector: 'a', min: 1, found: 1 }], textMissing: [] });
  const opened = [];
  const okIo = { loadPlaywright: async () => fakePw, capturePage: async (c, url, width) => { opened.push(width); return page('http://x/chemi?tab=growth'); } };
  const r = await run({ baseUrl: 'http://x', screens: ['chemi-growth'], widths: [390] }, okIo);
  assert.deepEqual(opened.sort((a, b) => a - b), [390, 1440], '--widths 390 으로도 성장 탭은 두 폭을 연다');
  assert.deepEqual(Object.keys(r.measured).sort(), ['chemi-growth@1440', 'chemi-growth@390']);
  assert.deepEqual(r.failures, []);
  const halfIo = { loadPlaywright: async () => fakePw, capturePage: async (c, url, width) => (width === 1440 ? { skipped: '상태 500', finalUrl: url } : page('http://x/chemi?tab=growth')) };
  const half = await run({ baseUrl: 'http://x', screens: ['chemi-growth'] }, halfIo);
  assert.deepEqual(half.failures.map((f) => `${f.kind}@${f.width}`), ['not-opened@1440']);
  const loginIo = { loadPlaywright: async () => fakePw, capturePage: async () => page('http://x/login') };
  const bypass = await run({ baseUrl: 'http://x', screens: ['chemi-growth'] }, loginIo);
  assert.deepEqual(bypass.failures.map((f) => f.kind), ['auth-bypass', 'auth-bypass']);
  assert.equal(bypass.pages.length, 0);
});

test('기준선 낮추기: 줄거나 사라진 키만 반영하고 올릴 키는 올리지 않는다', () => {
  const old = { 'chemi-growth|390|RT4|a|padding|65px': 2, 'chemi-growth|1440|RT8|b|filter|x': 6, 'home|390|RT4|c|gap|7px': 1 };
  const r = lowerOnlyKeys(old, { 'chemi-growth|390|RT4|a|padding|65px': 1, 'chemi-growth|390|RT1|n|font-size|17px': 1 }, ['chemi-growth'], [390]);
  assert.equal(r.keys['chemi-growth|390|RT4|a|padding|65px'], 1);
  assert.equal(r.keys['chemi-growth|1440|RT8|b|filter|x'], 6, '실행하지 않은 폭은 그대로');
  assert.equal(r.keys['home|390|RT4|c|gap|7px'], 1, '실행하지 않은 화면은 그대로');
  assert.equal(r.keys['chemi-growth|390|RT1|n|font-size|17px'], undefined, '새 키는 올리지 않는다');
  assert.deepEqual(r.raised.map((x) => x.key), ['chemi-growth|390|RT1|n|font-size|17px']);
  const up = lowerOnlyKeys({ 'a|390|r': 1 }, { 'a|390|r': 3 }, ['a'], [390]);
  assert.equal(up.keys['a|390|r'], 1);
  assert.equal(up.raised[0].now, 3);
  assert.equal(lowerOnlyKeys({ 'a|390|r': 1 }, {}, ['a'], [390]).dropped, 1);
});

test('기준선 처음 동결: 키가 없는 새 화면만, --seed-screen 으로 고른 것만', () => {
  const fresh = { 'chemi-growth|390|RT4|a|p|65px': 1 };
  assert.equal(lowerOnlyKeys({}, fresh, ['chemi-growth'], [390]).raised.length, 1, '고르지 않으면 올림으로 막힌다');
  const seeded = lowerOnlyKeys({}, fresh, ['chemi-growth'], [390], ['chemi-growth']);
  assert.deepEqual(seeded.raised, []);
  assert.equal(seeded.seeded, 1);
  assert.deepEqual(seeded.seededScreens, ['chemi-growth']);
  const again = lowerOnlyKeys({ 'chemi-growth|1440|RT8|b|f|x': 1 }, fresh, ['chemi-growth'], [390], ['chemi-growth']);
  assert.equal(again.raised.length, 1, '이미 기준선에 키가 있는 화면은 다시 동결할 수 없다');
  const lb = lowerBaseline({ version: 1, baseUrl: 'https://dev.kyaa.io', consensus: { k: 1 }, keys: {} }, [{ screen: 'chemi-growth', width: 390, rule: 'RT4', key: 'a', prop: 'p', value: '65px' }], ['chemi-growth'], [390], { generatedAt: 't', baseUrl: 'http://localhost:3427', head: 'abc' }, null, ['chemi-growth']);
  assert.equal(lb.baseline.baseUrl, 'https://dev.kyaa.io');
  assert.equal(lb.baseline.seeded['chemi-growth'].from, 'http://localhost:3427');
  assert.deepEqual(lb.baseline.consensus, { k: 1 });
});

test('design-lint 기준선 낮추기: 파일별 키가 줄면 반영, 늘면 막고, 새 규칙만 --seed-rule 로 동결', () => {
  const old = { rules: { N35: 1 }, files: { 'apps/web/app/chemi/growth/growth.module.css': { 'N35|.photo': 1 } } };
  const scan = (o) => Object.fromEntries(Object.entries(o).map(([f, m]) => [f, new Map(Object.entries(m))]));
  assert.deepEqual(lowerOnlyFiles(old, scan({ 'apps/web/app/chemi/growth/growth.module.css': { 'N35|.photo': 1 } })).raised, []);
  const more = lowerOnlyFiles(old, scan({ 'apps/web/app/chemi/growth/growth.module.css': { 'N35|.photo': 2, 'N27|.x': 1 } }));
  assert.equal(more.raised.length, 2);
  assert.equal(more.files['apps/web/app/chemi/growth/growth.module.css']['N35|.photo'], 1);
  const fixed = lowerOnlyFiles(old, scan({}));
  assert.deepEqual(fixed.files, {});
  assert.equal(fixed.lowered, 1);
  assert.deepEqual(lowerOnlyFiles(old, scan({ 'a.css': { 'N99|.n': 3 } }), ['N99']).raised, [], '기준선에 없는 새 규칙은 처음 한 번 동결');
  assert.equal(lowerOnlyFiles(old, scan({ 'a.css': { 'N35|.n': 3 } }), ['N35']).raised.length > 0, true, '이미 있는 규칙은 --seed-rule 로도 못 올린다');
});

test('CI 기준선 동결 검사: 늘거나 새로 생긴 키는 실패, 줄거나 같은 키가 파일 사이로 옮겨 간 것은 통과', () => {
  const base = { rules: { N35: 3 }, files: { 'a.css': { 'N35|.p': 2 }, 'b.css': { 'N35|.q': 1 } } };
  assert.deepEqual(designRaised(base, base), []);
  assert.deepEqual(designRaised(base, { rules: { N35: 2 }, files: { 'a.css': { 'N35|.p': 1 }, 'b.css': { 'N35|.q': 1 } } }), []);
  assert.equal(designRaised(base, { rules: { N35: 4 }, files: { 'a.css': { 'N35|.p': 3 }, 'b.css': { 'N35|.q': 1 } } }).length, 1);
  assert.equal(designRaised(base, { rules: { N35: 3 }, files: { 'a.css': { 'N35|.p': 2 }, 'b.css': { 'N35|.q': 1 }, 'c.css': { 'N35|.p': 1 } } }).length, 1, '새 파일에 같은 키가 생기면 총합이 늘어난 것');
  assert.deepEqual(designRaised(base, { rules: { N35: 3 }, files: { 'a.css': { 'N35|.p': 1 }, 'c.css': { 'N35|.p': 1 }, 'b.css': { 'N35|.q': 1 } } }), [], '파일 이동은 총합이 같다');
  assert.deepEqual(designRaised(base, { rules: { N35: 3, N99: 2 }, files: { ...base.files, 'd.css': { 'N99|.z': 2 } } }), [], '기준 커밋에 없던 새 규칙의 처음 동결');
  const rtBase = { keys: { 'home|390|RT4|a|p|7px': 1 } };
  assert.deepEqual(runtimeRaised(rtBase, rtBase, ['home']), []);
  assert.equal(runtimeRaised(rtBase, { keys: { 'home|390|RT4|a|p|7px': 2 } }, ['home']).length, 1);
  assert.equal(runtimeRaised(rtBase, { keys: { ...rtBase.keys, 'home|390|RT1|z|fs|17px': 1 } }, ['home']).length, 1);
  assert.deepEqual(runtimeRaised(rtBase, { keys: { ...rtBase.keys, 'chemi-growth|390|RT4|z|p|65px': 1 } }, ['home']), [], '기준 커밋에 없던 새 화면의 처음 동결');
  assert.equal(raisedKeys({}, { k: 1 }).length, 1);
});

test('RC7: 테두리 있는 목록 카드 안의 제목·사진이 카드 왼쪽 선에 붙으면 잡고, 16 띄우면 통과한다(FB-1221)', () => {
  const page = (inset) => {
    const main = node({ i: 900, p: -1, tag: 'main', x: 0, w: 390, h: 800 });
    const card = node({ i: 901, p: 900, role: 'card:list', x: 16, w: 358, h: 200, bw: [1, 1, 1, 1], bcol: [230, 230, 230, 1] });
    const row = node({ i: 902, p: 901, role: 'post-row', cls: ['row'], x: 17, w: 356, h: 53, pd: [4, inset, 4, inset] });
    const title = text({ i: 903, p: 902, tag: 'a', cls: ['title'], x: 17 + inset, w: 200, h: 22, lh: 22 });
    const thumb = node({ i: 904, p: 902, tag: 'img', img: true, x: 17 + inset, y: 60, w: 56, h: 42 });
    const cover = node({ i: 905, p: 901, tag: 'img', img: true, x: 17, y: 120, w: 356, h: 200 });
    return [main, card, row, title, thumb, cover];
  };
  const before = lintLayout(page(0), TOKENS, { viewport: { w: 390, clientW: 390, docW: 390 } }).filter((v) => v.rule === 'RC7');
  assert.deepEqual(before.map((v) => `${v.key}:${v.value}`).sort(), ['a.title:0px', 'img:0px']);
  assert.equal(lintLayout(page(16), TOKENS, { viewport: { w: 390, clientW: 390, docW: 390 } }).filter((v) => v.rule === 'RC7').length, 0);
});

test('RC7: 선 없는 면(plain·선 0 카드) 안의 글자는 보지 않는다', () => {
  const nodes = [
    node({ i: 910, p: -1, tag: 'main', w: 390, h: 800 }),
    node({ i: 911, p: 910, role: 'card:list', x: 16, w: 358, h: 100 }),
    text({ i: 912, p: 911, tag: 'a', x: 16, w: 200, h: 22, lh: 22 }),
  ];
  assert.equal(lintLayout(nodes, TOKENS, {}).filter((v) => v.rule === 'RC7').length, 0);
});

// ---- 보고서 JSON: 글을 자르는 자리에 이모지·보충 한자가 걸려도 jq 가 읽는다(FIX-SCREEN-LINT-REPORT-JSON-1221)
import { reportJsonText } from './ds-runtime-lint.mjs';
import { describe as describeNode, clip } from './ds-runtime-lint-core.mjs';

const WORKFLOW_JQ = '{generatedAt, head, baseUrl, total: .summary.total, newCount: ((.newViolations // []) | length), byScreen: .summary.byScreen, byRule: .summary.byRule, failures: ((.failures // []) | length), skipped: ((.skipped // []) | length)}';
const hasJq = (() => { try { execFileSync('jq', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } })();

test('글 자르기: 코드 포인트 단위로 잘라 짝 없는 대리 문자가 남지 않는다', () => {
  const emoji = `${'가'.repeat(13)}😀😀`; // 14번째 칸에 이모지가 걸린다
  assert.equal(clip(emoji, 14), `${'가'.repeat(13)}😀`);
  assert.ok(clip(emoji, 14).isWellFormed());
  assert.ok(!emoji.slice(0, 14).isWellFormed(), '예전 slice 는 이모지를 반으로 가른다');
  assert.equal(clip('𠮷'.repeat(30), 24), '𠮷'.repeat(24));
  assert.equal(clip('abc', 14), 'abc');
  assert.ok(describeNode({ tag: 'a', cls: [], txt: emoji }).isWellFormed());
});

test('보고서 JSON: 짝 없는 대리 문자가 들어와도 온전한 글로 바꿔 쓰고 jq 가 읽는다', (t) => {
  const lone = `${'가'.repeat(13)}😀😀`.slice(0, 14);
  const violations = [{ rule: 'RT1', screen: 'home', width: 390, el: `a "${lone}"`, key: 'a', prop: 'font-size', value: '17px', nearest: '16px' }];
  const text = reportJsonText({ generatedAt: 'x', head: 'h', baseUrl: 'u', failures: [{ msg: lone }], skipped: [], summary: summarize(violations), newViolations: violations, violations });
  assert.ok(!/\\ud[89a-f][0-9a-f]{2}(?!\\ud[c-f])/i.test(text.replace(/\\ud[89ab][0-9a-f]{2}\\ud[c-f][0-9a-f]{2}/gi, '')), '짝 없는 \\u 이스케이프가 없다');
  assert.ok(JSON.parse(text).violations[0].el.endsWith('\uFFFD"'));
  if (!hasJq) { t.diagnostic('jq 없음 — jq 읽기는 건너뜀'); return; }
  const out = execFileSync('jq', ['-c', WORKFLOW_JQ], { input: text, encoding: 'utf8' });
  assert.equal(JSON.parse(out).total, 1);
  assert.equal(JSON.parse(out).newCount, 1);
});

test('실제 크로미움: 24번째 칸에 이모지가 걸린 글도 수집기가 온전하게 자른다', async (t) => {
  const pw = await chromium();
  if (!pw) { t.skip('크로미움 없음'); return; }
  const html = `<!doctype html><meta charset="utf-8"><body><p style="font-size:16px">${'가'.repeat(23)}😀😀😀</p><p>${'x'.repeat(23)}𠮷𠮷</p></body>`;
  const server = createServer((req, res) => { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(html); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const page = await (await pw.b.newContext({ viewport: { width: 390, height: 800 } })).newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const got = await page.evaluate(collectInPage);
    const cut = got.nodes.filter((n) => n.tag === 'p').map((n) => n.txt);
    assert.equal(cut.length, 2);
    for (const txt of cut) assert.ok(txt.isWellFormed(), `짝 없는 대리 문자: ${JSON.stringify(txt)}`);
    assert.equal(Array.from(cut[0]).length, 24);
  } finally {
    await pw.b.close();
    server.close();
  }
});
