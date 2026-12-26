#!/usr/bin/env node
// 화면 린트: 실제로 렌더된 화면의 계산된 스타일을 읽어 디자인 시스템(DESIGN.md) 밖의 값을 찾는다.
//   node scripts/ds-runtime-lint.mjs [--base-url https://dev.kyaa.io] [--screens home,groups] [--widths 390,1440]
//        [--changed-from <sha>]  바뀐 파일이 닿는 화면만(공통 파일이 바뀌면 전체)
//        [--storage-state <playwright storageState.json>]  로그인한 화면(하네스 `kyaa-t3 local-login` 이 만든 파일)
//        [--report-json out.json] [--report-md out.md] [--baseline scripts/ds-runtime-lint-baseline.json]
//        [--update-baseline]  지금 위반을 기준선으로 저장(실행한 화면·폭만 바꾼다)   [--warn-only]  새 위반이 있어도 0 으로 끝낸다
//        [--list-screens] [--limit 60]
//        [--check-config]  브라우저 없이 화면 목록을 코드와 대조(경로 누락 검사)하고 --changed-from 이 여는 화면을 보인다(CI 용)
//        [--shots-dir <폴더>]  잰 화면의 스크린샷을 <화면>-<폭>.png 로 저장   [--require-session]  세션 화면을 못 열면 실패(DEV 세션 점검용)
//        [--seed-screen <id>]  --update-baseline 과 함께: 기준선에 키가 없는 새 화면의 현재 값을 처음 한 번만 동결
// design-lint.mjs 가 코드 문자열을 본다면 이 도구는 화면이 실제로 그린 값을 본다. 기준선에 있는 위반은 집계만 하고 새로 늘어난 위반만 실패시킨다.
// 종료 코드: 0 통과, 1 새 위반 또는 실패(경로 누락·인증 우회·측정 0개·고유 요소 없음·정해진 폭 누락), 2 도구 오류(열린 화면 0개·브라우저 없음 등 — 조용히 통과시키지 않는다).
// --update-baseline 은 기준선을 낮추기만 한다. 올려야 하는 키가 있으면 올리지 않고 1 로 끝낸다.
import { readFileSync, writeFileSync, existsSync, mkdirSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { collectInPage } from './ds-runtime-lint-collect.mjs';
import { RULES, PRIORITY, clip, lintPage, lintConsistency, consensusOf, makeBaseline, diffBaseline, summarize, renderTable, violationKey } from './ds-runtime-lint-core.mjs';
import { validateScreenConfig, widthsFor, judgeCapture, splitByAuth, lowerOnlyKeys } from './ds-runtime-lint-guard.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
export const SCREENS_PATH = resolve(HERE, 'ds-runtime-screens.json');
export const BASELINE_PATH = resolve(HERE, 'ds-runtime-lint-baseline.json');

export function parseArgs(argv) {
  const o = { widths: null, screens: null, limit: 60, warnOnly: false, update: false, list: false, checkConfig: false, requireSession: false, seedScreens: [], baseUrl: 'https://dev.kyaa.io' };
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
    else if (a === '--check-config') o.checkConfig = true;
    else if (a === '--require-session') o.requireSession = true;
    else if (a === '--shots-dir') o.shotsDir = next();
    else if (a === '--seed-screen') o.seedScreens.push(next());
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

// screen.expect: 그 화면에만 있는 요소(방·앨범 같은)가 실제로 떴는지 센다. 안 떴으면 값이 아무리 맞아도 화면을 잰 것이 아니다.
export async function capturePage(context, url, width, screen = {}, shotPath = null) {
  const page = await context.newPage();
  try {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const res = await page.goto(url, { waitUntil: 'load', timeout: 45000 });
    const status = res ? res.status() : 0;
    for (const e of screen.expect || []) await page.waitForSelector(e.selector, { timeout: 12000 }).catch(() => {});
    await settle(page);
    await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}' });
    const bodyText = await page.evaluate(() => document.body.innerText.slice(0, 600));
    if (status >= 400 || NOT_FOUND.test(bodyText)) return { skipped: `상태 ${status}${NOT_FOUND.test(bodyText) ? ' · 404 화면' : ''}`, finalUrl: page.url() };
    const collected = await page.evaluate(collectInPage);
    const expectFound = await page.evaluate((list) => list.map((e) => ({ selector: e.selector, label: e.label, min: e.min ?? 1, found: document.querySelectorAll(e.selector).length })), screen.expect || []);
    const text = await page.evaluate(() => document.body.innerText);
    const textMissing = (screen.expectText || []).filter((t) => !new RegExp(t).test(text));
    if (shotPath) { mkdirSync(dirname(resolve(shotPath)), { recursive: true }); await page.screenshot({ path: shotPath, fullPage: true }); }
    return { collected, finalUrl: page.url(), status, nodeCount: collected?.nodes?.length || 0, expectFound, textMissing };
  } finally {
    await page.close();
  }
}

export async function run(opts, io = {}) {
  const config = loadScreens();
  let ids = opts.screens;
  let selection = { why: ids ? 'given' : 'all' };
  if (!ids && opts.changedFrom) {
    selection = screensForChanges(config, (io.changedFiles || changedFiles)(opts.changedFrom));
    ids = selection.ids;
  }
  const selected = config.screens.filter((s) => !ids || ids.includes(s.id));
  if (ids) for (const id of ids) if (!config.screens.some((s) => s.id === id)) throw new Error(`알 수 없는 화면 ${id} (--list-screens 로 확인)`);
  const { runnable: screens, authSkipped } = splitByAuth(selected, !!opts.storageState);
  const failures = [];
  // 세션이 필요한 화면은 세션 없이 열지 않는다(로그인 화면을 그 화면 값으로 재는 일을 막는다). 점검 대상으로 직접 고르거나 --require-session 이면 실패.
  for (const s of authSkipped) if (opts.requireSession || (opts.screens || []).includes(s.id)) failures.push({ screen: s.id, width: 0, kind: 'session-missing', msg: '세션이 필요한 화면인데 --storage-state 가 없다(DEV 전용 세션으로 따로 연다)' });
  const widths = [...new Set(screens.flatMap((s) => widthsFor(s, opts.widths, config.widths)))].sort((a, b) => a - b);
  if (!screens.length) return { pages: [], skipped: [], failures, authSkipped: authSkipped.map((s) => s.id), measured: {}, violations: [], selection, widths: opts.widths || config.widths, screens: [], none: !failures.length && !authSkipped.length };
  const pw = await (io.loadPlaywright || loadPlaywright)();
  const browser = await pw.chromium.launch();
  const pages = [];
  const skipped = [];
  const measured = {};
  const capture = io.capturePage || capturePage;
  try {
    for (const width of widths) {
      const context = await browser.newContext({ locale: 'ko-KR', deviceScaleFactor: 1, viewport: { width, height: 844 }, ...(opts.storageState ? { storageState: opts.storageState } : {}) });
      for (const s of screens.filter((x) => widthsFor(x, opts.widths, config.widths).includes(width))) {
        const url = opts.baseUrl + s.path;
        const shot = opts.shotsDir ? resolve(opts.shotsDir, `${s.id}-${width}.png`) : null;
        let got;
        for (let attempt = 0; attempt < 2 && !got; attempt += 1) {
          try { got = await capture(context, url, width, s, shot); } catch (e) { got = attempt ? { skipped: `열지 못함: ${clip(String(e.message).split('\n')[0], 120)}` } : null; }
        }
        const verdict = judgeCapture(s, width, got);
        failures.push(...verdict.problems);
        if (got.skipped) { skipped.push({ screen: s.id, width, url, reason: got.skipped }); continue; }
        measured[`${s.id}@${width}`] = { url: got.finalUrl, nodes: got.nodeCount, expect: got.expectFound };
        if (verdict.measurable) pages.push({ screen: s.id, width, url: got.finalUrl, collected: got.collected });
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
  return { pages, skipped, failures, authSkipped: authSkipped.map((s) => s.id), measured, violations: [...own, ...cons], selection, widths, screens: screens.map((s) => s.id), partial, consensus: partial ? null : consensusOf(asNodes) };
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

// 보고서 JSON 문자열. 화면에서 읽은 글에 짝 없는 대리 문자가 있으면 JSON.stringify 가 \udXXX 로 적고 jq 가 못 읽으므로 U+FFFD 로 바꾼다.
// 쓰기 전에 다시 읽어 모든 글이 온전한지 확인하고, 아니면 올리는 단계의 jq 에서 뒤늦게 터지지 않게 여기서 실패한다.
export function reportJsonText(report) {
  const text = `${JSON.stringify(report, (_k, v) => (typeof v === 'string' ? v.toWellFormed() : v), 1)}\n`;
  const broken = [];
  (function walk(v, at) {
    if (typeof v === 'string') { if (!v.isWellFormed()) broken.push(at); } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${at}.${k}`);
  })(JSON.parse(text), '$');
  if (broken.length) throw new Error(`화면 린트 보고서에 짝 없는 대리 문자가 남았다: ${broken.slice(0, 3).join(', ')}`);
  return text;
}

function writeOut(path, text) { mkdirSync(dirname(resolve(path)), { recursive: true }); writeFileSync(path, text); }

export function trackedFiles(cwd = ROOT) {
  return execFileSync('git', ['ls-files'], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n').filter(Boolean);
}

// 기준선 갱신은 낮추기만 한다. 실행한 화면·폭의 키 중 줄거나 사라진 것만 반영하고, 늘거나 새로 생긴 키가 있으면 올리지 않는다.
// seedScreens 에 적은 화면이 기준선에 키가 없을 때(새로 등록한 화면)만 현재 값을 한 번 동결한다.
export function lowerBaseline(oldBaseline, violations, screens, widths, meta, consensus = null, seedScreens = []) {
  const fresh = makeBaseline(violations, meta).keys;
  const r = lowerOnlyKeys(oldBaseline?.keys || {}, fresh, screens, widths, seedScreens);
  // 기준선을 어디서 쟀는지(baseUrl)는 처음 쟀던 DEV 주소를 지키고, 처음 동결한 화면은 어디서 언제 잰 값인지 남긴다.
  const seeded = { ...(oldBaseline?.seeded || {}), ...Object.fromEntries(r.seededScreens.map((id) => [id, { from: meta.baseUrl, at: meta.generatedAt, head: meta.head || null }])) };
  const baseline = { version: 1, generatedAt: meta.generatedAt, baseUrl: oldBaseline?.baseUrl || meta.baseUrl, total: Object.values(r.keys).reduce((a, b) => a + b, 0), consensus: consensus || oldBaseline?.consensus || {}, ...(Object.keys(seeded).length ? { seeded } : {}), keys: r.keys };
  return { ...r, baseline };
}

const failureLine = (f) => `  ${f.kind}\t${f.screen}${f.width ? `@${f.width}` : ''}\t${f.msg}`;

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  const config = loadScreens();
  if (opts.list) {
    for (const s of config.screens) console.log(`${s.id}\t${s.path}\t${s.label}${s.auth ? '\t[세션 필요]' : ''}${s.strict ? '\t[엄격]' : ''}`);
    return 0;
  }
  // 화면 목록이 실제 코드와 어긋나면(옮긴 폴더·오타) 어떤 화면도 열지 않고 실패시킨다.
  const configProblems = validateScreenConfig(config, trackedFiles());
  if (configProblems.length) { console.error(`화면 린트 실패: 화면 목록(${SCREENS_PATH})이 코드와 맞지 않는다.\n${configProblems.map(failureLine).join('\n')}`); return 1; }
  if (opts.checkConfig) {
    const files = opts.changedFrom ? changedFiles(opts.changedFrom) : [];
    const sel = opts.changedFrom ? screensForChanges(config, files) : { ids: config.screens.map((s) => s.id), why: 'all' };
    console.log(`화면 린트: 화면 목록 ${config.screens.length}개 통과 · ${opts.changedFrom ? `바뀐 파일 ${files.length}개가 여는 화면 ${sel.ids.length ? sel.ids.join(',') : '없음'}(${sel.why})` : '전체'}`);
    return 0;
  }
  const baselinePath = opts.baseline || BASELINE_PATH;
  const oldBaseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : null;
  let result;
  try { result = await run({ ...opts, baselineData: oldBaseline }); } catch (e) { console.error(`화면 린트 도구 오류: ${e.message}`); return 2; }
  if (result.none && opts.reportJson) writeOut(opts.reportJson, reportJsonText({ generatedAt: new Date().toISOString(), head: headSha(), changedFrom: opts.changedFrom || null, selection: 'none', screens: [], skipped: [], newViolations: [], violations: [] }));
  if (result.none) { console.log(`화면 린트: 바뀐 파일이 닿는 화면이 없어 건너뜀(${result.selection.why})`); return 0; }
  if (result.authSkipped.length) console.log(`화면 린트: 세션이 필요해 열지 않은 화면(미검증) ${result.authSkipped.join(', ')} — DEV 전용 세션으로 --storage-state 를 주고 따로 연다`);
  if (!result.pages.length) {
    console.error(`화면 린트 도구 오류: 측정한 화면이 0개다. ${result.skipped.map((s) => `${s.screen}@${s.width}: ${s.reason}`).join(' / ')}`);
    if (result.failures.length) console.error(result.failures.map(failureLine).join('\n'));
    return 2;
  }
  const opened = [...new Set(result.pages.map((p) => p.screen))];
  const meta = { generatedAt: new Date().toISOString(), baseUrl: opts.baseUrl, head: headSha() };
  let updateBlocked = false;
  let activeBaseline = oldBaseline;
  if (opts.update) {
    const lowered = lowerBaseline(oldBaseline, result.violations, opened, result.widths, meta, result.consensus, opts.seedScreens);
    if (lowered.raised.length || result.failures.length) {
      updateBlocked = true;
      console.error(`화면 린트: 기준선을 올릴 수 없어 갱신하지 않았다${result.failures.length ? '(실패가 있어 측정이 불완전하다)' : ''}.`);
      for (const r of lowered.raised.slice(0, 15)) console.error(`  올리려던 키 ${r.key} ${r.was} → ${r.now}`);
    } else {
      writeOut(baselinePath, `${JSON.stringify(lowered.baseline, null, 1)}\n`);
      activeBaseline = lowered.baseline;
      console.log(`화면 린트: 기준선 낮춤 ${baselinePath} (줄어든 키 ${lowered.lowered}·사라진 키 ${lowered.dropped}·처음 동결 ${lowered.seeded})`);
    }
  }
  const diff = activeBaseline ? diffBaseline(result.violations, scopeBaseline(activeBaseline, opened, result.widths)) : null;
  const md = renderReport(result, diff, { limit: opts.limit, baseUrl: opts.baseUrl });
  if (opts.reportMd) writeOut(opts.reportMd, md);
  if (opts.reportJson) writeOut(opts.reportJson, reportJsonText({ generatedAt: meta.generatedAt, head: headSha(), changedFrom: opts.changedFrom || null, selection: result.selection.why, baseUrl: opts.baseUrl, widths: result.widths, screens: opened, measured: result.measured, authSkipped: result.authSkipped, failures: result.failures, skipped: result.skipped, hasBaseline: !!oldBaseline, summary: summarize(result.violations), newViolations: diff ? [...diff.added, ...diff.worse] : null, violations: result.violations }));
  const sum = summarize(result.violations);
  console.log(`화면 린트: 화면 ${opened.length}개·폭 ${result.widths.join('/')} · 위반 ${sum.total}건 · ${diff ? `새 위반 ${diff.added.length + diff.worse.length}건(늘어난 ${diff.worse.length}) · 사라진 ${diff.fixed}` : '기준선 없음(전부 새 위반으로 보지 않는다)'}`);
  for (const [k, v] of topScreens(result.violations, 8)) console.log(`  ${k}\t${v}`);
  console.log(`  잰 주소: ${Object.entries(result.measured).map(([k, m]) => `${k} ${m.url} (요소 ${m.nodes})`).join(' · ')}`);
  if (result.skipped.length) console.log(`  못 연 화면: ${result.skipped.map((s) => `${s.screen}@${s.width}`).join(', ')}`);
  let code = 0;
  if (result.failures.length) {
    console.error(`화면 린트 실패 ${result.failures.length}건(경로 누락·인증 우회·측정 0개·고유 요소 없음·폭 누락):`);
    console.error(result.failures.map(failureLine).join('\n'));
    code = 1;
  }
  if (diff && diff.added.length + diff.worse.length) {
    console.log('새 위반(앞 15):');
    for (const v of [...diff.added, ...diff.worse].slice(0, 15)) console.log(`  ${v.rule} ${v.screen}@${v.width} ${v.el} ${v.prop} ${v.value} → ${v.nearest}`);
    if (!opts.warnOnly) code = 1;
  }
  return updateBlocked ? 1 : code;
}

// 심볼릭 링크 경로(macOS 임시 폴더 /var → /private/var)로 실행해도 main 이 돌도록 실제 경로로 견준다. 어긋나면 아무 출력 없이 0 으로 끝나 버린다.
const entry = process.argv[1] ? realpathSync(process.argv[1]) : '';
if (entry && import.meta.url === pathToFileURL(entry).href) {
  main().then((code) => process.exit(code), (e) => { console.error(e); process.exit(2); });
}
