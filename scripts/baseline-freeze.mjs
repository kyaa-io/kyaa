#!/usr/bin/env node
// 린트 기준선 동결 검사: 기준선 파일이 기준 커밋보다 "올라갔으면"(키가 새로 생기거나 개수가 늘었으면) 실패한다.
//   node scripts/baseline-freeze.mjs [--base <sha>]       기준 커밋은 --base, 없으면 DESIGN_LINT_BASE, 그다음 origin/main 과의 merge-base, 기준 값을 아예 안 받은 실행(예약·수동)에서 HEAD 가 main 끝이면 첫 부모
// 두 기준선을 본다: scripts/design-lint-baseline.json(파일별 키) · scripts/ds-runtime-lint-baseline.json(화면·폭별 키).
// 같은 키가 다른 파일에서 그만큼 줄었으면(파일 이동·이름 바꿈) 총합이 같으므로 허용한다.
// 예외는 셋뿐이다: 기준 커밋에 없던 규칙(design-lint 에 새로 만든 규칙의 처음 동결), 기준 커밋의 화면 목록에 없던 화면(ds-runtime 에 새로 등록한 화면의 처음 동결),
// 집계만 하다가 막는 규칙으로 이번에 올린 규칙(머리 기준선의 promoted 에 새로 적힌 것 — 그 한 번만 지금 값으로 다시 동결).
// 종료 코드: 0 통과, 1 기준선이 올라감, 2 도구 오류(기준 커밋을 못 구함 — 조용히 통과시키지 않는다).
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { raisedKeys } from './ds-runtime-lint-guard.mjs';

const ROOT = process.env.BASELINE_FREEZE_ROOT ? resolve(process.env.BASELINE_FREEZE_ROOT) : resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DESIGN = 'scripts/design-lint-baseline.json';
const RUNTIME = 'scripts/ds-runtime-lint-baseline.json';
const SCREENS = 'scripts/ds-runtime-screens.json';
const ZERO = /^0+$/;

const git = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
const tryGit = (args) => { try { return git(args).trim(); } catch { return ''; } };
const hasCommit = (sha) => !!sha && !ZERO.test(sha) && !!tryGit(['rev-parse', '--verify', '--quiet', `${sha}^{commit}`]);
const baseJson = (base, file) => { try { return JSON.parse(git(['show', `${base}:${file}`])); } catch { return null; } };
const headJson = (file) => (existsSync(resolve(ROOT, file)) ? JSON.parse(readFileSync(resolve(ROOT, file), 'utf8')) : null);

// 기준 커밋 순서: ① 주어진 값(PR 기준·push 직전) ② origin/main 과의 merge-base ③ 기준 값을 받지 않은 실행(예약·수동)이고 HEAD 가 main 끝이면 첫 부모.
// ③ 이 없으면 main 끝에서는 merge-base 가 HEAD 자신이라 기준이 비어 버린다(12/06~12/08 Daily critical functions).
// 기준 값을 받았는데 로컬에 없으면(push 의 before 를 못 가져온 경우) ③ 으로 대신하지 않는다: 첫 부모만 보면 그 앞 커밋들이 올린 기준선을 놓치므로 도구 오류(2)로 멈춘다.
export function resolveFreezeBase(given) {
  if (hasCommit(given)) return given;
  tryGit(['fetch', '--no-tags', '--depth=200', 'origin', '+refs/heads/main:refs/remotes/origin/main']);
  const head = tryGit(['rev-parse', 'HEAD']);
  const mb = tryGit(['merge-base', 'HEAD', 'origin/main']);
  if (!hasCommit(mb)) return '';
  if (mb !== head) return mb;
  if (given) return '';
  const parent = tryGit(['rev-parse', '--verify', '--quiet', 'HEAD^1^{commit}']);
  return hasCommit(parent) ? parent : '';
}

// design-lint 기준선: files[경로][규칙|세부] = 개수 → 평평한 맵 "경로\0규칙|세부"
export const flattenDesign = (b) => {
  const out = {};
  for (const [f, m] of Object.entries(b?.files || {})) for (const [k, n] of Object.entries(m)) out[`${f}\u0000${k}`] = n;
  return out;
};
export function designRaised(base, head) {
  const knownRules = new Set(Object.keys(base?.rules || {}));
  const ruleOf = (k) => { const bare = k.slice(k.indexOf('\u0000') + 1); return bare.slice(0, bare.indexOf('|')); };
  // 집계 → 막음으로 이번에 승격한 규칙(머리 기준선의 promoted 에는 있고 기준 커밋에는 없는 것)은 그 한 번만 다시 동결할 수 있다.
  const promotedNow = new Set(Object.keys(head?.promoted || {}).filter((r) => !(base?.promoted || {})[r]));
  return raisedKeys(flattenDesign(base), flattenDesign(head), (k) => !knownRules.has(ruleOf(k))).filter((r) => !promotedNow.has(ruleOf(r.key)));
}
// ds-runtime 기준선: keys["화면|폭|규칙|..."] = 개수
export function runtimeRaised(base, head, baseScreenIds) {
  const known = new Set(baseScreenIds);
  return raisedKeys(base?.keys || {}, head?.keys || {}, (k) => !known.has(k.split('|')[0]));
}

export function check(base) {
  const lines = [];
  const d0 = baseJson(base, DESIGN);
  const d1 = headJson(DESIGN);
  if (d1) for (const r of designRaised(d0, d1)) lines.push(`${DESIGN}: ${r.key.replace('\u0000', ' → ')} ${r.was} → ${r.now}`);
  const r0 = baseJson(base, RUNTIME);
  const r1 = headJson(RUNTIME);
  const screensBase = baseJson(base, SCREENS)?.screens?.map((s) => s.id) ?? [];
  if (r1) for (const r of runtimeRaised(r0, r1, screensBase)) lines.push(`${RUNTIME}: ${r.key} ${r.was} → ${r.now}`);
  return lines;
}

function main() {
  const i = process.argv.indexOf('--base');
  const given = (i > 0 ? process.argv[i + 1] : '') || process.env.DESIGN_LINT_BASE || '';
  const base = resolveFreezeBase(given);
  if (!base) { console.error('::error title=baseline-freeze::기준 커밋을 찾지 못했다. CI 체크아웃을 고치거나 --base 를 준다. 조용히 통과시키지 않는다.'); process.exit(2); }
  const raised = check(base);
  console.log(`baseline-freeze: 기준 ${base.slice(0, 12)} · 올라간 키 ${raised.length}개`);
  if (raised.length) {
    for (const l of raised.slice(0, 30)) console.error(`::error title=baseline-freeze::${l}`);
    console.error('baseline-freeze: 린트 기준선은 줄이기만 한다. 새 위반을 기준선에 넣어 가리지 말고 토큰·공통 컴포넌트로 고친다(DESIGN.md 5절).');
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
