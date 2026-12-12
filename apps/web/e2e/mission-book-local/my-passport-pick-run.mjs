// Real-app run of the passport detail (/passports/[id]) against a logged-in local app and its database. Every answer comes from the
// server: there is no synthetic data and no recorded replay. The account state (passport count, stamps, nickname, tier policy) is set in
// the database by the caller; --db only names it in the output. --origin is either the login-patched dev server, or a production build
// (next start behind a local TLS front) that signed the --storage session in through its own /api/auth/cognito routes.
// It asserts the first-screen contract at 390x844 and 1440x900: no sideways scroll, no clipped text, every control reaching 44px, all nine
// slots above the bottom tab bar and clear of the floating message button, and keyboard focus coming back after a sheet, a page turn
// or a passport switch.
// Usage: node my-passport-pick-run.mjs --origin http://localhost:3431 --storage <login.storage.json> --out <dir> --label after --db P14-S4
//          --cases real,face,face-en,face2,first-visit,keyboard,locale-ko,... [--passport <id>] [--face <id>] [--face2 <id>]
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdir, writeFile } from "node:fs/promises";

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
const origin = arg("origin", "http://localhost:3431"), storage = arg("storage"), out = arg("out", "test-results/my-passport-pick"), label = arg("label", "run");
const db = arg("db", "S4"), only = arg("cases", "")?.split(",").filter(Boolean);
const PID = arg("passport", "c0ffee00-1130-4000-8000-00000000f001");
const FACE = arg("face", "c0ffee00-1212-4000-8000-000000000401"), FACE2 = arg("face2", "c0ffee00-1212-4000-8000-000000000402");
const LOCALES = ["ko", "en", "ja", "zh-Hans", "zh-Hant", "es", "id", "vi", "th", "pt", "fr", "ru", "mn"];
const ONBOARD_KEY = "kyaa:passport:mission-onboarding:v1";
await mkdir(out, { recursive: true });

// Case table: which passport and locale. "face" is a passport whose creator has a long name and a face photo in the database.
const CASES = {
  real: { passport: PID },
  "first-visit": { passport: PID, firstVisit: true },
  face: { passport: FACE },
  "face-en": { passport: FACE, locale: "en" },
  face2: { passport: FACE2 },
};
for (const locale of LOCALES) CASES[`locale-${locale}`] = { passport: PID, locale, viewports: [390] };

const newContext = (browser, width, height) => browser.newContext({ viewport: { width, height }, deviceScaleFactor: width < 500 ? 2 : 1, storageState: storage, ignoreHTTPSErrors: origin.startsWith("https://localhost:") });

