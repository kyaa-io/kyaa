// kyaa.io's design lint only looks at apps/web, so it checks 0 files of this site. This runs the same rule code on this
// site's stylesheet. Every rule applies except the ones listed below, each with the reason it cannot hold here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scanCss } from '../../../scripts/design-lint-rules.mjs';
import { scanNCss } from '../../../scripts/design-lint-n-rules.mjs';
import { scanSpacing } from '../../../scripts/design-lint-spacing.mjs';

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const js = readFileSync(new URL('../app.js', import.meta.url), 'utf8');

const WHOLE_RULE = {
  T5: 'this file is where the site tokens are defined (the role globals.css has in kyaa.io)',
  T9: 'count-only rule in kyaa.io; the 44/48px control heights are the Figma button sizes',
  T11: 'size and weight pairs of kyaa.io screens; the landing uses the Figma text styles',
  N33: 'forbids any type declaration outside fan-ui; a static site has no fan-ui',
  N35: 'hand-made cards are banned in the app; here the framed boxes are the Figma components themselves (no fan-ui)',
  S5: 'centred blocks are the R7 composition of the landing',
  T4: 'the three hero cuts are thirds of the frame with 1px seams (Figma x 0 / 427 / 854)',
};
const ONE_DECLARATION = {
  'N27|border-radius: var(--kw-radius-panel)': 'Figma variable radius/panel',
  'N27|border-radius: var(--kw-radius-hero)': 'Figma variable radius/hero',
  'D5|box-shadow: var(--space-1) var(--space-1) 0 var(--kw-border-ink)': 'the hard shadow of the two partner badges (DESIGN.md 8-2 E9)',
  'N26|box-shadow: var(--space-1) var(--space-1) 0 var(--kw-border-ink)': 'the same badge shadow',
  'D5|box-shadow: 0 0 var(--space-2) var(--kw-bg-pill)': 'the glow of the flowing light dot (DESIGN.md 8-2 E8)',
  'N26|box-shadow: 0 0 var(--space-2) var(--kw-bg-pill)': 'the same dot glow',
  'D5|box-shadow: 0 0 0 var(--space-1) var(--kw-bg-pill), 0 0 0 var(--kwc-flow-ring) var(--kw-border-ink)': 'the ring of a lit layer (8-2 E8)',
  'D5|box-shadow: 0 0 0 var(--space-1) var(--kw-bg-pill), 0 var(--space-2) 0 var(--space-1) var(--kw-border-ink)': 'the ring and edge of a lit service card (8-2 E8)',
  'N26|box-shadow: 0 0 0 var(--space-1) var(--kw-bg-pill), 0 var(--space-2) 0 var(--space-1) var(--kw-border-…': 'the same card ring',
  'N36|.panels__strip': 'the swipeable service panels of the 390 frame',
  'N36|.card__photo--strip': 'the three event photos of the R7 card',
};
// The hero scrim (1440 and 390 stops) keeps the white title readable on the artwork. With the logo beam and the tiles below it is one of the three gradients.
const isHeroScrim = (key) => key.startsWith('S1|background-image: linear-gradient(180deg, var(--kw-hero-scrim-0)');
// The beam that crosses the GIWA logo (8-2 E8).
const isLogoBeam = (key) => key.startsWith('S1|background: linear-gradient(90deg, transparent, var(--kwc-giwa-shine) 20%');

export function lint(source) {
  const file = 'apps/web/app/kyaa-world/styles.css';
  const found = new Map([...scanCss(source, file), ...scanNCss(source, file), ...scanSpacing(file, source)]);
  return [...found.keys()].filter((key) => !(key.split('|')[0] in WHOLE_RULE) && !(key in ONE_DECLARATION) && !isHeroScrim(key) && !isLogoBeam(key) && !isStatTile(key));
}

// The six tiles of the figures: a slope inside each tile's own tone, and the light that crosses them (8-2 E12).
const isStatTile = (key) => /^S1\|background: linear-gradient\(135deg, var\(--kw-tint-(\w+)\) 40%, var\(--kw-bg-(service-\1\)|pill\) 160%)\)/.test(key)
  || key === 'S1|background: linear-gradient(90deg, transparent, var(--color-surface), transparent)';

// Raw values may only appear where a token gets its value.
function rawColours(source) {
  const rules = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[\w-]+:[^;]+;/g, '');
  return rules.match(/#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|oklch)a?\([^)]*\)/gi) ?? [];
}

test('the stylesheet has no design-lint violation', () => assert.deepEqual(lint(css), []));

test('raw colours exist only in token definitions, never in markup or script', () => {
  assert.deepEqual(rawColours(css), []);
  assert.doesNotMatch(html, /\sstyle=/);
  // app.js sizes the wide screens from what it measures: a zoom and one height, never a raw value.
  const sized = js.replace(/\.style\.(?:zoom\b|(?:set|remove)Property\('--kwc-fit-media')/g, '');
  assert.doesNotMatch(sized, /\.style\b|#[0-9a-f]{6}\b/i);
});

test('every token that is used is defined, and every defined token is used', () => {
  const defined = new Set([...css.matchAll(/^\s*(--[\w-]+):/gm)].map(([, name]) => name));
  const used = new Set([...css.matchAll(/var\((--[\w-]+)/g)].map(([, name]) => name));
  assert.deepEqual([...used].filter((name) => !defined.has(name)), []);
  // Figma still has this variable; the dark GIWA layer it was for is white since 12/31 (8-2 E12).
  assert.deepEqual([...defined].filter((name) => !used.has(name)), ['--kw-text-on-media-muted']);
});

test('the lint really catches a raw colour, weight, radius, spacing, shadow and gradient', () => {
  assert.deepEqual(rawColours(`${css}\n.x { color: #123456; }`), ['#123456']);
  for (const [bad, rule] of [['font-weight: 700', 'D1'], ['padding: 13px', 'D2'], ['box-shadow: 0 2px 9px #000', 'D5'], ['background: linear-gradient(red, blue)', 'S1'], ['border-radius: 7px', 'D3']]) {
    assert.ok(lint(`${css}\n.x { ${bad}; }`).some((key) => key.startsWith(rule)), `${bad} -> ${rule}`);
  }
});
