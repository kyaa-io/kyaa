// 화면 린트의 판정 부분. 브라우저에서 모은 요소 기록(ds-runtime-lint-collect.mjs)을 받아 위반 목록을 돌려준다.
// 브라우저 없이 시험할 수 있게 순수 함수로만 만든다. 기준은 DESIGN.md `# 현재 기준`(글자 1절·간격 2절·반경 3절·색 4절·표면 5절)이고,
// 토큰 값은 화면이 실제로 쓰는 :root 에서 읽은 값을 우선한다(값의 원본은 apps/web/app/globals.css).
import designTokens from '../apps/web/design-tokens/generated/tokens.json' with { type: 'json' };

// ---- 기준 값(토큰을 못 읽었을 때의 대체값이자, 토큰 밖 값을 정하는 DESIGN.md 목록)
export const FONT_SIZES = [11, 12, 13, 14, 15, 16, 18, 20, 24, 26, 32]; // 1절 표. 20은 캘린더 월 제목
export const FONT_WEIGHTS = [400, 700, 800]; // 1절. FanDisplay 안은 300·600 도 허용
export const DISPLAY_WEIGHTS = [300, 400, 600, 700, 800];
export const LINE_RATIOS = [1, 1.2, 1.4, 1.5]; // 1절 행간 열
export const LINE_PX = [18, 20, 22]; // 칩 20·탭 20/22·배지 22·작은 배지 18
export const SPACE_FALLBACK = [0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64]; // 2절. 28(--space-7)은 폐기 예정이라 뺀다
export const RADIUS_FALLBACK = [0, 8, 12, 16]; // 3절. 알약·원은 따로 본다
export const LAYOUT_SPACE = [16, 24, 32, 40, 48, 64]; // 2절 "레이아웃 간격은 16·24·32·40·48·64만"
export const MAX_VERTICAL_GAP = 64;
// 4절 폐기 색. 토큰 원본(apps/web/design-tokens/color.json 의 $deprecated + lint RT6)에서 생성된 표를 읽는다.
const DEPRECATED_COLORS = new Set(designTokens.lint.deprecated.filter((d) => d.lint === 'RT6').map((d) => d.name));
export const EDGE_TOLERANCE = 2; // 2절 "좌우 바깥 여백 차는 2px 이하"
export const MIN_SURFACE_INSET = 8; // 테두리 있는 카드 안 글자·사진의 왼쪽 안쪽 최소(--space-2). 목록 카드 행은 16(5절 목록 카드)
const PX_EPS = 0.51; // 소수 반올림 오차

export const RULES = {
  RT1: '글자 크기가 글자 스케일(1절) 밖',
  RT2: '글자 굵기가 400·700·800 밖',
  RT3: '행간이 1·1.2·1.4·1.5 또는 18·20·22px 밖(미지정 normal 포함)',
  RT4: '간격(padding·margin·gap)이 --space-* 격자 밖',
  RT5: '모서리 반경이 --radius-* 밖',
  RT6: '색이 팔레트 토큰 밖',
  RT7: '회색 채움 면(4절 회색 면 0)',
  RT8: '그림자·blur 사용(5절, --shadow-overlay 제외)',
  RT9: '세로 간격이 64px 초과',
  RC1: '같은 역할 부품의 값이 다른 화면과 다름',
  RC2: '같은 줄기의 구역·카드 사이 간격이 서로 다름',
  RC3: '같은 줄기의 구역 왼쪽·오른쪽 끝선이 어긋남',
  RC4: '그리드·줄바꿈 줄의 가로·세로 간격이 다름',
  RC5: '구역 제목 아래 간격이 기준(--fan-section-head-gap)과 다름',
  RC6: '화면이 가로로 넘침',
  RC7: '테두리 있는 카드 안의 글자·사진이 카드 왼쪽 선에 붙음(안쪽 8px 미만)',
};
export const PRIORITY = ['RC2', 'RC3', 'RC4', 'RC5', 'RT4', 'RT9', 'RC1', 'RC6', 'RC7', 'RT5', 'RT1', 'RT2', 'RT3', 'RT6', 'RT7', 'RT8']; // 간격·배치가 1순위(사용자 12/03)

const r1 = (v) => Math.round(v * 100) / 100;
const near = (list, v) => list.reduce((best, c) => (Math.abs(c - v) < Math.abs(best - v) ? c : best), list[0]);
const has = (list, v) => list.some((c) => Math.abs(c - v) <= PX_EPS);
const uniqSorted = (list) => [...new Set(list.map(r1))].sort((a, b) => a - b);

