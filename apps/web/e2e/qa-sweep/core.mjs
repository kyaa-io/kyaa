// UI-AUTO-QA-SWEEP-1129 — 탐지기를 한 페이지에 돌리는 공통 코드. run.mjs(실제 화면)와 self-test.mjs(시험 화면)가 같이 쓴다.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MASCOT_PATTERNS, THRESHOLDS } from "./screens.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const BROWSER_SCRIPT = readFileSync(path.join(here, "browser.js"), "utf8");

export const DETECTORS = {
  "dup-content": "같은 내용 두 번",
  "media-ratio": "소재 비율 깨짐",
  "cards-touch": "붙은 카드",
  popover: "팝오버 위치",
  "hangul-leak": "한글 새어 나옴",
  "empty-space": "큰 빈 영역",
  "mascot-count": "장식 캐릭터 수",
  "font-jitter": "글자 크기 흔들림",
};

// findings[].id → 탐지기 묶음 이름
export function detectorOf(id) {
  if (id.startsWith("dup-")) return "dup-content";
  if (id.startsWith("img-ratio") || id === "img-edge-stretch") return "media-ratio";
  if (id.startsWith("popover")) return "popover";
  if (id.startsWith("empty-")) return "empty-space";
  return id;
}

export async function injectDetectors(page) {
  await page.addScriptTag({ content: BROWSER_SCRIPT });
}

async function imageBytes(page, src) {
  if (src.startsWith("data:")) {
    const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(src);
    if (!m) return null;
    const body = m[2] ? m[3] : Buffer.from(decodeURIComponent(m[3])).toString("base64");
    return { mime: m[1], base64: body };
  }
  const viaPage = () =>
    page
      .evaluate(async (u) => {
        const r = await fetch(u);
        if (!r.ok) return null;
        const bytes = new Uint8Array(await r.arrayBuffer());
        let bin = "";
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return { mime: (r.headers.get("content-type") || "image/png").split(";")[0], base64: btoa(bin) };
      }, src)
      .catch(() => null);
  const viaContext = async () => {
    const res = await page.context().request.get(src, { timeout: 8000 }).catch(() => null);
    if (!res || !res.ok()) return null;
    const buf = await res.body();
    if (buf.length > 6_000_000) return null;
    return { mime: (res.headers()["content-type"] || "image/png").split(";")[0], base64: buf.toString("base64") };
  };
  // 같은 출처는 화면과 같은 경로(page.route 포함)로, 다른 출처(CORS 로 못 읽음)는 컨텍스트 요청으로 받는다
  let sameOrigin = false;
  try {
    sameOrigin = new URL(src, page.url()).origin === new URL(page.url()).origin;
  } catch {}
  return sameOrigin ? (await viaPage()) || (await viaContext()) : (await viaContext()) || (await viaPage());
}

// enabled: 켤 탐지기 집합(없으면 전부). lang 이 ko 가 아니면 한글 탐지기를 켠다.
export async function runPageDetectors(page, { lang = "ko", enabled = null, popovers = true } = {}) {
  const on = (d) => !enabled || enabled.has(d);
  const findings = [];
  const notes = [];
  await injectDetectors(page);

  if (on("dup-content")) findings.push(...(await page.evaluate(() => window.__qaSweep.dupContent())));
  if (on("media-ratio")) {
    const { findings: f, edge } = await page.evaluate(() => window.__qaSweep.mediaRatio());
    findings.push(...f);
    const seen = new Set();
    for (const c of edge) {
      if (seen.has(c.src)) continue;
      seen.add(c.src);
      const bytes = await imageBytes(page, c.src);
      if (!bytes) {
        notes.push(`가장자리 검사 건너뜀(이미지를 못 받음): ${c.src.slice(-60)}`);
        continue;
      }
      const sides = await page.evaluate(([b, m]) => window.__qaSweep.edgeStretch(b, m), [bytes.base64, bytes.mime]).catch(() => []);
      if (sides.length) {
        const desc = sides.map((s) => `${s.side} ${s.runNatural}/${s.ofNatural}px`).join(", ");
        const rect = await page.evaluate((id) => {
          const el = document.querySelector(`[data-qa-sweep-id="${id}"]`);
          const r = el.getBoundingClientRect();
          return { left: r.left + scrollX, top: r.top + scrollY, width: r.width, height: r.height };
        }, c.id);
        findings.push({ id: "img-edge-stretch", severity: "error", summary: `소재 가장자리 픽셀 반복(늘이기 흔적): ${desc}`, detail: c.src.slice(-90), ids: [c.id], rect, key: `edge:${c.src.slice(-80)}` });
      }
    }
  }
  if (on("cards-touch")) findings.push(...(await page.evaluate(() => window.__qaSweep.touchingCards())));
  if (on("hangul-leak") && lang !== "ko") findings.push(...(await page.evaluate(() => window.__qaSweep.hangulLeaks())));
  if (on("empty-space")) findings.push(...(await page.evaluate((px) => window.__qaSweep.emptySpace(px), THRESHOLDS.emptySpacePx)));
  if (on("mascot-count")) {
    const m = await page.evaluate((p) => window.__qaSweep.mascots(p), MASCOT_PATTERNS);
    findings.push(...m.findings);
    notes.push(`캐릭터 그림 전체 ${m.total}개 · 한 화면 최대 ${m.perScreenful}개`);
  }
  if (on("popover") && popovers) findings.push(...(await probePopovers(page, notes)));
  return { findings, notes };
}

