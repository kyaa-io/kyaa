#!/usr/bin/env node
// 디자인 린트 기존 위반 줄이기: 값이 토큰과 정확히 같은 선언만 토큰 var() 로 바꾼다(화면 변화 0).
//   node scripts/design-lint-codemod.mjs --area apps/web/features/fanpage [--except <경로 접두>] [--deep] [--write]
// 기본은 미리보기(파일을 쓰지 않고 바뀔 선언 수만 센다). --write 면 파일을 고친다.
// 바꾸는 것: gap·padding·margin 의 4·8·12·16·20·24·32·40·48px, 값이 하나뿐인 border-radius 의 16·12·8·999px, 단위 없는 line-height 1.2·1.3·1.4·1.5.
// 건드리지 않는 것: 토큰에 없는 값(6·10·14·28px 등), 음수 값, calc()·var() 안, 글자 크기·굵기·색(역할을 사람이 골라야 함).
// 토큰 값은 apps/web/app/globals.css 에서 읽어 와서 상수 값인지(:root 에서 한 번만 정의) 확인한 뒤에만 쓴다.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { scanCss } from './design-lint-rules.mjs';
import { scanNCss } from './design-lint-n-rules.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_RE = /(^apps\/web\/components\/fan-ui\/|^apps\/web\/app\/globals\.css$|\/e2e\/|\.test\.)/;

const SPACE_PROPS = ['padding', 'margin', 'gap', 'row-gap', 'column-gap'].flatMap((p) => [p, ...['top', 'right', 'bottom', 'left', 'inline', 'block', 'inline-start', 'inline-end', 'block-start', 'block-end'].map((s) => `${p}-${s}`)]);
const RADIUS_PROPS = ['border-radius', 'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius'];
const LEADING_VAR = { 1.2: '--fan-heading-leading', 1.3: '--fan-item-compact-leading', 1.4: '--fan-metadata-leading', 1.5: '--fan-body-leading' };

export function readTokens(globalsCss) {
  const tokens = new Map();
  for (const m of globalsCss.matchAll(/^\s*(--[\w-]+)\s*:\s*([^;]+);/gm)) if (!tokens.has(m[1])) tokens.set(m[1], m[2].trim());
  return tokens;
}

export function buildMaps(tokens) {
  const space = new Map();
  const radius = new Map();
  for (const n of [1, 2, 3, 4, 5, 6, 8, 10, 12]) { // 64px(--space-16)는 N4 규칙이 원시 64px 선언 문장을 기준선 키로 잡고 있어 바꾸지 않는다
    const v = tokens.get(`--space-${n}`);
    if (/^\d+px$/.test(v ?? '')) space.set(v, `var(--space-${n})`);
  }
  for (const [name, v] of [['--radius-card', tokens.get('--radius-card')], ['--radius-media', tokens.get('--radius-media')], ['--radius-small', tokens.get('--radius-small')], ['--radius-pill', tokens.get('--radius-pill')]]) {
    if (/^\d+px$/.test(v ?? '')) radius.set(v, `var(${name})`);
  }
  const leading = new Map();
  for (const [num, name] of Object.entries(LEADING_VAR)) if (Number(tokens.get(name)) === Number(num)) leading.set(num, `var(${name})`);
  const v64 = tokens.get('--space-16');
  const space64 = v64 === '64px' ? [v64, 'var(--space-16)'] : null; // --deep 의 calc() 안(여백 제외)에서만 쓴다
  const bodyWeight = tokens.get('--fan-body-weight') === '400' ? 'var(--fan-body-weight)' : null; // 린트 T1 이 정한 400 의 토큰
  return { space, radius, leading, space64, bodyWeight };
}