// 글을 자를 때 UTF-16 단위로 자르면 이모지·보충 한자가 반 토막 나 짝 없는 대리 문자가 남고, JSON 에 \udXXX 로 적혀 jq 가 못 읽는다.
// 코드 포인트 단위로 자른다. 앞 순서는 ASCII 글에서 slice 와 같다.
export const clip = (text, max) => Array.from(String(text ?? '')).slice(0, max).join('');

export function describe(n) {
  const cls = (n.cls || []).filter((c) => c && c.length < 28).slice(0, 2).join('.');
  return `${n.tag}${n.role ? `[${n.role}]` : ''}${cls ? `.${cls}` : ''}${n.txt ? ` "${clip(n.txt, 14)}"` : ''}`;
}
// 기준선 키에 쓰는 요소 이름: 글 내용·데이터에 따라 바뀌는 부분(텍스트)을 빼고 태그·역할·클래스만 쓴다.
export function elementKey(n) {
  return `${n.tag}${n.role ? `[${n.role}]` : ''}${n.cls?.length ? `.${n.cls.slice(0, 2).join('.')}` : ''}`;
}

// ---- 토큰 정리
export function scalesFrom(tokens = {}) {
  const space = uniqSorted([0, ...Object.entries(tokens.space || {}).filter(([k]) => k !== '--space-7').map(([, v]) => v)]);
  const radius = uniqSorted([0, ...Object.entries(tokens.radius || {}).filter(([, v]) => v < 100 && v !== 22).map(([, v]) => v)]);
  const fontSize = uniqSorted([...FONT_SIZES, ...Object.values(tokens.fontSize || {})]);
  const colors = [];
  for (const [name, list] of Object.entries(tokens.colors || {})) { if (DEPRECATED_COLORS.has(name)) continue; for (const c of list) colors.push({ name, rgba: c }); }
  return {
    space: space.length > 2 ? space : SPACE_FALLBACK,
    radius: radius.length > 1 ? radius : RADIUS_FALLBACK,
    fontSize,
    colors,
    layout: tokens.layout || {},
  };
}
// 계산된 box-shadow 는 `rgba(0, 0, 0, 0.08) 0px 8px 24px 0px`, 토큰 값은 `0 8px 24px rgb(0 0 0 / 8%)` 꼴이라 둘 다 x,y,blur,알파로 바꿔 비교한다.
export function shadowSignature(raw) {
  const text = String(raw).replace(/\s+/g, ' ');
  const color = /rgba?\([^)]*\)/.exec(text);
  let alpha = 1;
  if (color) {
    const inner = color[0].slice(color[0].indexOf('(') + 1, -1);
    const slash = /\/\s*([\d.]+)(%?)/.exec(inner);
    const parts = inner.split(/[ ,/]+/).filter(Boolean);
    if (slash) alpha = slash[2] ? parseFloat(slash[1]) / 100 : parseFloat(slash[1]);
    else if (parts.length >= 4) alpha = parseFloat(parts[3]);
  }
  const nums = (text.replace(/\b(?:rgba?|lab|lch|oklab|oklch|color|hsla?)\([^)]*\)/, '').match(/-?\d*\.?\d+/g) || []).map(Number);
  return `${nums[0] ?? 0},${nums[1] ?? 0},${nums[2] ?? 0},${Math.round(alpha * 1000) / 1000}`;
}
function tokenShadowSignatures(tokens) {
  return new Set(Object.values(tokens.shadow || {}).map(shadowSignature));
}

const colorEq = (a, b, tol = 1) => Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol && Math.abs(a[2] - b[2]) <= tol;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hex = (c) => `#${c.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')}${c[3] != null && c[3] < 1 ? ` ${Math.round(c[3] * 100)}%` : ''}`;
export const colorText = hex;
const isGray = (c) => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) <= 6 && !(c[0] >= 250 && c[1] >= 250 && c[2] >= 250);

function nearestColor(palette, c) {
  let best = null;
  for (const p of palette) {
    const d = dist(p.rgba, c);
    if (!best || d < best.d) best = { d, name: p.name, rgba: p.rgba };
  }
  return best;
}
function colorOk(palette, c) {
  if (c[3] < 0.04) return true;
  if (colorEq(c, [255, 255, 255])) return true; // 흰색은 --color-canvas 이고 틴트·카드 바탕에도 쓴다
  return palette.some((p) => colorEq(p.rgba, c));
}

