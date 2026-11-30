import { expect, test } from "@playwright/test";
import { findHangulLeaks } from "./scan.mjs";

// 홈·공지·숏폼·팬페이지·덕질·케미·MY 를 한국어가 아닌 언어로 열어, 표식 없는 한글이 하나라도 있으면 실패한다.
// 데이터는 fixture-rest 의 예시다(영어 읽기에도 한글 이름·캡션·공지 제목이 섞인 상태). 로그인 뒤 화면은 보지 않는다.
// 메모리가 빠듯한 장비는 HANGUL_PAGES(쉼표)로 나눠 돌리고 사이에 서버를 다시 켠다.
const ALL_PAGES = [
  "/", "/notices", "/notices/kyaa-wave-bloomingbit-1029", "/shorts", "/c/changha", "/notifications",
  // 덕질(지갑·활동)·MY 는 로그인 전 화면까지.
  "/my", "/my/wallet", "/my/activity",
  "/chemi", "/chemi/saju", "/chemi/fortune", "/chemi/star", "/chemi/tarot",
];
const PAGES = process.env.HANGUL_PAGES ? process.env.HANGUL_PAGES.split(",") : ALL_PAGES;
const LOCALES = (process.env.HANGUL_LOCALES || "en,ja,zh-Hans,zh-Hant").split(",");
const WIDTHS = (process.env.HANGUL_WIDTHS || "390,1440").split(",").map(Number);

for (const width of WIDTHS) {
  for (const locale of LOCALES) {
    test(`no unmarked Hangul at ${width}px in ${locale}`, async ({ browser, baseURL }) => {
      // 서비스 워커를 막는다: 서버가 잠깐 꺼지면 오프라인 화면이 대신 열려 다른 화면을 검사하게 된다.
      const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 960 }, baseURL, serviceWorkers: "block" });
      // 외부 요청은 막는다(영상·글꼴·로그인 SDK).
      await context.route("**/*", (route) => ["localhost", "127.0.0.1"].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
      const page = await context.newPage();
      const found: string[] = [];
      for (const path of PAGES) {
        // next dev 는 메모리 한도에 가까우면 스스로 다시 켠다. 그때의 접속 거절만 기다렸다 다시 연다.
        let status = 0;
        await expect(async () => { status = (await page.goto(`${path}?locale=${locale}`, { waitUntil: "domcontentloaded", timeout: 180_000 }))?.status() ?? 0; }).toPass({ timeout: 200_000, intervals: [3_000] });
        // 없는 화면·오류 화면이 '한글 없음'으로 통과하지 않게 한다.
        expect(status, path).toBeLessThan(400);
        await expect(page.locator("main").first()).toBeVisible({ timeout: 60_000 });
        // 늦게 그려지는 구역(스트리밍 공지·숏폼, 클라이언트 조회)을 기다린다.
        for (let y = 0; y < 8; y++) { await page.mouse.wheel(0, 900); await page.waitForTimeout(150); }
        await page.waitForTimeout(1_500);
        for (const leak of await page.evaluate(findHangulLeaks)) found.push(`${path} ${leak.kind} <${leak.at}> ${leak.text}`);
      }
      await context.close();
      expect(found, found.join("\n")).toEqual([]);
    });
  }
}

test("the check fails on one fake Korean line", async ({ page }) => {
  await page.setContent('<main><p>Hello</p><p>가짜 위반</p></main>');
  expect(await page.evaluate(findHangulLeaks)).toEqual([expect.objectContaining({ kind: "text", text: "가짜 위반" })]);
});
