#!/usr/bin/env node
// 디자인 토큰 생성기: 값의 원본은 apps/web/design-tokens/*.json(DTCG 모양, 값은 CSS 글자 그대로) 하나다.
//   node scripts/design-tokens.mjs           원본에서 ① globals.css 의 토큰 구역 ② design-tokens/generated/tokens.json 을 다시 쓴다
//   node scripts/design-tokens.mjs --check   다시 쓰지 않고 생성물이 원본과 같은지만 본다(CI·게이트). 다르면 종료 코드 1
// tokens.json 은 린트(design-lint-n-rules·design-lint-token-rules)와 /admin/design 이 읽는다.
// 원본 형식: 그룹 { "$description", 이름: { "$value", "$type"?, "$description"?, "$deprecated"?, "$extensions": { "io.kyaa": { media?, scope?, lint? } } } }
//   CSS 이름 = --<그룹>-<이름>. media 는 { "48rem": 값 } 처럼 그 폭 이상에서 바꿀 값. scope 는 그 화면·부품 전용. lint 는 폐기 토큰을 잡는 규칙 ID.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SOURCE_DIR = resolve(ROOT, 'apps/web/design-tokens');
export const FILES = ['color', 'space', 'radius', 'shadow', 'motion', 'z', 'fan', 'layout'];
export const CSS_PATH = resolve(ROOT, 'apps/web/app/globals.css');
export const JSON_PATH = resolve(SOURCE_DIR, 'generated/tokens.json');
export const CATALOG_PATH = resolve(SOURCE_DIR, 'generated/lint-catalog.json');
const START = '/* design-tokens:start — scripts/design-tokens.mjs 가 apps/web/design-tokens/*.json 에서 만든다. 여기를 고치지 말고 JSON 을 고친 뒤 npm run tokens:build */';
const END = '/* design-tokens:end */';

const readJson = (name) => JSON.parse(readFileSync(resolve(SOURCE_DIR, `${name}.json`), 'utf8'));

