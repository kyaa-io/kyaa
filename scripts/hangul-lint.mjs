#!/usr/bin/env node
// 화면 코드의 한글 고정값 검사(FB-1129-I18N-LEAK-LINT). 영어 등 다른 언어 화면에 한글이 새는 것을 커밋·게이트에서 막는다.
//   node scripts/hangul-lint.mjs            새 위반이 있으면 종료 1 (design-lint.mjs 도 같은 검사를 함께 돌린다)
//   node scripts/hangul-lint.mjs --list     허용 목록과 상관없이 걸리는 문자열 전체
//   node scripts/hangul-lint.mjs --tighten  허용 개수를 지금 개수로 '줄이기만' 한다(새 파일·늘어난 개수는 쓰지 않는다)
// 자동으로 넘어가는 자리: ko 이름의 항목·변수, `locale === "ko"` 쪽 분기, 값 비교·검색에 쓰는 문자열, 정규식.
// 한 줄짜리 원문 데이터(법정 사업자 정보, 언어 이름, 상표 등)는 그 줄이나 윗줄에 `hangul-ok: 이유` 주석을 단다.
// 그 밖에 남는 파일은 scripts/hangul-lint-allow.json 에 이유와 개수를 적는다(새 항목·개수 늘리기는 감독 승인).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ts = createRequire(import.meta.url)('typescript');
export const ALLOW_PATH = 'scripts/hangul-lint-allow.json';
const HANGUL = /[ᄀ-ᇿ㄰-㆏ꥠ-꥿가-힣ힰ-퟿]/;
// 메시지 파일(apps/web/i18n)·시험·개발 도구는 보지 않는다.
const SOURCE = /^apps\/web\/(?:(?:app|components|features|lib|server|seo)\/.+|[^/]+)\.(?:tsx|ts|jsx)$/;
const SKIP = /(?:\.test\.|\.spec\.|\.island-test\.|\.qc\.|\.d\.ts$|\/__tests__\/|\/fixtures?\/|\/test-utils\/|(?:^|\/)(?:vitest|playwright)[^/]*\.ts$)/;
export const scanned = (file) => SOURCE.test(file) && !SKIP.test(file);

const KO_NAME = /^(?:ko|KO|ko[-_]KR|korean|KOREAN|ko_.*|KO_.*|.+_ko|.+_KO|[a-z][A-Za-z0-9]*Ko)$/;
const MARK = /hangul-ok:\s*(\S.{3,})/;
const MATCHERS = /^(?:includes|startsWith|endsWith|indexOf|lastIndexOf|split|replace|replaceAll|test|match|localeCompare|has|get|delete)$/;
const nameOf = (node) => (node && (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) ? node.text : '');

/** 'pos': 참이면 한국어 화면, 'neg': 참이면 한국어가 아닌 화면, '': 알 수 없음. */
function koTest(node) {
  while (ts.isParenthesizedExpression(node)) node = node.expression;
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken) {
    const inner = koTest(node.operand);
    return inner === 'pos' ? 'neg' : inner === 'neg' ? 'pos' : '';
  }
  if (ts.isIdentifier(node)) return /^(?:ko|isKo|korean|isKorean)$/.test(node.text) ? 'pos' : '';
  if (ts.isPropertyAccessExpression(node)) return /^(?:ko|isKo|korean|isKorean)$/.test(node.name.text) ? 'pos' : '';
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'startsWith') {
    const [first] = node.arguments;
    return first && ts.isStringLiteralLike(first) && first.text === 'ko' ? 'pos' : '';
  }
  if (!ts.isBinaryExpression(node)) return '';
  const op = node.operatorToken.kind;
  const compared = [node.left, node.right].some((side) => ts.isStringLiteralLike(side) && /^ko(?:-KR)?$/.test(side.text));
  if (compared && (op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.EqualsEqualsToken)) return 'pos';
  if (compared && (op === ts.SyntaxKind.ExclamationEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsToken)) return 'neg';
  // `ko && x` 는 x 와 상관없이 한국어 화면에서만 참이다.
  if (op === ts.SyntaxKind.AmpersandAmpersandToken && (koTest(node.left) === 'pos' || koTest(node.right) === 'pos')) return 'pos';
  // `!locale || locale === "ko"`: 언어를 모르면 한국어로 보는 자리.
  if (op === ts.SyntaxKind.BarBarToken && koTest(node.right) === 'pos' && ts.isPrefixUnaryExpression(node.left) && node.left.operator === ts.SyntaxKind.ExclamationToken) return 'pos';
  return '';
}

