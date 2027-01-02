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
      // Only the favorite slug changes. The local fixture has no Chemi creator.
      await page.route("**/api/me/summary**", async route => {
        const response = await route.fetch();
        await route.fulfill({ response, body: (await response.text()).replaceAll("local-test-creator", "elina") });
      });
      await page.goto(new URL(`${MY_LIST_PATH}?locale=ko`, origin).href);
      for (const key of ["chemi", "share", "comment"]) {
        const link = page.locator(`li[data-mission="${key}"]:visible a`).first();
        await link.waitFor();
        await page.evaluate(() => document.fonts.ready);
        await link.evaluate(node => node.scrollIntoView({ block: "center" }));
        const before = await page.evaluate(() => window.scrollY);
        assert.ok(before > 0);
        await link.click();
        await page.waitForURL(url => url.pathname === (key === "chemi" ? "/chemi" : "/elina"));
        await page.waitForTimeout(1800);
        await page.goBack();
        await page.waitForURL(url => url.pathname === MY_LIST_PATH);
        await link.waitFor();
        // Include late stamp/history requests and the end of the temporary height reservation.
        await page.waitForTimeout(5200);
        const after = await page.evaluate(() => window.scrollY);
        console.log(viewport.width, key, before, after);
        assert.ok(Math.abs(after - before) <= 8, `${key}: ${before} → ${after}`);
      }
    } finally {
      await browser.close();
    }
  });
}
