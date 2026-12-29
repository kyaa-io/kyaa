// 화면 린트의 브라우저 쪽 수집기. page.evaluate 로 보내므로 이 함수는 바깥 변수를 쓰지 않는다(자기 완결).
// 하는 일: 화면에 보이는 요소의 계산된 스타일·위치를 모으고, 그 화면이 쓰는 토큰(간격·반경·글자·팔레트)을 읽어 온다.
// 판정은 하지 않는다 — 판정은 ds-runtime-lint-core.mjs(Node)에서 한다. 그래야 브라우저 없이 시험할 수 있다.
export function collectInPage() {
  const doc = document;
  const root = doc.documentElement;
  const rootStyle = getComputedStyle(root);
  const main = doc.querySelector('main') || doc.body;
  const mainStyle = getComputedStyle(main);

  // ---- 색: 어떤 CSS 색 표기(lab·oklch·color-mix)도 같은 방식으로 rgba 로 바꾼다.
  const canvas = doc.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const colorCache = new Map();
  const rgba = (value) => {
    if (!value || value === 'transparent') return [0, 0, 0, 0];
    if (colorCache.has(value)) return colorCache.get(value);
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = value;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    let a = d[3] / 255;
    // 계산된 값에 알파가 직접 적혀 있으면 그것을 쓴다(캔버스는 낮은 알파를 반올림한다).
    const m = /(?:rgba?|lab|lch|oklab|oklch|color)\(.*\/\s*([0-9.]+%?)\s*\)/.exec(value) || /^rgba\([^)]*,\s*([0-9.]+)\s*\)$/.exec(value);
    if (m) a = m[1].endsWith('%') ? parseFloat(m[1]) / 100 : parseFloat(m[1]);
    const out = [d[0], d[1], d[2], Math.round(a * 1000) / 1000];
    colorCache.set(value, out);
    return out;
  };

  // ---- 토큰: 스타일시트의 :root 선언에서 이름을 모으고, 값은 계산된 값으로 읽는다.
  const names = new Set();
  const addNames = (rules) => {
    for (const rule of rules) {
      if (rule.cssRules && rule.cssRules.length) addNames(rule.cssRules);
      if (!rule.style) continue;
      for (let i = 0; i < rule.style.length; i += 1) {
        const n = rule.style[i];
        if (n.startsWith('--color-') || n.startsWith('--space-') || n.startsWith('--radius-') || n.startsWith('--shadow-') || n.startsWith('--fan-')) names.add(n);
      }
    }
  };
  for (const sheet of Array.from(doc.styleSheets)) {
    try { addNames(sheet.cssRules); } catch { /* 다른 출처 시트는 읽지 못한다 */ }
  }
  const probe = doc.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;left:-9999px;top:0';
  doc.body.appendChild(probe);
  const tokens = { space: {}, radius: {}, fontSize: {}, size: {}, shadow: {}, colors: {}, layout: {} };
  const px = (prop, expr) => {
    probe.style.cssText = `position:absolute;visibility:hidden;left:-9999px;top:0;${prop}:${expr}`;
    const v = parseFloat(getComputedStyle(probe)[prop === 'font-size' ? 'fontSize' : prop === 'border-radius' ? 'borderTopLeftRadius' : 'paddingLeft']);
    return Number.isFinite(v) ? v : null;
  };
  for (const name of names) {
    const raw = rootStyle.getPropertyValue(name).trim();
    if (!raw) continue;
    if (name.startsWith('--space-')) { const v = px('padding-left', `var(${name})`); if (v != null) tokens.space[name] = v; }
    else if (name.startsWith('--radius-')) { const v = px('border-radius', `var(${name})`); if (v != null) tokens.radius[name] = v; }
    else if (name.startsWith('--shadow-')) tokens.shadow[name] = raw;
    else if (name.startsWith('--color-')) {
      const mainRaw = mainStyle.getPropertyValue(name).trim() || raw;
      tokens.colors[name] = [rgba(raw)];
      if (mainRaw !== raw) tokens.colors[name].push(rgba(mainRaw));
    } else if (/^--fan-.*size/.test(name)) { const v = px('font-size', `var(${name})`); if (v != null) tokens.fontSize[name] = v; }
    else if (/^--fan-(section-gap|section-head-gap|card-pad|page-top|section-heading-min-height)$/.test(name)) { const v = px('padding-left', `var(${name})`); if (v != null) tokens.layout[name] = v; }
  }
  probe.remove();

  // ---- 요소 수집
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'META', 'LINK', 'BR', 'WBR', 'TITLE', 'NEXTJS-PORTAL']);
  const SKIP_SUBTREE = 'svg, [data-art], nextjs-portal, [data-fan-toast-viewport], [hidden], canvas';
  // 운영 빌드의 CSS 모듈 클래스는 `해시_이름` 꼴이다(zLMwXW_card). 이름만 남긴다.
  const nameOf = (c) => (c.includes('_') ? c.slice(c.lastIndexOf('_') + 1) : c);
  const px4 = (s, a, b, c, d) => [parseFloat(s[a]), parseFloat(s[b]), parseFloat(s[c]), parseFloat(s[d])].map((v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0));
  const roleOf = (el, s) => {
    const g = (n) => el.getAttribute(n);
    // FanScrollRow(가로 줄·캐러셀)는 속성이 없어 가로 스크롤 + 가로 snap 으로 알아본다(7-3).
    if ((s.overflowX === 'auto' || s.overflowX === 'scroll') && /x/.test(s.scrollSnapType || '')) return 'scroll-row';
    if (el.hasAttribute('data-fan-surface-card')) return `card:${g('data-appearance') || 'card'}`;
    if (el.hasAttribute('data-fan-section-header')) return 'section-header';
    if (el.hasAttribute('data-fan-heading')) return `heading:${g('data-fan-heading') || el.tagName.toLowerCase()}`;
    if (el.hasAttribute('data-fan-action')) return `action:${g('data-fan-action-emphasis') || 'default'}`;
    if (el.hasAttribute('data-fan-tabs')) return `tabs:${g('data-fan-tabs')}`;
    if (el.hasAttribute('data-fan-post-row')) return 'post-row';
    if (el.hasAttribute('data-fan-tag')) return 'tag';
    if (el.hasAttribute('data-fan-content-container')) return 'frame';
    if (el.hasAttribute('data-fan-site-header')) return 'site-header';
    if (el.hasAttribute('data-fan-avatar-rail')) return 'avatar-rail';
    if (el.hasAttribute('data-fan-entity')) return `entity:${g('data-fan-entity')}`;
    if (el.hasAttribute('data-fan-scroll-row')) return 'scroll-row';
    if (el.hasAttribute('data-fan-display')) return 'display';
    if (el.hasAttribute('data-fan-text')) return `text:${g('data-fan-text')}`;
    return '';
  };
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;
  const nodes = [];
  const index = new Map();
  const walk = (el, parent) => {
    if (SKIP_TAGS.has(el.tagName)) return;
    const s = getComputedStyle(el);
    if (s.display === 'none') return;
    const r = el.getBoundingClientRect();
    let me = parent;
    const visible = s.visibility !== 'hidden' && r.width >= 2 && r.height >= 2 && parseFloat(s.opacity) > 0.02;
    if (visible) {
      let own = '';
      for (const c of el.childNodes) if (c.nodeType === 3 && c.textContent.trim()) own += c.textContent.trim() + ' ';
      const cls = (typeof el.className === 'string' ? el.className : '').split(/\s+/).filter(Boolean).map(nameOf).slice(0, 4);
      const bw = px4(s, 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth');
      me = nodes.length;
      index.set(el, me);
      nodes.push({
        i: me,
        p: parent,
        tag: el.tagName.toLowerCase(),
        cls,
        role: roleOf(el, s),
        txt: Array.from(own.trim()).slice(0, 24).join(''), // 코드 포인트 단위(collectInPage 는 브라우저로 직렬화돼 import 를 못 쓴다)
        x: Math.round((r.left + scrollX) * 100) / 100,
        y: Math.round((r.top + scrollY) * 100) / 100,
        w: Math.round(r.width * 100) / 100,
        h: Math.round(r.height * 100) / 100,
        fs: parseFloat(s.fontSize),
        fw: parseInt(s.fontWeight, 10),
        lh: s.lineHeight === 'normal' ? 'normal' : parseFloat(s.lineHeight),
        col: own ? rgba(s.color) : null,
        bg: rgba(s.backgroundColor),
        bimg: s.backgroundImage !== 'none',
        bcol: bw.some((v) => v > 0) ? rgba(s.borderTopColor) : null,
        bw,
        br: [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].map((v) => (v.includes('%') ? parseFloat(v) * Math.min(r.width, r.height) / 100 : parseFloat(v) || 0)),
        pd: px4(s, 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'),
        mg: px4(s, 'marginTop', 'marginRight', 'marginBottom', 'marginLeft'),
        rg: s.rowGap === 'normal' ? 0 : parseFloat(s.rowGap) || 0,
        cg: s.columnGap === 'normal' ? 0 : parseFloat(s.columnGap) || 0,
        dsp: s.display,
        pos: s.position,
        ox: s.overflowX,
        sh: s.boxShadow === 'none' ? '' : s.boxShadow,
        fl: (s.filter !== 'none' ? `filter:${s.filter}` : '') + (s.backdropFilter && s.backdropFilter !== 'none' ? ` backdrop:${s.backdropFilter}` : ''),
        sw: el.scrollWidth,
        cw: el.clientWidth,
        img: el.tagName === 'IMG' || el.tagName === 'VIDEO' || el.tagName === 'PICTURE',
        disp: !!el.closest('[data-fan-display]'),
        art: !!el.closest('[data-art]'),
        inh: !!el.closest('[data-fan-site-header]'),
        head: el.matches('header, [role="banner"], [data-fan-site-header], [data-fan-page-header]'), // 머리 루트 — 그 안의 줄은 구역 줄기에서 뺀다
        sampled: el.hasAttribute('data-ds-image-sampled'), // 바탕색이 그림 가장자리에서 뽑은 채움색(토큰 아님, DESIGN.md 색 절)
      });
    }
    if (el.matches(SKIP_SUBTREE) && el !== doc.body) { return; }
    for (const child of el.children) walk(child, me);
  };
  walk(doc.body, -1);
  const vw = root.clientWidth;
  return {
    url: location.href,
    viewport: { w: window.innerWidth, h: window.innerHeight, docW: root.scrollWidth, docH: root.scrollHeight, clientW: vw },
    tokens,
    nodes,
  };
}