const COMPARE = new Set([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken]);

const leaves = (statement) => ts.isReturnStatement(statement) || ts.isThrowStatement(statement)
  || (ts.isBlock(statement) && statement.statements.length > 0 && leaves(statement.statements.at(-1)));

/** `if (locale !== "ko") return …;` 아래 문장은 한국어 화면에서만 실행된다. */
function afterNonKoreanExit(block, statement) {
  for (const earlier of block.statements) {
    if (earlier === statement) return false;
    if (ts.isIfStatement(earlier) && !earlier.elseStatement && koTest(earlier.expression) === 'neg' && leaves(earlier.thenStatement)) return true;
  }
  return false;
}

/** 이 문자열이 한국어 화면에서만 보이거나 화면 글이 아닌 자리인가. */
function structurallyKorean(found) {
  // 템플릿 문자열의 조각은 문자열 전체와 같은 자리로 본다.
  let node = found;
  if (found.kind === ts.SyntaxKind.TemplateHead || found.kind === ts.SyntaxKind.TemplateMiddle || found.kind === ts.SyntaxKind.TemplateTail) {
    while (!ts.isTemplateExpression(node)) node = node.parent;
  }
  for (let child = node, parent = node.parent; parent; child = parent, parent = parent.parent) {
    if (ts.isBlock(parent) && afterNonKoreanExit(parent, child)) return true;
    if ((ts.isPropertyAssignment(parent) || ts.isVariableDeclaration(parent) || ts.isPropertyDeclaration(parent)) && parent.name !== child && KO_NAME.test(nameOf(parent.name))) return true;
    if (ts.isFunctionDeclaration(parent) && parent.name && KO_NAME.test(parent.name.text)) return true;
    if (ts.isConditionalExpression(parent) && parent.condition !== child) {
      const side = koTest(parent.condition);
      if ((side === 'pos' && parent.whenTrue === child) || (side === 'neg' && parent.whenFalse === child)) return true;
    }
    if (ts.isIfStatement(parent) && parent.expression !== child) {
      const side = koTest(parent.expression);
      if ((side === 'pos' && parent.thenStatement === child) || (side === 'neg' && parent.elseStatement === child)) return true;
    }
    if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && parent.right === child && koTest(parent.left) === 'pos') return true;
    if (ts.isCaseClause(parent) && parent.expression !== child && ts.isStringLiteralLike(parent.expression) && parent.expression.text === 'ko') return true;
    if (child === node && ts.isBinaryExpression(parent) && COMPARE.has(parent.operatorToken.kind)) return true;
    if (child === node && ts.isCaseClause(parent) && parent.expression === node) return true;
    if (child === node && ts.isCallExpression(parent) && parent.arguments.includes(node) && ts.isPropertyAccessExpression(parent.expression) && MATCHERS.test(parent.expression.name.text)) return true;
  }
  return false;
}

const TEXT_KINDS = new Set([ts.SyntaxKind.JsxText, ts.SyntaxKind.TemplateHead, ts.SyntaxKind.TemplateMiddle, ts.SyntaxKind.TemplateTail]);

