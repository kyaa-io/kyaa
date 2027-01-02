import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";

// Run with a local fan storage state, CHEMI_TAB=true and KYAA_GOODS_MENU
// on for /my, off for /benefits. Use the local test creator's passport.
const { MY_TEST_URL, MY_STORAGE_STATE, MY_LIST_PATH = "/my" } = process.env;
for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`${MY_LIST_PATH} restores mission links at ${viewport.width}`, {
    skip: !MY_TEST_URL || !MY_STORAGE_STATE,
  }, async () => {
    const origin = new URL(MY_TEST_URL);
    assert.ok(["localhost", "127.0.0.1"].includes(origin.hostname));
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport, storageState: MY_STORAGE_STATE });
      const listUrl = new URL(`${MY_LIST_PATH}?locale=ko`, origin).href;
      await page.goto(listUrl);
      for (const key of ["share", "comment", "chemi"]) {
        if (key === "chemi") {
          // Keep the real local fan page for share and comment. Only Chemi requires a different favorite.
          await page.route("**/api/me/summary**", async route => {
            const response = await route.fetch();
            await route.fulfill({ response, body: (await response.text()).replaceAll("local-test-creator", "elina") });
          });
          await page.goto(listUrl);
        }
        const link = page.locator(`li[data-mission="${key}"]:visible a`).first();
        await link.waitFor();
        await page.evaluate(() => document.fonts.ready);
        // Sections that load above the link after the click move it to another
        // scrollY while it stays put on screen, so compare a settled list.
        await page.evaluate(() => new Promise(resolve => {
          let timer = setTimeout(resolve, 1500);
          new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(resolve, 1500); }).observe(document.body);
        }));
        await link.evaluate(node => node.scrollIntoView({ block: "center" }));
        // A late section can move the link while Playwright waits for it to
        // settle. Compare against the actual click, not the earlier scroll.
        await page.evaluate(() => {
          sessionStorage.removeItem("mission-click-y");
          document.addEventListener("click", () => {
            sessionStorage.setItem("mission-click-y", String(window.scrollY));
          }, { capture: true, once: true });
        });
        await link.click();
        const before = await page.evaluate(() => Number(sessionStorage.getItem("mission-click-y")));
        assert.ok(before > 0);
        await page.waitForURL(url => url.pathname === (key === "chemi" ? "/chemi" : "/local-test-creator"));
        if (key === "share") await page.getByRole("dialog").waitFor();
        await page.waitForTimeout(1800);
        assert.equal(await page.getByText("페이지를 찾을 수 없어요", { exact: false }).count(), 0);
        await page.goBack();
        await page.waitForURL(url => url.pathname === MY_LIST_PATH);
        await link.waitFor();
        // Include late stamp/history requests and the end of the temporary height reservation.
        await page.waitForTimeout(5200);
        const after = await page.evaluate(() => window.scrollY);
        console.log(viewport.width, key, before, after);
        assert.ok(Math.abs(after - before) <= 8, `${key}: ${before} → ${after}`);

        if (key === "comment") {
          // Forward leaves without a click on the list. The old return must
          // not override the browser's new position on the second Back.
          await page.mouse.move(180, 350);
          await page.mouse.wheel(0, 500);
          await page.waitForFunction(y => window.scrollY > y + 100, after);
          await page.waitForFunction(() => history.state?.listPosition?.y === window.scrollY);
          const moved = await page.evaluate(() => window.scrollY);
          await page.goForward();
          await page.waitForURL(url => url.pathname === "/local-test-creator");
          await page.goBack();
          await page.waitForURL(url => url.pathname === MY_LIST_PATH);
          await link.waitFor();
          await page.waitForTimeout(1800);
          const returned = await page.evaluate(() => window.scrollY);
          console.log(viewport.width, "forward/back", moved, returned);
          assert.ok(Math.abs(returned - moved) <= 8, `second return: ${moved} → ${returned}`);
        }
      }
    } finally {
      await browser.close();
    }
  });
}
