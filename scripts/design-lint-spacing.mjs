import postcss from 'postcss';
import ts from 'typescript';

const SIDES = '(?:top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end)';
const GROUPS = [
  ['gap', /^(?:grid-)?(?:row-|column-)?gap$/],
  ['box', new RegExp(`^(?:padding|margin)(?:-${SIDES})?$`)],
  ['offset', new RegExp(`^(?:inset(?:-(?:inline|block)(?:-(?:start|end))?)?|top|right|bottom|left)$`)],
];
export const groupOf = (prop) => GROUPS.find(([, re]) => re.test(prop.toLowerCase()))?.[0] ?? null;

// ---------- 파일 대상 ----------
const SKIP = /(?:^|\/)(?:node_modules|\.next|e2e|e2e-q|q-contract|__tests__|scripts)\/|\.(?:test|spec|island-test|qc)\.tsx?$|\.d\.ts$/;
export const spacingEligible = (file) => /^apps\/web\/.+\.(?:css|tsx?)$/.test(file) && !SKIP.test(file);
// next/og 이미지 생성 파일은 화면 CSS 가 아니고 satori 가 var() 를 읽지 못한다. 라우트·메타데이터 그림 파일 이름일 때만 뺀다.
export const isOgImageFile = (file, text) => /\/(?:route|opengraph-image|twitter-image|icon|apple-icon)\.tsx?$/.test(file) && /from\s+['"]next\/og['"]/.test(text);

// ---------- 수집 ----------
// 한 파일에서 { uses: [{prop, group, value, line}], defs: [{name, value, line}] } 를 모은다.
export function collectCss(code, file) {
  const uses = []; const defs = [];
  postcss.parse(code, { from: file }).walkDecls((d) => {
    const row = { value: d.value, line: d.source?.start?.line ?? 0, node: d };
    if (d.prop.startsWith('--')) defs.push({ ...row, name: d.prop });
    else {
      const prop = d.prop.toLowerCase(); const group = groupOf(prop);
      if (group) uses.push({ ...row, prop, group });
    }
  });
  return { uses, defs };
}

const kebab = (name) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

// TSX 인라인 style. 대상 객체: style / *Style JSX 속성에 닿는 객체(같은 파일의 변수·조건식·펼침을 따라간다)와 CSSProperties 로 적은 객체.
// 그 밖의 객체(예: QR 코드의 { margin: 4 })는 스타일이 아니라서 보지 않는다.
export function collectTsx(code, file) {
  const uses = []; const defs = [];
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.TSX);
  const declared = new Map(); // 이름 -> 초기값 노드들
  const roots = [];
  const typedStyle = (type) => Boolean(type) && /\bCSSProperties\b/.test(type.getText(source));
  const index = (n) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) {
      if (!declared.has(n.name.text)) declared.set(n.name.text, []);
      declared.get(n.name.text).push(n.initializer);
      if (typedStyle(n.type)) roots.push(n.initializer);
    }
    if (ts.isFunctionDeclaration(n) && n.name) { if (!declared.has(n.name.text)) declared.set(n.name.text, []); declared.get(n.name.text).push(n); }
    if (ts.isJsxAttribute(n) && /^(?:style|\w+Style)$/.test(n.name.getText(source)) && n.initializer && ts.isJsxExpression(n.initializer) && n.initializer.expression) roots.push(n.initializer.expression);
    if ((ts.isAsExpression(n) || ts.isSatisfiesExpression(n)) && typedStyle(n.type)) roots.push(n.expression);
    if (ts.isFunctionLike(n) && typedStyle(n.type) && n.body) roots.push(n);
    ts.forEachChild(n, index);
  };
  index(source);
  const seen = new Set();
  const lineOf = (n) => source.getLineAndCharacterOfPosition(n.getStart(source)).line + 1;
  const returnsOf = (fn) => {
    if (!fn.body) return [];
    if (!ts.isBlock(fn.body)) return [fn.body];
    const out = [];
    const visit = (n) => { if (ts.isFunctionLike(n)) return; if (ts.isReturnStatement(n) && n.expression) out.push(n.expression); else ts.forEachChild(n, visit); };
    visit(fn.body);
    return out;
  };
  // 값 노드에서 글자로 알 수 있는 조각을 모은다. 실행 중 계산값(변수·수식)은 알 수 없어 보지 않는다.
  const literals = (n) => {
    if (ts.isNumericLiteral(n)) return [{ node: n, number: Number(n.text) }];
    if (ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(n.operand)) return [{ node: n, number: -Number(n.operand.text) }];
    if (ts.isStringLiteralLike(n)) return [{ node: n, text: n.text }];
    if (ts.isTemplateExpression(n)) {
      // `${x}px` 의 단위 글자는 계산값에 붙는 것이라 직접값이 아니다.
      let text = n.head.text;
      for (const span of n.templateSpans) text += `X${span.literal.text}`;
      return [{ node: n, text }, ...n.templateSpans.flatMap((s) => literals(s.expression))];
    }
    if (ts.isConditionalExpression(n)) return [...literals(n.whenTrue), ...literals(n.whenFalse)];
    if (ts.isBinaryExpression(n) && [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(n.operatorToken.kind)) return [...literals(n.left), ...literals(n.right)];
    if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n) || ts.isSatisfiesExpression(n)) return literals(n.expression);
    return [];
  };
  const visitStyle = (n) => {
    if (!n || seen.has(n)) return;
    seen.add(n);
    if (ts.isObjectLiteralExpression(n)) {
      for (const p of n.properties) {
        if (ts.isSpreadAssignment(p)) { visitStyle(p.expression); continue; }
        if (ts.isShorthandPropertyAssignment(p)) {
          const name = p.name.text; const group = groupOf(kebab(name));
          if (group) for (const init of declared.get(name) ?? []) for (const lit of literals(init)) push(kebab(name), group, lit, p);
          continue;
        }
        if (!ts.isPropertyAssignment(p)) continue;
        const key = ts.isComputedPropertyName(p.name) ? p.name.expression : p.name;
        if (ts.isComputedPropertyName(p.name) && !ts.isStringLiteralLike(key)) { visitStyle(p.initializer); continue; }
        const raw = key.text ?? key.getText(source);
        if (raw.startsWith('--')) { for (const lit of literals(p.initializer)) if (lit.text !== undefined) defs.push({ name: raw, value: lit.text, line: lineOf(lit.node), node: lit.node }); continue; }
        const prop = kebab(raw); const group = groupOf(prop);
        if (group) for (const lit of literals(p.initializer)) push(prop, group, lit, p);
        else if (ts.isObjectLiteralExpression(p.initializer)) visitStyle(p.initializer);
      }
      return;
    }
    if (ts.isIdentifier(n)) { for (const init of declared.get(n.text) ?? []) visitStyle(init); return; }
    if (ts.isConditionalExpression(n)) { visitStyle(n.whenTrue); visitStyle(n.whenFalse); return; }
    if (ts.isBinaryExpression(n)) { visitStyle(n.left); visitStyle(n.right); return; }
    if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n) || ts.isSatisfiesExpression(n)) { visitStyle(n.expression); return; }
    if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) { visitStyle(n.expression); return; }
    if (ts.isCallExpression(n)) { if (ts.isIdentifier(n.expression)) visitStyle(n.expression); for (const a of n.arguments) visitStyle(a); return; }
    if (ts.isFunctionLike(n)) for (const body of returnsOf(n)) visitStyle(body);
  };
  function push(prop, group, lit, declaration) {
    // React 는 단위 없는 숫자를 px 로 쓴다.
    const value = lit.text !== undefined ? lit.text : lit.number === 0 ? '0' : `${lit.number}px`;
    uses.push({ prop, group, value, line: lineOf(declaration), node: lit.node });
  }
  for (const root of roots) visitStyle(root);
  return { uses, defs };
}

export function collect(file, code) {
  if (file.endsWith('.css')) return collectCss(code, file);
  if (isOgImageFile(file, code)) return { uses: [], defs: [] };
  if (file.endsWith('.ts') && !/\bCSSProperties\b/.test(code)) return { uses: [], defs: [] };
  return collectTsx(code, file);
}

// 예외는 선언 바로 위 줄에 /* spacing-allow: 구체적인 사유 */ 한 줄만 쓴다.
export function scanSpacing(file, code) {
  const counts = new Map();
  const lines = code.split(/\r?\n/);
  for (const { prop, value, line } of collect(file, code).uses) {
    if (!/(?<![\w.#-])[+-]?(?:\d*\.)?\d+(?:e[+-]?\d+)?(?:px|rem)\b/i.test(value)) continue;
    if (/^\s*\/\* spacing-allow: (?!\s|\*\/).+? \*\/\s*$/.test(lines[line - 2] ?? '')) continue;
    const key = 'N40|' + prop + ': ' + value.replace(/\s+/g, ' ').trim();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}