// ---- 개별 판정 -------------------------------------------------------------------------------------------------
export function lintNodes(nodes, tokens, ctx = {}) {
  const sc = scalesFrom(tokens);
  const palette = sc.colors;
  const shadowSigs = tokenShadowSignatures(tokens || {});
  const out = [];
  const add = (rule, n, prop, value, nearest, extra = {}) => out.push({ rule, el: describe(n), key: elementKey(n), role: n.role, prop, value: String(value), nearest: nearest == null ? '' : String(nearest), y: Math.round(n.y), ...extra });

  for (const n of nodes) {
    if (n.art || n.tag === 'html' || n.tag === 'body' || (n.cls || []).includes('skipLink')) continue; // 건너뛰기 링크는 키보드 초점 때만 보인다
    const isText = !!n.txt;
    // 글자 ---------------------------------------------------------------------------------------------------
    if (isText && !n.disp) {
      if (!sc.fontSize.some((v) => Math.abs(v - n.fs) <= 0.26) && !(n.fw === 800 && n.fs >= 26 && n.fs <= 32)) add('RT1', n, 'font-size', `${r1(n.fs)}px`, `${near(sc.fontSize, n.fs)}px`);
      if (!FONT_WEIGHTS.includes(n.fw)) add('RT2', n, 'font-weight', n.fw, near(FONT_WEIGHTS, n.fw));
      if (n.lh === 'normal') add('RT3', n, 'line-height', 'normal', '1.4');
      else {
        const ratio = n.lh / n.fs;
        if (!LINE_RATIOS.some((v) => Math.abs(v - ratio) <= 0.03) && !LINE_PX.some((v) => Math.abs(v - n.lh) <= 0.51)) add('RT3', n, 'line-height', `${r1(n.lh)}px (${r1(ratio)})`, near(LINE_RATIOS, ratio));
      }
    }
    if (isText && n.disp && !DISPLAY_WEIGHTS.includes(n.fw)) add('RT2', n, 'font-weight', n.fw, near(DISPLAY_WEIGHTS, n.fw));
    // 간격 ---------------------------------------------------------------------------------------------------
    const inline = n.dsp === 'inline';
    const flexOrGrid = /flex|grid/.test(n.dsp);
    const check = (prop, v, side) => {
      const a = Math.abs(v);
      if (!a) return;
      if (!has(sc.space, a)) add('RT4', n, prop, `${r1(v)}px`, `${near(sc.space, a)}px`, { side, micro: a < 8 }); // 8px 미만 안쪽 간격(배지·숫자 칩)은 보조 표로
      if ((side === 0 || side === 2) && prop.startsWith('margin') && a > MAX_VERTICAL_GAP + PX_EPS) add('RT9', n, prop, `${r1(v)}px`, `${MAX_VERTICAL_GAP}px`, { side });
    };
    n.pd.forEach((v, i) => { if (!(inline && i % 2 === 0)) check(`padding-${['top', 'right', 'bottom', 'left'][i]}`, v, i); });
    n.mg.forEach((v, i) => {
      if (inline && i % 2 === 0) return;
      if (n.pos === 'absolute' || n.pos === 'fixed') return; // inset 0 + margin auto 로 가운데 놓으면 계산된 마진이 임의 값이 된다
      if (i % 2 === 1 && Math.abs(v) > MAX_VERTICAL_GAP + PX_EPS) return; // 가로 마진은 auto 가운데 정렬로 큰 값이 나온다
      check(`margin-${['top', 'right', 'bottom', 'left'][i]}`, v, i);
    });
    if (flexOrGrid) {
      if (Math.abs(n.rg - n.cg) <= 0.01) check('gap', n.rg, 1);
      else { check('row-gap', n.rg, 0); check('column-gap', n.cg, 1); }
      if (n.rg > MAX_VERTICAL_GAP + PX_EPS) add('RT9', n, 'row-gap', `${r1(n.rg)}px`, `${MAX_VERTICAL_GAP}px`);
    }
    // 반경 ---------------------------------------------------------------------------------------------------
    const painted = n.bg[3] > 0.05 || n.bimg || n.bw.some((v) => v > 0) || n.img || n.ox !== 'visible';
    if (painted && n.br.some((v) => v > 0)) {
      const half = Math.min(n.w, n.h) / 2;
      const bad = n.br.filter((v) => v > 0 && v < 100 && !has(sc.radius, v) && Math.abs(v - half) > PX_EPS);
      if (bad.length) add('RT5', n, 'border-radius', `${r1(bad[0])}px`, `${near(sc.radius, bad[0])}px`);
    }
    // 색 -----------------------------------------------------------------------------------------------------
    if (palette.length) {
      if (isText && n.col && !colorOk(palette, n.col)) {
        const nc = nearestColor(palette, n.col);
        add('RT6', n, 'color', hex(n.col), nc ? `${nc.name} ${hex(nc.rgba)}` : '');
      }
      if (n.bg[3] >= 0.04 && !n.sampled && !colorOk(palette, n.bg) && !colorEq(n.bg, [0, 0, 0], 4)) {
        const nc = nearestColor(palette, n.bg);
        add('RT6', n, 'background-color', hex(n.bg), nc ? `${nc.name} ${hex(nc.rgba)}` : '');
      }
      if (n.bcol && n.bcol[3] >= 0.04 && !colorOk(palette, n.bcol)) {
        const nc = nearestColor(palette, n.bcol);
        add('RT6', n, 'border-color', hex(n.bcol), nc ? `${nc.name} ${hex(nc.rgba)}` : '');
      }
    }
    if (n.bg[3] >= 0.2 && !n.sampled && isGray(n.bg) && !colorEq(n.bg, [0, 0, 0], 4)) add('RT7', n, 'background-color', hex(n.bg), '--color-canvas #ffffff');
    // 그림자·blur ----------------------------------------------------------------------------------------------
    if (n.sh) {
      const sig = shadowSignature(n.sh);
      const [sx, sy, blur] = sig.split(',').map(Number);
      const ring = sx === 0 && sy === 0 && blur === 0; // 번짐 없는 1px 고리는 테두리를 다른 방식으로 그린 것이라 그림자로 보지 않는다
      if (!ring && !shadowSigs.has(sig)) add('RT8', n, 'box-shadow', clip(n.sh, 60), '--shadow-overlay');
    }
    if (n.fl && !(n.img && /blur/.test(n.fl) && !/backdrop/.test(n.fl))) add('RT8', n, 'filter', n.fl, 'none'); // MediaFill 의 흐린 복사본(5절 사진 여백)은 승인된 예외
  }
  return out;
}