async function probePopovers(page, notes) {
  const out = [];
  const triggers = await page.evaluate(() => window.__qaSweep.findTriggers());
  let opened = 0;
  for (const t of triggers) {
    const startUrl = page.url();
    const before = await page.evaluate(() => window.__qaSweep.popupIds());
    try {
      await page.locator(`[data-qa-sweep-id="${t.id}"]`).click({ timeout: 2500 });
      await page.waitForTimeout(350);
      const m = await page.evaluate(([id, b]) => window.__qaSweep.measurePopup(id, b), [t.id, before]);
      if (m?.opened) {
        opened++;
        for (const f of m.findings || []) {
          // 열린 상태 그대로 캡처할 수 있게 지금 찍어 둔다
          f.captureNow = true;
          out.push(f);
        }
        if ((m.findings || []).length) await captureOpenState(page, out[out.length - 1]);
      }
    } catch {
      // 누를 수 없는 트리거는 건너뜀
    }
    await page.keyboard.press("Escape").catch(() => {});
    if (page.url() !== startUrl) await page.goBack({ waitUntil: "load" }).catch(() => {});
    await page.waitForTimeout(100);
  }
  notes.push(`팝오버 트리거 ${triggers.length}개 중 ${opened}개 열림 확인`);
  return out;
}

async function captureOpenState(page, f) {
  try {
    f.pendingPng = await page.screenshot({ type: "png" });
  } catch {}
}

export async function settlePage(page) {
  await page.waitForLoadState("load").catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
  await page.evaluate(async () => {
    const step = Math.max(300, innerHeight * 0.8);
    const total = Math.min(document.documentElement.scrollHeight, 14000);
    for (let y = 0; y < total; y += step) {
      scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    scrollTo(0, 0);
    await Promise.all(Array.from(document.images).filter((i) => !i.complete).map((i) => new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 4000); })));
  });
  await page.waitForTimeout(400);
}

export async function captureFinding(page, f, file) {
  if (f.pendingPng) {
    const { writeFileSync } = await import("node:fs");
    writeFileSync(file, f.pendingPng);
    return true;
  }
  try {
    await page.evaluate((ids) => {
      for (const id of ids) {
        const el = document.querySelector(`[data-qa-sweep-id="${id}"]`);
        if (el) {
          el.setAttribute("data-qa-prev-outline", el.style.outline || "");
          el.style.outline = "3px solid #ff2d55";
          el.style.outlineOffset = "-3px";
        }
      }
    }, f.ids);
    const pad = 24;
    // 탐지 뒤에 화면이 바뀌었을 수 있으니(팝오버 시험·늦게 뜬 그림) 캡처 직전에 위치를 다시 잰다
    const fresh = await page.evaluate((ids) => {
      const els = ids.map((id) => document.querySelector(`[data-qa-sweep-id="${id}"]`)).filter(Boolean);
      if (!els.length) return null;
      const rs = els.map((e) => e.getBoundingClientRect());
      const left = Math.min(...rs.map((r) => r.left)) + scrollX;
      const top = Math.min(...rs.map((r) => r.top)) + scrollY;
      return { left, top, width: Math.max(...rs.map((r) => r.right)) + scrollX - left, height: Math.max(...rs.map((r) => r.bottom)) + scrollY - top };
    }, f.ids);
    const r = fresh || f.rect;
    const docW = await page.evaluate(() => document.documentElement.scrollWidth);
    const left = Math.max(0, r.left - pad);
    const top = Math.max(0, r.top - pad);
    const width = Math.min(docW - left, Math.max(r.width + pad * 2, 200));
    const height = Math.min(1400, Math.max(r.height + pad * 2, 120));
    await page.screenshot({ path: file, fullPage: true, clip: { x: left, y: top, width, height } });
    await page.evaluate((ids) => {
      for (const id of ids) {
        const el = document.querySelector(`[data-qa-sweep-id="${id}"]`);
        if (el) el.style.outline = el.getAttribute("data-qa-prev-outline") || "";
      }
    }, f.ids);
    return true;
  } catch {
    return false;
  }
}

// 폭 3개에서 잰 같은 역할의 글자 크기가 폭에 비례해 흐르는지 판정한다.
// sizes: { 390: 22, 1024: 28.6, 1440: 40 }
export function judgeFontJitter(sizes) {
  const ws = Object.keys(sizes).map(Number).sort((a, b) => a - b);
  if (ws.length < 3) return null;
  const vals = ws.map((w) => sizes[w]);
  const distinct = new Set(vals.map((v) => Math.round(v * 2) / 2)).size;
  if (distinct < 3) return null;
  const perVw = vals.map((v, i) => v / ws[i]);
  const spread = (Math.max(...perVw) - Math.min(...perVw)) / Math.max(...perVw);
  return { distinct, spread: Math.round(spread * 100), text: vals.map((v, i) => `${ws[i]}→${Math.round(v * 10) / 10}px`).join(" · ") };
}

// 오탐 목록 대조 — keyIncludes 는 key·detail 에 부분 포함, keyEquals 는 key 와 정확히 같을 때만 맞는다(둘 다 있으면 둘 다 맞아야 한다).
export function matchFp(fps, row) {
  return fps.find(
    (p) =>
      p.detector === row.detector &&
      (!p.screen || p.screen === row.screen) &&
      (!p.lang || p.lang === row.lang) &&
      (!p.width || p.width === row.width) &&
      (!p.keyIncludes || (row.key || "").includes(p.keyIncludes) || (row.detail || "").includes(p.keyIncludes)) &&
      (!p.keyEquals || row.key === p.keyEquals),
  );
}