/** 한 파일에서 걸리는 한글 문자열 [{ line, text }]. */
export function scanSource(file, source) {
  if (!HANGUL.test(source)) return [];
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, /x$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lines = source.split('\n');
  const found = [];
  const visit = (node) => {
    const text = ts.isStringLiteralLike(node) || TEXT_KINDS.has(node.kind) ? node.text : null;
    if (text && HANGUL.test(text) && !structurallyKorean(node)) {
      // JSX 글은 앞 공백이 노드에 들어가므로 첫 글자의 줄을 쓴다.
      const start = node.kind === ts.SyntaxKind.JsxText ? node.pos + (source.slice(node.pos, node.end).search(/\S/)) : node.getStart(tree);
      const line = tree.getLineAndCharacterOfPosition(start).line;
      if (!MARK.test(lines[line] ?? '') && !MARK.test(lines[line - 1] ?? '')) found.push({ line: line + 1, text: text.replace(/\s+/g, ' ').trim().slice(0, 80) });
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

export function readAllow(root) {
  const path = resolve(root, ALLOW_PATH);
  if (!existsSync(path)) return { version: 1, reasons: {}, files: {} };
  const allow = JSON.parse(readFileSync(path, 'utf8'));
  if (allow.version !== 1 || typeof allow.files !== 'object' || typeof allow.reasons !== 'object') throw new Error(`unreadable ${ALLOW_PATH}`);
  return allow;
}

const sourceFiles = (root) => {
  const list = (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n');
  return [...new Set([...list(['ls-files', 'apps/web']), ...list(['ls-files', '--others', '--exclude-standard', 'apps/web'])])]
    .filter((file) => file && scanned(file) && existsSync(resolve(root, file))).sort();
};

/** hits: 파일별 문자열. 허용 개수를 넘거나 허용 목록에 없으면 violations. */
export function judge(hits, allow) {
  const violations = [];
  const loose = [];
  for (const [file, entry] of Object.entries(allow.files)) {
    if (!Number.isInteger(entry.count) || entry.count < 1 || !allow.reasons[entry.reason]?.trim()) violations.push({ file, problem: `허용 목록 항목에는 1 이상의 count 와 reasons 에 설명이 있는 reason 이 필요합니다`, found: [] });
    const actual = hits[file]?.length ?? 0;
    if (actual < entry.count) loose.push({ file, allowed: entry.count, actual });
  }
  for (const [file, found] of Object.entries(hits)) {
    const allowed = allow.files[file]?.count ?? 0;
    if (found.length > allowed) violations.push({ file, problem: allowed ? `허용 ${allowed}개인데 ${found.length}개` : `허용 목록에 없는 한글 고정값 ${found.length}개`, found });
  }
  return { violations, loose };
}

export function checkTree(root = SCRIPT_ROOT, files = sourceFiles(root)) {
  const hits = {};
  for (const file of files) {
    const found = scanSource(file, readFileSync(resolve(root, file), 'utf8'));
    if (found.length) hits[file] = found;
  }
  return { checked: files.length, hits, ...judge(hits, readAllow(root)) };
}

export function formatViolations(violations) {
  return violations.flatMap(({ file, problem, found }) => [
    `::error file=${file},title=hangul-lint::${problem}`,
    ...found.slice(0, 12).map(({ line, text }) => `  ${file}:${line}  ${text}`),
    ...(found.length > 12 ? [`  … 외 ${found.length - 12}개 (node scripts/hangul-lint.mjs --list)`] : []),
  ]);
}

export const HOW_TO_FIX = 'hangul-lint: 화면 글은 언어별 문구(apps/web/i18n 또는 ko·en… 항목)로 옮기세요. 원문 데이터 한 줄은 `hangul-ok: 이유` 주석, 그 밖의 예외는 scripts/hangul-lint-allow.json(감독 승인)입니다.';

function main() {
  const root = process.env.DESIGN_LINT_ROOT ? resolve(process.env.DESIGN_LINT_ROOT) : SCRIPT_ROOT;
  const result = checkTree(root);
  if (process.argv.includes('--list')) {
    for (const [file, found] of Object.entries(result.hits)) for (const { line, text } of found) console.log(`${file}:${line}\t${text}`);
    return;
  }
  if (process.argv.includes('--tighten')) {
    const allow = readAllow(root);
    for (const [file, entry] of Object.entries(allow.files)) {
      const actual = result.hits[file]?.length ?? 0;
      if (!actual) delete allow.files[file];
      else entry.count = Math.min(entry.count, actual);
    }
    writeFileSync(resolve(root, ALLOW_PATH), `${JSON.stringify(allow, null, 1)}\n`);
    console.log(`hangul-lint: ${ALLOW_PATH} 개수를 줄였습니다`);
    return;
  }
  const allowed = Object.values(readAllow(root).files).reduce((sum, entry) => sum + entry.count, 0);
  console.log(`hangul-lint: ${result.checked}개 파일, 허용 목록 ${Object.keys(readAllow(root).files).length}개 파일·${allowed}개 문자열`);
  for (const { file, allowed: limit, actual } of result.loose) console.log(`hangul-lint: 줄일 수 있음 ${file} ${limit} → ${actual} (--tighten)`);
  if (result.violations.length) {
    for (const line of formatViolations(result.violations)) console.error(line);
    console.error(HOW_TO_FIX);
    process.exit(1);
  }
  console.log('hangul-lint: 새 위반 없음');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(); } catch (error) { console.error(`::error title=hangul-lint::tool error: ${error.message}`); process.exit(2); }
}
