#!/usr/bin/env node
// UI-AUTO-QA-SWEEP-1129 — 탐지기 시험. 11/29 사용자가 DEV 에서 찾은 문제를 그대로 흉내 낸 시험 화면을 만들어
// 탐지기가 잡는지(잡아야 할 것) 와 멀쩡한 화면은 안 잡는지(오탐) 를 확인한다. 서버·DB 가 필요 없다.
//   node apps/web/e2e/qa-sweep/self-test.mjs
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { judgeFontJitter, matchFp, runPageDetectors, settlePage } from "./core.mjs";
import { MISSED_TRANSLATIONS, UGC_SCREENS, ugcBody } from "./ugc-fixture.mjs";

// ---- 시험용 PNG(사진처럼 결이 있는 그림) -----------------------------------
function crc32(buf) {
  let c;
  let crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, pixel) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const [r, g, b] = pixel(x, y);
      const o = y * (w * 4 + 1) + 1 + x * 4;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const hash = (x, y) => {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = ((h ^ (h >>> 13)) * 1274126177) >>> 0;
  return (h ^ (h >>> 16)) & 255;
};
// 가로·세로 모두 결이 있는 그림
const textured = (x, y) => [(x * 3 + hash(x, y) / 2) % 256, (y * 5 + hash(y, x) / 3) % 256, (x + y + hash(x + 7, y)) % 256];
const IMAGES = {
  "/banner.png": png(600, 200, textured),
  "/banner-tall.png": png(200, 330, textured),
  // 아래 70줄이 139번째 줄을 그대로 늘린 그림(배너 'SALE' 띠 번짐)
  "/banner-edge-stretched.png": png(600, 200, (x, y) => textured(x, Math.min(y, 129))),
  "/images/mascot/star-a.png": png(120, 120, textured),
  "/images/mascot/star-b.png": png(120, 120, (x, y) => textured(y, x)),
};