// ---- 줄기(구역 쌓기)·간격 일관성 --------------------------------------------------------------------------------
const children = (nodes) => {
  const kids = new Map();
  for (const n of nodes) { if (!kids.has(n.p)) kids.set(n.p, []); kids.get(n.p).push(n); }
  return kids;
};
const inFlow = (n) => n.pos !== 'absolute' && n.pos !== 'fixed' && n.pos !== 'sticky';

// 머리: <header>, role=banner, 공용 머리 루트(data-fan-site-header·data-fan-page-header). 머리 안의 줄(이름·수치·버튼)은 페이지 구역이 아니다.
const isHead = (n) => n.tag === 'header' || n.role === 'site-header' || !!n.head;

// 화면의 첫 "구역 줄기": main 에서 내려가며 자식이 하나뿐이면 그 자식으로, 세로로 쌓인 자식이 셋 이상인 첫 요소를 줄기로 삼는다.
// 머리는 바깥 줄기의 한 구역으로는 센다. 머리 안으로 내려가게 되면 이 화면은 줄기 없음으로 끝낸다 — 다른 칸을 대신 고르면 구역 하나의 안쪽(제목→표, 목록→페이지 이동)을 구역 간격으로 잘못 센다.
export function findSectionStack(nodes) {
  const kids = children(nodes);
  const main = nodes.find((n) => n.tag === 'main') || nodes.find((n) => n.tag === 'body');
  if (!main) return null;
  let cur = main;
  for (let depth = 0; depth < 6; depth += 1) {
    const list = (kids.get(cur.i) || []).filter((c) => inFlow(c) && c.h >= 8);
    if (list.length >= 3 && list.every((c, i) => i === 0 || c.y >= list[i - 1].y + list[i - 1].h - 1)) return { container: cur, items: list };
    if (list.length === 0) return null;
    // 한 겹 안으로: 자식이 하나면 그 자식, 여럿이면 자식이 가장 많은 것(본문 칸)
    cur = list.reduce((best, c) => ((kids.get(c.i) || []).length > (kids.get(best.i) || []).length ? c : best), list[0]);
    if (isHead(cur)) return null;
  }
  return null;
}

