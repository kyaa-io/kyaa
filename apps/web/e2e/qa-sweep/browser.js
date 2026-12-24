// UI-AUTO-QA-SWEEP-1129 — 브라우저 안에서 도는 탐지기 모음.
// run.mjs 가 page.addScriptTag 로 넣고 window.__qaSweep.<탐지기>() 를 부른다. 앱 코드와 무관한 독립 스크립트다.
// 모든 탐지기는 { id, severity, summary, detail, ids, rect } 배열을 돌려준다.
//   ids  : 캡처에서 빨간 테두리를 칠 요소의 data-qa-sweep-id
//   rect : 문서 좌표(left, top, width, height) — 캡처 범위
(() => {
  if (window.__qaSweep) return;

  const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힯]/;
  let seq = 0;

  const isVisible = (el) => {
    if (!(el instanceof Element)) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    if (typeof el.checkVisibility === "function") {
      return el.checkVisibility({ opacityProperty: true, checkOpacity: true, visibilityProperty: true, checkVisibilityCSS: true });
    }
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden" && parseFloat(cs.opacity) !== 0;
  };
  const pageRect = (el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left + scrollX, top: r.top + scrollY, width: r.width, height: r.height };
  };
  const unionRect = (els) => {
    const rs = els.map(pageRect);
    const left = Math.min(...rs.map((r) => r.left));
    const top = Math.min(...rs.map((r) => r.top));
    const right = Math.max(...rs.map((r) => r.left + r.width));
    const bottom = Math.max(...rs.map((r) => r.top + r.height));
    return { left, top, width: right - left, height: bottom - top };
  };
  const mark = (el) => {
    let id = el.getAttribute("data-qa-sweep-id");
    if (!id) {
      id = String(++seq);
      el.setAttribute("data-qa-sweep-id", id);
    }
    return id;
  };
  const describe = (el) => {
    if (!el || !el.tagName) return "";
    let s = el.tagName.toLowerCase();
    if (el.id) s += `#${el.id}`;
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
    if (cls.length) s += `.${cls.join(".")}`;
    return s;
  };
  const textOf = (el) => (el.textContent || "").replace(/\s+/g, " ").trim();
  const inViewX = (r) => r.right > 1 && r.left < innerWidth - 1;
  const hiddenByAncestor = (el) => !!el.closest('[aria-hidden="true"],[inert]');
  const finding = (id, severity, summary, detail, els, extra = {}) => ({
    id,
    severity,
    summary,
    detail,
    ids: els.map(mark),
    rect: els.length ? unionRect(els) : { left: 0, top: 0, width: innerWidth, height: innerHeight },
    ...extra,
  });

  // 이미지 주소 정규화: next/image 래퍼는 원본 url 로, 그 밖에는 쿼리 제거.
  const normSrc = (raw) => {
    if (!raw) return "";
    try {
      const u = new URL(raw, location.href);
      if (u.pathname === "/_next/image" && u.searchParams.get("url")) {
        return new URL(u.searchParams.get("url"), location.href).pathname;
      }
      return u.protocol === "data:" ? raw.slice(0, 80) : u.origin + u.pathname;
    } catch {
      return raw;
    }
  };
  const bgUrl = (cs) => {
    const m = /url\((['"]?)(.*?)\1\)/.exec(cs.backgroundImage || "");
    return m ? m[2] : "";
  };
  const allEls = () => Array.from(document.body.querySelectorAll("*"));

  // 1. 같은 내용 두 번 -------------------------------------------------------
  function dupContent() {
    const vh = innerHeight;
    const out = [];
    const sameScreenful = (a, b) => Math.abs(pageRect(a).top - pageRect(b).top) < vh;
    const groupBy = (items) => {
      const m = new Map();
      for (const it of items) {
        if (!m.has(it.key)) m.set(it.key, []);
        m.get(it.key).push(it.el);
      }
      return m;
    };
    const report = (kind, severity, groups, label) => {
      for (const [key, els] of groups) {
        if (els.length < 2) continue;
        const pair = [];
        for (let i = 0; i < els.length && !pair.length; i++) {
          for (let j = i + 1; j < els.length; j++) {
            if (sameScreenful(els[i], els[j]) && !els[i].contains(els[j]) && !els[j].contains(els[i])) {
              pair.push(els[i], els[j]);
              break;
            }
          }
        }
        if (!pair.length) continue;
        const [a, b] = pair.map(pageRect);
        const side = Math.abs(a.top - b.top) < 40 && Math.abs(a.left - b.left) > 20 ? "좌우" : "위아래";
        out.push(
          finding(`dup-${kind}`, severity, `${label} ${els.length}곳(${side})`, `${key.slice(0, 160)} · ${els.length}곳: ${els.map(describe).slice(0, 4).join(" | ")}`, pair, { key: `${kind}:${key.slice(0, 120)}` }),
        );
      }
    };

    const imgs = [];
    // 같은 캠페인을 가로형·세로형 두 장으로 올리면 파일도 목적지도 다를 수 있고 대체 글만 같다(11/29 DEV 굿즈 1440 덕후인증).
    // 크리에이터 이름처럼 짧은 대체 글은 서로 다른 사진에도 같으므로 20자부터 본다.
    const alts = [];
    const bigEnough = (r) => r.width >= 100 && r.height >= 60;
    // 동그란 얼굴 칸처럼 overflow 로 잘리는 그림은 화면에 보이는 크기로 잰다(12/24: 48px 얼굴 칸 안의 118px 확대 그림이 같은 그림 2곳으로 잡혔다).
    const clippedRect = (el) => {
      let { left, top, right, bottom } = el.getBoundingClientRect();
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
        const pr = p.getBoundingClientRect();
        if (cs.overflowX !== "visible") { left = Math.max(left, pr.left); right = Math.min(right, pr.right); }
        if (cs.overflowY !== "visible") { top = Math.max(top, pr.top); bottom = Math.min(bottom, pr.bottom); }
      }
      return { width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
    };
    for (const el of allEls()) {
      if (el.closest("svg")) continue;
      const r = el.getBoundingClientRect();
      if (!bigEnough(r) || !bigEnough(clippedRect(el)) || !inViewX(r) || hiddenByAncestor(el) || !isVisible(el)) continue;
      if (el.tagName === "IMG") {
        const key = normSrc(el.currentSrc || el.src);
        if (key && !/\.svg$/i.test(key)) {
          imgs.push({ key, el });
          const alt = (el.alt || "").replace(/\s+/g, " ").trim();
          if (alt.length >= 20) alts.push({ key: alt, el, src: key });
        }
      } else if (el.tagName !== "VIDEO") {
        const u = bgUrl(getComputedStyle(el));
        if (u) imgs.push({ key: normSrc(u), el });
      }
    }
    report("img", "error", groupBy(imgs), "같은 이미지");
    // 그림 파일까지 같으면 위의 dup-img 가 잡았으므로, 파일이 둘 이상인 대체 글만 남긴다.
    const oneFileAlts = new Set([...groupBy(alts.map((a) => ({ key: a.key, el: a.src })))].filter(([, srcs]) => new Set(srcs).size < 2).map(([alt]) => alt));
    report("alt", "error", groupBy(alts.filter((a) => !oneFileAlts.has(a.key))), "같은 대체 글(다른 그림)");

    const links = [];
    for (const a of document.querySelectorAll("a[href]")) {
      const r = a.getBoundingClientRect();
      if (r.width < 80 || r.height < 24 || !inViewX(r) || !isVisible(a) || hiddenByAncestor(a)) continue;
      if (a.closest('nav,header,footer,[role="navigation"]')) continue;
      const href = a.getAttribute("href") || "";
      if (!href || href.startsWith("#") || href.startsWith("javascript:")) continue;
      const text = textOf(a);
      if (text.length < 2) continue;
      let key = href;
      try {
        const u = new URL(href, location.href);
        u.searchParams.delete("locale");
        u.hash = "";
        key = `${u.origin === location.origin ? "" : u.origin}${u.pathname}${u.search}`;
      } catch {}
      links.push({ key: `${key} ${text.slice(0, 40)}`, el: a });
    }
    report("link", "warn", groupBy(links), "같은 링크·같은 글");

    const heads = [];
    for (const h of document.querySelectorAll("h1,h2,h3,h4")) {
      const t = textOf(h);
      if (t.length < 3 || !isVisible(h) || !inViewX(h.getBoundingClientRect()) || hiddenByAncestor(h)) continue;
      heads.push({ key: t, el: h });
    }
    report("title", "warn", groupBy(heads), "같은 제목");
    return out;
  }

  // 2. 소재 비율 깨짐 --------------------------------------------------------
  async function mediaRatio() {
    const out = [];
    const edgeCandidates = [];
    for (const img of document.images) {
      const r = img.getBoundingClientRect();
      if (r.width < 32 || r.height < 32 || !isVisible(img) || !inViewX(r)) continue;
      const src = img.currentSrc || img.src || "";
      if (!img.complete || !img.naturalWidth || /\.svg(\?|$)/i.test(src) || src.startsWith("data:image/svg")) continue;
      const cs = getComputedStyle(img);
      const bw = r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth);
      const bh = r.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth);
      if (bw < 24 || bh < 24) continue;
      const nat = img.naturalWidth / img.naturalHeight;
      const shown = bw / bh;
      if (cs.objectFit === "fill") {
        const diff = Math.abs(shown / nat - 1);
        if (diff > 0.06) {
          out.push(
            finding("img-ratio", "error", `이미지가 늘어짐: 원본 ${nat.toFixed(2)} → 화면 ${shown.toFixed(2)} (${Math.round(diff * 100)}%)`, `${normSrc(src).slice(-90)} 원본 ${img.naturalWidth}×${img.naturalHeight} 화면 ${Math.round(bw)}×${Math.round(bh)}`, [img], { key: `ratio:${normSrc(src).slice(-80)}` }),
          );
        }
      }
      if (r.width >= 240 && r.height >= 60) edgeCandidates.push({ el: img, src });
    }
    // 배경 이미지를 100% 100% 로 늘린 경우
    const stretchedBg = [];
    for (const el of allEls()) {
      if (el.tagName === "IMG" || el.closest("svg")) continue;
      const cs = getComputedStyle(el);
      const u = bgUrl(cs);
      if (!u || !/^\s*100%\s+100%/.test(cs.backgroundSize) || !isVisible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 100 || r.height < 60 || !inViewX(r)) continue;
      stretchedBg.push({ el, u });
    }
    for (const { el, u } of stretchedBg.slice(0, 12)) {
      const im = new Image();
      im.src = new URL(u, location.href).href;
      const ok = await new Promise((res) => {
        im.onload = () => res(true);
        im.onerror = () => res(false);
        setTimeout(() => res(false), 3000);
      });
      if (!ok || !im.naturalWidth) continue;
      const r = el.getBoundingClientRect();
      const diff = Math.abs(r.width / r.height / (im.naturalWidth / im.naturalHeight) - 1);
      if (diff > 0.06) {
        out.push(finding("img-ratio", "error", `배경 이미지가 늘어짐(100% 100%): 원본 ${(im.naturalWidth / im.naturalHeight).toFixed(2)} → 화면 ${(r.width / r.height).toFixed(2)}`, normSrc(u).slice(-90), [el], { key: `ratio-bg:${normSrc(u).slice(-80)}` }));
      }
    }
    window.__qaSweepEdgeCandidates = edgeCandidates;
    return {
      findings: out,
      edge: edgeCandidates.slice(0, 25).map((c) => ({ id: mark(c.el), src: c.src })),
    };
  }

  // 배너 소재의 가장자리 몇 줄이 같은 픽셀로 반복되는지 본다('늘이기로 채운 띠').
  async function edgeStretch(base64, mime, debug = false, tol = 0.8) {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bytes], { type: mime }));
    const scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const cv = new OffscreenCanvas(w, h);
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0, w, h);
    const px = ctx.getImageData(0, 0, w, h).data;
    const at = (x, y) => (y * w + x) * 4;
    const sides = {
      top: { len: w, depth: h, get: (i, d) => at(i, d) },
      bottom: { len: w, depth: h, get: (i, d) => at(i, h - 1 - d) },
      left: { len: h, depth: w, get: (i, d) => at(d, i) },
      right: { len: h, depth: w, get: (i, d) => at(w - 1 - d, i) },
    };
    const res = [];
    for (const [side, s] of Object.entries(sides)) {
      const maxD = Math.min(Math.floor(s.depth * 0.4), 500);
      const lineDiff = (d) => {
        let sum = 0;
        for (let i = 0; i < s.len; i++) {
          const a = s.get(i, d);
          const b = s.get(i, d + 1);
          sum += Math.abs(px[a] - px[b]) + Math.abs(px[a + 1] - px[b + 1]) + Math.abs(px[a + 2] - px[b + 2]);
        }
        return sum / (s.len * 3);
      };
      // 맨 바깥 줄의 밝기 편차(한 가지 색 띠는 정상)와 줄 안쪽 결(이웃 픽셀 차이 — 부드러운 그라데이션은 제외)
      let sumL = 0;
      let sumL2 = 0;
      let hf = 0;
      let prevL = null;
      for (let i = 0; i < s.len; i++) {
        const a = s.get(i, 0);
        const l = 0.299 * px[a] + 0.587 * px[a + 1] + 0.114 * px[a + 2];
        sumL += l;
        sumL2 += l * l;
        if (prevL !== null) hf += Math.abs(l - prevL);
        prevL = l;
      }
      const mean = sumL / s.len;
      const std = Math.sqrt(Math.max(0, sumL2 / s.len - mean * mean));
      if (debug) res.push({ side, std: Math.round(std), hf: Math.round((hf / s.len) * 10) / 10 });
      if (std < 10 || hf / s.len < 1) continue;
      let run = 0;
      while (run < maxD && lineDiff(run) < tol) run++;
      if (run >= maxD) continue; // 이미지 전체가 한 방향으로 같은 줄이면 가장자리 늘이기가 아니라 그런 디자인
      const nat = run / scale;
      if (nat >= Math.max(8, 0.02 * (s.depth / scale))) {
        res.push({ side, runNatural: Math.round(nat), ofNatural: Math.round(s.depth / scale), lineStd: Math.round(std) });
      }
    }
    return res;
  }

  // 3. 붙은 카드 -------------------------------------------------------------
  function parseRadius(cs, prop) {
    const v = parseFloat(cs.getPropertyValue(prop));
    return Number.isFinite(v) ? v : 0;
  }
  function parseAlpha(color) {
    if (!color || color === "transparent") return 0;
    const m = /rgba?\(([^)]+)\)/.exec(color);
    if (!m) return 1;
    const p = m[1].split(/[,\s/]+/).filter(Boolean);
    return p.length >= 4 ? parseFloat(p[3]) : 1;
  }
  function effectiveBg(el) {
    for (let n = el.parentElement; n; n = n.parentElement) {
      const c = getComputedStyle(n).backgroundColor;
      if (parseAlpha(c) > 0.5) return c;
    }
    return "rgb(255, 255, 255)";
  }
  function isCard(el) {
    if (/^(BUTTON|INPUT|SELECT|TEXTAREA|SVG|IMG|SPAN|A)$/i.test(el.tagName) && el.tagName !== "A") return false;
    const r = el.getBoundingClientRect();
    if (r.width < 80 || r.height < 40) return false;
    const cs = getComputedStyle(el);
    if (cs.position === "absolute" || cs.position === "fixed" || cs.display === "inline") return false;
    const corners = ["border-top-left-radius", "border-top-right-radius", "border-bottom-left-radius", "border-bottom-right-radius"];
    if (!corners.every((c) => parseRadius(cs, c) >= 6)) return false;
    const sides = ["top", "right", "bottom", "left"];
    const bordered = sides.every((s) => parseFloat(cs.getPropertyValue(`border-${s}-width`)) >= 1 && cs.getPropertyValue(`border-${s}-style`) !== "none" && parseAlpha(cs.getPropertyValue(`border-${s}-color`)) > 0);
    const shadow = cs.boxShadow && cs.boxShadow !== "none";
    const bg = cs.backgroundColor;
    const filled = parseAlpha(bg) > 0.5 && bg !== effectiveBg(el);
    return bordered || shadow || filled;
  }
  function touchingCards() {
    const out = [];
    const seen = new Set();
    for (const parent of [document.body, ...allEls()]) {
      if (!isVisible(parent) && parent !== document.body) continue;
      const kids = Array.from(parent.children).filter((c) => isVisible(c) && isCard(c));
      if (kids.length < 2) continue;
      const pairs = [];
      for (let i = 0; i < kids.length; i++) {
        for (let j = i + 1; j < kids.length; j++) {
          const a = kids[i].getBoundingClientRect();
          const b = kids[j].getBoundingClientRect();
          const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          const gapY = Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom);
          const gapX = Math.max(a.left, b.left) - Math.min(a.right, b.right);
          const stacked = overlapX >= 0.5 * Math.min(a.width, b.width) && gapY <= 0.5 && gapY >= -2 && overlapY <= 2;
          const sideBySide = overlapY >= 0.5 * Math.min(a.height, b.height) && gapX <= 0.5 && gapX >= -2 && overlapX <= 2;
          if (stacked || sideBySide) pairs.push([kids[i], kids[j], stacked ? "위아래" : "좌우"]);
        }
      }
      if (!pairs.length) continue;
      const key = pairs.map((p) => mark(p[0]) + "-" + mark(p[1])).join(",");
      if (seen.has(key)) continue;
      seen.add(key);
      const els = Array.from(new Set(pairs.flatMap((p) => [p[0], p[1]])));
      out.push(finding("cards-touch", "error", `카드 ${els.length}장이 간격 0으로 붙음(${pairs[0][2]})`, `부모 ${describe(parent)} · 카드 ${els.map(describe).slice(0, 3).join(" | ")}`, els.slice(0, 6), { key: `touch:${describe(parent)}>${describe(els[0])}` }));
    }
    return out;
  }

  // 4. 팝오버 위치 -----------------------------------------------------------
  const POPUP_SELECTOR = '[role="menu"],[role="listbox"],[role="dialog"],[role="tooltip"],[data-radix-popper-content-wrapper],[data-base-ui-popup],[popover]';
  function popupIds() {
    return Array.from(document.querySelectorAll(POPUP_SELECTOR)).filter((e) => isVisible(e)).map(mark);
  }
  function findTriggers() {
    const sel = '[aria-haspopup]:not([aria-haspopup="false"]),button[aria-expanded="false"],[role="button"][aria-expanded="false"]';
    const list = [];
    for (const el of document.querySelectorAll(sel)) {
      if (!isVisible(el) || el.closest("[inert],[aria-hidden='true']")) continue;
      const r = el.getBoundingClientRect();
      if (r.top > innerHeight * 2 + scrollY || r.width < 16) continue;
      const label = (el.getAttribute("aria-label") || textOf(el)).slice(0, 40);
      if (/log\s?out|로그아웃|delete|삭제|탈퇴|결제|buy|pay/i.test(label)) continue;
      list.push({ id: mark(el), label, top: r.top + scrollY });
    }
    return list.sort((a, b) => a.top - b.top).slice(0, 10);
  }
  function measurePopup(triggerId, beforeIds) {
    const trigger = document.querySelector(`[data-qa-sweep-id="${triggerId}"]`);
    if (!trigger) return null;
    const before = new Set(beforeIds);
    const controlled = trigger.getAttribute("aria-controls") ? document.getElementById(trigger.getAttribute("aria-controls")) : null;
    let popup = controlled && isVisible(controlled) ? controlled : null;
    if (!popup) {
      popup = Array.from(document.querySelectorAll(POPUP_SELECTOR)).find((e) => isVisible(e) && !before.has(mark(e))) || null;
    }
    if (!popup) return { opened: false };
    const tr = trigger.getBoundingClientRect();
    const pr = popup.getBoundingClientRect();
    const modal = popup.getAttribute("aria-modal") === "true" || (pr.width >= innerWidth * 0.9 && pr.height >= innerHeight * 0.5) || (getComputedStyle(popup).position === "fixed" && pr.width >= innerWidth * 0.95);
    const gapX = Math.max(0, Math.max(tr.left - pr.right, pr.left - tr.right));
    const gapY = Math.max(0, Math.max(tr.top - pr.bottom, pr.top - tr.bottom));
    const dist = Math.hypot(gapX, gapY);
    const ix = Math.max(0, Math.min(tr.right, pr.right) - Math.max(tr.left, pr.left));
    const iy = Math.max(0, Math.min(tr.bottom, pr.bottom) - Math.max(tr.top, pr.top));
    const covered = (ix * iy) / Math.max(1, tr.width * tr.height);
    const clipped = pr.left < -4 || pr.right > innerWidth + 4;
    const label = (trigger.getAttribute("aria-label") || textOf(trigger)).slice(0, 40);
    const base = { opened: true, popupId: mark(popup), modal, dist: Math.round(dist), covered: Math.round(covered * 100) / 100, clipped };
    const out = [];
    if (!modal && dist > 8.5) out.push(finding("popover-far", "error", `팝오버가 트리거에서 ${Math.round(dist)}px 떨어짐`, `트리거 "${label}" ${describe(trigger)} → ${describe(popup)}`, [trigger, popup], { key: `popover-far:${label}` }));
    if (!modal && covered > 0.5) out.push(finding("popover-covers", "error", `팝오버가 트리거를 ${Math.round(covered * 100)}% 가림`, `트리거 "${label}" → ${describe(popup)}`, [trigger, popup], { key: `popover-covers:${label}` }));
    if (!modal && clipped) out.push(finding("popover-clipped", "error", "팝오버가 화면 좌우 밖으로 잘림", `트리거 "${label}" → ${describe(popup)} left ${Math.round(pr.left)} right ${Math.round(pr.right)} / 화면 ${innerWidth}`, [trigger, popup], { key: `popover-clipped:${label}` }));
    return { ...base, findings: out };
  }

  // 5. 한글 새어 나옴 --------------------------------------------------------
  // 사용자·크리에이터·외부가 쓴 글은 번역 대상이 아니다. 해시 클래스 대신 화면 코드가 단 속성으로 가른다(언어 이름 '한국어' 도 허용).
  //   data-source-text(같은 뜻: data-user-content · data-original-content): 그 요소와 안쪽의 글·title·alt·aria-label 전부가 원문(조상까지 따진다).
  //   data-source-part="원문 조각": 고정 문구와 원문이 한 문자열일 때('Play · 제목', '#2 닉네임'). 그 요소 자신의 글(직속 글자)과 이름표에서
  //     조각을 한 번만 지우고 남은 고정 문구를 검사한다. 조각이 비었거나 문자열에 없으면 아무것도 안 지운다(검사가 남는 쪽).
  const SOURCE_SELECTOR = "[data-source-text],[data-user-content],[data-original-content]";
  const uiPart = (el, value) => {
    const part = (el.getAttribute("data-source-part") || "").trim();
    return part ? value.replace(part, () => " ") : value;
  };
  const ENDONYM_ALLOW = new Set(["한국어"]);
  function hangulLeaks() {
    const out = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seenEls = new Set();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = (n.nodeValue || "").trim();
      if (!text || !HANGUL.test(text)) continue;
      const el = n.parentElement;
      if (!el || el.closest(`script,style,noscript,template,${SOURCE_SELECTOR}`)) continue;
      if (!HANGUL.test(uiPart(el, text)) || ENDONYM_ALLOW.has(text) || !isVisible(el) || hiddenByAncestor(el)) continue;
      if (seenEls.has(el)) continue;
      seenEls.add(el);
      out.push({ el, text, where: "text" });
    }
    for (const el of document.body.querySelectorAll("[alt],[aria-label],[placeholder],[title]")) {
      if (el.closest(`script,style,${SOURCE_SELECTOR}`) || !isVisible(el)) continue;
      for (const attr of ["alt", "aria-label", "placeholder", "title"]) {
        const v = (el.getAttribute(attr) || "").trim();
        if (v && HANGUL.test(uiPart(el, v)) && !ENDONYM_ALLOW.has(v)) out.push({ el, text: v, where: attr });
      }
    }
    if (HANGUL.test(document.title)) out.push({ el: document.body, text: document.title, where: "document.title" });
    // 같은 글이 글자·alt·aria-label 에 함께 있으면 한 건으로 센다
    const byText = new Map();
    for (const o of out) {
      const prev = byText.get(o.text);
      if (prev) {
        if (!prev.wheres.includes(o.where)) prev.wheres.push(o.where);
        if (o.el !== document.body && !prev.els.includes(o.el)) prev.els.push(o.el);
      } else byText.set(o.text, { ...o, wheres: [o.where], els: o.el === document.body ? [] : [o.el] });
    }
    return Array.from(byText.values()).slice(0, 40).map((o) =>
      finding("hangul-leak", "error", `한글 ${o.wheres.join("+")}: "${o.text.slice(0, 40)}"`, `${describe(o.el)} · ${o.wheres.join("+")} · "${o.text.slice(0, 80)}"`, o.els, { key: `hangul:${o.text.slice(0, 40)}` }),
    );
  }

  // 6. 큰 빈 영역 ------------------------------------------------------------
  const LEAF_TAGS = "img,svg,canvas,video,iframe,input,select,textarea,button,picture";
  function leafRects(root) {
    const rects = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.nodeValue || !n.nodeValue.trim()) continue;
      const p = n.parentElement;
      if (!p || !isVisible(p)) continue;
      const rg = document.createRange();
      rg.selectNodeContents(n);
      for (const r of rg.getClientRects()) if (r.width > 1 && r.height > 1) rects.push(r);
    }
    for (const el of root.querySelectorAll(LEAF_TAGS)) {
      if (el.closest("svg") && el.tagName !== "svg") continue;
      if (!isVisible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 1 && r.height > 1) rects.push(r);
    }
    return rects;
  }
  function isBox(el, cs) {
    const sides = ["top", "right", "bottom", "left"];
    const border = sides.some((s) => parseFloat(cs.getPropertyValue(`border-${s}-width`)) >= 1 && cs.getPropertyValue(`border-${s}-style`) !== "none" && parseAlpha(cs.getPropertyValue(`border-${s}-color`)) > 0);
    return border || (cs.boxShadow && cs.boxShadow !== "none") || (parseAlpha(cs.backgroundColor) > 0.5 && cs.backgroundColor !== effectiveBg(el));
  }
  const LOADING_MARK = "[aria-busy='true'],[class*='skeleton' i],[class*='Skeleton']";
  function emptySpace(threshold = 160) {
    const out = [];
    const seen = new Set();
    const wide = innerWidth >= 1024;
    for (const el of allEls()) {
      if (/^(HTML|BODY|MAIN|SCRIPT|STYLE|SVG|IMG|BUTTON|INPUT|SELECT|TEXTAREA|VIDEO|CANVAS|IFRAME)$/i.test(el.tagName)) continue;
      const r = el.getBoundingClientRect();
      if (r.height < 200 || r.width < 200 || !isVisible(el) || !inViewX(r) || hiddenByAncestor(el)) continue;
      const cs = getComputedStyle(el);
      if (cs.position === "fixed" || cs.position === "sticky" || /(auto|scroll)/.test(cs.overflowY)) continue;
      if (el.closest(LOADING_MARK)) continue;
      // 안에 로딩 골격이 있는 칸은 데이터가 오기 전 높이를 미리 잡아 둔 것이라 빈 칸이 아니다(내 미션·스탬프 칸, 팬들의 이야기, 모임 인기 글 등).
      if (el.querySelector(LOADING_MARK)) continue;
      const candidate = isBox(el, cs) || el.matches("section,main > *,[role='region']");
      if (!candidate || bgUrl(cs)) continue;
      const leaves = leafRects(el);
      // 큰 사진·영상이 칸의 절반 이상을 차지하면 연출된 칸으로 본다
      const mediaArea = leaves.filter((l) => l.width > 150 && l.height > 100).reduce((s, l) => s + l.width * l.height, 0);
      if (mediaArea > 0.5 * r.width * r.height) continue;
      // 세로로 비어 있는 가장 긴 구간(칸 위·아래 포함)
      const spans = leaves.map((l) => [Math.max(r.top, l.top), Math.min(r.bottom, l.bottom)]).filter((s) => s[1] > s[0]).sort((a, b) => a[0] - b[0]);
      let cursor = r.top;
      let best = 0;
      let bestAt = r.top;
      for (const [s, e] of spans) {
        if (s - cursor > best) {
          best = s - cursor;
          bestAt = cursor;
        }
        cursor = Math.max(cursor, e);
      }
      if (r.bottom - cursor > best) {
        best = r.bottom - cursor;
        bestAt = cursor;
      }
      if (best > threshold && !seen.has(el)) {
        seen.add(el);
        out.push({ el, best, bestAt, hasContent: spans.length > 0 });
      }
    }
    // 가장 안쪽 칸만 남긴다(바깥 칸은 안쪽 칸의 같은 빈 곳을 다시 센 것)
    const inner = out.filter((o) => !out.some((p) => p !== o && o.el.contains(p.el)));
    const findings = inner.slice(0, 20).map((o) => finding("empty-space", "error", `칸 안 세로 빈 공간 ${Math.round(o.best)}px(기준 ${threshold})${o.hasContent ? "" : " · 내용 없음"}`, `${describe(o.el)} · 높이 ${Math.round(o.el.getBoundingClientRect().height)}px · 빈 구간 문서 y=${Math.round(o.bestAt + scrollY)}`, [o.el], { key: `empty:${describe(o.el)}:${Math.round(o.el.getBoundingClientRect().width)}` }));

    // 1024+ 에서 두 칸 중 한쪽이 비어 있는 2단
    if (wide) {
      for (const parent of allEls()) {
        const pcs = getComputedStyle(parent);
        if (!/(grid|flex)/.test(pcs.display) || !isVisible(parent)) continue;
        const kids = Array.from(parent.children).filter((c) => isVisible(c) && getComputedStyle(c).position !== "absolute");
        if (kids.length < 2 || kids.length > 3) continue;
        const rs = kids.map((k) => k.getBoundingClientRect());
        const sameRow = rs.every((r) => Math.min(r.bottom, rs[0].bottom) - Math.max(r.top, rs[0].top) > 0.5 * Math.min(r.height, rs[0].height));
        const sideBySide = rs.every((r, i) => i === 0 || r.left >= rs[i - 1].right - 2);
        if (!sameRow || !sideBySide) continue;
        const widths = rs.map((r) => r.width);
        if (Math.min(...widths) / Math.max(...widths) < 0.5 || Math.min(...widths) < 240) continue;
        // 칸 안 내용이 세로로 차지하는 비율(좁은 글 줄이어도 칸을 채운 것으로 본다)
        const ratios = kids.map((k, i) => {
          const leaves = leafRects(k);
          if (!leaves.length) return 0;
          const t = Math.min(...leaves.map((x) => x.top));
          const bb = Math.max(...leaves.map((x) => x.bottom));
          return (bb - t) / rs[i].height;
        });
        kids.forEach((k, i) => {
          const r = rs[i];
          const cs = getComputedStyle(k);
          const others = ratios.filter((_, j) => j !== i);
          if (r.height < 200 || ratios[i] >= 0.15 || Math.max(...others) < 0.5) return;
          if (!(isBox(k, cs) || ratios[i] === 0) || bgUrl(cs)) return;
          findings.push(finding("empty-column", "error", `2단 중 한쪽이 비어 있음(내용 ${Math.round(ratios[i] * 100)}% vs ${Math.round(Math.max(...others) * 100)}%)`, `${describe(parent)} > ${describe(k)} · ${Math.round(r.width)}×${Math.round(r.height)}`, [k], { key: `column:${describe(parent)}>${describe(k)}` }));
        });
      }
    }
    return findings;
  }

  // 7. 장식 캐릭터 수 --------------------------------------------------------
  function mascots(patterns) {
    const res = patterns.map((p) => new RegExp(p, "i"));
    const hits = [];
    for (const el of allEls()) {
      if (el.closest("svg") || hiddenByAncestor(el) || !isVisible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 40 || !inViewX(r)) continue;
      let src = "";
      if (el.tagName === "IMG") src = normSrc(el.currentSrc || el.src);
      else if (el.tagName === "VIDEO") src = normSrc(el.poster || el.currentSrc || "");
      else src = normSrc(bgUrl(getComputedStyle(el)));
      if (src && res.some((re) => re.test(decodeURIComponent(src)))) hits.push({ el, src, top: pageRect(el).top });
    }
    const vh = innerHeight;
    let best = [];
    for (const h of hits) {
      const win = hits.filter((o) => o.top >= h.top - 1 && o.top < h.top + vh);
      if (win.length > best.length) best = win;
    }
    const out = [];
    if (best.length > 1) {
      out.push(finding("mascot-count", "warn", `한 화면에 장식 캐릭터 ${best.length}개(전체 ${hits.length}개)`, best.map((b) => b.src.slice(-60)).join(" | "), best.map((b) => b.el).slice(0, 6), { key: `mascot:${best.length}` }));
    }
    return { findings: out, total: hits.length, perScreenful: best.length };
  }

  // 8. 글자 크기 흔들림 ------------------------------------------------------
  // 같은 역할(role)의 글자 크기를 폭마다 잰다. 여러 폭을 합쳐 판정하는 일은 run.mjs 가 한다.
  function roleFonts(roles) {
    const res = {};
    for (const [name, selector] of Object.entries(roles)) {
      let el = null;
      try {
        el = Array.from(document.querySelectorAll(selector)).find((e) => isVisible(e) && textOf(e).length > 1);
      } catch {}
      if (!el) continue;
      res[name] = { size: parseFloat(getComputedStyle(el).fontSize), text: textOf(el).slice(0, 30), tag: describe(el), id: mark(el) };
    }
    return res;
  }

  window.__qaSweep = {
    dupContent,
    mediaRatio,
    edgeStretch,
    touchingCards,
    popupIds,
    findTriggers,
    measurePopup,
    hangulLeaks,
    emptySpace,
    mascots,
    roleFonts,
    HANGUL_SOURCE: HANGUL.source,
  };
})();