// 원본 파일들 → 토큰 목록(파일 순서, 파일 안 순서 그대로). 이름 중복·빈 값·없는 토큰 참조는 오류.
export function loadTokens(read = readJson) {
  const tokens = [];
  const names = new Set();
  for (const file of FILES) {
    for (const [group, body] of Object.entries(read(file))) {
      if (group.startsWith('$')) continue;
      for (const [key, t] of Object.entries(body)) {
        if (key.startsWith('$')) continue;
        const name = `--${group}-${key}`;
        if (names.has(name)) throw new Error(`${name} 이 두 번 있다`);
        if (typeof t.$value !== 'string' || !t.$value.trim()) throw new Error(`${name} 의 $value 가 비었다`);
        names.add(name);
        const ext = t.$extensions?.['io.kyaa'] ?? {};
        tokens.push({
          name, file, group, value: t.$value, type: t.$type ?? null, description: t.$description ?? null,
          deprecated: t.$deprecated ?? null, media: ext.media ?? null, scope: ext.scope ?? null, lint: ext.lint ?? null,
        });
      }
    }
  }
  const retired = read('retired').tokens;
  for (const r of retired) if (names.has(r.name)) throw new Error(`${r.name} 은 retired 와 살아 있는 토큰에 함께 있다`);
  for (const t of tokens) {
    for (const v of [t.value, ...Object.values(t.media ?? {})]) {
      for (const [, ref] of v.matchAll(/var\((--[\w-]+)/g)) if (!names.has(ref)) throw new Error(`${t.name} 이 없는 토큰 ${ref} 를 쓴다`);
    }
  }
  return { tokens, retired };
}

const remOf = (bp) => parseFloat(bp);

export function renderCss(tokens) {
  const lines = [START, ':root {'];
  for (const t of tokens) {
    if (t.description) lines.push(`  /* ${t.description.replace(/\*\//g, '* /')} */`);
    lines.push(`  ${t.name}: ${t.value};`);
  }
  lines.push('}');
  const bps = [...new Set(tokens.flatMap((t) => Object.keys(t.media ?? {})))].sort((a, b) => remOf(a) - remOf(b));
  for (const bp of bps) {
    const decls = tokens.filter((t) => t.media?.[bp] != null).map((t) => `${t.name}: ${t.media[bp]};`);
    lines.push(`@media (width >= ${bp}) { :root { ${decls.join(' ')} } }`);
  }
  lines.push(END);
  return lines.join('\n');
}

// 린트가 쓰는 표: 간격 단계(--space-N → px), 공통 반경(화면 전용 제외), 폐기·삭제 토큰과 그 규칙.
export function lintTables(tokens, retired) {
  const px = (v) => { const m = v.match(/^(\d+(?:\.\d+)?)px$/); return m ? Number(m[1]) : null; };
  const space = {};
  const radius = {};
  for (const t of tokens) {
    if (t.group === 'space' && !t.deprecated && px(t.value) != null) space[t.name.slice('--space-'.length)] = px(t.value);
    if (t.group === 'radius' && !t.scope && px(t.value) != null) radius[t.name] = px(t.value);
  }
  const deprecated = [...tokens.filter((t) => t.lint).map((t) => ({ name: t.name, use: t.deprecated, lint: t.lint })), ...retired];
  return { space, radius, deprecated };
}

export function renderJson({ tokens, retired }) {
  return `${JSON.stringify({ $description: 'scripts/design-tokens.mjs 가 만든 파일. 고치지 말고 apps/web/design-tokens/*.json 을 고친다.', tokens, retired, lint: lintTables(tokens, retired) }, null, 1)}\n`;
}

// 린트 규칙 목록(규칙 ID → 실패/집계 → 설명 → 틀린 예·맞는 예). 규칙은 린트 모듈이 정하고, 예시는 design-tokens/lint-examples.json 에 둔다.
// 린트 모듈이 이 파일의 tokens.json 을 읽으므로 실행할 때 불러온다.
export async function renderCatalog() {
  const [{ RULES: code }, { RULES: screen }] = await Promise.all([import('./design-lint.mjs'), import('./ds-runtime-lint-core.mjs')]);
  const examples = readJson('lint-examples');
  for (const id of Object.keys(examples)) if (!id.startsWith('$') && !code[id]) throw new Error(`lint-examples.json 의 ${id} 는 없는 규칙이다`);
  const rules = Object.entries(code).map(([id, r]) => ({ id, sev: r.sev, note: r.note, ...(examples[id] ? { bad: examples[id].bad, good: examples[id].good } : {}) }));
  const screenRules = Object.entries(screen).map(([id, note]) => ({ id, note }));
  return `${JSON.stringify({ $description: 'scripts/design-tokens.mjs 가 린트 모듈에서 만든 규칙 목록. 고치지 말고 규칙이나 lint-examples.json 을 고친다.', rules, screenRules }, null, 1)}\n`;
}

export function replaceRegion(css, region) {
  const a = css.indexOf(START.slice(0, 22));
  const b = css.indexOf(END);
  if (a < 0 || b < a) throw new Error('globals.css 에 design-tokens:start / end 표시가 없다');
  return css.slice(0, a) + region + css.slice(b + END.length);
}

// 생성물이 원본과 다른 파일 목록(빈 목록 = 같다). design-lint 도 이 함수로 검사하므로 게이트·CI 가 따로 부르지 않아도 된다.
const readOr = (path) => { try { return readFileSync(path, 'utf8'); } catch { return ''; } };
export async function staleOutputs() {
  const loaded = loadTokens();
  const css = readFileSync(CSS_PATH, 'utf8');
  return [
    replaceRegion(css, renderCss(loaded.tokens)) !== css && 'apps/web/app/globals.css',
    renderJson(loaded) !== readOr(JSON_PATH) && 'apps/web/design-tokens/generated/tokens.json',
    (await renderCatalog()) !== readOr(CATALOG_PATH) && 'apps/web/design-tokens/generated/lint-catalog.json',
  ].filter(Boolean);
}
export const STALE_HELP = '값은 apps/web/design-tokens/*.json 에서 고치고 npm run tokens:build 로 다시 만든 뒤 같이 커밋한다.';

async function main() {
  if (process.argv.includes('--check')) {
    const stale = await staleOutputs();
    if (stale.length) {
      console.error(`::error title=design-tokens::생성물이 토큰 원본과 다르다: ${stale.join(', ')}. ${STALE_HELP}`);
      process.exit(1);
    }
    console.log('design-tokens: 생성물이 원본과 같다');
    return;
  }
  const loaded = loadTokens();
  writeFileSync(CSS_PATH, replaceRegion(readFileSync(CSS_PATH, 'utf8'), renderCss(loaded.tokens)));
  mkdirSync(dirname(JSON_PATH), { recursive: true });
  writeFileSync(JSON_PATH, renderJson(loaded));
  writeFileSync(CATALOG_PATH, await renderCatalog());
  console.log(`design-tokens: globals.css 토큰 구역과 tokens.json 을 다시 썼다 (토큰 ${loaded.tokens.length}개)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(`::error title=design-tokens::${e.message}`); process.exit(2); });
}
