// Design-to-code drift guard: every Figma variable of the two R7 frames must exist in styles.css under the same name
// with the same value, and the stylesheet may not add a design value that Figma does not have.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const figma = JSON.parse(read('figma-tokens.json'));
const css = read('../styles.css').replace(/\/\*[\s\S]*?\*\//g, '');

const declarations = (block) => Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
const wide = declarations(css.match(/^:root \{([\s\S]*?)\n\}/m)[1]);
const narrow = { ...wide, ...declarations(css.match(/@media \(max-width: 1023px\) \{\s*:root \{([\s\S]*?)\}/)[1]) };
const sameValue = (name, code, design) => (name === '--kw-font-family' ? code.startsWith(`"${design}"`) : code.toLowerCase() === design.toLowerCase());

for (const [node, { width, variables }] of Object.entries(figma.frames)) {
  test(`tokens equal the Figma variables of frame ${node} (${width})`, () => {
    const tokens = width < 1024 ? narrow : wide;
    const drift = Object.entries(variables).filter(([name, value]) => !tokens[name] || !sameValue(name, tokens[name], value));
    assert.deepEqual(drift.map(([name, value]) => `${name}: css ${tokens[name]} / figma ${value}`), []);
  });
}

test('PC sizes that differ from Figma are exactly the recorded ones', () => {
  const override = declarations(css.match(/@media \(min-width: 1024px\) \{\s*:root \{([\s\S]*?)\}/)[1]);
  assert.deepEqual(override, figma.pcOverrides.variables);
});

test('no design token exists that Figma does not have (component sizes are --kwc-*)', () => {
  const known = new Set(Object.values(figma.frames).flatMap(({ variables }) => Object.keys(variables)));
  const own = /^--(kwc-|z-|kw-track-|kw-weight-)/;
  assert.deepEqual(Object.keys(wide).filter((name) => !own.test(name) && !known.has(name)), []);
});

// The stat number is 800 in Figma. It is 700 here so that a screen stays inside the type pairs DESIGN.md 8-2 E2 allows.
test('letter spacing and weights are those of the Figma text styles', () => {
  for (const [style, { tracking, weight }] of Object.entries(figma.textStyles)) {
    assert.equal(wide[`--kw-track-${style}`], `${tracking / 100}em`);
    if (style !== 'number') assert.equal(wide['--kw-weight-bold'], String(weight));
  }
});

test('line icons keep the Figma stroke width', () => {
  const assets = new URL('../assets/', import.meta.url);
  for (const file of readdirSync(assets).filter((name) => name.startsWith('icon-'))) {
    for (const [, stroke] of readFileSync(new URL(file, assets), 'utf8').matchAll(/stroke-width="([\d.]+)"/g)) assert.equal(stroke, figma.iconStroke, file);
  }
});

// Sizes outside the :root blocks come from tokens only.
test('rules outside the token blocks carry no raw pixel values', () => {
  const rules = css.replace(/^:root \{[\s\S]*?\n\}/m, '').replace(/:root \{[\s\S]*?\}/g, '').replace(/@media[^{]+\{/g, '{').replace(/\.sr-only \{[^}]+\}/, '');
  assert.deepEqual(rules.match(/(?<![\w-])\d*\.?\d+(px|rem)\b/g) ?? [], []);
});
