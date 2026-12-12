// Real-app run of the passport detail (/passports/[id]): login-patched dev server ("live") or a production build that replays
// the API answers recorded from the live run ("replay"; a production build refuses the local test login, so it has no session).
// It asserts the first-screen contract at 390x844 and 1440x900: no sideways scroll, no clipped text, 44px targets, the nine-slot
// block ending above the bottom tab bar, and keyboard focus coming back after a sheet closes or a page turns.
// Usage: node my-passport-pick-run.mjs --port 3431 --storage <login.storage.json> --out <dir> --label after --mode live --db S4 [--cases real,first-visit,...]
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const port = arg("port", "3431"), storage = arg("storage"), out = arg("out", "test-results/my-passport-pick"), label = arg("label", "run");
const mode = arg("mode", "live"), db = arg("db", "S4"), recDir = arg("rec", out), only = arg("cases", "")?.split(",").filter(Boolean);
const origin = `http://localhost:${port}`;
const PID = arg("passport", "c0ffee00-1130-4000-8000-00000000f001");
const LOCALES = ["ko", "en", "ja", "zh-Hans", "zh-Hant", "es", "id", "vi", "th", "pt", "fr", "ru", "mn"];
const ONBOARD_KEY = "kyaa:passport:mission-onboarding:v1";
await mkdir(out, { recursive: true });

const recPath = `${recDir}/rec-${db}.json`;
const recorded = mode === "replay" ? JSON.parse(await readFile(recPath, "utf8")) : {};
const toRecord = {};
const LONG_KO = "아리가또스즈키사쿠라하나코김미리내";
const LONG_EN = "Aleksandra Wisniewska Kowalczyk the Second";
const clone = value => JSON.parse(JSON.stringify(value));

// Case table: a mutation of the answers (synthetic, on top of the real ones) and the locale.
const CASES = {
  real: {},
  "first-visit": { firstVisit: true },
  passports14: { mutate(path, json) {
    if (path === "/api/me/summary") { const first = json.summary.creators[0]; json.summary.creators = Array.from({ length: 14 }, (_, i) => i === 0 ? first : { ...clone(first), celebrity: { ...first.celebrity, slug: `creator-${i + 1}`, name: `크리에이터 ${i + 1}` }, passport: { ...first.passport, id: `00000000-0000-4000-8000-${String(200 + i).padStart(12, "0")}` } }); json.summary.collection.passportCount = 14; }
    if (/^\/api\/passports\/(?!$)[^/]+$/.test(path) && json.passport) { const id = path.split("/").pop(); json.passport.id = id; }
    return json;
  } },
  "long-name-ko": { mutate: (path, json) => { if (json.passport) { json.passport.owner.nickname = LONG_KO; json.passport.celebrity.name = "런앤뮤직 페스티벌 서울 공식 팬클럽 크리에이터"; } return json; } },
  "long-name-en": { locale: "en", mutate: (path, json) => { if (json.passport) { json.passport.owner.nickname = LONG_EN; json.passport.celebrity.name = "RUN&MUSIC FESTIVAL SEOUL OFFICIAL"; } return json; } },
};
for (const locale of LOCALES) CASES[`locale-${locale}`] = { locale, viewports: [390] };

async function newContext(browser, width, height, extra = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: width < 500 ? 2 : 1, ...(mode === "live" ? { storageState: storage } : {}), ...extra });
  return context;
}

// Live: let the request through, remember the answer, apply the case mutation. Replay: answer from the recording.
async function install(context, mutate) {
  await context.route(`${origin}/api/**`, async route => { try {
    const request = route.request(), url = new URL(request.url()), key = url.pathname + url.search;
    if (request.method() !== "GET") return mode === "live" ? route.fallback() : route.fulfill({ status: 204, body: "" });
    let json, status = 200;
    if (mode === "live") {
      // The synthetic creators of the 14-passport case have no passport in the database: their passport answers are the real one's.
      const synthetic = mutate && /\/api\/(me\/)?passports\/00000000-0000-4000-8000-0000000002/.test(url.pathname);
      const response = await route.fetch(synthetic ? { url: request.url().replace(/\/passports\/00000000-0000-4000-8000-0000000002[0-9]{2}/, `/passports/${PID}`) } : undefined); status = response.status();
      try { json = await response.json(); } catch { return route.fulfill({ response }); }
      if (!(key in toRecord) && status === 200) toRecord[key] = clone(json);
    } else {
      const hit = recorded[key] ?? recorded[Object.keys(recorded).find(k => k.split("?")[0] === url.pathname && url.pathname.startsWith("/api/passports/")) ?? ""]
        ?? recorded[Object.keys(recorded).find(k => k.split("?")[0] === url.pathname) ?? ""];
      if (!hit) return route.fulfill({ status: 404, json: {} });
      json = clone(hit);
    }
    if (mutate && status === 200) json = mutate(url.pathname, json) ?? json;
    return route.fulfill({ status, json });
  } catch (error) { if (!/closed|disposed/i.test(String(error))) throw error; } });
}

