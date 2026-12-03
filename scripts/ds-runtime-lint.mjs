#!/usr/bin/env node
// 화면 린트: 실제로 렌더된 화면의 계산된 스타일을 읽어 디자인 시스템(DESIGN.md) 밖의 값을 찾는다.
//   node scripts/ds-runtime-lint.mjs [--base-url https://dev.kyaa.io] [--screens home,groups] [--widths 390,1440]
//        [--changed-from <sha>]  바뀐 파일이 닿는 화면만(공통 파일이 바뀌면 전체)
//        [--storage-state <playwright storageState.json>]  로그인한 화면(하네스 `kyaa-t3 local-login` 이 만든 파일)
//        [--report-json out.json] [--report-md out.md] [--baseline scripts/ds-runtime-lint-baseline.json]
//        [--update-baseline]  지금 위반을 기준선으로 저장(실행한 화면·폭만 바꾼다)   [--warn-only]  새 위반이 있어도 0 으로 끝낸다
//        [--list-screens] [--limit 60]
// design-lint.mjs 가 코드 문자열을 본다면 이 도구는 화면이 실제로 그린 값을 본다. 기준선에 있는 위반은 집계만 하고 새로 늘어난 위반만 실패시킨다.
// 종료 코드: 0 통과(새 위반 없음), 1 새 위반, 2 도구 오류(열린 화면 0개·브라우저 없음 등 — 조용히 통과시키지 않는다).
import { readFileSync, writeFileSync, existsSync, mkdirSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { collectInPage } from './ds-runtime-lint-collect.mjs';
import { RULES, PRIORITY, lintPage, lintConsistency, consensusOf, makeBaseline, diffBaseline, summarize, renderTable, violationKey } from './ds-runtime-lint-core.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
export const SCREENS_PATH = resolve(HERE, 'ds-runtime-screens.json');
export const BASELINE_PATH = resolve(HERE, 'ds-runtime-lint-baseline.json');

export function parseArgs(argv) {
  const o = { widths: null, screens: null, limit: 60, warnOnly: false, update: false, list: false, baseUrl: 'https://dev.kyaa.io' };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const next = () => { i += 1; if (i >= argv.length) throw new Error(`${a} 값이 없다`); return argv[i]; };
    if (a === '--base-url') o.baseUrl = next().replace(/\/$/, '');
    else if (a === '--screens') o.screens = next().split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--widths') o.widths = next().split(',').map((s) => Number(s)).filter((n) => n > 0);
    else if (a === '--changed-from') o.changedFrom = next();
    else if (a === '--storage-state') o.storageState = next();
    else if (a === '--report-json') o.reportJson = next();
    else if (a === '--report-md') o.reportMd = next();
    else if (a === '--baseline') o.baseline = next();
    else if (a === '--limit') o.limit = Number(next());
    else if (a === '--update-baseline') o.update = true;
    else if (a === '--warn-only') o.warnOnly = true;
    else if (a === '--list-screens') o.list = true;
    else throw new Error(`알 수 없는 옵션 ${a}`);
  }
  return o;
}

export function loadScreens(path = SCREENS_PATH) { return JSON.parse(readFileSync(path, 'utf8')); }

// 바뀐 파일 → 열 화면. 공통 파일(shared)이 있으면 전체. 아무 화면에도 안 닿으면 빈 목록(단계 건너뜀).
export function screensForChanges(config, files) {
  const hitShared = files.some((f) => config.shared.some((p) => f.startsWith(p)));
  if (hitShared) return { ids: config.screens.map((s) => s.id), why: 'shared' };
  const ids = config.screens.filter((s) => files.some((f) => s.sources.some((p) => f.startsWith(p)))).map((s) => s.id);
  return { ids, why: ids.length ? 'changed' : 'none' };
}

export function changedFiles(base, cwd = ROOT) {
  const out = execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { cwd, encoding: 'utf8' });
  return out.split('\n').map((s) => s.trim()).filter(Boolean);
}

