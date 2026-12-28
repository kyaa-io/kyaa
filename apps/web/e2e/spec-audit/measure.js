// UI-SPEC-AUDIT-1214 — 렌더된 화면의 계산된 스타일을 재는 브라우저 안 스크립트(읽기 전용: 클릭·입력·전송 없음, 스크롤만).
// audit.mjs 가 페이지에 주입하고 window.__specAudit.run(options) 을 부른다. 결과는 위반 목록(JSON)이다.
// 규칙: font-size · icon-gap · icon-gap-mixed · icon-align · touch-target · h-overflow · text-clipped · overlap-ui · overlap-text · role-mismatch
(() => {
  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD", "META", "LINK", "TITLE", "NEXTJS-PORTAL"]);
  const INTERACTIVE =
    'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="checkbox"], [role="switch"], [role="radio"], [role="option"]';
  const num = (v) => parseFloat(v) || 0;
  const round1 = (v) => Math.round(v * 10) / 10;

  let seq = 0;
  const idOf = (el) => {
    let id = el.getAttribute("data-spec-audit-id");
    if (!id) {
      id = `sa${++seq}`;
      el.setAttribute("data-spec-audit-id", id);
    }
    return id;
  };

  // CSS 모듈 클래스 `file_name__해시` 에서 해시를 떼어 같은 컴포넌트끼리 같은 서명이 되게 한다.
  // 빌드마다 바뀌는 CSS 모듈 해시(`해시6_이름`, 숫자로 시작하면 앞에 `_`)를 떼어 회차 사이에도 같은 키가 되게 한다.
  // 운영 빌드 `kT9xQ2_text` 와 개발 서버 `fan-action-module__7c4_9W__text` 둘 다 해시를 뗀다(로컬 앱으로 잰 값을 DEV 와 같은 서명으로 비교).
  const normClass = (c) => c.replace(/^[A-Za-z0-9-]+-module__[A-Za-z0-9_-]{6}__(?=[A-Za-z])/, "").replace(/^_?[A-Za-z0-9_-]{6}_(?=[A-Za-z])/, "");
  const classList = (el) => (typeof el.className === "string" ? el.className.split(/\s+/).filter(Boolean) : []);
  const sig = (el) => {
    const cls = classList(el).map(normClass);
    return el.tagName.toLowerCase() + (cls.length ? "." + cls.join(".") : "");
  };
  // 한 회차 안에서만 쓰는 원본 서명(해시 포함) — 다른 모듈의 같은 이름 클래스를 섞지 않는다.
  const rawSig = (el) => el.tagName.toLowerCase() + "." + classList(el).join(".");
  const label = (el) => {
    const t = (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 24);
    return t ? `${sig(el)} "${t}"` : sig(el);
  };

  const styleCache = new WeakMap();
  const cs = (el) => {
    let s = styleCache.get(el);
    if (!s) styleCache.set(el, (s = getComputedStyle(el)));
    return s;
  };
  const isVisible = (el, minSize = 1) => {
    if (SKIP_TAGS.has(el.tagName)) return false;
    const s = cs(el);
    if (s.display === "none" || s.visibility === "hidden" || num(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    if (r.width < minSize || r.height < minSize) return false;
    for (let p = el; p; p = p.parentElement) {
      if (p.hasAttribute("inert") || p.hasAttribute("hidden")) return false;
      // 닫힌 <details> 의 내용(summary 밖)은 화면에 그려지지 않는데도 getBoundingClientRect 는 크기를 준다(예: 자주 묻는 질문의 답이 다음 질문 글자와 겹쳐 잡힘).
      // 요소 자신이 닫힌 <details> 이면 숨은 것은 그 안쪽이지 자기 자신이 아니므로, 부모부터 따진다.
      if (p !== el && p.tagName === "DETAILS" && !p.open && !(el.closest("summary") && el.closest("summary").parentElement === p)) return false;
      if (p.tagName === "NEXTJS-PORTAL" || p.id === "__next-build-watcher") return false;
      const ps = cs(p);
      if (ps.display === "none" || ps.visibility === "hidden" || num(ps.opacity) === 0) return false;
    }
    return true;
  };
  const inSvg = (el) => !!el.closest("svg") && el.tagName.toLowerCase() !== "svg";
  const fixedCache = new WeakMap();
  const inFixed = (el) => {
    if (fixedCache.has(el)) return fixedCache.get(el);
    let r = false;
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const pos = cs(p).position;
      if (pos === "fixed" || pos === "sticky") {
        r = true;
        break;
      }
    }
    fixedCache.set(el, r);
    return r;
  };
  const ownText = (el) => {
    let t = "";
    for (const n of el.childNodes) if (n.nodeType === 3) t += n.nodeValue;
    return t.replace(/\s+/g, " ").trim();
  };
  // overflow 가 잘라 내는 조상 상자와 겹친 부분만 '보이는 영역'이다(말줄임·캐러셀이 잘라 낸 글자는 겹침이 아니다).
  const clipOf = (el, r, includeSelf = false) => {
    let L = r.left, T = r.top, R = r.right, B = r.bottom;
    for (let p = includeSelf ? el : el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const s = cs(p);
      if (s.overflowX === "visible" && s.overflowY === "visible") continue;
      const pr = p.getBoundingClientRect();
      if (s.overflowX !== "visible") { L = Math.max(L, pr.left); R = Math.min(R, pr.right); }
      if (s.overflowY !== "visible") { T = Math.max(T, pr.top); B = Math.min(B, pr.bottom); }
    }
    return R - L > 0.5 && B - T > 0.5 ? { left: L, top: T, right: R, bottom: B, width: R - L, height: B - T } : null;
  };
  // 글자 한 줄씩의 상자(줄바꿈된 글을 하나의 큰 상자로 합치면 아래 요소와 겹쳐 보인다)
  const textLineRects = (el) => {
    const own = el.getBoundingClientRect();
    const out = [];
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.nodeValue.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (r.width < 0.5 || r.height < 0.5) continue;
        const c = clipOf(el, { left: Math.max(r.left, own.left), top: r.top, right: Math.min(r.right, own.right), bottom: r.bottom }, true);
        if (c) out.push(c);
      }
    }
    return out;
  };
  const rectOf = (el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left + scrollX, top: r.top + scrollY, width: r.width, height: r.height };
  };

  // 같은 위반(규칙+키)은 하나로 묶고 개수만 센다. 목록·카드가 반복돼도 위반 한 건이다.
  function Collector() {
    const map = new Map();
    return {
      add(f) {
        const k = `${f.rule}|${f.key}`;
        const cur = map.get(k);
        if (cur) {
          cur.count += 1;
          if (cur.ids.length < 3 && f.ids) cur.ids.push(...f.ids.slice(0, 1));
        } else map.set(k, { ...f, count: 1, ids: f.ids ? f.ids.slice(0, 1) : [] });
      },
      list: () => [...map.values()],
    };
  }

  function run(opt) {
    const out = Collector();
    const allowedFont = new Set(opt.allowedFontSizes);
    const fontExemptSel = (opt.fontSizeExempt || []).map((x) => x.selector).join(",");
    // self: true 인 항목은 그 요소 자신만 뺀다(안의 링크·버튼은 그대로 비교).
    const roleExemptSel = (opt.roleMismatchExempt || []).filter((x) => !x.self).map((x) => x.selector).join(",");
    const roleExemptSelfSel = (opt.roleMismatchExempt || []).filter((x) => x.self).map((x) => x.selector).join(",");
    const doc = document.documentElement;
    const vw = doc.clientWidth;

    // ── 글자 크기: 직접 글자가 있는 요소의 계산된 font-size 가 위계 값 밖
    const textEls = [];
    for (const el of document.body.querySelectorAll("*")) {
      if (SKIP_TAGS.has(el.tagName) || inSvg(el)) continue;
      if (!ownText(el)) continue;
      if (!isVisible(el, 3)) continue; // 1px 로 접어 둔 sr-only 글자는 화면에 없다
      if (fontExemptSel && el.closest(fontExemptSel)) continue; // spec.mjs fontSizeExempt(DESIGN.md 근거가 있는 장식 소품)
      textEls.push(el);
    }
    for (const el of textEls) {
      const size = round1(num(cs(el).fontSize));
      if (size === 0) continue; // font-size:0 은 글자를 숨기는 기법
      if (allowedFont.has(Math.round(size)) && Math.abs(size - Math.round(size)) < 0.06) continue;
      out.add({ rule: "font-size", key: `${sig(el)}|${size}`, summary: `글자 크기 ${size}px (위계 값 밖)`, detail: label(el), value: size, ids: [idOf(el)] });
    }

    // ── 아이콘 ↔ 옆 글자: 간격 · 같은 컴포넌트 안 간격 불일치 · 세로 중심
    const icons = [];
    // 역할만으로 아이콘이 된 그림(장식 img·배경 그림 칸)은 세로 중심(icon-align)만 잰다. 간격(icon-gap·icon-gap-mixed)은 기존 후보(svg·[data-icon]·아이콘 이름 img)만 잰다:
    // 12/27 넓은 시험(DEV 비회원 390, 90화면)에서 간격까지 재면 코인 알약 2px·플랫폼 로고 6px 같은 새 위반 14건이 한꺼번에 늘었다. 간격 확대는 따로 판단한다.
    const alignOnly = new Set();
    // 아이콘 후보는 태그가 아니라 역할로 정한다: svg · [data-icon] · 장식 그림 img(alt 가 비었거나 aria-hidden) · 장식 배경 그림 칸(글자·자식 없는 span/i/div 의 background-image·mask-image).
    // 같은 크기(변 40 이하)·같은 장식 역할이면 어떤 태그로 그려도 같은 판정이다(12/27 /s/x 단계 그림: 1·2번 img 는 빠지고 3번 svg 만 잡혔다).
    const bgArt = (el) => {
      if (!/^(SPAN|I|DIV)$/.test(el.tagName) || el.childElementCount > 0 || ownText(el)) return false;
      if (!(el.getAttribute("aria-hidden") === "true" || el.getAttribute("role") === "img")) return false;
      const s = cs(el);
      return (s.backgroundImage && s.backgroundImage !== "none") || (s.maskImage && s.maskImage !== "none") || (s.webkitMaskImage && s.webkitMaskImage !== "none");
    };
    const decorativeImg = (el) => el.getAttribute("aria-hidden") === "true" || el.getAttribute("alt") === "";
    for (const el of document.body.querySelectorAll('svg, img, [data-icon], span:empty[aria-hidden="true"], i:empty[aria-hidden="true"], div:empty[aria-hidden="true"], span:empty[role="img"], i:empty[role="img"], div:empty[role="img"]')) {
      if (inSvg(el)) continue;
      if (!isVisible(el, 4)) continue;
      const r = el.getBoundingClientRect();
      const tag = el.tagName.toLowerCase();
      if (Math.max(r.width, r.height) > 40) continue;
      if (tag === "img") {
        const src = el.currentSrc || el.src || "";
        const marker = `${src} ${el.className} ${el.getAttribute("data-icon") || ""}`;
        if (/avatar|emblem|profile|thumb/i.test(marker)) continue;
        // 아이콘 파일·이름이 아니어도, 장식 그림(alt 없음)이고 거의 정사각이면 아이콘과 같은 역할로 본다(단계 번호 그림 같은 것).
        const squareish = r.width > 0 && r.height > 0 && Math.max(r.width, r.height) / Math.min(r.width, r.height) <= 1.25;
        if (!/\.svg(\?|$)|icon/i.test(marker)) {
          if (!(decorativeImg(el) && squareish)) continue;
          alignOnly.add(el);
        }
      } else if (tag !== "svg" && !el.hasAttribute("data-icon")) {
        if (!bgArt(el)) continue;
        alignOnly.add(el);
      }
      if (tag === "svg" && el.closest("[data-icon]") && el.closest("[data-icon]") !== el) continue;
      // 사람 얼굴·휘장·썸네일 자리의 svg 는 아이콘이 아니다
      let faceLike = false;
      for (let a = el, d = 0; a && d < 3; a = a.parentElement, d++) if (/face|avatar|emblem|portrait|thumb|mascot/i.test(classList(a).join(" "))) { faceLike = true; break; }
      if (faceLike) continue;
      icons.push(el);
    }
    const nextSig = (n, dir) => {
      for (let s = n; s; s = dir > 0 ? s.nextSibling : s.previousSibling) {
        if (s.nodeType === 3 && s.nodeValue.trim()) return s;
        if (s.nodeType === 1 && s !== n) {
          if (SKIP_TAGS.has(s.tagName)) continue;
          if (isVisible(s, 1) && (s.textContent || "").trim()) return s;
          if (isVisible(s, 1)) return null; // 글자 없는 다른 요소가 먼저 나오면 그 방향은 끝
        }
      }
      return null;
    };
    const firstTextRect = (node) => {
      const range = document.createRange();
      if (node.nodeType === 3) range.selectNodeContents(node);
      else {
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, { acceptNode: (t) => (t.nodeValue.trim() ? 1 : 3) });
        const t = walker.nextNode();
        if (!t) return null;
        range.selectNodeContents(t);
      }
      for (const r of range.getClientRects()) if (r.width > 0.5 && r.height > 0.5) return r;
      return null;
    };
    // 이웃 글 묶음 전체의 세로 범위(여러 줄·여러 글 요소). 한 줄이면 첫 줄과 같다.
    const textBlockSpan = (node) => {
      const texts = [];
      if (node.nodeType === 3) texts.push(node);
      else {
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, { acceptNode: (t) => (t.nodeValue.trim() && t.parentElement && isVisible(t.parentElement, 1) ? 1 : 3) });
        for (let t = walker.nextNode(); t; t = walker.nextNode()) texts.push(t);
      }
      let top = Infinity, bottom = -Infinity;
      for (const t of texts) {
        const range = document.createRange();
        range.selectNodeContents(t);
        for (const r of range.getClientRects()) if (r.width > 0.5 && r.height >= 3) { top = Math.min(top, r.top); bottom = Math.max(bottom, r.bottom); }
      }
      // 글 아래 진행 막대처럼 글자 없는 줄도 같은 묶음의 한 줄이다(덕질 미션 줄: 제목 아래 막대 줄). 이 줄을 빼면 묶음이 제목 한 줄로 줄어
      // 두 줄 묶음 가운데에 둔 그림이 어긋난 것으로 잡힌다. 글 없는 직계 자식 상자만 더한다.
      // 그림(svg·img·picture·video·canvas, 장식 칸 aria-hidden·role=img, 그림이 든 상자)은 줄이 아니다: 글보다 큰 그림이 묶음을 넓히면 어긋난 아이콘이 통과한다.
      const pictureLike = (el) =>
        /^(SVG|IMG|PICTURE|VIDEO|CANVAS)$/i.test(el.tagName) || el.getAttribute("aria-hidden") === "true" || el.getAttribute("role") === "img" || !!el.querySelector("svg, img, picture, video, canvas");
      if (node.nodeType !== 3) {
        for (const line of node.children) {
          if (SKIP_TAGS.has(line.tagName) || (line.textContent || "").trim() || pictureLike(line) || !isVisible(line, 3)) continue;
          const r = line.getBoundingClientRect();
          if (r.width >= 8 && r.height >= 3) { top = Math.min(top, r.top); bottom = Math.max(bottom, r.bottom); }
        }
      }
      return top < bottom ? { top, bottom } : null;
    };
    const gapGroups = new Map();
    const GAP_OK = opt.iconGapAllowed; // 4px 단위 목록
    for (const icon of icons) {
      const ir = icon.getBoundingClientRect();
      // 그림만 든 감싸개(span 등)는 건너뛰고 글자 이웃을 찾는다
      let w = icon;
      for (let i = 0; i < 2; i++) {
        const p = w.parentElement;
        if (p && p.childElementCount === 1 && !ownText(p) && p !== document.body && !p.matches(INTERACTIVE)) w = p;
        else break;
      }
      // 면(배경)이나 테두리가 있는 칩·원 안에 그림이 든 경우, 눈에 보이는 아이콘은 칩 전체라서 간격은 칩 가장자리에서 잰다(투명한 감싸개는 그림 가장자리에서 잰다).
      const chipStyle = w !== icon ? cs(w) : null;
      const isChip = !!chipStyle && ((/^rgba\(\s*0,\s*0,\s*0,\s*0\s*\)$|^transparent$/.test(chipStyle.backgroundColor) === false) || num(chipStyle.borderTopWidth) > 0 || chipStyle.backgroundImage !== "none");
      const gapBox = isChip ? w.getBoundingClientRect() : ir;
      const cands = [];
      const next = nextSig(w, 1);
      const prev = nextSig(w, -1);
      for (const [n, side] of [[next, "after"], [prev, "before"]]) {
        if (!n) continue;
        const tr = firstTextRect(n);
        if (!tr) continue;
        const overlapY = Math.min(ir.bottom, tr.bottom) - Math.max(ir.top, tr.top);
        if (overlapY < 0.5 * Math.min(ir.height, tr.height)) continue; // 같은 줄이 아니다(세로 배치)
        const gap = side === "after" ? tr.left - gapBox.right : gapBox.left - tr.right;
        if (gap < -1 || gap > 24) continue;
        cands.push({ gap: round1(gap), tr, side, block: textBlockSpan(n) });
      }
      if (!cands.length) continue;
      cands.sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap));
      const { gap, tr, side, block } = cands[0];
      const id = idOf(icon);
      const parentSig = icon.parentElement ? sig(icon.parentElement) : "";
      const gapChecked = !alignOnly.has(icon);
      const groupKey = `${parentSig}>${sig(icon)}|${side}`;
      const rawGroup = `${icon.parentElement ? rawSig(icon.parentElement) : ""}>${rawSig(icon)}|${side}`;
      if (gapChecked && !gapGroups.has(rawGroup)) gapGroups.set(rawGroup, { key: groupKey, items: [] });
      if (gapChecked) gapGroups.get(rawGroup).items.push({ gap, id, icon });
      const ok = GAP_OK.some((g) => Math.abs(gap - g) <= 0.75);
      if (gapChecked && !ok) out.add({ rule: "icon-gap", key: `${groupKey}|${gap}`, summary: gap < 2 ? `아이콘이 글자에 붙음(${gap}px)` : `아이콘-글자 간격 ${gap}px (4px 단위 목록 밖)`, detail: label(icon.parentElement || icon), value: gap, ids: [id] });
      // 옆 글이 여러 줄(또는 여러 글 요소)이면 첫 줄 가운데와 묶음 전체 가운데 둘 중 하나에 맞으면 통과다. 한 줄이면 둘이 같아 기존과 같다.
      const iconC = (ir.top + ir.bottom) / 2;
      const dyFirst = Math.abs(iconC - (tr.top + tr.bottom) / 2);
      const multiLine = !!block && block.bottom - block.top > (tr.bottom - tr.top) * 1.5;
      const dy = multiLine ? Math.min(dyFirst, Math.abs(iconC - (block.top + block.bottom) / 2)) : dyFirst;
      if (dy >= opt.iconAlignPx) out.add({ rule: "icon-align", key: `${groupKey}|${round1(dy)}`, summary: `아이콘과 글자 세로 중심이 ${round1(dy)}px 어긋남${multiLine ? "(글이 여러 줄: 첫 줄·묶음 가운데 둘 다)" : ""}`, detail: label(icon.parentElement || icon), value: round1(dy), ids: [id] });
    }
    for (const { key: gk, items } of gapGroups.values()) {
      const distinct = [...new Set(items.map((i) => Math.round(i.gap * 2) / 2))];
      if (items.length >= 2 && distinct.length > 1) {
        const by = {};
        for (const i of items) by[i.gap] = (by[i.gap] || 0) + 1;
        const minority = items.find((i) => by[i.gap] === Math.min(...Object.values(by)));
        out.add({ rule: "icon-gap-mixed", key: gk, summary: `같은 컴포넌트 안 아이콘 간격이 다름(${Object.entries(by).map(([g, n]) => `${g}px×${n}`).join(" · ")})`, detail: gk.split("|")[0], value: distinct.join("/"), ids: [minority.id] });
      }
    }

    // ── 가로 넘침(페이지 + 요소), 글자 잘림
    const docOver = doc.scrollWidth - vw;
    if (docOver > 1) out.add({ rule: "h-overflow", key: "page", summary: `페이지가 가로로 ${docOver}px 넘침(스크롤 폭 ${doc.scrollWidth} > 화면 ${vw})`, detail: "document", value: docOver, ids: [] });
    const overs = [];
    for (const el of document.body.querySelectorAll("*")) {
      if (SKIP_TAGS.has(el.tagName) || inSvg(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (!(r.right > vw + 1 || r.left < -1)) continue;
      if (r.right <= 0 || r.left >= vw) continue; // 밖에 접어 둔 패널
      if (!isVisible(el)) continue;
      let clipped = false;
      for (let p = el.parentElement; p && p !== document.body && p !== doc; p = p.parentElement) {
        const s = cs(p);
        if (s.overflowX !== "visible") {
          const pr = p.getBoundingClientRect();
          if (pr.right <= vw + 1 && pr.left >= -1) { clipped = true; break; }
        }
      }
      if (clipped) continue;
      if (cs(el).position === "fixed" && (r.right > vw + 1 || r.left < -1) === false) continue;
      overs.push(el);
    }
    const overSet = new Set(overs);
    for (const el of overs) {
      let top = true;
      for (let p = el.parentElement; p; p = p.parentElement) if (overSet.has(p)) { top = false; break; }
      if (!top) continue;
      const r = el.getBoundingClientRect();
      const by = Math.max(r.right - vw, -r.left);
      out.add({ rule: "h-overflow", key: `${sig(el)}`, summary: `요소가 화면 밖으로 ${round1(by)}px 나감`, detail: label(el), value: round1(by), ids: [idOf(el)] });
    }
    for (const el of textEls) {
      const s = cs(el);
      const lineClamp = s.webkitLineClamp && s.webkitLineClamp !== "none";
      const hx = (s.overflowX === "hidden" || s.overflowX === "clip") && el.scrollWidth > el.clientWidth + 1 && s.textOverflow !== "ellipsis";
      const hy = (s.overflowY === "hidden" || s.overflowY === "clip") && el.scrollHeight > el.clientHeight + 1 && !lineClamp;
      if (!hx && !hy) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 2 || r.height <= 2) continue;
      out.add({ rule: "text-clipped", key: `${sig(el)}|${hx ? "x" : "y"}`, summary: `글자가 잘림(${hx ? `가로 ${el.scrollWidth}>${el.clientWidth}` : `세로 ${el.scrollHeight}>${el.clientHeight}`}, 말줄임 아님)`, detail: label(el), value: hx ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight, ids: [idOf(el)] });
    }

    // ── 겹침: 눌리는 요소끼리, 글자끼리(고정·sticky 층과 겹침은 정상으로 본다)
    const inter = [];
    for (const el of document.body.querySelectorAll(INTERACTIVE)) {
      if (inSvg(el) || !isVisible(el, 8) || inFixed(el)) continue;
      if (cs(el).pointerEvents === "none") continue;
      if (cs(el).position === "absolute") continue; // 캐러셀 화살표처럼 일부러 얹은 층
      // 카드 전체를 덮는 링크(내용 없는 오버레이)는 겹침이 아니다
      if (el.childElementCount === 0 && !(el.textContent || "").trim()) continue;
      const r = clipOf(el, el.getBoundingClientRect());
      if (r) inter.push({ el, r });
    }
    const pairs = (items, minX, minY, kind) => {
      items.sort((a, b) => a.r.left - b.r.left);
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          if (items[j].r.left >= items[i].r.right - minX) break;
          const a = items[i], b = items[j];
          const ix = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
          const iy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
          if (ix < minX || iy < minY) continue;
          if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
          out.add({ rule: kind, key: `${sig(a.el)}×${sig(b.el)}`, summary: `${kind === "overlap-ui" ? "눌리는 요소끼리" : "글자끼리"} ${round1(ix)}×${round1(iy)}px 겹침`, detail: `${label(a.el)} ↔ ${label(b.el)}`, value: round1(ix * iy), ids: [idOf(a.el), idOf(b.el)] });
        }
      }
    };
    pairs(inter, 4, 4, "overlap-ui");
    const texts = [];
    for (const el of textEls) {
      if (inFixed(el)) continue;
      for (const tr of textLineRects(el)) if (tr.width >= 6 && tr.height >= 6) texts.push({ el, r: tr });
    }
    pairs(texts, 3, 4, "overlap-text");

    // ── 같은 역할 부품끼리 크기·간격 일치
    const px = (v) => round1(num(v));
    const roles = [
      {
        name: "button", sel: "[data-fan-action]",
        // 같은 모듈 해시를 가진 클래스(= FanAction 이 직접 붙인 변형: primary·text·sm·lg…)만 묶음 기준으로 쓴다. 화면이 얹은 클래스는 뺀다.
        group: (el) => {
          const cls = classList(el);
          const own = cls.find((c) => /_action$/.test(c));
          const prefix = own ? own.slice(0, own.length - "action".length) : "";
          return `${el.tagName}|${cls.filter((c) => prefix && c.startsWith(prefix)).map(normClass).sort().join(".")}`;
        },
        // text 변형을 칸 전체가 눌리는 카드·행 상자로 쓴 것(안에 블록 상자가 있음: MY 스탬프 기록 카드, 모임 신청 목록 행)은 글자 링크가 아니라 비교하지 않는다.
        skip: (el) => /(^|\s)text(\s|$)|\.text\b/.test(classList(el).map(normClass).join(" ")) && [...el.querySelectorAll("*")].some((d) => !inSvg(d) && d.tagName.toLowerCase() !== "svg" && /^(block|flex|grid|list-item|table)/.test(cs(d).display)),
        // text(글자 링크) 변형은 높이·안쪽 여백이 쓰임새마다 달라서 글자 크기·굵기만 비교한다.
        props: (el, s) => /(^|\s)text(\s|$)|\.text\b/.test(classList(el).map(normClass).join(" ")) ? { "font-size": px(s.fontSize), "font-weight": s.fontWeight } : { height: px(el.getBoundingClientRect().height), "padding-x": px(s.paddingLeft), "padding-y": px(s.paddingTop), radius: s.borderTopLeftRadius, "font-size": px(s.fontSize), "font-weight": s.fontWeight, gap: px(s.columnGap) },
      },
      {
        name: "card", sel: "[data-fan-surface-card]",
        group: (el) => `${el.getAttribute("data-tone")}|${el.getAttribute("data-appearance")}`,
        props: (el, s) => ({ "padding-t": px(s.paddingTop), "padding-l": px(s.paddingLeft), radius: s.borderTopLeftRadius, border: px(s.borderTopWidth), shadow: s.boxShadow === "none" ? "none" : "있음" }),
      },
      {
        name: "heading", sel: "[data-fan-heading]",
        group: (el) => `${el.getAttribute("data-fan-heading")}|${el.tagName}`,
        props: (el, s) => ({ "font-size": px(s.fontSize), "font-weight": s.fontWeight, "line-height": px(s.lineHeight) }),
      },
      {
        name: "section-header", sel: "[data-fan-section-header]",
        // 같은 구역 머리라도 안에 행동(링크·버튼, 44 눌림)이나 설명 글이 있으면 높이가 늘어나는 것이 당연해서, 그 구성별로 따로 묶어 높이를 비교한다.
        group: (el) => `${el.getAttribute("data-fan-section-header")}${el.querySelector("a, button, [data-fan-action]") ? "+행동" : ""}${el.querySelector("p, [data-fan-text]") ? "+설명" : ""}`,
        props: (el, s) => ({ height: px(el.getBoundingClientRect().height), "margin-b": px(s.marginBottom), "row-gap": px(s.rowGap) }),
      },
    ];
    for (const role of roles) {
      const groups = new Map();
      for (const el of document.body.querySelectorAll(role.sel)) {
        if (!isVisible(el, 4)) continue;
        // 의도된 예외 영역(spec.mjs roleMismatchExempt: 랭킹 행 펼침·방문 통계 동의 바·숏폼 뷰어)은 일반 부품과 비교하지 않는다.
        if (roleExemptSel && el.closest(roleExemptSel)) continue;
        if (roleExemptSelfSel && el.matches(roleExemptSelfSel)) continue;
        if (role.skip && role.skip(el)) continue;
        // 지금 보는 곳 표시(aria-current)는 상태에 따라 굵게 바뀌는 것이 의도라 같은 줄 다른 항목과 굵기를 비교하지 않는다(예: 지갑 위쪽 이동 줄의 '마일리지·응모권').
        if (el.matches('[aria-current]:not([aria-current="false"])')) continue;
        const g = role.group(el);
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g).push(el);
      }
      for (const [g, els] of groups) {
        if (els.length < 2) continue;
        const propsList = els.map((el) => role.props(el, cs(el)));
        for (const prop of Object.keys(propsList[0])) {
          const counts = new Map();
          propsList.forEach((p, i) => {
            const v = typeof p[prop] === "number" ? Math.round(p[prop]) : p[prop];
            if (!counts.has(v)) counts.set(v, []);
            counts.get(v).push(i);
          });
          if (counts.size < 2) continue;
          // 다수 값과 다른 소수 값의 요소를 대표로 잡는다
          const ordered = [...counts.entries()].sort((a, b) => b[1].length - a[1].length);
          const minority = ordered[ordered.length - 1][1][0];
          out.add({ rule: "role-mismatch", key: `${role.name}|${g}|${prop}`, summary: `같은 ${role.name}(${g})의 ${prop} 가 서로 다름: ${ordered.map(([v, ix]) => `${v}×${ix.length}`).join(" · ")}`, detail: label(els[minority]), value: ordered.map(([v]) => v).join("/"), ids: [idOf(els[minority])] });
        }
      }
    }
    return out.list();
  }

  // ── 누르는 영역: 보이는 크기가 44 미만이면 ::after 같은 늘림까지 포함한 실제 눌리는 크기를 elementFromPoint 로 잰다.
  // 스크롤이 필요해서 다른 측정이 끝난 뒤 따로 부른다.
  function touchTargets(opt) {
    const out = Collector();
    const min = opt.minTarget;
    const items = [];
    for (const el of document.body.querySelectorAll(INTERACTIVE)) {
      if (inSvg(el) || !isVisible(el, 2)) continue;
      const r = el.getBoundingClientRect();
      if (r.width >= min && r.height >= min) continue;
      if (cs(el).pointerEvents === "none") continue;
      if (el.matches("input[type=checkbox],input[type=radio]") && el.closest("label")) continue; // 라벨 전체가 눌림
      if (el.tagName === "A" && cs(el).display === "inline") {
        const p = el.parentElement;
        if (p && ownText(p).length > 0) continue; // 문장 속 글자 링크
      }
      if (/sr-only|skip/i.test(el.className + "")) continue;
      items.push(el);
    }
    const hits = (el, x, y) => {
      const h = document.elementFromPoint(x, y);
      return !!h && (h === el || el.contains(h));
    };
    // 잰 요소도 그 층 안에 있으면(숏폼 뷰어 안 버튼을 뷰어 안 덮개가 가림) 같은 층 안 겹침이라 진짜 누를 수 없는 것이다 — 건너뛰지 않는다.
    const coveredByFullScreenLayer = (top, el) => {
      for (let n = top; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
        const ns = cs(n);
        if (ns.position !== "fixed" || n.contains(el)) continue;
        const nr = n.getBoundingClientRect();
        if (nr.width >= innerWidth * 0.9 && nr.height >= innerHeight * 0.9) return true;
      }
      return false;
    };
    for (const el of items) {
      el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      const r = el.getBoundingClientRect();
      const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
      // 화면 전체를 덮는 층(숏폼 뷰어·전체 화면 안내)이 위에 있으면 이 요소는 사람이 볼 수도 누를 수도 없다. 크기가 모자란 것이 아니라 가려진 것이라 잰 대상이 아니다.
      // 작은 고정 줄(하단 로그인 줄 등)이 가린 것은 진짜 눌리지 않는 것이라 계속 잡는다.
      if (!hits(el, cx, cy) && coveredByFullScreenLayer(document.elementFromPoint(cx, cy), el)) continue;
      // 늘린 영역이 한쪽으로만 나가는 부품(아래로만 16px 등)도 잡도록 방향마다 모자란 만큼 전부를 끝까지 따라간다(반으로 나누지 않는다).
      const reach = (dx, dy, start, limit) => {
        let ext = 0;
        for (let d = 1; d <= limit; d += 1) {
          if (hits(el, start.x + dx * d, start.y + dy * d)) ext = d;
          else break;
        }
        return ext;
      };
      const extL = r.width < min ? reach(-1, 0, { x: r.left, y: cy }, Math.ceil(min - r.width) + 2) : 0;
      const extR = r.width < min ? reach(1, 0, { x: r.right - 1, y: cy }, Math.ceil(min - r.width) + 2) : 0;
      const extU = r.height < min ? reach(0, -1, { x: cx, y: r.top }, Math.ceil(min - r.height) + 2) : 0;
      const extD = r.height < min ? reach(0, 1, { x: cx, y: r.bottom - 1 }, Math.ceil(min - r.height) + 2) : 0;
      const effW = Math.min(min, r.width + extL + extR);
      const effH = Math.min(min, r.height + extU + extD);
      if (effW >= min - 0.5 && effH >= min - 0.5) continue;
      const vis = `${Math.round(r.width)}×${Math.round(r.height)}`;
      const eff = `${Math.round(r.width + extL + extR)}×${Math.round(r.height + extU + extD)}`;
      out.add({ rule: "touch-target", key: `${sig(el)}|${eff}`, summary: `누르는 영역 ${eff}px (보이는 크기 ${vis}) < ${min}×${min}`, detail: label(el), value: eff, ids: [idOf(el)] });
    }
    scrollTo(0, 0);
    return out.list();
  }

  // 캡처 전 회원 정보 가림: 글자는 레이아웃을 바꾸지 않게 투명 + 흐린 그림자, 그림은 흐림.
  function maskMember(opt) {
    const style = document.createElement("style");
    const blurAll = opt.blurAll;
    const sel = blurAll ? "body *" : opt.maskSelectors.join(",");
    style.textContent = `${sel}{color:transparent !important;text-shadow:0 0 8px rgba(0,0,0,.55) !important;}
${blurAll ? "body img, body video, body canvas" : (opt.maskImageSelectors.length ? opt.maskImageSelectors.join(",") : "x-none")}{filter:blur(14px) !important;}
input,textarea{color:transparent !important;text-shadow:0 0 8px rgba(0,0,0,.55) !important;}`;
    document.head.appendChild(style);
  }

  window.__specAudit = { run, touchTargets, maskMember };
})();