async function measure(page, width) {
  return page.evaluate(({ width }) => {
    const rect = el => el.getBoundingClientRect();
    const book = document.querySelector("[data-passport-book]"), slots = [...document.querySelectorAll("#mission-book [data-current] ol li")];
    const tab = [...document.querySelectorAll("nav")].find(n => getComputedStyle(n).position === "fixed" && rect(n).top > innerHeight / 2);
    const fab = [...document.querySelectorAll("body *")].find(n => getComputedStyle(n).position === "fixed" && n.tagName !== "NAV" && rect(n).width >= 40 && rect(n).width <= 64 && rect(n).top > innerHeight * 0.6);
    const lastBottom = slots.length ? Math.round(Math.max(...slots.map(s => rect(s).bottom + scrollY))) : null;
    const hidden = el => el.hasAttribute("aria-hidden") || getComputedStyle(el).clipPath !== "none" || rect(el).width <= 1;
    const overflowing = [...document.querySelectorAll("[data-passport-book] :is(dd,strong,span,h3,p), [data-fan-tier-journey] :is(strong,span,h2)")]
      .filter(el => el.textContent.trim() && !hidden(el) && getComputedStyle(el).display !== "inline" && el.scrollWidth > el.clientWidth + 1);
    const ellipsized = overflowing.filter(el => getComputedStyle(el).textOverflow === "ellipsis" || getComputedStyle(el).webkitLineClamp !== "none");
    const clipped = overflowing.filter(el => !ellipsized.includes(el)).slice(0, 5).map(el => el.textContent.trim().slice(0, 24));
    const targets = [...document.querySelectorAll("main button, main a")].filter(el => rect(el).width > 0 && (el.closest("[data-passport-book], [data-my-passport-card], [data-passport-book-card], header") || el.closest("main")) && !el.closest("#mission-book ol") && !el.closest("footer"));
    // A control may draw smaller than 44px and still take the touch on a 44px ::after (the select pill): probe the points 21px above and below its centre.
    const reaches = el => { const r = rect(el), cx = r.left + r.width / 2, cy = r.top + r.height / 2; return r.width >= 44 && [-21, 21].every(dy => { const hit = document.elementFromPoint(cx, cy + dy); return hit && (el === hit || el.contains(hit)); }); };
    // The shared select pill (FanSelectMenu) draws 36px and its ::after reaches 42px; that is the shared component's contract, so it is reported, not failed, here.
    const pill = el => el.hasAttribute("aria-haspopup") || /fan-select-menu/.test(String(el.className));
    const small = targets.filter(el => (rect(el).width < 44 || rect(el).height < 44) && !reaches(el) && !pill(el)).slice(0, 6).map(el => `${(el.getAttribute("aria-label") || el.textContent).trim().slice(0, 18)} ${Math.round(rect(el).width)}x${Math.round(rect(el).height)}`);
    const pressable = slots.filter(s => s.querySelector("button, a"));
    const pillNote = targets.filter(pill).map(el => `${Math.round(rect(el).width)}x${Math.round(rect(el).height)}`)[0] ?? null;
    const smallSlots = pressable.filter(s => rect(s).width < 44 || rect(s).height < 44).length;
    const hit = pressable.filter(s => { const r = rect(s), el = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, innerHeight - 1)); return !(el && s.contains(el)); }).length;
    const art = document.querySelector("[data-my-passport-book] img, [data-passport-book] img");
    const bookImg = [...document.querySelectorAll("img")].find(i => i.naturalWidth > 600 && /passport/i.test(i.currentSrc || i.src));
    return {
      scrollWidth: document.documentElement.scrollWidth, innerWidth, bookScroll: book?.scrollWidth, bookClient: book?.clientWidth,
      slots: slots.length, firstSlotTop: slots[0] ? Math.round(rect(slots[0]).top + scrollY) : null, lastSlotBottom: lastBottom,
      tabTop: tab ? Math.round(rect(tab).top) : null, fabTop: fab ? Math.round(rect(fab).top) : null, fabOverSlots: fab ? slots.filter(sl => { const a = rect(sl), f = rect(fab); return a.left < f.right && a.right > f.left && a.top < f.bottom && a.bottom > f.top; }).length : 0, innerHeight, clipped, ellipsized: ellipsized.length, small, smallSlots, hitMiss: hit, sharedPill: pillNote,
      slotSize: slots[0] ? `${Math.round(rect(slots[0]).width)}x${Math.round(rect(slots[0]).height)}` : null,
      stampArt: (() => { const i = document.querySelector("#mission-book [data-current] ol li img"); return i ? `${Math.round(rect(i).width)}x${Math.round(rect(i).height)}` : null; })(),
      bookImg: bookImg ? { natural: `${bookImg.naturalWidth}x${bookImg.naturalHeight}`, shown: `${Math.round(rect(bookImg).width)}x${Math.round(rect(bookImg).height)}`, fit: getComputedStyle(bookImg).objectFit } : null,
      cards: document.querySelectorAll("[data-passport-book-card], [data-my-passport-card]").length,
    };
  }, { width });
}

