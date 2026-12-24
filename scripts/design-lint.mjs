#!/usr/bin/env node
// 디자인 린트 이행 모드: "새로 생긴" 위반만 실패시키고, 기존 위반은 집계만 한다.
//   node scripts/design-lint.mjs [--base <sha>] [--report <out.json>] [--all] [--update-baseline [--seed-rule <규칙>] [--promote-rule <규칙>]]
// 기본(scripts/design-lint-baseline.json 이 있을 때): 작업 트리 전체를 기준선 파일과 비교한다. 파일·규칙·선언 문장별 개수가 기준선보다 늘면 새 위반이다.
// 기준선을 낮출 때: npm run design-lint -- --update-baseline  (줄거나 사라진 키만 반영한다. 올려야 하는 키가 있으면 올리지 않고 종료 코드 1)
// 새로 만든 규칙의 기존 위반을 처음 한 번 동결할 때만 --seed-rule <규칙 ID> (기준선에 그 규칙이 이미 있으면 막힌다)
// 집계만 하던 규칙을 막는 규칙으로 올릴 때 한 번만 --promote-rule <규칙 ID>: 그동안 막히지 않고 늘어난 값을 지금 값으로 다시 동결하고 기준선의 promoted 에 날짜를 적는다(이미 적힌 규칙은 막힌다)
// 예외는 주석으로(이유·만료일 필수, scripts/design-lint-allow.mjs): /* design-lint-allow N27 until=2027-01-31: 이유 */ — 만료·이유 없음·쓸모없는 예외는 실패
// --base <sha> 를 직접 주거나 기준선 파일이 없으면 예전 방식(기준 커밋과 변경된 파일만 비교)을 쓴다.
// 종료 코드: 0 통과, 1 새 위반, 2 도구 오류(기준 커밋 없음, stylelint 실패 등. 조용히 통과시키지 않는다).
// 비교 방식: 기준 커밋의 같은 파일과 작업 트리를 같은 규칙으로 린트하고 "규칙|선언 문장" 별 개수를 비교한다.
// 줄 번호가 아니라 선언 문장으로 비교하므로 파일의 무관한 줄 수정·줄 이동은 위반으로 보지 않는다.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { RULES as RULES_TCS, scanCss, scanTsx, scanSourceTs, scanSourceJson } from './design-lint-rules.mjs';
import { RULES_N, scanNFile, scanNAll, nEligible } from './design-lint-n-rules.mjs';
import { ALLOW_PATH as HANGUL_ALLOW, HOW_TO_FIX as HANGUL_FIX, checkTree as checkHangul, formatViolations as formatHangul } from './hangul-lint.mjs';
import { dirname, resolve } from 'node:path';
import { lowerOnlyFiles } from './ds-runtime-lint-guard.mjs';

import { spacingEligible, scanSpacing } from "./design-lint-spacing.mjs";
import { staleOutputs as staleTokenOutputs, STALE_HELP as TOKEN_HELP } from "./design-tokens.mjs";
import { allowDeltas } from "./design-lint-allow.mjs";

export const RULES = { N40: { sev: "fail", note: "간격 직접값 대신 DESIGN.md 간격 토큰을 사용한다" }, ...RULES_TCS, ...RULES_N };
const SCRIPT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = process.env.DESIGN_LINT_ROOT ? resolve(process.env.DESIGN_LINT_ROOT) : SCRIPT_ROOT; // 시험용으로만 바꾼다
const ZERO = /^0+$/;
const CSS_RE = /^apps\/web\/(app|components|features)\/.+\.css$/;
const TSX_RE = /^apps\/web\/(app|components|features)\/.+\.tsx$/;
const SRC_RE = /^apps\/web\/.+-source\.ts$/;
const JSON_RE = /^apps\/web\/i18n\/source-messages\.json$/;
const BASELINE_PATH = resolve(ROOT, 'scripts/design-lint-baseline.json');
const SKIP_RE = /(\.test\.tsx?$|\.island-test\.tsx?$|\/e2e\/|\/__tests__\/|^apps\/web\/components\/fan-ui\/|^apps\/web\/app\/globals\.css$)/;