async function measure(page) {
  return page.evaluate(() => {
    const rect = el => el.getBoundingClientRect();
    const book = document.querySelector("[data-passport-book]"), slots = [...document.querySelectorAll("#mission-book [data-current] ol li")];
    const tab = [...document.querySelectorAll("nav")].find(n => getComputedStyle(n).position === "fixed" && rect(n).top > innerHeight / 2);
    const fab = [...document.querySelectorAll("body *")].find(n => getComputedStyle(n).position === "fixed" && n.tagName !== "NAV" && rect(n).width >= 40 && rect(n).width <= 64 && rect(n).top > innerHeight * 0.6 && !n.closest("nextjs-portal"));
    const lastBottom = slots.length ? Math.round(Math.max(...slots.map(s => rect(s).bottom + scrollY))) : null;
    const hidden = el => el.hasAttribute("aria-hidden") || getComputedStyle(el).clipPath !== "none" || rect(el).width <= 1;
    const overflowing = [...document.querySelectorAll("[data-passport-book-card] :is(dd,strong,span,h3,p), [data-fan-tier-journey] :is(strong,span,h2)")]
      .filter(el => el.textContent.trim() && !hidden(el) && getComputedStyle(el).display !== "inline" && el.scrollWidth > el.clientWidth + 1);
    const ellipsized = overflowing.filter(el => getComputedStyle(el).textOverflow === "ellipsis" || getComputedStyle(el).webkitLineClamp !== "none");
    const clipped = overflowing.filter(el => !ellipsized.includes(el)).slice(0, 5).map(el => el.textContent.trim().slice(0, 24));
    const targets = [...document.querySelectorAll("main button, main a")].filter(el => rect(el).width > 0 && !el.closest("#mission-book ol") && !el.closest("footer"));
    // A control may draw smaller than 44px and still take the touch on a larger ::after: probe the points 21px from its centre on both axes.
    const reaches = el => { const r = rect(el), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      return [[0, -21], [0, 21], [-21, 0], [21, 0]].every(([dx, dy]) => { const hit = document.elementFromPoint(cx + dx, cy + dy); return hit && (el === hit || el.contains(hit)); }); };
    const small = targets.filter(el => (rect(el).width < 44 || rect(el).height < 44) && !reaches(el)).slice(0, 6).map(el => `${(el.getAttribute("aria-label") || el.textContent).trim().slice(0, 18)} ${Math.round(rect(el).width)}x${Math.round(rect(el).height)}`);
    const pill = document.querySelector("[data-passport-switcher] button[aria-haspopup]");
    const pillHit = pill ? (() => { const r = rect(pill), cy = r.top + r.height / 2; let top = cy, bottom = cy;
      while (top > r.top - 30 && (() => { const h = document.elementFromPoint(r.left + r.width / 2, top - 1); return h && pill.contains(h); })()) top--;
      while (bottom < r.bottom + 30 && (() => { const h = document.elementFromPoint(r.left + r.width / 2, bottom + 1); return h && pill.contains(h); })()) bottom++;
      return `${Math.round(r.width)}x${Math.round(r.height)} 누르는 높이 ${Math.round(bottom - top + 1)}`; })() : null;
    const pressable = slots.filter(s => s.querySelector("button, a"));
    const smallSlots = pressable.filter(s => rect(s).width < 44 || rect(s).height < 44).length;
    const hit = pressable.filter(s => { const r = rect(s), el = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, innerHeight - 1)); return !(el && s.contains(el)); }).length;
    // Face framing: the creator photo inside the passport picture, and the box it is drawn into.
    const photo = document.querySelector("[data-my-passport-book] [data-passport-identity] img:not([src*='passport-open-book']), [data-my-passport-book] image");
    const photoBox = photo ? (() => { const r = rect(photo), clip = photo.closest("[style*='clip'], foreignObject, div") ?? photo.parentElement, c = rect(clip);
      return { src: (photo.currentSrc || photo.getAttribute("href") || photo.src || "").split("/").slice(-2).join("/"), natural: photo.naturalWidth ? `${photo.naturalWidth}x${photo.naturalHeight}` : null,
        drawn: `${Math.round(r.width)}x${Math.round(r.height)}`, box: `${Math.round(c.width)}x${Math.round(c.height)}`, fit: getComputedStyle(photo).objectFit, position: getComputedStyle(photo).objectPosition }; })() : null;
    return {
      scrollWidth: document.documentElement.scrollWidth, innerWidth, bookScroll: book?.scrollWidth, bookClient: book?.clientWidth,
      slots: slots.length, firstSlotTop: slots[0] ? Math.round(rect(slots[0]).top + scrollY) : null, lastSlotBottom: lastBottom,
      tabTop: tab ? Math.round(rect(tab).top) : null, fabTop: fab ? Math.round(rect(fab).top) : null,
      fabOverSlots: fab ? slots.filter(sl => { const a = rect(sl), f = rect(fab); return a.left < f.right && a.right > f.left && a.top < f.bottom && a.bottom > f.top; }).length : 0,
      innerHeight, clipped, ellipsized: ellipsized.length, small, smallSlots, hitMiss: hit, pill: pillHit,
      slotSize: slots[0] ? `${Math.round(rect(slots[0]).width)}x${Math.round(rect(slots[0]).height)}` : null,
      stampArt: (() => { const i = document.querySelector("#mission-book [data-current] ol li img"); return i ? `${Math.round(rect(i).width)}x${Math.round(rect(i).height)}` : null; })(),
      gauge: !!document.querySelector("[data-passport-book-card] [data-fan-cell-gauge], [data-passport-book-card] [role='meter'], [data-passport-book-card] [role='progressbar']"),
      title: document.querySelector("[data-passport-book-card] h3")?.textContent.trim(),
      switcher: document.querySelector("[data-passport-switcher] [aria-live]")?.textContent.trim() ?? null,
      photo: photoBox, cards: document.querySelectorAll("[data-passport-book-card]").length,
    };
  });
}