const wrap = (body, css = "") => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>qa</title><style>body{margin:0;font:16px/1.4 sans-serif;color:#111;background:#fff}${css}</style></head><body><main>${body}</main></body></html>`;

const PAGES = {
  // 덕후인증 배너 좌우 중복(같은 그림·같은 링크·같은 제목 두 번)
  dup: wrap(`<div style="display:flex;gap:8px;padding:8px"><a href="/event/1"><img src="/banner.png" style="width:180px;height:60px;object-fit:cover"><h3>Fan check</h3></a><a href="/event/1"><img src="/banner.png" style="width:180px;height:60px;object-fit:cover"><h3>Fan check</h3></a></div>`),
  // 11/29 DEV 굿즈 1440 그대로: 한 캠페인의 가로 띠와 세로 배너. 그림 파일·목적지가 다르고 글·제목 요소가 없어 대체 글만 같다.
  dupCampaign: wrap(`<div style="display:flex;gap:8px;padding:8px"><a href="/guide/dukjil?locale=en"><img src="/banner.png" alt="Fan proof special event: +1,000P" style="width:480px;height:90px;object-fit:cover"></a><a href="/benefits?locale=en"><img src="/banner-tall.png" alt="Fan proof special event: +1,000P" style="width:180px;height:300px;object-fit:cover"></a></div>`),
  // 12/24 DEV 모임 1440 오탐: 48px 동그란 얼굴 칸(overflow 잘림) 안의 118px 확대 그림과 아래 디렉터리 카드의 같은 사진은 같은 그림 2곳이 아니다.
  dupClipped: wrap(`<ul style="display:flex;list-style:none;margin:0;padding:8px"><li><a href="/pages/a" style="display:block;width:48px;height:48px;border-radius:50%;overflow:hidden;position:relative"><img src="/banner-tall.png" style="position:absolute;left:-35px;top:-35px;width:118px;height:118px;object-fit:cover"></a></li></ul><div style="padding:8px"><a href="/pages/a"><img src="/banner-tall.png" style="width:160px;height:160px;object-fit:cover"></a></div>`),
  // 11/29 DEV 굿즈 1440 오탐: 서로 다른 광고주의 첫 화면 링크는 경로·꼬리표가 같아도 다른 링크다.
  twoAds: wrap(`<div style="display:grid;gap:8px;padding:8px;width:300px"><a href="https://shop-one.example/?utm_source=kyaa" style="display:block;height:40px">Ad Shop now</a><a href="https://shop-two.example/?utm_source=kyaa" style="display:block;height:40px">Ad Shop now</a></div>`),
  // 소재 늘어짐: 3:1 그림을 1:1 칸에 object-fit 없이
  ratio: wrap(`<img src="/banner.png" style="width:300px;height:300px">`),
  // 가장자리 늘이기 흔적
  edge: wrap(`<img src="/banner-edge-stretched.png" style="width:480px;height:160px;object-fit:fill">`),
  // 붙은 카드(랭킹 줄)
  touch: wrap(`<ul style="list-style:none;margin:0;padding:16px;width:340px">${[1, 2, 3].map((n) => `<li style="height:44px;border-radius:16px;box-shadow:inset 0 0 0 1px #ddd;display:flex;align-items:center;padding:0 12px">${n} creator</li>`).join("")}</ul>`),
  // 최애 고르기 팝업이 트리거에서 멀리 떨어짐
  popFar: wrap(`<button id="t" aria-haspopup="menu" aria-expanded="false" style="margin:40px;padding:10px 16px" onclick="const m=document.getElementById('m');m.hidden=false;this.setAttribute('aria-expanded','true')">Pick favorite</button><div id="m" role="menu" hidden style="position:absolute;left:40px;top:420px;width:220px;height:120px;border:1px solid #ccc;background:#fff">menu</div>`),
  // 트리거를 가림
  popCover: wrap(`<button id="t" aria-haspopup="menu" aria-expanded="false" style="margin:40px;padding:10px 16px" onclick="const m=document.getElementById('m');m.hidden=false;this.setAttribute('aria-expanded','true')">Pick favorite</button><div id="m" role="menu" hidden style="position:absolute;left:30px;top:30px;width:220px;height:120px;border:1px solid #ccc;background:#fff">menu</div>`),
  // 한글 새어 나옴: 번역 없이 한글 이름, 표식 있는 원문, 언어 이름은 허용
  hangul: wrap(`<h1>Creators</h1><p id="leak">엘리나</p><p data-original-content="true">얼굴 띵띵 부은날</p><button>한국어</button>`),
  // 카드 안 세로 빈 공간
  emptyLoading: wrap(`<section style="width:340px;height:520px;border:1px solid #ddd;border-radius:16px;padding:16px"><h2>My missions</h2><div aria-busy="true" style="min-height:440px"><div style="height:16px;width:70%;background:#eee"></div></div></section>`),
  emptyLoadingRows: wrap(`<section style="width:340px;height:520px;border:1px solid #ddd;border-radius:16px;padding:16px"><h2>Hot posts</h2><ul style="margin:0;padding:0;list-style:none;min-height:400px"><li aria-hidden="true"><span class="fan-skeleton-module__bar" style="display:block;height:16px;width:70%;background:#eee"></span></li></ul></section>`),
  empty: wrap(`<section style="width:340px;height:520px;border:1px solid #ddd;border-radius:16px;padding:16px"><h2>My passport</h2></section>`),
  // 1440 에서 반쪽이 빈 2단
  emptyCol: wrap(`<div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;padding:16px"><div style="border:1px solid #ddd;border-radius:16px;padding:16px;height:360px">${"<p>MBTI line</p>".repeat(14)}</div><div style="border:1px solid #ddd;border-radius:16px;padding:16px;height:360px"></div></div>`),
  // 마스코트 두 마리를 한 화면에
  mascot: wrap(`<div style="display:flex;gap:16px;padding:16px"><img src="/images/mascot/star-a.png" width="120" height="120"><img src="/images/mascot/star-b.png" width="120" height="120"></div>`),
  // 멀쩡한 화면(오탐 확인): 결 있는 그림 1장, 간격 있는 카드, 가까이 열리는 메뉴, 가득 찬 칸, 마스코트 1개
  clean: wrap(`<div style="padding:16px"><img src="/banner.png" style="width:300px;height:100px"><img src="/images/mascot/star-a.png" width="80" height="80">
    <ul style="list-style:none;margin:16px 0;padding:0;width:340px;display:grid;gap:8px">${[1, 2, 3].map((n) => `<li style="height:44px;border-radius:16px;border:1px solid #ddd;display:flex;align-items:center;padding:0 12px">${n} creator</li>`).join("")}</ul>
<section style="width:340px;border:1px solid #ddd;border-radius:16px;padding:16px"><h2>Passport</h2><p>Line one</p><p>Line two</p><p>Line three</p></section>
    <div style="position:relative;display:inline-block;margin-top:16px"><button id="t" aria-haspopup="menu" aria-expanded="false" style="padding:10px 16px" onclick="const m=document.getElementById('m');m.hidden=false;this.setAttribute('aria-expanded','true')">Pick</button><div id="m" role="menu" hidden style="position:absolute;left:0;top:100%;margin-top:4px;width:200px;height:100px;border:1px solid #ccc;background:#fff">menu</div></div></div>`),
};

UGC_SCREENS.forEach(([screen, width, counts]) => {
  PAGES[`ugc-${screen}-${width}`] = wrap(ugcBody(counts, true));
  PAGES[`ugc-unmarked-${screen}-${width}`] = wrap(ugcBody(counts, false));
});
PAGES.missed = wrap(MISSED_TRANSLATIONS.map((row) => `<section>${row}</section>`).join(""));

const CASES = [
  { name: "같은 내용 두 번(덕후인증 좌우 중복)", page: "dup", width: 390, expect: ["dup-img", "dup-link", "dup-title"] },
  { name: "같은 캠페인 두 번(DEV 굿즈 1440: 다른 그림·다른 목적지·같은 대체 글)", page: "dupCampaign", width: 1440, expect: ["dup-alt"], reject: ["dup-img", "dup-link", "dup-title"] },
  { name: "오탐 확인: 동그란 얼굴 칸에 잘려 보이는 그림은 아래 카드와 같은 그림 2곳이 아님", page: "dupClipped", width: 1440, reject: ["dup-img"] },
  { name: "오탐 확인: 도메인이 다른 두 광고 링크는 같은 링크가 아님", page: "twoAds", width: 390, reject: ["dup-link"] },
  { name: "소재 비율 깨짐(3:1 그림을 1:1 칸에 늘림)", page: "ratio", width: 390, expect: ["img-ratio"] },
  { name: "소재 가장자리 늘이기 흔적(SALE 띠 번짐)", page: "edge", width: 390, expect: ["img-edge-stretch"] },
  { name: "붙은 카드(크리에이터 랭킹 줄 간격 0)", page: "touch", width: 390, expect: ["cards-touch"] },
  { name: "팝오버가 트리거에서 멂(최애 고르기)", page: "popFar", width: 390, expect: ["popover-far"] },
  { name: "팝오버가 트리거를 가림", page: "popCover", width: 390, expect: ["popover-covers"] },
  { name: "영어 화면 한글(표식 밖만, '한국어' 허용)", page: "hangul", width: 390, lang: "en", expect: ["hangul-leak"], count: { "hangul-leak": 1 } },
  { name: "진짜 번역 누락은 원문 표식 옆·안에서도 잡음", page: "missed", width: 390, lang: "en", expect: ["hangul-leak"], count: { "hangul-leak": MISSED_TRANSLATIONS.length } },
  { name: "한글은 ko 화면에서는 안 잡음", page: "hangul", width: 390, lang: "ko", reject: ["hangul-leak"] },
  { name: "칸 안 세로 빈 공간 > 160px(내 패스포트 칸)", page: "empty", width: 1440, expect: ["empty-space"] },
  { name: "오탐 확인: 데이터가 오기 전 골격(aria-busy)이 높이를 잡은 칸은 빈 칸이 아님", page: "emptyLoading", width: 1440, reject: ["empty-space"] },
  { name: "오탐 확인: 골격 막대(skeleton 클래스)만 든 목록 칸도 빈 칸이 아님", page: "emptyLoadingRows", width: 1440, reject: ["empty-space"] },
  { name: "1440 에서 반쪽이 빈 2단(MBTI 입구)", page: "emptyCol", width: 1440, expect: ["empty-column"] },
  { name: "한 화면에 장식 캐릭터 2개", page: "mascot", width: 390, expect: ["mascot-count"] },
  { name: "오탐 확인: 멀쩡한 화면은 아무것도 안 잡음", page: "clean", width: 390, lang: "en", reject: ["dup-img", "dup-alt", "dup-link", "dup-title", "img-ratio", "img-edge-stretch", "cards-touch", "popover-far", "popover-covers", "popover-clipped", "hangul-leak", "empty-space", "empty-column", "mascot-count"] },
];

async function newPage(browser, width, lang) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 700 ? 844 : 1000 }, locale: lang === "ko" ? "ko-KR" : "en-US" });
  await ctx.route("http://qa.test/**", async (route) => {
    const u = new URL(route.request().url());
    if (IMAGES[u.pathname]) return route.fulfill({ status: 200, contentType: "image/png", body: IMAGES[u.pathname] });
    const name = u.pathname.replace(/^\/p\//, "");
    if (PAGES[name]) return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: PAGES[name] });
    return route.fulfill({ status: 404, body: "" });
  });
  return { ctx, page: await ctx.newPage() };
}

