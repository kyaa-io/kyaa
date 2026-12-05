import { expect, test } from "@playwright/test";

test("keeps the shared header across Chemi tabs and main navigation", async ({ page }) => {
  const response = await page.goto("/chemi?tab=growth&locale=ko");
  test.skip(response?.status() === 404 && process.env.CHEMI_TAB !== "true", "Chemi is disabled");
  expect(response?.ok()).toBe(true);

  const header = page.locator("[data-fan-site-header]");
  await expect(header).toHaveCount(1);
  const initialHeader = await header.elementHandle();
  if (!initialHeader) throw new Error("Shared header did not render");

  const assertSameHeader = async () => {
    await expect(header).toHaveCount(1);
    expect(await initialHeader.evaluate((node) => node === document.querySelector("[data-fan-site-header]"))).toBe(true);
  };

  const tabs = page.locator("#chemi-main > nav a");
  await expect(tabs.nth(1)).toHaveAttribute("aria-current", "page");
  const routeRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/chemi" &&
        (request.isNavigationRequest() || request.headers().rsc === "1")) {
      routeRequests.push(request.url());
    }
  });
  const historyLength = await page.evaluate(() => history.length);
  for (const index of [0, 1]) {
    await tabs.nth(index).click();
    await expect(tabs.nth(index)).toHaveAttribute("aria-current", "page");
    expect(new URL(page.url()).searchParams.get("tab")).toBe(index === 1 ? "growth" : null);
    await assertSameHeader();
  }
  expect(routeRequests).toEqual([]);
  expect(await page.evaluate(() => history.length)).toBe(historyLength);

  for (const id of ["home", "community", "favorites", "my", "chemi"]) {
    const item = page.locator(`[data-fan-navigation-id="${id}"]:visible`).first();
    const href = await item.getAttribute("href");
    expect(href).toBeTruthy();
    const destination = new URL(href!, page.url());
    await item.press("Enter");
    await expect(page).toHaveURL((url) => url.pathname === destination.pathname);
    await expect(item).toHaveAttribute("aria-current", "page");
    await assertSameHeader();
  }
});