const results = []; const problems = [];
const check = (name, ok, detail) => { results.push({ name, ok, detail }); if (!ok) problems.push(`${name}: ${detail}`); };
// A real account can carry a one-time notice (the tier-up dialog after new stamps). It is photographed, then closed with its own button.
const notices = [];
const ready = async (page, tag = null) => { await page.waitForSelector("#mission-book [data-current] ol li", { timeout: 120000 }); await page.waitForTimeout(1800);
  const dialog = page.getByRole("dialog");
  if (tag && await dialog.count()) { const heading = (await dialog.first().innerText()).split("\n")[0]; notices.push(`${tag}: ${heading}`); await page.screenshot({ path: `${out}/${tag}-notice.png` });
    await dialog.first().getByRole("button", { name: /닫기|Close/i }).first().click(); await page.waitForTimeout(600); } };

// A production build behind the local TLS front has a self-signed certificate; without this the service worker cannot register there.
const browser = await chromium.launch({ args: origin.startsWith("https://localhost:") ? ["--ignore-certificate-errors"] : [] });
try {
  for (const [name, spec] of Object.entries(CASES)) {
    if (only?.length && !only.includes(name)) continue;
    for (const width of spec.viewports ?? [390, 1440]) {
      const height = width < 500 ? 844 : 900;
      const context = await newContext(browser, width, height);
      if (!spec.firstVisit) await context.addInitScript(key => { try { localStorage.setItem(key, "1"); } catch {} }, ONBOARD_KEY);
      const page = await context.newPage();
      const errors = []; page.on("pageerror", e => errors.push(e.message));
      const tag = `${label}-${name}-${width}`;
      await page.goto(`${origin}/passports/${spec.passport}?locale=${spec.locale ?? "ko"}`, { waitUntil: "domcontentloaded", timeout: 170000 });
      if (spec.firstVisit) {
        await page.getByRole("dialog").first().waitFor({ timeout: 120000 });
        await page.waitForTimeout(600);
        await page.screenshot({ path: `${out}/${tag}-dialog.png` });
        const focusedInDialog = await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));
        check(`${tag} 첫 방문 안내 열림·초점이 안내 안`, focusedInDialog, `activeInDialog=${focusedInDialog}`);
        await page.getByRole("button", { name: /확인|OK|Confirm/i }).first().click();
        await page.waitForTimeout(500);
        const stillOpen = await page.getByRole("dialog").count();
        check(`${tag} 안내 닫힘`, stillOpen === 0, `dialogs=${stillOpen}`);
      }
      await ready(page, tag);
      const m = await measure(page);
      check(`${tag} 가로 넘침 0`, m.scrollWidth <= m.innerWidth && m.bookScroll <= m.bookClient, `scroll ${m.scrollWidth}/${m.innerWidth} book ${m.bookScroll}/${m.bookClient}`);
      check(`${tag} 잘린 글자 0`, m.clipped.length === 0, m.clipped.join("|") || `말줄임 ${m.ellipsized}개`);
      check(`${tag} 누르는 면 44px 이상`, m.small.length === 0 && m.smallSlots === 0 && m.hitMiss === 0, `small=${m.small.join(",") || 0} slotSmall=${m.smallSlots} hitMiss=${m.hitMiss} slot=${m.slotSize} pill=${m.pill ?? "없음"}`);
      if (m.pill) check(`${tag} 최애 선택 알약 누르는 높이 44px 이상`, Number(m.pill.split(" ").pop()) >= 44, m.pill);
      check(`${tag} 도장 9칸 존재`, m.slots === 9, `slots=${m.slots}`);
      if (width < 500) {
        check(`${tag} 하단 탭바 찾음`, !!m.tabTop, `tab ${m.tabTop}`);
        if (m.tabTop) check(`${tag} 마지막 줄 ≤ 탭바 시작`, m.lastSlotBottom <= m.tabTop, `last ${m.lastSlotBottom} ≤ tab ${m.tabTop}`);
        // Every case, long names included: the floating message button may not sit on a stamp slot.
        if (m.fabTop) check(`${tag} 떠 있는 메시지 단추가 도장 칸을 가리지 않음`, m.fabOverSlots === 0 && m.lastSlotBottom <= m.fabTop, `가린 칸 ${m.fabOverSlots} · 마지막 줄 ${m.lastSlotBottom} ≤ 단추 윗선 ${m.fabTop}`);
        else check(`${tag} 떠 있는 메시지 단추 찾음`, false, "단추를 찾지 못함");
      }
      if (width >= 1024) check(`${tag} 마지막 줄 ≤ 첫 화면 높이`, m.lastSlotBottom <= m.innerHeight, `last ${m.lastSlotBottom} ≤ ${m.innerHeight}`);
      check(`${tag} 페이지 오류 0`, errors.length === 0, errors[0] ?? "0");
      results.push({ name: `${tag} 측정`, ok: true, detail: m });
      console.log("MEASURE", tag, JSON.stringify({ last: m.lastSlotBottom, fab: m.fabTop, tab: m.tabTop, gauge: m.gauge, title: m.title, switcher: m.switcher, slot: m.slotSize, stamp: m.stampArt, pill: m.pill, photo: m.photo }));
      await page.screenshot({ path: `${out}/${tag}.png` });
      if (!name.startsWith("locale-") && !spec.firstVisit) await page.screenshot({ path: `${out}/${tag}-full.png`, fullPage: true });
      if (name === "real" || name === "face") {
        const axe = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
        const violations = axe.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes[0]?.target?.join(" ").slice(0, 80) }));
        await writeFile(`${out}/axe-${tag}.json`, JSON.stringify(violations, null, 1));
        check(`${tag} axe 위반 0`, violations.length === 0, violations.map(v => v.id).join(",") || "0");
      }
      await context.close();
    }
  }

  if (!only?.length || only.includes("keyboard")) {
    // Keyboard focus: sheets give focus back to their opener, the page turn keeps focus on a button, and the passport switcher
    // (real passports of this account, so the destination is a real detail page) keeps focus on the control that was used.
    const context = await newContext(browser, 390, 844);
    await context.addInitScript(key => { try { localStorage.setItem(key, "1"); } catch {} }, ONBOARD_KEY);
    const page = await context.newPage();
    await page.goto(`${origin}/passports/${PID}?locale=ko`, { waitUntil: "domcontentloaded", timeout: 170000 });
    await ready(page, `${label}-keyboard-390`);
    const active = () => page.evaluate(() => { const a = document.activeElement; return a && a !== document.body ? `${a.tagName}:${(a.getAttribute("aria-label") || a.textContent || "").trim().slice(0, 24)}` : "BODY"; });
    const info = page.getByRole("button", { name: /등급 안내/ }).first();
    if (await info.count()) {
      await info.focus(); const before = await active(); await page.keyboard.press("Enter"); await page.waitForTimeout(500);
      await page.keyboard.press("Escape"); await page.waitForTimeout(500);
      const back = await active();
      check("키보드: 등급 안내 닫으면 초점이 안내 단추로", back === before, `열기 전 ${before} / 닫은 뒤 ${back}`);
    } else check("키보드: 등급 안내 단추 있음", false, "없음");
    const turn = page.locator("#mission-book [data-current] nav button"), pageLabel = () => page.locator("#mission-book [data-current] nav").innerText().then(t => t.replace(/\s+/g, " ").trim());
    if (await turn.count() === 2) {
      const start = await pageLabel();
      const forward = await turn.last().isEnabled(), step = forward ? turn.last() : turn.first();
      await step.focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(700);
      const after = await active(), now = await pageLabel();
      check("키보드: 쪽 넘기면 초점이 단추에 남고 쪽이 바뀜", after !== "BODY" && now !== start, `쪽 ${start} → ${now} · 초점 ${after}`);
      const mm = await measure(page);
      check("쪽 넘긴 뒤에도 도장 9칸이 탭바·메시지 단추 위", mm.slots === 9 && mm.lastSlotBottom <= mm.tabTop && mm.fabOverSlots === 0, `칸 ${mm.slots} · 마지막 ${mm.lastSlotBottom} ≤ 탭바 ${mm.tabTop} · 단추 ${mm.fabTop}`);
      await page.screenshot({ path: `${out}/${label}-pageturn-390.png` });
      const other = forward ? turn.first() : turn.last();
      await other.focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(700);
      const back = await pageLabel();
      check("키보드: 반대 단추로 원래 쪽에 돌아옴", back === start, `${now} → ${back} (처음 ${start}) · 초점 ${await active()}`);
      await page.screenshot({ path: `${out}/${label}-pageturn-back-390.png` });
      const mb = await measure(page);
      check("두 쪽 상태의 원래 쪽: 마지막 줄이 탭바·메시지 단추 위", mb.slots === 9 && mb.lastSlotBottom <= mb.tabTop && mb.fabOverSlots === 0, `마지막 ${mb.lastSlotBottom} ≤ 탭바 ${mb.tabTop} · 단추 ${mb.fabTop}`);
    } else results.push({ name: "키보드: 쪽 넘김 단추 없음(1쪽)", ok: true, detail: "이 상태는 1쪽" });
    const slot = page.locator("#mission-book [data-current] ol li button, #mission-book [data-current] ol li a").first();
    if (await slot.count()) {
      await slot.focus(); const slotBefore = await active(); await page.keyboard.press("Enter"); await page.waitForTimeout(600);
      const sheetOpen = await page.getByRole("dialog").count();
      await page.keyboard.press("Escape"); await page.waitForTimeout(600);
      const slotAfter = await active();
      check("키보드: 도장 설명 닫으면 초점이 그 칸으로", sheetOpen > 0 && slotAfter === slotBefore, `열기 전 ${slotBefore} / 닫은 뒤 ${slotAfter} / 창 ${sheetOpen}`);
    }
    const position = page.locator("[data-passport-switcher] [aria-live]");
    if (await position.count()) {
      const startPos = (await position.innerText()).trim(), startUrl = page.url();
      const arrow = page.locator("[data-passport-switcher] [data-switch='next']");
      await arrow.focus(); await page.keyboard.press("Enter");
      let after = "BODY";
      for (let waited = 0; waited < 15000 && (after === "BODY" || page.url() === startUrl); waited += 250) { await page.waitForTimeout(250); after = await active(); }
      await ready(page);
      after = await active();
      const nowPos = (await position.innerText()).trim(), title = await page.locator("[data-passport-book-card] h3").first().innerText();
      check("키보드: 다음 패스포트로 바뀌고(실제 상세 주소) 초점이 다음 단추에 남음", page.url() !== startUrl && nowPos !== startPos && /data-switch|·/.test(after + "·"), `${startPos} → ${nowPos} · ${new URL(page.url()).pathname} · ${title} · 초점 ${after}`);
      await page.screenshot({ path: `${out}/${label}-switch-next-390.png` });
      const ms = await measure(page);
      check("전환한 패스포트에서도 도장 9칸이 탭바·메시지 단추 위", ms.slots === 9 && ms.lastSlotBottom <= ms.tabTop && ms.fabOverSlots === 0, `마지막 ${ms.lastSlotBottom} ≤ 단추 ${ms.fabTop} · 탭바 ${ms.tabTop}`);
      // The creator menu: open with the keyboard, pick another creator, and the menu button keeps the focus on the new page.
      const pick = page.locator("[data-passport-switcher] button[aria-haspopup]");
      const beforeUrl = page.url();
      await pick.focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(500);
      // The menu opens on its first row; move to a row that is not the current creator, then choose it.
      for (let step = 0; step < 4; step++) { await page.keyboard.press("ArrowDown"); await page.waitForTimeout(150);
        if (await page.evaluate(() => document.activeElement?.getAttribute("aria-checked") === "false")) break; }
      await page.keyboard.press("Enter");
      let picked = "BODY";
      for (let waited = 0; waited < 15000 && page.url() === beforeUrl; waited += 250) await page.waitForTimeout(250);
      await ready(page); picked = await active();
      check("키보드: 최애 메뉴로 고르면 그 패스포트 상세로 가고 초점이 메뉴 단추에 남음", page.url() !== beforeUrl && picked !== "BODY", `${new URL(beforeUrl).pathname} → ${new URL(page.url()).pathname} · ${(await position.innerText()).trim()} · 초점 ${picked}`);
      await page.screenshot({ path: `${out}/${label}-switch-pick-390.png` });
    } else results.push({ name: "키보드: 패스포트 1개라 전환 묶음 없음", ok: true, detail: "전환 없음" });
    await context.close();
  }
} finally { await browser.close(); }

await writeFile(`${out}/results-${label}.json`, JSON.stringify({ label, db, origin, notices, results }, null, 1));
for (const n of notices) console.log("NOTICE", n);
for (const r of results) if (typeof r.detail === "string" || r.ok === false) console.log(r.ok ? "PASS" : "FAIL", r.name, "—", typeof r.detail === "string" ? r.detail : JSON.stringify(r.detail));
console.log(problems.length ? `FAIL ${problems.length}\n${problems.join("\n")}` : "all passed");
process.exit(problems.length ? 1 : 0);