const browser = await chromium.launch();
const results = [];
for (const c of CASES) {
  const { ctx, page } = await newPage(browser, c.width, c.lang || "en");
  try {
    await page.goto(`http://qa.test/p/${c.page}`);
    await settlePage(page);
    const { findings } = await runPageDetectors(page, { lang: c.lang || "en" });
    const ids = findings.map((f) => f.id);
    let ok = true;
    let why = ids.length ? ids.join(",") : "(없음)";
    for (const e of c.expect || []) if (!ids.includes(e)) { ok = false; why = `못 잡음: ${e} · 잡은 것: ${why}`; }
    for (const r of c.reject || []) if (ids.includes(r)) { ok = false; why = `오탐: ${r} · ${findings.find((f) => f.id === r).summary}`; }
    for (const [id, n] of Object.entries(c.count || {})) if (ids.filter((x) => x === id).length !== n) { ok = false; why = `${id} 개수 ${ids.filter((x) => x === id).length} ≠ ${n}`; }
    results.push({ name: c.name, ok, why });
  } catch (e) {
    results.push({ name: c.name, ok: false, why: `실행 오류: ${e.message}` });
  } finally {
    await ctx.close();
  }
}
// 12/02 DEV 훑기 70건 재현: 표식 없는 마크업은 70건 모두, 지금 화면 코드의 표식이 있으면 0건
for (const [label, prefix, want] of [["표식 없는 마크업", "ugc-unmarked-", 70], ["화면 코드의 원문 표식", "ugc-", 0]]) {
  let total = 0;
  for (const [screen, width] of UGC_SCREENS) {
    const { ctx, page } = await newPage(browser, width, "en");
    try {
      await page.goto(`http://qa.test/p/${prefix}${screen}-${width}`);
      await settlePage(page);
      const { findings } = await runPageDetectors(page, { lang: "en", enabled: new Set(["hangul-leak"]) });
      total += findings.length;
    } finally {
      await ctx.close();
    }
  }
  results.push({ name: `12/02 사용자 작성 내용 재현 — ${label}`, ok: total === want, why: `${total}건(기대 ${want})` });
}
await browser.close();

