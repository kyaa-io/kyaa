#!/usr/bin/env node
// UI-AUTO-QA-SWEEP-1129 — '현재 DEV 에서 잡힘' 시험. 실제 DEV 화면을 열어 11/29 사용자가 찾은 문제를 그 자리에서 만들어 넣고(DOM 변경은
// 이 브라우저 탭 안에서만, 서버·데이터는 건드리지 않음) 탐지기가 잡는지 본다. 이미 잘못된 화면(붙은 카드 등)은 고치기 전·후를 함께 본다.
//   node apps/web/e2e/qa-sweep/dev-proof.mjs [--base https://dev.kyaa.io] [--out <폴더>]
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { judgeFontJitter, runPageDetectors, settlePage, injectDetectors } from "./core.mjs";

const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i > -1 ? process.argv[i + 1] : d;
};
const base = arg("--base", "https://dev.kyaa.io").replace(/\/$/, "");
const out = path.resolve(arg("--out", "qa-sweep-proof"));
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const results = [];
const record = (name, ok, why) => {
  results.push({ name, ok, why });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  — ${why}`);
};

async function open(path_, { width = 390, lang = "ko" } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 700 ? 844 : 1000 }, locale: lang === "ko" ? "ko-KR" : "en-US", serviceWorkers: "block" });
  const page = await ctx.newPage();
  await page.goto(`${base}${path_}?locale=${lang}`, { waitUntil: "load", timeout: 45000 });
  await settlePage(page);
  await injectDetectors(page);
  return { ctx, page };
}
const ids = (r) => r.findings.map((f) => f.id);
const only = (...d) => new Set(d);

try {
  // 1. 같은 내용 두 번: 홈의 큰 그림 하나를 옆에 한 번 더 복제
  {
    const { ctx, page } = await open("/");
    const done = await page.evaluate(() => {
      const img = Array.from(document.images).find((i) => {
        const r = i.getBoundingClientRect();
        return r.width >= 150 && r.height >= 80 && r.top > 0 && r.top < innerHeight && !i.closest('[aria-hidden="true"]');
      });
      if (!img) return false;
      const holder = img.closest("a") || img;
      holder.insertAdjacentElement("afterend", holder.cloneNode(true));
      return true;
    });
    const r = await runPageDetectors(page, { lang: "ko", enabled: only("dup-content") });
    record("DEV 홈: 큰 그림을 한 번 더 복제 → 같은 내용 두 번", done && ids(r).includes("dup-img"), done ? ids(r).join(",") || "못 잡음" : "첫 화면에 큰 그림이 없음");
    await ctx.close();
  }

  // 2. 소재 비율 깨짐: 홈의 cover 그림을 object-fit 없이 세로로 늘림
  {
    const { ctx, page } = await open("/");
    const done = await page.evaluate(() => {
      const img = Array.from(document.images).find((i) => {
        const r = i.getBoundingClientRect();
        return r.width >= 120 && r.height >= 60 && i.naturalWidth > 0 && getComputedStyle(i).objectFit === "cover" && r.top < innerHeight * 3;
      });
      if (!img) return false;
      img.style.objectFit = "fill";
      img.style.height = `${img.getBoundingClientRect().width * 1.6}px`;
      return true;
    });
    const r = await runPageDetectors(page, { lang: "ko", enabled: only("media-ratio") });
    record("DEV 홈: cover 그림을 fill 로 세로 1.6배 늘림 → 소재 비율 깨짐", done && ids(r).includes("img-ratio"), done ? ids(r).join(",") || "못 잡음" : "cover 그림 없음");
    await ctx.close();
  }

  // 3. 가장자리 늘이기: 홈 배너 그림의 가장자리 픽셀을 늘려 붙인 그림으로 바꿔 끼움(sharp)
  {
    let sharp = null;
    try {
      sharp = (await import("sharp")).default;
    } catch {}
    if (!sharp) record("DEV 홈: 배너 소재 가장자리 늘이기 흔적", false, "sharp 를 불러오지 못해 시험 못 함(미검증)");
    else {
      const { ctx, page } = await open("/", { width: 1440 });
      // 화면 안의 큰 그림 후보를 모아, 가장자리를 복사로 늘렸을 때 탐지기가 읽을 수 있는 결이 있는 그림(사진 가장자리)을 고른다
      const cands = await page.evaluate(() =>
        Array.from(document.images)
          .filter((i) => {
            const r = i.getBoundingClientRect();
            return r.width >= 300 && r.height >= 120 && r.left >= 0 && r.right <= innerWidth && i.naturalWidth > 0 && i.currentSrc && !/\.svg/.test(i.currentSrc);
          })
          .slice(0, 8)
          .map((i, n) => {
            i.setAttribute("data-qa-proof-target", String(n));
            return i.currentSrc;
          }),
      );
      let chosen = null;
      for (let n = 0; n < cands.length && !chosen; n++) {
        const buf = await (await ctx.request.get(cands[n])).body();
        const meta = await sharp(buf).metadata();
        const stretched = await sharp(buf).extend({ top: Math.round(meta.height * 0.2), bottom: Math.round(meta.height * 0.2), left: Math.round(meta.width * 0.1), right: Math.round(meta.width * 0.1), extendWith: "copy" }).png().toBuffer();
        const sides = await page.evaluate((b64) => window.__qaSweep.edgeStretch(b64, "image/png"), stretched.toString("base64"));
        if (sides.length) chosen = { n, src: cands[n], stretched };
      }
      if (!chosen) record("DEV 홈: 배너 소재 가장자리 늘이기 흔적", false, `화면 안 큰 그림 ${cands.length}장 모두 가장자리에 결이 없어 시험 못 함(미검증)`);
      else {
        await ctx.route("**/*qa-stretched=1*", (route) => route.fulfill({ status: 200, contentType: "image/png", body: chosen.stretched }));
        const url = chosen.src + (chosen.src.includes("?") ? "&" : "?") + "qa-stretched=1";
        await page.evaluate(
          ([u, n]) => {
            const img = document.querySelector(`[data-qa-proof-target="${n}"]`);
            img.parentElement?.querySelectorAll("source").forEach((x) => x.remove());
            img.removeAttribute("srcset");
            img.removeAttribute("sizes");
            img.style.setProperty("opacity", "1", "important"); // 불러오기 완료 때 켜지는 투명도 전환을 대신한다
            img.src = u;
          },
          [url, chosen.n],
        );
        await page.waitForTimeout(1500);
        const r = await runPageDetectors(page, { lang: "ko", enabled: only("media-ratio") });
        const hit = r.findings.find((f) => f.id === "img-edge-stretch" && f.detail.includes("qa-stretched"));
        record("DEV 홈: 배너 그림 네 가장자리를 픽셀 복사로 늘림 → 소재 가장자리 늘이기 흔적", !!hit, hit ? hit.summary : `못 잡음 · ${ids(r).join(",") || "(없음)"}`);
      }
      await ctx.close();
    }
  }

  // 4. 붙은 카드: DEV 홈 랭킹 줄은 지금 실제로 붙어 있다(고치기 전). 간격 12px 을 주면 사라지는지(고친 뒤)
  {
    const { ctx, page } = await open("/");
    const before = await runPageDetectors(page, { lang: "ko", enabled: only("cards-touch") });
    await page.evaluate(() => {
      const ol = document.querySelector("ol[class*=rows]");
      if (ol) ol.setAttribute("style", `${ol.getAttribute("style") || ""};display:grid;gap:12px`);
    });
    const after = await runPageDetectors(page, { lang: "ko", enabled: only("cards-touch") });
    record("DEV 홈: 랭킹 줄 — 지금 붙어 있음(잡힘) / 간격 12px 주면 사라짐", ids(before).includes("cards-touch") && !ids(after).includes("cards-touch"), `고치기 전 ${ids(before).length}건 → 간격 준 뒤 ${ids(after).length}건`);
    await ctx.close();
  }

  // 5. 팝오버 위치: 모임 화면의 기간 알약 — 지금 위치는 정상(8px 띄움), 아래로 160px 밀면 잡힘
  {
    const { ctx, page } = await open("/pages/groups");
    const trig = await page.evaluate(() => window.__qaSweep.findTriggers().find((t) => /기간|Period/.test(t.label)));
    if (!trig) record("DEV 모임: 기간 팝오버 위치", false, "기간 트리거를 못 찾음(미검증)");
    else {
      const before = await page.evaluate(() => window.__qaSweep.popupIds());
      await page.locator(`[data-qa-sweep-id="${trig.id}"]`).click();
      await page.waitForTimeout(400);
      const normal = await page.evaluate(([i, b]) => window.__qaSweep.measurePopup(i, b), [trig.id, before]);
      await page.evaluate((id) => {
        document.querySelector(`[data-qa-sweep-id="${id}"]`).style.setProperty("margin-top", "160px", "important");
      }, normal.popupId);
      const moved = await page.evaluate(([i, b]) => window.__qaSweep.measurePopup(i, b), [trig.id, before]);
      const okNormal = normal?.opened && !normal.findings.length;
      const okMoved = moved?.opened && moved.findings.some((f) => f.id === "popover-far");
      record("DEV 모임: 기간 팝오버 — 원래 위치는 통과, 160px 내리면 팝오버 위치 잡힘", !!(okNormal && okMoved), `원래 ${normal?.dist}px(${normal?.findings.length}건) → 밀린 뒤 ${moved?.dist}px(${moved?.findings.map((f) => f.id).join(",")})`);
    }
    await ctx.close();
  }

  // 6. 한글 새어 나옴: 영어 홈의 한글을 찾고, data-original-content 표식을 달면 빠지는지
  {
    const { ctx, page } = await open("/", { lang: "en" });
    const before = await runPageDetectors(page, { lang: "en", enabled: only("hangul-leak") });
    const marked = before.findings.flatMap((f) => f.ids);
    await page.evaluate((list) => {
      for (const id of list) document.querySelector(`[data-qa-sweep-id="${id}"]`)?.setAttribute("data-original-content", "true");
    }, marked);
    const after = await runPageDetectors(page, { lang: "en", enabled: only("hangul-leak") });
    const left = after.findings.filter((f) => f.ids.length).length;
    record("DEV 영어 홈: 한글이 보임(잡힘) / 원문 표식을 달면 빠짐", before.findings.length > 0 && left === 0, `표식 전 ${before.findings.length}건(예: ${before.findings[0]?.summary.slice(0, 40)}) → 표식 후 ${left}건`);
    await ctx.close();
  }

  // 7. 큰 빈 영역: 랭킹 카드 칸을 700px 로 키움
  {
    const { ctx, page } = await open("/", { width: 1440 });
    const done = await page.evaluate(() => {
      const ol = document.querySelector("ol[class*=rows]");
      let box = ol;
      for (let i = 0; i < 6 && box; i++, box = box.parentElement) {
        const cs = getComputedStyle(box);
        if (parseFloat(cs.borderTopWidth) >= 1 || (cs.boxShadow && cs.boxShadow !== "none")) break;
      }
      if (!box) return false;
      box.style.minHeight = `${box.getBoundingClientRect().height + 400}px`;
      return true;
    });
    const r = await runPageDetectors(page, { lang: "ko", enabled: only("empty-space") });
    record("DEV 홈 1440: 랭킹 칸을 400px 더 키움 → 큰 빈 영역", done && ids(r).includes("empty-space"), done ? ids(r).join(",") || "못 잡음" : "칸을 못 찾음");
    await ctx.close();
  }

  // 8. 장식 캐릭터 수: 홈 맨 위에 별 캐릭터 2개를 붙임
  {
    const { ctx, page } = await open("/");
    await page.evaluate(() => {
      const d = document.createElement("div");
      d.style.cssText = "display:flex;gap:8px;padding:8px";
      d.innerHTML = '<img src="/images/avatars/star-pink.webp" width="64" height="64"><img src="/images/avatars/star-cream.webp" width="64" height="64">';
      (document.querySelector("main") || document.body).prepend(d);
    });
    await page.waitForTimeout(800);
    const r = await runPageDetectors(page, { lang: "ko", enabled: only("mascot-count") });
    record("DEV 홈: 별 캐릭터 2개를 한 화면에 → 장식 캐릭터 수", ids(r).includes("mascot-count"), r.notes.join(" / "));
    await ctx.close();
  }

  // 9. 글자 크기 흔들림: 홈 제목을 6vw 로 바꾸고 390·1024·1440 에서 잼
  {
    const { ctx, page } = await open("/");
    await page.evaluate(() => {
      const st = document.createElement("style");
      st.textContent = "h1{font-size:6vw !important}";
      document.head.append(st);
    });
    const sizes = {};
    for (const w of [390, 1024, 1440]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(250);
      const f = await page.evaluate(() => window.__qaSweep.roleFonts({ "page-title": "main h1, h1" }));
      sizes[w] = f["page-title"]?.size;
    }
    const j = judgeFontJitter(sizes);
    record("DEV 홈: 제목을 6vw 로 바꿈 → 글자 크기가 폭 따라 흐름", !!j, j ? j.text : `못 잡음 ${JSON.stringify(sizes)}`);
    await ctx.close();
  }
} finally {
  await browser.close();
}
const failed = results.filter((r) => !r.ok);
writeFileSync(path.join(out, "dev-proof.json"), JSON.stringify({ base, at: new Date().toISOString(), results }, null, 1));
console.log(`\ndev-proof: ${results.length - failed.length}/${results.length} 통과 (${base})`);
process.exit(failed.length ? 1 : 0);