export const areaOf = (file) => {
  if (/^apps\/web\/features\/dukjil\//.test(file)) return 'dukjil';
  if (/^apps\/web\/(features\/(groups|group-[a-z]+)\/|app\/groups\/)/.test(file)) return 'groups';
  if (/^apps\/web\/(features\/home\/|app\/page)/.test(file)) return 'home';
  return 'other';
};

const git = (args, opts = {}) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], ...opts });
const tryGit = (args) => { try { return git(args).trim(); } catch { return ''; } };
const hasCommit = (sha) => !!sha && !ZERO.test(sha) && !!tryGit(['rev-parse', '--verify', '--quiet', `${sha}^{commit}`]);

// 기준 커밋 결정. 푸시는 github.event.before, PR 은 base.sha 가 들어온다(워크플로 env DESIGN_LINT_BASE).
// 없거나(새 브랜치의 0000…) 강제 푸시로 사라졌으면 origin/main 과의 merge-base, 그다음 HEAD^ 로 내려간다.
export function resolveBase(given, io = { hasCommit, tryGit }) {
  const tried = [];
  if (given && !ZERO.test(given)) {
    if (io.hasCommit(given)) return { sha: given, via: 'given' };
    io.tryGit(['fetch', '--no-tags', '--depth=1', 'origin', given]);
    if (io.hasCommit(given)) return { sha: given, via: 'fetched' };
    tried.push(`given ${given.slice(0, 12)} unreachable`);
  } else tried.push('no base given');
  io.tryGit(['fetch', '--no-tags', '--depth=200', 'origin', 'main']);
  const mb = io.tryGit(['merge-base', 'HEAD', 'origin/main']);
  if (io.hasCommit(mb) && mb !== io.tryGit(['rev-parse', 'HEAD'])) return { sha: mb, via: 'merge-base' };
  tried.push('merge-base unavailable');
  if (io.hasCommit('HEAD^')) return { sha: io.tryGit(['rev-parse', 'HEAD^']), via: 'parent' };
  tried.push('no parent commit');
  return { sha: '', via: '', tried };
}

const norm = (s) => s.replace(/\s+/g, ' ').trim();
const sepAt = (key) => key.indexOf('|');
const ruleOf = (key) => key.slice(0, sepAt(key));
const declOf = (key) => key.slice(sepAt(key) + 1);
const REMAP = { 'font-weight': 'T1', 'letter-spacing': 'T3' };

