// MY 상단: 마일리지는 이름 아래 한 줄, 최애 바꾸기는 패스포트 제목 옆 메뉴, 두 칸은 위 정렬(FB-1129-MY-PASSPORT-B3).
import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { startHarness } from './server.mjs';

const harness = await startHarness();
let browser;
try {
  browser = await chromium.launch();
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 1000 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const nickname = '별빛따라걷는팬친구';
    await page.goto(`${harness.baseURL}/?view=my-passport-chips&nickname=${encodeURIComponent(nickname)}`);
    const heading = page.getByRole('heading', { name: `${nickname}님`, exact: true });
    await expect(heading).toBeVisible();
    await page.waitForSelector('[data-passport-slots]');
    await page.evaluate(() => document.fonts.ready);
    // 599px 이하는 선물·알림·설정이 줄 오른쪽을 차지해 긴 이름은 말줄임(DESIGN.md 'MY 상단'). 600px부터는 온전히 보인다.
    if (width >= 600) assert.ok(await heading.evaluate((element) => element.scrollWidth <= element.clientWidth));

    const geometry = await page.evaluate(() => {
      const rect = (selector, root = document) => root.querySelector(selector).getBoundingClientRect();
      const profile = document.querySelector('header:has(h1)');
      const stats = document.querySelector('[data-block="my-stats"]');
      const card = document.querySelector('[data-passport-book-body]').closest('section');
      const profileRect = profile.getBoundingClientRect();
      const book = rect('[data-my-passport-book]'), facts = rect('[data-passport-book-body] > div:last-child'), slots = rect('[data-passport-slots]');
      const title = rect('header h2', card), pick = rect('[data-fan-select-pill]', card), link = rect('header > a', card);
      return {
        statsInCard: Boolean(stats.closest('[data-fan-surface-card]')),
        statsBelowName: stats.getBoundingClientRect().top >= document.querySelector('h1').getBoundingClientRect().bottom - 1,
        alignedEdges: Math.abs(card.getBoundingClientRect().left - profileRect.left) <= 1 && Math.abs(card.getBoundingClientRect().right - profileRect.right) <= 1,
        profileGap: card.getBoundingClientRect().top - profileRect.bottom,
        pickBesideTitle: pick.left >= title.right && pick.right <= link.left && Math.abs((pick.top + pick.bottom) / 2 - (title.top + title.bottom) / 2) <= 1,
        bookBottom: book.bottom, factsTop: facts.top, bookTop: book.top, slotsGap: slots.top - book.bottom, factsBelowBook: facts.top - book.bottom,
        pageWidth: document.documentElement.scrollWidth,
        cardBottom: card.getBoundingClientRect().bottom,
      };
    });
    assert.equal(geometry.statsInCard, false);
    assert.ok(geometry.statsBelowName && geometry.alignedEdges && geometry.pickBesideTitle);
    assert.equal(geometry.profileGap, 8);
    assert.equal(geometry.pageWidth, width);
    if (width >= 1024) {
      assert.ok(Math.abs(geometry.factsTop - geometry.bookTop) <= 1, '활동 기록은 그림과 같은 줄 위에서 시작한다');
      assert.equal(geometry.slotsGap, 16);
      assert.ok(geometry.cardBottom <= page.viewportSize().height);
    } else {
      assert.equal(geometry.factsBelowBook, 16);
      assert.ok(geometry.bookBottom <= 844);
    }

    const pick = page.locator('[data-fan-select-pill]');
    await pick.click();
    await expect(page.getByRole('menuitemradio')).toHaveCount(15);
    const target = page.getByRole('menuitemradio').nth(1);
    const name = (await target.innerText()).trim();
    await target.click();
    await expect(pick).toContainText(name);
    await expect(page.locator('[data-my-passport-book]')).toHaveAccessibleName(`${name} · 자세히 보기`);
    await expect(page.getByRole('heading', { name: `${name} 팬 활동 기록` })).toBeVisible();
    await expect(pick).toBeFocused();
    await expect(page.getByRole('link', { name: '자세히 보기', exact: true })).toHaveAttribute('href', '/passports?locale=ko');

    await page.goto(`${harness.baseURL}/?view=my-passport-chips&passports=1`);
    await page.waitForSelector('[data-passport-slots]');
    await expect(page.locator('[data-fan-select-pill]')).toHaveCount(0);
    assert.deepEqual(errors, []);
    console.log(width, geometry);
    await page.close();
  }
} finally {
  await browser?.close();
  await harness.server.close();
}