// 글자 크기 흔들림(폭별 측정값만 있으면 되는 순수 판정)
const fluid = judgeFontJitter({ 390: 22, 1024: 28.6, 1440: 40 });
const stepped = judgeFontJitter({ 390: 24, 1024: 24, 1440: 40 });
results.push({ name: "글자 크기 vw 로 흐름(22→28.6→40px)", ok: !!fluid, why: fluid ? fluid.text : "못 잡음" });
results.push({ name: "오탐 확인: 폭 구간별 계단 크기(24→24→40px)는 안 잡음", ok: stepped === null, why: stepped ? "오탐" : "(없음)" });

// 오탐 대조: keyEquals 는 정확히 같은 키만 거른다
const menuFp = [{ detector: "hangul-leak", keyEquals: "hangul:모임", reason: "시험" }];
results.push({ name: "오탐 대조 keyEquals: 'hangul:모임' 은 걸러짐", ok: !!matchFp(menuFp, { detector: "hangul-leak", key: "hangul:모임", detail: "span · text · \"모임\"" }), why: "정확히 같은 키" });
results.push({ name: "오탐 대조 keyEquals: 'hangul:모임 만들기' 는 안 걸러짐", ok: !matchFp(menuFp, { detector: "hangul-leak", key: "hangul:모임 만들기", detail: "span · text · \"모임 만들기\"" }), why: "부분 일치는 가리지 않음" });