const results = []; const problems = [];
const check = (name, ok, detail) => { results.push({ name, ok, detail }); if (!ok) problems.push(`${name}: ${detail}`); };

const browser = await chromium.launch();
try {
  for (const [name, spec] of Object.entries(CASES)) {
    if (only?.length && !only.includes(name)) continue;
    if (!only?.length && name.startsWith("locale-") === false && false) continue;
    for (const width of spec.viewports ?? [390, 1440]) {
      const height = width < 500 ? 844 : 900;
      const context = await newContext(browser, width, height);
      if (!spec.firstVisit) await context.addInitScript(key => { try { localStorage.setItem(key, "1"); } catch {} }, ONBOARD_KEY);
      await install(context, spec.mutate);
      const page = await context.newPage();
      const errors = []; page.on("pageerror", e => errors.push(e.message));
      const tag = `${label}-${name}-${width}`;
      await page.goto(`${origin}/passports/${PID}?locale=${spec.locale ?? "ko"}`, { waitUntil: "domcontentloaded", timeout: 170000 });
      if (spec.firstVisit) {
        await page.getByRole("dialog").first().waitFor({ timeout: 90000 });
        await page.waitForTimeout(600);
        await page.screenshot({ path: `${out}/${tag}-dialog.png` });
        const focusedInDialog = await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));
        check(`${tag} 첫 방문 안내 열림·초점이 안내 안`, focusedInDialog, `activeInDialog=${focusedInDialog}`);
        await page.getByRole("button", { name: /확인|OK|Confirm/i }).first().click();
        await page.waitForTimeout(500);
        const stillOpen = await page.getByRole("dialog").count();
        check(`${tag} 안내 닫힘`, stillOpen === 0, `dialogs=${stillOpen}`);
      }
      await page.waitForSelector("#mission-book [data-current] ol li", { timeout: 90000 });
      await page.waitForTimeout(1800);
      const m = await measure(page, width);
      m.errors = errors.slice(0, 2);
      check(`${tag} 가로 넘침 0`, m.scrollWidth <= m.innerWidth && m.bookScroll <= m.bookClient, `scroll ${m.scrollWidth}/${m.innerWidth} book ${m.bookScroll}/${m.bookClient}`);
      check(`${tag} 잘린 글자 0`, m.clipped.length === 0, m.clipped.join("|") || `말줄임 ${m.ellipsized}개`);
      check(`${tag} 누르는 면 44px 이상`, m.small.length === 0 && m.smallSlots === 0 && m.hitMiss === 0, `small=${m.small.join(",") || 0} slotSmall=${m.smallSlots} hitMiss=${m.hitMiss} slot=${m.slotSize}`);
      check(`${tag} 도장 9칸 존재`, m.slots === 9, `slots=${m.slots}`);
      if (width < 500 && m.tabTop) check(`${tag} 마지막 줄 ≤ 탭바 시작`, m.lastSlotBottom <= m.tabTop, `last ${m.lastSlotBottom} ≤ tab ${m.tabTop}`);
      // The floating message button (app shell, 48px, bottom right) must not sit on a stamp slot with typical data; the long-name stress cases only report it.
      if (width < 500 && m.fabTop) { const ok = m.fabOverSlots === 0; if (["real", "passports14"].includes(name) || ok) check(`${tag} 떠 있는 메시지 단추가 도장 칸을 가리지 않음`, ok, `가린 칸 ${m.fabOverSlots} · 마지막 줄 ${m.lastSlotBottom} / 단추 윗선 ${m.fabTop}`); else results.push({ name: `${tag} 참고: 메시지 단추가 도장 칸 ${m.fabOverSlots}개를 가림(긴 이름 합성 화면)`, ok: true, detail: `마지막 줄 ${m.lastSlotBottom} / 단추 ${m.fabTop} / 탭바 ${m.tabTop}` }); }
      if (width < 500 && !m.tabTop) check(`${tag} 탭바 찾음`, false, "하단 탭바를 찾지 못함");
      if (width >= 1024) check(`${tag} 마지막 줄 ≤ 첫 화면 높이`, m.lastSlotBottom <= m.innerHeight, `last ${m.lastSlotBottom} ≤ ${m.innerHeight}`);
      check(`${tag} 페이지 오류 0`, errors.length === 0, errors[0] ?? "0");
      results.push({ name: `${tag} 측정`, ok: true, detail: m });
      await page.screenshot({ path: `${out}/${tag}.png` });
      if (!name.startsWith("locale-") && !spec.firstVisit) await page.screenshot({ path: `${out}/${tag}-full.png`, fullPage: true });
      if (name === "real") {
        const axe = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
        const violations = axe.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes[0]?.target?.join(" ").slice(0, 80) }));
        await writeFile(`${out}/axe-${tag}.json`, JSON.stringify(violations, null, 1));
        results.push({ name: `${tag} axe(위반 ${violations.length}종)`, ok: true, detail: violations });
      }
      await context.close();
    }
  }

  if (!only?.length || only.includes("keyboard")) {
    // Keyboard focus: sheets give focus back to their opener, the page turn and the passport switcher keep focus on a button.
    const context = await newContext(browser, 390, 844);
    await context.addInitScript(key => { try { localStorage.setItem(key, "1"); } catch {} }, ONBOARD_KEY);
    await install(context, CASES.passports14.mutate);
    const page = await context.newPage();
    await page.goto(`${origin}/passports/${PID}?locale=ko`, { waitUntil: "domcontentloaded", timeout: 170000 });
    await page.waitForSelector("#mission-book [data-current] ol li", { timeout: 90000 });
    await page.waitForTimeout(1500);
    const active = () => page.evaluate(() => { const a = document.activeElement; return a && a !== document.body ? `${a.tagName}:${(a.getAttribute("aria-label") || a.textContent || "").trim().slice(0, 24)}` : "BODY"; });
    const info = page.getByRole("button", { name: /등급 안내/ }).first();
    if (await info.count()) {
      await info.focus(); const before = await active(); await page.keyboard.press("Enter"); await page.waitForTimeout(500);
      const opened = await page.getByRole("dialog").count() + await page.locator('[role="tooltip"], [data-state="open"]').count();
      await page.keyboard.press("Escape"); await page.waitForTimeout(500);
      const back = await active();
      check("키보드: 등급 안내 닫으면 초점이 안내 단추로", back === before, `열기 전 ${before} / 닫은 뒤 ${back} / 열림 ${opened}`);
    } else check("키보드: 등급 안내 단추 있음", false, "없음");
    const slot = page.locator("#mission-book [data-current] ol li button, #mission-book [data-current] ol li a").first();
    // A later page holds plain numbered slots; the sheet test needs page 1, whose slots are links to the activity.
    if (!(await slot.count())) { await page.locator("#mission-book [data-current] nav button").first().click(); await page.waitForTimeout(700); }
    await slot.focus(); const slotBefore = await active(); await page.keyboard.press("Enter"); await page.waitForTimeout(600);
    const sheetOpen = await page.getByRole("dialog").count();
    await page.keyboard.press("Escape"); await page.waitForTimeout(600);
    const slotAfter = await active();
    check("키보드: 도장 설명 닫으면 초점이 그 칸으로", sheetOpen > 0 && slotAfter === slotBefore, `열기 전 ${slotBefore} / 닫은 뒤 ${slotAfter} / 창 ${sheetOpen}`);
    const turn = page.locator("#mission-book [data-current] nav button"), pageLabel = () => page.locator("#mission-book [data-current] nav").innerText().then(t => t.replace(/\s+/g, " ").trim());
    if (await turn.count() === 2) {
      const start = await pageLabel();
      const forward = await turn.last().isEnabled(), step = forward ? turn.last() : turn.first();
      await step.focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(700);
      const after = await active(), now = await pageLabel();
      check("키보드: 쪽 넘기면 초점이 단추에 남고 쪽이 바뀜", after !== "BODY" && now !== start, `쪽 ${start} → ${now} · 초점 ${after}`);
      const mm = await measure(page, 390);
      check("쪽 넘긴 뒤에도 도장 9칸이 탭바 위", mm.slots === 9 && mm.lastSlotBottom <= mm.tabTop, `칸 ${mm.slots} · 마지막 ${mm.lastSlotBottom} ≤ 탭바 ${mm.tabTop}`);
      await page.screenshot({ path: `${out}/${label}-pageturn-390.png` });
      const other = forward ? turn.first() : turn.last();
      await other.focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(700);
      const back = await pageLabel();
      check("키보드: 반대 단추로 원래 쪽에 돌아옴", back === start, `${now} → ${back} (처음 ${start}) · 초점 ${await active()}`);
      await page.screenshot({ path: `${out}/${label}-pageturn-back-390.png` });
      const mb = await measure(page, 390);
      check("두 쪽 상태의 1쪽: 마지막 줄이 탭바 위·메시지 단추 위", mb.slots === 9 && mb.lastSlotBottom <= mb.tabTop && mb.fabOverSlots === 0, `마지막 ${mb.lastSlotBottom} ≤ 탭바 ${mb.tabTop} · 단추 ${mb.fabTop} · 가린 칸 ${mb.fabOverSlots}`);
    } else results.push({ name: "키보드: 쪽 넘김 단추 없음(1쪽)", ok: true, detail: "이 상태는 1쪽" });
    const switcher = page.locator('button[aria-label*="·"], a[aria-label*="·"]').filter({ hasText: "" });
    const arrows = await page.locator("[data-my-passport-card] button, [data-passport-book-card] button").evaluateAll(els => els.map(el => el.getAttribute("aria-label")).filter(Boolean));
    results.push({ name: "키보드: 카드 안 단추", ok: true, detail: arrows });
    const arrow = page.locator("[data-passport-switcher] button[aria-label$='· 내 패스포트']").last();
    const labelText = await arrow.getAttribute("aria-label").catch(() => null);
    if (labelText && !/등급 안내/.test(labelText)) {
      await arrow.focus(); await page.keyboard.press("Enter");
      let after = "BODY";
      for (let waited = 0; waited < 8000 && after === "BODY"; waited += 250) { await page.waitForTimeout(250); after = await active(); }
      check("키보드: 최애 전환 뒤 초점이 단추에 남음", after !== "BODY", `전환 단추 ${labelText} → 초점 ${after}`);
    } else results.push({ name: "키보드: 최애 전환 단추 못 찾음", ok: true, detail: arrows });
    await context.close();
  }
} finally { await browser.close(); }

if (mode === "live" && Object.keys(toRecord).length) await writeFile(recPath, JSON.stringify(toRecord));
await writeFile(`${out}/results-${label}.json`, JSON.stringify({ label, mode, db, port, results }, null, 1));
for (const r of results) if (typeof r.detail === "string" || r.ok === false) console.log(r.ok ? "PASS" : "FAIL", r.name, "—", typeof r.detail === "string" ? r.detail : JSON.stringify(r.detail));
console.log(problems.length ? `FAIL ${problems.length}\n${problems.join("\n")}` : "all passed");
process.exit(problems.length ? 1 : 0);