// 최상위(괄호 밖) 공백·슬래시로 나눠 토큰 하나씩 바꾼다. 토큰이 없는 길이 값이 하나라도 섞여 있으면 선언 전체를 그대로 둔다
// (일부만 바꾸면 기준선의 "선언 문장" 키가 새 문장이 되어 새 위반으로 보이고, 위반 수도 줄지 않는다).
export function mapValue(value, table) {
  let depth = 0;
  let out = '';
  let word = '';
  let changed = 0;
  let leftover = 0;
  const flush = () => {
    if (word && table.has(word)) { out += table.get(word); changed += 1; } else {
      out += word;
      if (/^-?\d*\.?\d+(px|rem|em)$/.test(word) || /\d(px|rem|em)\b/.test(word)) leftover += 1; // 0px 처럼 단위가 붙은 영과 calc()·max() 안의 px 도 토큰 없는 값이다
    }
    word = '';
  };
  for (const ch of value) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (depth === 0 && /[\s/,]/.test(ch)) { flush(); out += ch; } else word += ch;
  }
  flush();
  return leftover ? { value, changed: 0 } : { value: out, changed };
}

export function transform(css, maps) {
  const root = postcss.parse(css);
  let changed = 0;
  root.walkDecls((decl) => {
    const p = decl.prop.toLowerCase();
    if (decl.prop.startsWith('--')) return;
    const table = SPACE_PROPS.includes(p) ? maps.space : RADIUS_PROPS.includes(p) ? maps.radius : p === 'line-height' ? maps.leading : null;
    if (!table) return;
    if (table === maps.radius && /[\s/]/.test(decl.value.trim())) return; // 모서리마다 다른 반경은 D3 가 선언 문장으로 따로 잡는다
    const r = mapValue(decl.value, table);
    if (r.changed) { decl.value = r.value; changed += r.changed; }
  });
  return { css: root.toString(), changed };
}

// --deep(3회차): 위 transform 이 남긴 선언 중 두 가지를 더 바꾼다. 둘 다 계산값(또는 그려지는 반경)이 원래와 같다.
//  1) calc()·min()·max()·clamp() 안의 토큰 값 px(간격 속성이면 맨 위의 토큰 값·0px 까지 함께). 바꾼 뒤 그 선언이 린트에 하나도 안 걸릴 때만 바꾼다
//     (일부만 바뀌면 기준선의 "선언 문장" 키가 새 문장이 되어 새 위반이 된다). var() 의 대체값 안은 건드리지 않는다.
//  3) font-weight: 400 → var(--fan-body-weight)(400). 린트 T1 이 400 에 쓰라고 정한 토큰이다. 같은 규칙의 글자 크기가 본문 굵기와 짝이 안 되는 토큰(T11)이면 두지 않는다.
//  2) 값이 하나뿐인 border-radius: 999rem → var(--radius-pill)(999px). 짧은 변이 1998px 보다 작은 상자에서는 둘 다 짧은 변의 절반으로 잘려 같은 모양이 된다.
const MATH_FN = /^(calc|min|max|clamp)$/i;
const TYPE_PROPS = /^(font|font-size|font-weight|line-height|letter-spacing)$/;

// 수학 함수 안(바로 안쪽 또는 그 안의 괄호)의 px 리터럴만 표에서 찾아 바꾼다. 앞 글자가 - . 글자·숫자면(음수·소수·이름 일부) 건드리지 않는다.
export function mapMath(value, table) {
  const stack = [];
  let out = '';
  for (let i = 0; i < value.length;) {
    const ch = value[i];
    if (ch === '(') {
      const name = (out.match(/([\w-]*)$/) ?? [])[1] ?? '';
      const inMath = stack.length ? stack.at(-1) : false;
      stack.push(name ? MATH_FN.test(name) : inMath); // 이름 없는 괄호는 바깥 수학 함수를 따른다. var()·env() 안은 false
      out += ch; i += 1; continue;
    }
    if (ch === ')') { stack.pop(); out += ch; i += 1; continue; }
    const m = stack.at(-1) && !/[\w.-]$/.test(out) ? value.slice(i).match(/^(\d+(?:\.\d+)?px)(?![\w.])/) : null;
    if (m && table.has(m[1])) { out += table.get(m[1]); i += m[1].length; continue; }
    out += ch; i += 1;
  }
  return out;
}

const snippetKeys = (prop, value, scan) => new Set(scan(`a{${prop}:${value}}`));