// 오탐 대조: FLENO 광고 배너 두 소재만 '가장자리 늘이기 흔적' 오탐 — 다른 소재·다른 언어는 계속 오류
const realFps = JSON.parse(readFileSync(new URL("./known-false-positives.json", import.meta.url), "utf8"));
const fleno = {
  ko: "688f2dd42fb2435f02361a90b9f66319ea2aa0692f7e156b986142e48848c4d8",
  en: "03648fb1cf0e90a5d2f28c5995210adfab72c59b49fca2f946f874b852c7eebc",
};
const edgeRow = (lang, sha, extra = {}) => ({ screen: "home", width: 390, lang, detector: "media-ratio", key: `edge:age-assets/${sha}.webp`, detail: `/public-image-assets/${sha}.webp`, ...extra });
results.push({ name: "오탐 대조: FLENO 배너 ko·en 소재(home·rankings)는 걸러짐", ok: ["home", "rankings"].every((screen) => ["ko", "en"].every((lang) => !!matchFp(realFps, edgeRow(lang, fleno[lang], { screen })))), why: "4건" });
results.push({ name: "오탐 대조: 다른 소재 sha 의 가장자리 늘이기는 안 걸러짐", ok: !matchFp(realFps, edgeRow("ko", "0".repeat(64))), why: "다른 sha 는 오류 그대로" });
results.push({ name: "오탐 대조: FLENO 소재라도 다른 언어 짝은 안 걸러짐", ok: !matchFp(realFps, edgeRow("en", fleno.ko)) && !matchFp(realFps, edgeRow("ko", fleno.en)), why: "언어까지 맞아야 함" });
results.push({ name: "오탐 대조: FLENO 소재의 비율 어긋남(img-ratio)은 안 걸러짐", ok: !matchFp(realFps, edgeRow("ko", fleno.ko, { key: `ratio:age-assets/${fleno.ko}.webp` })), why: "늘이기 흔적 키만 거름" });

for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}  — ${r.why}`);
const failed = results.filter((r) => !r.ok);
console.log(`\nqa-sweep self-test: ${results.length - failed.length}/${results.length} 통과`);
assert.equal(failed.length, 0, "탐지기 시험 실패");