export function lintLayout(nodes, tokens, ctx = {}) {
  const out = [];
  const kids = children(nodes);
  const sc = scalesFrom(tokens);
  const add = (rule, n, prop, value, nearest, extra = {}) => out.push({ rule, el: describe(n), key: elementKey(n), role: n.role, prop, value: String(value), nearest: nearest == null ? '' : String(nearest), y: Math.round(n.y), ...extra });
  const vw = ctx.viewport?.clientW || ctx.viewport?.w || 0;

  // RC6 가로 넘침
  if (ctx.viewport && ctx.viewport.docW > ctx.viewport.clientW + 1) {
    const html = nodes.find((n) => n.tag === 'body') || nodes[0];
    if (html) add('RC6', html, 'scrollWidth', `${ctx.viewport.docW}px`, `${ctx.viewport.clientW}px`);
  }

  // RC2·RC3 구역 줄기
  const stack = findSectionStack(nodes);
  if (stack) {
    const { container, items } = stack;
    const gaps = items.slice(1).map((c, i) => r1(c.y - (items[i].y + items[i].h)));
    const nonZero = gaps.filter((g) => g > 0.5);
    const lo = Math.min(...nonZero);
    const hi = Math.max(...nonZero);
    if (nonZero.length >= 2 && hi - lo > EDGE_TOLERANCE) {
      const odd = items.slice(1).map((c, i) => ({ c, g: gaps[i] })).filter((x) => x.g > 0.5);
      const mode = modeOf(odd.map((x) => x.g));
      for (const x of odd) if (Math.abs(x.g - mode) > EDGE_TOLERANCE) add('RC2', x.c, 'gap-above', `${x.g}px`, `${mode}px (줄기 최빈)`, { group: `stack:${elementKey(container)}`, gaps: gaps.join(',') });
    } else if (nonZero.length) {
      const g = lo;
      const sectionGap = sc.layout['--fan-section-gap'];
      if (!has(LAYOUT_SPACE, g) && !(sectionGap && Math.abs(sectionGap - g) <= PX_EPS)) add('RC2', items[1], 'gap-above', `${g}px`, `${near(LAYOUT_SPACE, g)}px`, { group: `stack:${elementKey(container)}`, gaps: gaps.join(',') });
    }
    // 끝선: 같은 줄기 안 폭이 화면의 절반 넘는 구역
    const wide = items.filter((c) => c.w >= (vw || 360) * 0.5);
    const lefts = wide.map((c) => r1(c.x));
    if (lefts.length >= 2 && Math.max(...lefts) - Math.min(...lefts) > EDGE_TOLERANCE) {
      const m = modeOf(lefts);
      for (const c of wide) if (Math.abs(c.x - m) > EDGE_TOLERANCE) add('RC3', c, 'left', `${r1(c.x)}px`, `${m}px (줄기 최빈)`, { group: `stack:${elementKey(container)}` });
    }
    const rights = wide.filter((c) => c.ox !== 'auto' && c.ox !== 'scroll').map((c) => ({ c, v: r1(c.x + c.w) }));
    if (rights.length >= 2) {
      const vals = rights.map((x) => x.v);
      if (Math.max(...vals) - Math.min(...vals) > EDGE_TOLERANCE) {
        const m = modeOf(vals);
        for (const x of rights) if (Math.abs(x.v - m) > EDGE_TOLERANCE) add('RC3', x.c, 'right', `${x.v}px`, `${m}px (줄기 최빈)`, { group: `stack:${elementKey(container)}` });
      }
    }
  }

  // RC7 테두리 있는 카드(FanSurface card·list) 안의 글자·사진이 카드 왼쪽 선에 붙음. 안쪽 여백 0 은 간격 격자(RT4) 안의 값이라 RT4 로는 못 잡는다
  // (FB-1221: 팬페이지 홈 글 목록 행의 좌우 16이 CSS 묶음 순서로 0 이 되어 제목·사진이 카드 선에 붙었다). 카드 폭을 거의 채우는 사진(표지)은 의도한 꽉 찬 그림이라 뺀다.
  const byIndex = new Map(nodes.map((n) => [n.i, n]));
  const surfaceOf = (n) => { for (let q = byIndex.get(n.p); q; q = byIndex.get(q.p)) if (/^card:(card|list)$/.test(q.role)) return q; return null; };
  const seenInset = new Set();
  for (const n of nodes) {
    if (!(n.txt || n.img) || n.art || !inFlow(n)) continue;
    const s = surfaceOf(n);
    if (!s || !(s.bw[3] > 0)) continue;
    const innerW = s.w - s.bw[1] - s.bw[3];
    if (n.img && n.w >= innerW * 0.9) continue;
    const inset = r1(n.x - (s.x + s.bw[3]));
    if (inset >= MIN_SURFACE_INSET - PX_EPS) continue;
    const once = `${s.i}|${elementKey(n)}`;
    if (seenInset.has(once)) continue;
    seenInset.add(once);
    add('RC7', n, 'inset-left', `${inset}px`, `${MIN_SURFACE_INSET}px 이상(목록 카드 행 16px)`, { group: `surface:${elementKey(s)}` });
  }

  // RC2 같은 역할 형제 사이 간격(카드·글 행 목록이 같은 부모 안에서 간격이 다르면)
  for (const [, list] of kids) {
    const flow = list.filter((c) => inFlow(c) && c.h >= 8 && (/^card:(card|list)$/.test(c.role) || c.role === 'entity:page' || c.role === 'post-row'));
    for (const role of new Set(flow.map((c) => c.role))) {
      const same = flow.filter((c) => c.role === role);
      if (same.length < 3) continue;
      const vertical = same.every((c, i) => i === 0 || c.y >= same[i - 1].y + same[i - 1].h - 1);
      const gaps = same.slice(1).map((c, i) => r1(vertical ? c.y - (same[i].y + same[i].h) : c.x - (same[i].x + same[i].w)));
      if (!vertical && same.some((c, i) => i && Math.abs(c.y - same[i - 1].y) > 2)) continue; // 줄바꿈된 격자는 RC4 에서
      const m = modeOf(gaps);
      gaps.forEach((g, i) => { if (Math.abs(g - m) > EDGE_TOLERANCE) add('RC2', same[i + 1], vertical ? 'sibling-gap-y' : 'sibling-gap-x', `${g}px`, `${m}px (같은 역할 형제 최빈)`, { group: `siblings:${role}` }); });
    }
  }

  // RC4 격자: 가로 간격과 세로 간격이 다르면(카드 격자·사진 격자에서 통일감이 깨진 대표 모양)
  for (const n of nodes) {
    if (!/grid|flex/.test(n.dsp) || n.art) continue;
    const list = (kids.get(n.i) || []).filter((c) => inFlow(c) && c.h >= 8);
    if (list.length < 4) continue;
    const rows = [...new Set(list.map((c) => Math.round(c.y / 4)))];
    if (rows.length < 2) continue; // 한 줄이면 세로 간격이 없다
    const colsInRow = list.filter((c) => Math.abs(c.y - list[0].y) <= 2).length;
    if (colsInRow < 2) continue;
    if (Math.abs(n.rg - n.cg) > 0.51 && n.rg > 0 && n.cg > 0) add('RC4', n, 'row-gap vs column-gap', `${r1(n.rg)}px / ${r1(n.cg)}px`, `${Math.min(n.rg, n.cg)}px`);
  }

  // RC5 구역 제목 아래 간격
  const headGap = sc.layout['--fan-section-head-gap'];
  for (const n of nodes) {
    if (n.role !== 'section-header') continue;
    const sibs = (kids.get(n.p) || []).filter((c) => inFlow(c) && c.h >= 8);
    const next = sibs.find((c) => c.y >= n.y + n.h - 1 && c.i !== n.i);
    if (!next || !headGap) continue;
    const g = r1(next.y - (n.y + n.h));
    if (g > 0 && !has([headGap, 8], g)) add('RC5', n, 'gap-below', `${g}px`, `${headGap}px`);
  }
  return out;
}