export function transformDeep(css, maps, scan) {
  const root = postcss.parse(css);
  let changed = 0;
  const mathTable = new Map([...maps.space, ...(maps.space64 ? [[maps.space64[0], maps.space64[1]]] : [])]);
  root.walkDecls((decl) => {
    const p = decl.prop.toLowerCase();
    if (p.startsWith('--')) return;
    const v = decl.value;
    let next = v;
    if (p === 'font-weight') {
      const size = decl.parent?.nodes?.find((n) => n.type === 'decl' && n.prop.toLowerCase() === 'font-size')?.value ?? '';
      if (v.trim() === '400' && maps.bodyWeight && !/var\(\s*--fan-(h1|section|number|heading)[\w-]*size/.test(size)) next = maps.bodyWeight;
    } else if (TYPE_PROPS.test(p)) {
      return;
    } else if (RADIUS_PROPS.includes(p)) {
      if (v.trim() === '999rem' && maps.radius.has('999px')) next = maps.radius.get('999px');
    } else if (/(calc|min|max|clamp)\(/i.test(v)) {
      const padOrMargin = /^(padding|margin)/.test(p);
      next = mapMath(v, padOrMargin ? maps.space : mathTable); // 여백의 64px 는 N4(큰 세로 여백) 판정을 숨기므로 바꾸지 않는다
      if (SPACE_PROPS.includes(p)) {
        next = mapValue(next, new Map([...maps.space, ['0px', '0']])).value; // 맨 위의 0px 는 0 과 같다(calc 안의 0px 는 단위가 필요해 건드리지 않음)
      }
    }
    if (next === v) return;
    const before = snippetKeys(p, v, scan);
    const after = snippetKeys(p, next, scan);
    if ([...after].some((k) => !before.has(k))) return; // 새 키가 하나라도 생기면(선언이 덜 깨끗해지면) 그대로 둔다
    if (before.size === after.size) return; // 린트 수가 줄지 않으면 바꿀 이유가 없다
    decl.value = next;
    changed += 1;
  });
  return { css: root.toString(), changed };
}

// 선언 하나짜리 조각을 실제 린트 규칙(D·T·N·색)으로 검사한 키 목록. stylelint strict-value 는 수학 함수 안을 보지 않고, 맨 위 값은 D2·D3 가 더 엄격하게 본다.
export const lintKeys = (code) => [...scanCss(code, 'apps/web/features/x/x.module.css').keys(), ...scanNCss(code, 'apps/web/features/x/x.module.css').keys()];

export function selectFiles(files, areas, excepts = []) {
  return files.filter((f) => f && !SKIP_RE.test(f) && areas.some((a) => f.startsWith(a)) && !excepts.some((x) => f.startsWith(x)));
}

function main() {
  const args = process.argv.slice(2);
  const write = args.includes('--write');
  const deep = args.includes('--deep');
  const areas = args.flatMap((a, i) => (args[i - 1] === '--area' ? [a] : []));
  const excepts = args.flatMap((a, i) => (args[i - 1] === '--except' ? [a] : [])); // 같은 파일을 다른 가지가 고칠 때 그 경로만 빼기
  if (!areas.length) { console.error('usage: design-lint-codemod.mjs --area <경로 접두> [--except <경로 접두>] [--write]'); process.exit(2); }
  const maps = buildMaps(readTokens(readFileSync(resolve(ROOT, 'apps/web/app/globals.css'), 'utf8')));
  const listed = execFileSync('git', ['ls-files', '*.css'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n');
  const files = selectFiles(listed, areas, excepts);
  let total = 0;
  let touched = 0;
  for (const f of files) {
    const text = readFileSync(resolve(ROOT, f), 'utf8');
    const r = deep ? transformDeep(text, maps, lintKeys) : transform(text, maps);
    if (!r.changed) continue;
    touched += 1;
    total += r.changed;
    if (write) writeFileSync(resolve(ROOT, f), r.css);
  }
  console.log(`${write ? '고침' : '미리보기'}: 파일 ${touched}개, 값 ${total}개`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