async function lintCss(stylelint, code, file) {
  const r = await stylelint.lint({ code, codeFilename: resolve(ROOT, file), configFile: resolve(SCRIPT_ROOT, 'stylelint.config.mjs') });
  const lines = code.split('\n');
  const counts = new Map();
  for (const res of r.results) {
    for (const w of res.invalidOptionWarnings ?? []) throw new Error(`stylelint option error: ${w.text}`);
    for (const w of res.warnings) {
      if (w.severity !== 'error' && w.severity !== 'warning') continue;
      // 한 줄로 압축된 CSS 도 있어서 줄 전체가 아니라 위반 지점 앞의 속성 이름과 위반한 값만 키로 쓴다.
      const text = lines[w.line - 1] ?? '';
      const before = text.slice(0, Math.max(0, w.column - 1));
      const prop = (before.match(/([a-zA-Z-]+)\s*:[^;{}]*$/) ?? [])[1] ?? '';
      // 선언 전체 규칙(strict-value)은 끝 위치가 마지막 선언에서 어긋나므로 다음 ; 또는 } 까지를 값으로 본다.
      const rest = text.slice(w.column - 1);
      const span = w.rule.includes('strict-value') ? rest.split(/[;}]/)[0] : (w.endLine === w.line && w.endColumn > w.column ? text.slice(w.column - 1, w.endColumn - 1) : rest.split(/[;}]/)[0]);
      const spanProp = (norm(span).match(/^([a-zA-Z-]+)\s*:/) ?? [])[1] ?? prop;
      const rule = w.rule.includes('strict-value') && REMAP[spanProp] ? REMAP[spanProp] : w.rule;
      const key = `${rule}|${prop}: ${norm(span)}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    if (res.parseErrors?.length) throw new Error(`parse error in ${file}`);
  }
  return counts;
}

const baseText = (base, file) => { try { return git(['show', `${base}:${file}`]); } catch { return null; } };
const sum = (m) => [...m.values()].reduce((a, b) => a + b, 0);
const kindOf = (file) => (CSS_RE.test(file) ? 'css' : TSX_RE.test(file) ? 'tsx' : SRC_RE.test(file) ? 'src' : JSON_RE.test(file) ? 'json' : '');
const legacyLintable = (f) => { const k = kindOf(f); if (!k) return false; return k === 'json' || k === 'src' ? !/(\.test\.|\/e2e\/|\/__tests__\/)/.test(f) : !SKIP_RE.test(f); };

const lintable = (file) => legacyLintable(file) || spacingEligible(file);

// 한 파일의 위반을 "규칙|세부" -> 개수 Map 으로 센다. 규칙 정의는 design-lint-rules.mjs 와 stylelint.config.mjs.
export async function scanFile(stylelint, file, text) {
  const kind = kindOf(file);
  try {
    const spacing = spacingEligible(file) ? scanSpacing(file, text) : new Map();
    if (!legacyLintable(file)) return spacing;
    if (kind === 'css') {
      const m = await lintCss(stylelint, text, file);
      for (const [k, n] of scanCss(text, file)) m.set(k, (m.get(k) ?? 0) + n);
      return new Map([...m, ...spacing]);
    }
    if (kind === 'tsx') return new Map([...scanTsx(text, file), ...spacing]);
    if (kind === 'src') return scanSourceTs(text);
    if (kind === 'json') return scanSourceJson(text);
  } catch (e) { throw new Error(`${file}: ${e.message}`); }
  return new Map();
}

// 예외 주석(design-lint-allow)이 덮는 위반을 뺀다. 이 파일의 모든 규칙(N 규칙 포함)을 한 번에 본다.
async function applyAllows(stylelint, file, text, counts, out) {
  if (!text.includes('design-lint-allow')) return counts;
  const scanBoth = async (t) => { const m = lintable(file) ? await scanFile(stylelint, file, t) : new Map(); if (nEligible(file)) mergeInto(m, scanNFile(file, t)); return m; };
  const { minus, problems } = await allowDeltas(scanBoth, file, text);
  for (const [key, n] of minus) { const left = (counts.get(key) ?? 0) - n; if (left > 0) counts.set(key, left); else counts.delete(key); }
  if (out) for (const p of problems) out.allowProblems.push({ file, ...p });
  return counts;
}

const violation = (file, key, added) => {
  const id = ruleOf(key);
  const meta = RULES[id] ?? { sev: 'fail', note: '' };
  const kind = id === 'C1' ? 'raw-button' : /^(T|C|S|N)\d+$/.test(id) ? 'rule' : 'css-token';
  const rule = id === 'C1' ? meta.note : kind === 'rule' ? `${id} ${meta.note}` : id;
  const sev = meta.countDecl?.test(declOf(key)) ? 'count' : meta.sev; // 규칙 안에서 오탐이 큰 갈래만 집계로 내린다
  return { file, kind, id, sev, rule, decl: declOf(key), added };
};

function compare(file, head, old, out) {
  for (const [key, n] of head) {
    const extra = n - (old.get(key) ?? 0);
    if (extra <= 0) continue;
    const v = violation(file, key, extra);
    (v.sev === 'fail' ? out.newViolations : out.warnings).push(v);
  }
  // 고쳐서 기준선보다 줄어든 키. 기준선을 낮추지 않으면 줄어든 만큼 같은 위반이 다시 들어와도 통과하므로 알린다(실패는 아니다).
  for (const [key, n] of old) if ((head.get(key) ?? 0) < n && violation(file, key, 1).sev === 'fail') out.lowerable.push({ file, key, from: n, to: head.get(key) ?? 0 });
}

const areaTally = (out, file, map) => {
  const css = kindOf(file) === 'css';
  for (const [k, n] of map) {
    if (css && ruleOf(k) !== 'C1' && !/^N\d+$/.test(ruleOf(k))) out.existing[areaOf(file)] = (out.existing[areaOf(file)] ?? 0) + n;
    if (ruleOf(k) === 'C1') out.rawButtons[areaOf(file)] = (out.rawButtons[areaOf(file)] ?? 0) + n;
  }
};

// 기준선 파일 형식: { version, files: { 경로: { "규칙|세부": 개수 } } }. 정렬해서 저장해 줄어든 숫자만 diff 에 보인다.
export function toBaselineJson(scanned, promoted = null) {
  const files = {};
  for (const f of Object.keys(scanned).sort()) {
    const m = scanned[f];
    if (!m.size) continue;
    files[f] = Object.fromEntries([...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)));
  }
  const rules = {};
  for (const m of Object.values(files)) for (const [k, n] of Object.entries(m)) rules[ruleOf(k)] = (rules[ruleOf(k)] ?? 0) + n;
  return { version: 1, ...(promoted && Object.keys(promoted).length ? { promoted: Object.fromEntries(Object.entries(promoted).sort()) } : {}), rules: Object.fromEntries(Object.entries(rules).sort()), files };
}

const trackedFiles = () => [...new Set([...git(['ls-files', 'apps/web']).split('\n'), ...git(['ls-files', '--others', '--exclude-standard', 'apps/web']).split('\n')])].filter((f) => f && existsSync(resolve(ROOT, f)));
const mergeInto = (target, extra) => { for (const [k, n] of extra) target.set(k, (target.get(k) ?? 0) + n); };

async function scanTree(stylelint, out = null) {
  const all = trackedFiles();
  const files = all.filter(lintable);
  const scanned = {};
  for (const f of files) scanned[f] = await scanFile(stylelint, f, readFileSync(resolve(ROOT, f), 'utf8'));
  // 261107-2 N 규칙: fan-ui 안과 라우트 파일까지 포함해 전체 목록을 본다.
  const texts = new Map();
  const read = (f) => { if (!texts.has(f)) texts.set(f, readFileSync(resolve(ROOT, f), 'utf8')); return texts.get(f); };
  for (const [f, m] of scanNAll(all, read)) { if (!scanned[f]) scanned[f] = new Map(); mergeInto(scanned[f], m); }
  for (const f of Object.keys(scanned)) if (/\.(css|tsx?)$/.test(f)) await applyAllows(stylelint, f, read(f), scanned[f], out);
  return scanned;
}

export async function analyze({ base, all = false, baseline = null }) {
  const stylelint = (await import('stylelint')).default;
  const out = { base, files: 0, newViolations: [], warnings: [], lowerable: [], existing: {}, rawButtons: {}, allowProblems: [] };
  if (all || baseline) {
    const scanned = await scanTree(stylelint, out);
    out.files = Object.keys(scanned).length;
    for (const [f, m] of Object.entries(scanned)) {
      areaTally(out, f, m);
      if (baseline) compare(f, m, new Map(Object.entries(baseline.files?.[f] ?? {})), out);
    }
    out.mode = baseline ? 'baseline' : 'all';
    return out;
  }
  const renamedFrom = new Map(); // 새 경로 -> 옛 경로. 이름만 바뀐 파일은 옛 내용을 기준으로 삼는다.
  const changed = [];
  for (const line of git(['diff', '-M', '--name-status', '--diff-filter=ACMR', base]).split('\n').filter(Boolean)) {
    const [status, a, b] = line.split('\t');
    if (status.startsWith('R') && b) { renamedFrom.set(b, a); changed.push(b); } else changed.push(a);
  }
  const files = [...new Set([...changed, ...git(['ls-files', '--others', '--exclude-standard']).split('\n')])].filter((f) => f && (lintable(f) || nEligible(f)) && existsSync(resolve(ROOT, f)));
  out.files = files.length;
  out.mode = 'base'; // 기준 커밋 비교 방식은 N10·N14(파일 목록 규칙)를 보지 않는다. 기준선 방식이 기본이다.
  for (const f of files) {
    const lint = lintable(f);
    const head = lint ? await scanFile(stylelint, f, readFileSync(resolve(ROOT, f), 'utf8')) : new Map();
    const oldText = baseText(base, renamedFrom.get(f) ?? f);
    const old = oldText == null || !lint ? new Map() : await scanFile(stylelint, f, oldText);
    if (nEligible(f)) { mergeInto(head, scanNFile(f, readFileSync(resolve(ROOT, f), 'utf8'))); if (oldText != null) mergeInto(old, scanNFile(f, oldText)); }
    await applyAllows(stylelint, f, readFileSync(resolve(ROOT, f), 'utf8'), head, out);
    if (oldText != null) await applyAllows(stylelint, f, oldText, old, null);
    areaTally(out, f, old);
    compare(f, head, old, out);
  }
  return out;
}

function arg(name) { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; }

function readBaseline() {
  if (!existsSync(BASELINE_PATH)) return null;
  const b = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'));
  if (b.version !== 1 || typeof b.files !== 'object') throw new Error(`unreadable baseline ${BASELINE_PATH}`);
  return b;
}

async function main() {
  const all = process.argv.includes('--all');
  if (process.argv.includes('--update-baseline')) {
    const stylelint = (await import('stylelint')).default;
    const seedRules = process.argv.flatMap((a, i) => (a === '--seed-rule' ? [process.argv[i + 1]] : []));
    const promoteRules = process.argv.flatMap((a, i) => (a === '--promote-rule' ? [process.argv[i + 1]] : []));
    const oldBaseline = existsSync(BASELINE_PATH) ? JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) : null;
    // 집계 → 막음 승격은 규칙마다 한 번뿐이다. 이미 promoted 에 적힌 규칙을 다시 올리려 하면 멈춘다(기준선을 다시 부풀리는 길이 되지 않게).
    const again = promoteRules.filter((r) => oldBaseline?.promoted?.[r] || !RULES[r] || RULES[r].sev === 'count');
    if (again.length) { console.error(`design-lint: --promote-rule 을 쓸 수 없다: ${again.join(', ')} (이미 승격했거나, 규칙 표에서 아직 집계(count)이거나, 없는 규칙)`); process.exit(1); }
    const lowered = lowerOnlyFiles(oldBaseline, await scanTree(stylelint), seedRules, promoteRules);
    // 집계 전용 키(T7·T9·C8 등 경고만 하는 것)는 늘어도 실패하지 않으므로 낮추기를 막지 않는다. 기준선에는 낮아진 값만 쓰이고 올라간 값은 쓰이지 않는다.
    lowered.raised = lowered.raised.filter((r) => violation(r.file, r.key, 1).sev !== 'count');
    if (lowered.raised.length) {
      for (const r of lowered.raised.slice(0, 30)) console.error(`design-lint: 기준선을 올릴 수 없다 ${r.file} ${r.key} ${r.was} → ${r.now}`);
      console.error('design-lint: 기준선은 줄이기만 한다. 새 위반은 토큰·공통 컴포넌트로 고친다. 새로 만든 규칙의 처음 동결만 --seed-rule <규칙 ID>.');
      process.exit(1);
    }
    const stamp = new Date().toISOString().slice(0, 10);
    const promoted = { ...(oldBaseline?.promoted || {}), ...Object.fromEntries(promoteRules.map((r) => [r, stamp])) };
    const json = toBaselineJson(Object.fromEntries(Object.entries(lowered.files).map(([f, m]) => [f, new Map(Object.entries(m))])), promoted);
    writeFileSync(BASELINE_PATH, JSON.stringify(json, null, 1) + '\n');
    console.log(`design-lint: baseline written ${BASELINE_PATH} (${Object.keys(json.files).length} files, ${lowered.lowered} keys lowered, never raised). per rule: ${JSON.stringify(json.rules)}`);
    return;
  }
  const explicitBase = arg('--base');
  const baseline = !all && !explicitBase ? readBaseline() : null;
  let base = '';
  if (!all && !baseline) {
    const r = resolveBase(explicitBase ?? process.env.DESIGN_LINT_BASE ?? '');
    if (!r.sha) { console.error(`::error title=design-lint::no comparison base (${r.tried.join('; ')}). Fix the CI checkout or pass --base; not passing silently.`); process.exit(2); }
    base = r.sha;
    console.log(`design-lint: base ${base.slice(0, 12)} (${r.via})`);
  } else if (baseline) console.log('design-lint: comparing with scripts/design-lint-baseline.json');
  const result = await analyze({ base, all, baseline });
  const reportPath = arg('--report');
  if (reportPath) writeFileSync(resolve(reportPath), JSON.stringify(result, null, 2) + '\n');
  console.log(`design-lint: checked ${result.files} CSS/TSX/copy file(s); existing CSS violations (counted only): ${JSON.stringify(result.existing)}; existing raw <button>: ${JSON.stringify(result.rawButtons)}`);
  for (const v of result.warnings) console.warn(`::warning file=${v.file},title=design-lint::count-only ${v.id} x${v.added}: ${v.rule} -> ${v.decl}`);
  // 화면 코드의 한글 고정값(FB-1129): 커밋 훅·게이트·CI 가 이미 이 명령을 돌리므로 여기서 함께 검사한다.
  // 시험용 임시 트리(DESIGN_LINT_ROOT)는 허용 목록이 있을 때만 본다. 실제 저장소는 목록이 없어도 검사한다.
  // 토큰 생성물(globals.css 토큰 구역·tokens.json)이 원본 JSON 과 다르면 실패. 실제 저장소에서만 본다(시험용 임시 트리는 원본이 없다).
  const staleTokens = ROOT === SCRIPT_ROOT ? await staleTokenOutputs() : [];
  for (const f of staleTokens) console.error(`::error file=${f},title=design-tokens::생성물이 토큰 원본과 다르다. ${TOKEN_HELP}`);
  const hangul = ROOT === SCRIPT_ROOT || existsSync(resolve(ROOT, HANGUL_ALLOW)) ? checkHangul(ROOT).violations : [];
  if (hangul.length) {
    for (const line of formatHangul(hangul)) console.error(line);
    console.error(HANGUL_FIX);
  }
  if (result.newViolations.length) {
    for (const v of result.newViolations) console.error(`::error file=${v.file},title=design-lint::new ${v.kind} violation x${v.added}: ${v.rule} -> ${v.decl}`);
    console.error('design-lint: new violations found. Use the tokens in apps/web/app/globals.css and the shared components in apps/web/components/fan-ui. If a rule is wrong for this case, report it instead of editing the baseline.');
  }
  if (result.lowerable.length) console.warn(`::notice title=design-lint::기준선보다 줄어든 키 ${result.lowerable.length}개(${result.lowerable.slice(0, 3).map((l) => `${l.file} ${l.key} ${l.from}→${l.to}`).join(' · ')}${result.lowerable.length > 3 ? ' …' : ''}). 낮추려면 npm run design-lint -- --update-baseline 을 돌려 scripts/design-lint-baseline.json 을 같은 커밋에 넣는다. 줄이기만 하고 올릴 수 없다.`);
  for (const p of result.allowProblems) console.error(`::error file=${p.file},line=${p.line},title=design-lint::${p.text}`);
  if (result.allowProblems.length) console.error('design-lint: 예외 주석은 "design-lint-allow <규칙> until=YYYY-MM-DD: 이유" 꼴이고 만료일은 최장 180일이다. 만료된 예외는 고치거나 기한을 새로 정한다(DESIGN.md 12절).');
  if (result.newViolations.length || hangul.length || staleTokens.length || result.allowProblems.length) process.exit(1);
  console.log('design-lint: no new violations');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(`::error title=design-lint::tool error: ${e.message}`); process.exit(2); });
}