function modeOf(list) {
  const counts = new Map();
  for (const v of list) counts.set(r1(v), (counts.get(r1(v)) || 0) + 1);
  let best = list[0];
  let bestN = 0;
  for (const [v, c] of counts) if (c > bestN || (c === bestN && v < best)) { best = v; bestN = c; }
  return best;
}

// ---- 역할별 일관성(RC1) ------------------------------------------------------------------------------------------
// 같은 역할(카드·구역 제목·버튼·탭…)이 화면마다 다른 값을 쓰면 통일감이 깨진다. 같은 폭에서 화면들을 모아 최빈값과 다른 것을 잡는다.
export const ROLE_FIELDS = {
  card: { fields: { padding: (n) => n.pd.map(r1).join(' '), radius: (n) => r1(n.br[0]), border: (n) => n.bw.map(r1).join(' '), shadow: (n) => (n.sh ? 'shadow' : 'none') } },
  'section-header': { fields: { height: (n) => r1(n.h), 'gap-below': (n, c) => c.gapBelow(n) } },
  heading: { size: true, fields: { 'font-size': (n) => r1(n.fs), 'font-weight': (n) => n.fw, 'line-height': (n) => (n.lh === 'normal' ? 'normal' : Math.round((n.lh / n.fs) * 20) / 20), 'margin-y': (n) => `${r1(n.mg[0])} ${r1(n.mg[2])}` } },
  action: { fields: { 'font-size': (n) => r1(n.fs), 'font-weight': (n) => n.fw, radius: (n) => (Math.min(...n.br) >= Math.min(n.w, n.h) / 2 - 0.6 ? 'pill' : r1(n.br[0])), 'padding-x': (n) => `${r1(n.pd[1])} ${r1(n.pd[3])}` }, size: true },
  tabs: { fields: { height: (n) => r1(n.h), 'column-gap': (n) => r1(n.cg) } },
  // 글 행 좌우 안쪽은 놓인 곳에 따라 다르다(목록 카드 안 16, 선 없는 목록 0). 좌우를 한 묶음으로 견주면 많은 쪽이 기준이 되어 0 이 굳는다(FB-1221) — 좌우는 RC7 이 본다.
  'post-row': { fields: { 'padding-y': (n) => `${r1(n.pd[0])} ${r1(n.pd[2])}` } },
  tag: { fields: { 'font-size': (n) => r1(n.fs), 'font-weight': (n) => n.fw, height: (n) => r1(n.h), 'padding-x': (n) => `${r1(n.pd[1])} ${r1(n.pd[3])}` }, size: true },
  frame: { fields: { 'padding-x': (n) => `${r1(n.pd[1])} ${r1(n.pd[3])}` } },
  'site-header': { fields: { height: (n) => r1(n.h) } },
  'avatar-rail': { fields: { 'column-gap': (n) => r1(n.cg) } },
  'scroll-row': { fields: { 'column-gap': (n) => r1(n.cg), 'padding-x': (n) => `${r1(n.pd[1])} ${r1(n.pd[3])}` } },
};
function roleGroup(n) {
  const base = n.role.split(':')[0];
  const spec = ROLE_FIELDS[base];
  if (!spec) return null;
  // 부품이 직접 붙이는 클래스(앞 3개: 모양·톤·크기)까지를 한 묶음으로 본다. 화면이 덧붙인 클래스는 뒤에 오므로 묶음을 쪼개지 않는다.
  const own = spec.size ? (n.cls || []).slice(0, 3).filter((c) => !/^(count|pill|link|all)$/.test(c)).join('.') : '';
  return { base, spec, key: `${n.tag}:${n.role}${own ? `/${own}` : ''}` };
}