async function loadPlaywright() {
  // DS_RUNTIME_NODE_MODULES: 하네스의 일일 점검이 main 의 scripts 만 임시 폴더에 꺼내 쓸 때 playwright 가 있는 node_modules 위치.
  const extra = process.env.DS_RUNTIME_NODE_MODULES ? [resolve(process.env.DS_RUNTIME_NODE_MODULES, 'playwright/index.mjs')] : [];
  for (const spec of ['playwright', ...extra, resolve(ROOT, 'node_modules/playwright/index.mjs'), resolve(ROOT, 'apps/web/node_modules/playwright/index.mjs')]) {
    try { const m = await import(spec); if (m.chromium) return m; } catch { /* 다음 후보 */ }
  }
  throw new Error('playwright 를 찾지 못했다(npm ci 또는 kyaa-t3 deps 를 먼저)');
}

const NOT_FOUND = /페이지를 찾을 수 없어요|We couldn't find this page|This page could not be found/;

async function settle(page) {
  await page.waitForSelector('main', { timeout: 20000 }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector('main [aria-busy="true"], [data-fan-route-loading]'), null, { timeout: 8000 }).catch(() => {});
  // 아래쪽 지연 로드를 불러온다.
  await page.evaluate(async () => {
    const step = Math.max(400, window.innerHeight - 100);
    for (let y = 0; y < document.documentElement.scrollHeight && y < 12000; y += step) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(700);
  await page.waitForFunction(() => !document.querySelector('main [aria-busy="true"]'), null, { timeout: 5000 }).catch(() => {});
}

export async function capturePage(context, url, width) {
  const page = await context.newPage();
  try {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const res = await page.goto(url, { waitUntil: 'load', timeout: 45000 });
    const status = res ? res.status() : 0;
    await settle(page);
    await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}' });
    const bodyText = await page.evaluate(() => document.body.innerText.slice(0, 600));
    if (status >= 400 || NOT_FOUND.test(bodyText)) return { skipped: `상태 ${status}${NOT_FOUND.test(bodyText) ? ' · 404 화면' : ''}`, finalUrl: page.url() };
    const collected = await page.evaluate(collectInPage);
    return { collected, finalUrl: page.url() };
  } finally {
    await page.close();
  }
}

export async function run(opts, io = {}) {
  const config = loadScreens();
  const widths = opts.widths || config.widths;
  let ids = opts.screens;
  let selection = { why: ids ? 'given' : 'all' };
  if (!ids && opts.changedFrom) {
    selection = screensForChanges(config, (io.changedFiles || changedFiles)(opts.changedFrom));
    ids = selection.ids;
  }
  const screens = config.screens.filter((s) => !ids || ids.includes(s.id));
  if (ids) for (const id of ids) if (!config.screens.some((s) => s.id === id)) throw new Error(`알 수 없는 화면 ${id} (--list-screens 로 확인)`);
  if (!screens.length) return { pages: [], skipped: [], violations: [], selection, widths, screens: [], none: true };
  const pw = await (io.loadPlaywright || loadPlaywright)();
  const browser = await pw.chromium.launch();
  const pages = [];
  const skipped = [];
  try {
    for (const width of widths) {
      const context = await browser.newContext({ locale: 'ko-KR', deviceScaleFactor: 1, viewport: { width, height: 844 }, ...(opts.storageState ? { storageState: opts.storageState } : {}) });
      for (const s of screens) {
        const url = opts.baseUrl + s.path;
        let got;
        for (let attempt = 0; attempt < 2 && !got; attempt += 1) {
          try { got = await capturePage(context, url, width); } catch (e) { got = attempt ? { skipped: `열지 못함: ${String(e.message).split('\n')[0].slice(0, 120)}` } : null; }
        }
        if (got.skipped) { skipped.push({ screen: s.id, width, url, reason: got.skipped }); continue; }
        pages.push({ screen: s.id, width, url: got.finalUrl, collected: got.collected });
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
  const own = pages.flatMap((p) => lintPage(p));
  const asNodes = pages.map((p) => ({ screen: p.screen, width: p.width, nodes: p.collected.nodes }));
  // 일부 화면만 돌릴 때는 기준선에 저장된 전체 화면의 합의와 견준다(없으면 이번 화면들만의 최빈값).
  const partial = screens.length < config.screens.length;
  const reference = partial ? opts.baselineData?.consensus || null : null;
  const cons = lintConsistency(asNodes, reference);
  return { pages, skipped, violations: [...own, ...cons], selection, widths, screens: screens.map((s) => s.id), partial, consensus: partial ? null : consensusOf(asNodes) };
}

// 기준선은 실행한 화면·폭만 비교하고 갱신한다(일부만 돌려도 다른 화면의 기준선이 지워지지 않게).
export function scopeBaseline(baseline, screens, widths) {
  const keep = {};
  for (const [k, v] of Object.entries(baseline?.keys || {})) {
    const [s, w] = k.split('|');
    if (screens.includes(s) && widths.includes(Number(w))) keep[k] = v;
  }
  return { ...baseline, keys: keep };
}
export function mergeBaseline(oldBaseline, violations, screens, widths, meta, consensus = null) {
  const fresh = makeBaseline(violations, meta).keys;
  const kept = {};
  for (const [k, v] of Object.entries(oldBaseline?.keys || {})) {
    const [s, w] = k.split('|');
    if (!(screens.includes(s) && widths.includes(Number(w)))) kept[k] = v;
  }
  const keys = Object.fromEntries(Object.entries({ ...kept, ...fresh }).sort(([a], [b]) => (a < b ? -1 : 1)));
  return { version: 1, ...meta, total: Object.values(keys).reduce((a, b) => a + b, 0), consensus: consensus || oldBaseline?.consensus || {}, keys };
}

export function topScreens(violations, n = 10) {
  const per = summarize(violations).byScreen;
  return Object.entries(per).sort((a, b) => b[1] - a[1]).slice(0, n);
}

export function renderReport(result, diff, opts = {}) {
  const { violations, skipped, widths, screens } = result;
  const sum = summarize(violations);
  const date = opts.date || new Date().toISOString().slice(0, 10);
  const L = [];
  L.push(`# 화면 린트 (${date})`, '');
  L.push(`- 대상: ${opts.baseUrl || ''} · 화면 ${screens.length}개(${result.pages.length - 0 ? `열린 ${new Set(result.pages.map((p) => p.screen)).size}` : '열린 0'}) · 폭 ${widths.join('·')}`);
  L.push(`- 위반 ${sum.total}건 · 새로 늘어난 위반 ${diff ? diff.added.length + diff.worse.length : '기준선 없음'}${diff ? ` · 기준선보다 줄어 사라진 키 ${diff.fixed}` : ''}`);
  if (skipped.length) L.push(`- 못 연 화면: ${skipped.map((s) => `${s.screen}@${s.width}(${s.reason})`).join(', ')}`);
  L.push('', '## 규칙별', '', '| 규칙 | 뜻 | 건수 |', '|---|---|---|');
  for (const r of PRIORITY) if (sum.byRule[r]) L.push(`| ${r} | ${RULES[r]} | ${sum.byRule[r]} |`);
  L.push('', '## 화면별 위반 수(많은 순)', '', '| 화면@폭 | 건수 |', '|---|---|');
  for (const [k, v] of topScreens(violations, 40)) L.push(`| ${k} | ${v} |`);
  if (diff && (diff.added.length || diff.worse.length)) { L.push('', renderTable([...diff.added, ...diff.worse], { limit: opts.limit, title: '새로 늘어난 위반' })); }
  const layout = (v) => ['RC1', 'RC2', 'RC3', 'RC4', 'RC5', 'RC6', 'RT9'].includes(v.rule) || (v.rule === 'RT4' && !v.micro);
  L.push('', renderTable(violations.filter(layout), { limit: opts.limit, title: '간격·배치 위반(1순위)' }));
  const rest = violations.filter((v) => !layout(v) && v.rule !== 'RT4');
  L.push('', renderTable(rest, { limit: Math.floor(opts.limit / 2), title: '글자·반경·색·그림자 위반' }));
  L.push('', renderTable(violations.filter((v) => v.rule === 'RT4' && v.micro), { limit: Math.floor(opts.limit / 2), title: '8px 미만 안쪽 간격(배지·칩)' }));
  return L.join('\n') + '\n';
}

// 이 도구를 돌린 작업 트리의 머리 커밋. 하네스 readycheck 가 '이 머리에서 돌린 결과인가'를 확인한다.
function headSha() { try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return null; } }

function writeOut(path, text) { mkdirSync(dirname(resolve(path)), { recursive: true }); writeFileSync(path, text); }

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.list) {
    for (const s of loadScreens().screens) console.log(`${s.id}\t${s.path}\t${s.label}`);
    return 0;
  }
  const baselinePath = opts.baseline || BASELINE_PATH;
  const oldBaseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : null;
  let result;
  try { result = await run({ ...opts, baselineData: oldBaseline }); } catch (e) { console.error(`화면 린트 도구 오류: ${e.message}`); return 2; }
  if (result.none && opts.reportJson) writeOut(opts.reportJson, `${JSON.stringify({ generatedAt: new Date().toISOString(), head: headSha(), changedFrom: opts.changedFrom || null, selection: 'none', screens: [], skipped: [], newViolations: [], violations: [] }, null, 1)}\n`);
  if (result.none) { console.log(`화면 린트: 바뀐 파일이 닿는 화면이 없어 건너뜀(${result.selection.why})`); return 0; }
  if (!result.pages.length) { console.error(`화면 린트 도구 오류: 열린 화면이 0개다. ${result.skipped.map((s) => `${s.screen}@${s.width}: ${s.reason}`).join(' / ')}`); return 2; }
  const opened = [...new Set(result.pages.map((p) => p.screen))];
  const meta = { generatedAt: new Date().toISOString(), baseUrl: opts.baseUrl };
  if (opts.update) {
    writeOut(baselinePath, `${JSON.stringify(mergeBaseline(oldBaseline, result.violations, opened, result.widths, meta, result.consensus), null, 1)}\n`);
    console.log(`화면 린트: 기준선 갱신 ${baselinePath} (화면 ${opened.length}개·위반 ${result.violations.length}건)`);
  }
  const diff = oldBaseline ? diffBaseline(result.violations, scopeBaseline(oldBaseline, opened, result.widths)) : null;
  const md = renderReport(result, diff, { limit: opts.limit, baseUrl: opts.baseUrl });
  if (opts.reportMd) writeOut(opts.reportMd, md);
  if (opts.reportJson) writeOut(opts.reportJson, `${JSON.stringify({ generatedAt: meta.generatedAt, head: headSha(), changedFrom: opts.changedFrom || null, selection: result.selection.why, baseUrl: opts.baseUrl, widths: result.widths, screens: opened, skipped: result.skipped, hasBaseline: !!oldBaseline, summary: summarize(result.violations), newViolations: diff ? [...diff.added, ...diff.worse] : null, violations: result.violations }, null, 1)}\n`);
  const sum = summarize(result.violations);
  console.log(`화면 린트: 화면 ${opened.length}개·폭 ${result.widths.join('/')} · 위반 ${sum.total}건 · ${diff ? `새 위반 ${diff.added.length + diff.worse.length}건(늘어난 ${diff.worse.length}) · 사라진 ${diff.fixed}` : '기준선 없음(전부 새 위반으로 보지 않는다)'}`);
  for (const [k, v] of topScreens(result.violations, 8)) console.log(`  ${k}\t${v}`);
  if (result.skipped.length) console.log(`  못 연 화면: ${result.skipped.map((s) => `${s.screen}@${s.width}`).join(', ')}`);
  if (diff && diff.added.length + diff.worse.length) {
    console.log('새 위반(앞 15):');
    for (const v of [...diff.added, ...diff.worse].slice(0, 15)) console.log(`  ${v.rule} ${v.screen}@${v.width} ${v.el} ${v.prop} ${v.value} → ${v.nearest}`);
    return opts.warnOnly ? 0 : 1;
  }
  return 0;
}

// 심볼릭 링크 경로(macOS 임시 폴더 /var → /private/var)로 실행해도 main 이 돌도록 실제 경로로 견준다. 어긋나면 아무 출력 없이 0 으로 끝나 버린다.
const entry = process.argv[1] ? realpathSync(process.argv[1]) : '';
if (entry && import.meta.url === pathToFileURL(entry).href) {
  main().then((code) => process.exit(code), (e) => { console.error(e); process.exit(2); });
}
