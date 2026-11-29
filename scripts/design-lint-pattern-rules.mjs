// design-lint N37~N39: DESIGN.md 0-1 '이름으로 막는 패턴' 중 파일 하나로 잴 수 있는 것.
//   N37 글자 크기(⑧): 화면 CSS 의 font-size 는 18·16·13·h1 역할 토큰만
//   N38 카드 안 카드(②): 한 TSX 파일에서 FanSurface 안에 또 FanSurface
//   N39 마스코트(①): 등록된 마스코트 애셋을 한 파일이 2종 이상 씀
// 다른 규칙과 같은 틀이다: 한 파일의 내용을 받아 "규칙|세부" -> 개수 Map 을 돌려주고, 기준선 비교는 design-lint.mjs 가 한다.
import postcss from 'postcss';
import ts from 'typescript';
import { readFileSync } from 'node:fs';

export const PATTERN_RULES = {
  N37: { sev: 'fail', note: '화면 CSS(fan-ui·globals·관리자·guide 밖)의 font-size 는 var(--fan-section-size)·--fan-body-size·--fan-item-title-size·--fan-metadata-size·--fan-h1-size 와 inherit 계열만. 14·15·12·20·24 같은 부품 소유·옛 크기 토큰은 FanText·FanNumber·FanTag 같은 부품으로(DESIGN.md 0-1 ⑧)' },
  N38: { sev: 'fail', note: '카드 안 카드 금지: 한 TSX 파일에서 FanSurface(appearance="plain" 제외) 안에 또 FanSurface(plain 제외)를 넣지 않는다. 안쪽 묶음은 여백 16·1px 구분선·accent-soft 판(화면당 1). 카드가 아닌 경우만 그 줄 앞에 {/* design-lint-disable N38 -- 이유 */}(DESIGN.md 0-1 ②)' },
  N39: { sev: 'fail', note: '한 파일에서 scripts/design-lint-mascot-assets.json 에 등록된 마스코트 애셋을 2종 이상 쓰지 않는다. 같은 캐릭터를 한 화면에 반복하지 않는다(DESIGN.md 0-1 ①). 마스코트 등록은 감독' },
};

const norm = (s) => s.replace(/\s+/g, ' ').trim();
const short = (s, n = 90) => { const t = norm(s); return t.length > n ? `${t.slice(0, n)}…` : t; };
const add = (m, key, n = 1) => { if (n > 0) m.set(key, (m.get(key) ?? 0) + n); };

const FAN_UI = /^apps\/web\/components\/fan-ui\//;
const GLOBALS = /^apps\/web\/app\/globals\.css$/;
const ADMIN = /^apps\/web\/(app\/admin\/|components\/admin\/|features\/admin)/;
const GUIDE = /^apps\/web\/app\/guide\//;
const CALENDAR = /^apps\/web\/components\/fan-calendar\//;

// 화면 CSS 가 고를 수 있는 글자 크기 토큰: 구역 제목 18 · 본문/항목 16 · 메타 13 · h1 26.
// --fan-body-size-wide 는 globals.css 에서 --fan-body-size(16)의 별칭이다.
export const ALLOWED_SIZE_TOKENS = new Set(['--fan-section-size', '--fan-body-size', '--fan-body-size-wide', '--fan-item-title-size', '--fan-metadata-size', '--fan-h1-size']);

// 등록부가 없거나 깨졌으면 규칙을 조용히 끄지 않고 도구 오류로 멈춘다(design-lint 종료 2).
export function loadMascotAssets(path = new URL('./design-lint-mascot-assets.json', import.meta.url)) {
  const json = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(json.assets)) throw new Error(`mascot registry has no assets list: ${path}`);
  return json.assets.filter((a) => typeof a === 'string' && a);
}
const MASCOT_ASSETS = loadMascotAssets();

// N37: font-size 값 안의 --fan-*-size 토큰이 허용 목록 밖이면 위반. 원시 px 값은 D1 이 이미 막으므로 여기서는 보지 않는다.
export function scanFontSizeRoles(code, file) {
  const out = new Map();
  if (FAN_UI.test(file) || GLOBALS.test(file) || ADMIN.test(file) || GUIDE.test(file) || CALENDAR.test(file)) return out;
  let root;
  try { root = postcss.parse(code, { from: file }); } catch { return out; }
  root.walkDecls(/^font-size$/i, (d) => {
    if (d.prop.startsWith('--')) return;
    const tokens = [...d.value.matchAll(/var\(\s*(--fan-[\w-]*size[\w-]*)/g)].map((m) => m[1]);
    if (tokens.some((t) => !ALLOWED_SIZE_TOKENS.has(t))) add(out, `N37|font-size: ${short(d.value)}`);
  });
  return out;
}

const attrOf = (node, name) => node.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText() === name);
// appearance 가 없으면 기본 카드, 문자열이 plain 이면 카드 아님. 계산된 값은 판정하지 않는다(오탐을 만들지 않는다).
function surfaceKind(node) {
  const a = attrOf(node, 'appearance');
  if (!a || !a.initializer) return 'card';
  let v = a.initializer;
  if (ts.isJsxExpression(v) && v.expression) v = v.expression;
  if (ts.isStringLiteral(v) || ts.isNoSubstitutionTemplateLiteral(v)) return v.text === 'plain' ? 'plain' : 'card';
  return 'unknown';
}
const DISABLE_N38 = /design-lint-disable N38\s+--\s*[^*]*?\S[^*]*\*\/\s*\}?\s*$/;

// N38: FanSurface 안의 FanSurface. plain 은 면이 없으니 건너뛰고 안쪽을 계속 본다.
export function scanCardInCard(code, file) {
  const out = new Map();
  if (FAN_UI.test(file) || ADMIN.test(file) || GUIDE.test(file) || !/\.tsx$/.test(file)) return out;
  if (!code.includes('FanSurface')) return out;
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const visit = (node, insideCard) => {
    let element = null;
    if (ts.isJsxElement(node)) element = node.openingElement;
    else if (ts.isJsxSelfClosingElement(node)) element = node;
    let nextInside = insideCard;
    if (element && element.tagName.getText() === 'FanSurface') {
      const kind = surfaceKind(element);
      if (kind === 'card') {
        if (insideCard && !DISABLE_N38.test(code.slice(Math.max(0, node.getStart() - 240), node.getStart()))) add(out, 'N38|<FanSurface> inside <FanSurface>');
        nextInside = true;
      }
    }
    ts.forEachChild(node, (child) => visit(child, nextInside));
  };
  visit(source, false);
  return out;
}

// N39: 한 파일이 등록된 마스코트 애셋을 2종 이상 쓰면, 쓴 애셋마다 1건.
export function scanMascots(code, file, assets = MASCOT_ASSETS) {
  const out = new Map();
  if (FAN_UI.test(file) || ADMIN.test(file) || GUIDE.test(file) || !assets.length) return out;
  const used = assets.filter((a) => code.includes(a));
  if (used.length >= 2) for (const a of used) add(out, `N39|mascot art ${a}`);
  return out;
}

export function scanPatternFile(file, text, assets = MASCOT_ASSETS) {
  const out = new Map();
  const merge = (m) => { for (const [k, n] of m) add(out, k, n); };
  if (/\.css$/.test(file)) merge(scanFontSizeRoles(text, file));
  if (/\.tsx$/.test(file)) merge(scanCardInCard(text, file));
  merge(scanMascots(text, file, assets));
  return out;
}