// pages: [{screen, width, nodes}]
// 묶음마다(폭·역할·속성) 모든 화면의 값을 모아 최빈값(합의)을 구한다. 최빈이 절반 미만이면 기준이 없어 합의를 내지 않는다.
function collectGroups(pages) {
  const groups = new Map(); // width|roleKey|field → [{screen, node, value}]
  for (const pg of pages) {
    const kids = children(pg.nodes);
    const ctx = {
      gapBelow: (n) => {
        const next = (kids.get(n.p) || []).find((c) => inFlow(c) && c.y >= n.y + n.h - 1 && c.i !== n.i && c.h >= 8);
        return next ? r1(next.y - (n.y + n.h)) : 'none';
      },
    };
    for (const n of pg.nodes) {
      if (n.art || (n.inh && n.role !== 'site-header')) continue;
      const g = roleGroup(n);
      if (!g) continue;
      for (const [field, fn] of Object.entries(g.spec.fields)) {
        const gk = `${pg.width}|${g.key}|${field}`;
        if (!groups.has(gk)) groups.set(gk, []);
        groups.get(gk).push({ screen: pg.screen, n, value: String(fn(n, ctx)) });
      }
    }
  }
  return groups;
}
function consensusOfList(list) {
  const screens = new Set(list.map((x) => x.screen));
  if (list.length < 3 || screens.size < 2) return null;
  const counts = new Map();
  for (const x of list) counts.set(x.value, (counts.get(x.value) || 0) + 1);
  let mode = null;
  let modeN = 0;
  for (const [v, c] of counts) if (c > modeN) { mode = v; modeN = c; }
  if (modeN / list.length < 0.5) return null; // 최빈이 절반 미만이면 기준이 없다
  return { mode, n: modeN, total: list.length, screens: screens.size };
}
// 전체 화면 실행에서 구한 합의를 기준선에 저장해 두면, 일부 화면만 돌릴 때도 같은 기준으로 견준다(일부만 돌리면 최빈이 달라져 가짜 위반이 생긴다).
export function consensusOf(pages) {
  const out = {};
  for (const [gk, list] of collectGroups(pages)) { const c = consensusOfList(list); if (c) out[gk] = c; }
  return out;
}
export function lintConsistency(pages, reference = null) {
  const out = [];
  for (const [gk, list] of collectGroups(pages)) {
    const c = reference ? reference[gk] : consensusOfList(list);
    if (!c) continue;
    const [width, roleKey, field] = gk.split('|');
    for (const x of list) {
      if (x.value === c.mode) continue;
      out.push({ rule: 'RC1', screen: x.screen, width: Number(width), el: describe(x.n), key: elementKey(x.n), role: x.n.role, prop: `${roleKey} · ${field}`, value: x.value, nearest: `${c.mode} (${c.n}/${c.total}곳, ${c.screens}화면)`, y: Math.round(x.n.y), group: gk });
    }
  }
  return out;
}

// ---- 화면 하나의 전체 판정 ---------------------------------------------------------------------------------------
export function lintPage(page) {
  const { screen, width, collected } = page;
  const base = { screen, width };
  const found = [
    ...lintNodes(collected.nodes, collected.tokens, { viewport: collected.viewport }),
    ...lintLayout(collected.nodes, collected.tokens, { viewport: collected.viewport }),
  ];
  return found.map((v) => ({ ...base, ...v }));
}

// ---- 기준선 ----------------------------------------------------------------------------------------------------
export const violationKey = (v) => `${v.screen}|${v.width}|${v.rule}|${v.key}|${v.prop}|${v.value}`;
export function countKeys(violations) {
  const m = {};
  for (const v of violations) m[violationKey(v)] = (m[violationKey(v)] || 0) + 1;
  return m;
}
export function makeBaseline(violations, meta = {}) {
  const keys = countKeys(violations);
  return { version: 1, ...meta, total: violations.length, keys: Object.fromEntries(Object.entries(keys).sort(([a], [b]) => (a < b ? -1 : 1))) };
}
// 새 위반: 기준선에 없는 키, 또는 기준선 개수보다 크게 늘어난 키. 목록 길이(탭 칩·카드 수)가 데이터에 따라 달라지므로 두 배·8개까지의 증가는 같은 위반으로 본다.
export function diffBaseline(violations, baseline) {
  const base = baseline?.keys || {};
  const seen = new Map();
  const added = [];
  const worse = [];
  for (const v of violations) {
    const k = violationKey(v);
    const n = (seen.get(k) || 0) + 1;
    seen.set(k, n);
    const was = base[k];
    if (was === undefined) { if (n === 1) added.push(v); continue; }
    if (n === Math.max(was * 2, was + 8) + 1) worse.push({ ...v, was });
  }
  const fixed = Object.keys(base).filter((k) => !seen.has(k)).length;
  return { added, worse, fixed };
}

// ---- 보고 ------------------------------------------------------------------------------------------------------
export function summarize(violations) {
  const byScreen = {};
  const byRule = {};
  for (const v of violations) {
    const s = `${v.screen}@${v.width}`;
    byScreen[s] = (byScreen[s] || 0) + 1;
    byRule[v.rule] = (byRule[v.rule] || 0) + 1;
  }
  return { total: violations.length, byScreen, byRule };
}
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
export function renderTable(violations, { limit = 60, title = '' } = {}) {
  // 같은 (폭·규칙·요소·속성·값)은 화면이 달라도 한 줄로 묶는다(공통 푸터·헤더가 화면마다 반복되어 표를 덮지 않게).
  const groups = new Map();
  for (const v of violations) {
    const k = `${v.width}|${v.rule}|${v.key}|${v.prop}|${v.value}`;
    if (!groups.has(k)) groups.set(k, { ...v, count: 0, screens: new Set() });
    const g = groups.get(k);
    g.count += 1;
    g.screens.add(v.screen);
  }
  const rows = [...groups.values()].sort((a, b) => PRIORITY.indexOf(a.rule) - PRIORITY.indexOf(b.rule) || b.screens.size - a.screens.size || b.count - a.count);
  const shown = rows.slice(0, limit);
  const lines = [];
  if (title) lines.push(`### ${title}`, '');
  lines.push('| 규칙 | 화면 | 폭 | 요소 | 속성 | 현재값 | 가까운 토큰 | 개수 |', '|---|---|---|---|---|---|---|---|');
  for (const r of shown) {
    const list = [...r.screens];
    const screens = list.length <= 3 ? list.join(', ') : `${list.slice(0, 3).join(', ')} 외 ${list.length - 3}`;
    lines.push(`| ${r.rule} | ${cell(screens)} | ${r.width} | ${cell(r.el)} | ${cell(r.prop)} | ${cell(r.value)} | ${cell(r.nearest)} | ${r.count} |`);
  }
  if (rows.length > shown.length) lines.push('', `… 그 밖의 ${rows.length - shown.length}줄은 JSON 에 있다.`);
  return lines.join('\n');
}
