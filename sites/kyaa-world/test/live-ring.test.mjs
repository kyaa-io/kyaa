// The Live dot's ring goes out once when the figures connect. A real browser with the shipped page: only the answers
// from kyaa.io and the explorer are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname } from 'node:path';

const chromium = await import('playwright').then((playwright) => playwright.chromium, () => null);
const skip = !chromium || !existsSync(chromium.executablePath()) ? 'no Playwright Chromium here' : false;

const site = new URL('..', import.meta.url);
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const json = (body) => ({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
const dashboard = () => ({ onchain: { state: 'available', asOf: new Date().toISOString(), blockTimestamp: new Date().toISOString(),
  proof: { blockNumber: '45200000', hubAddress: '0xbd9991A26D0A0Bf744ECdB8Ad4F59f60a9132956' },
  metrics: { lifecycleTransactions: 27414, uniqueActiveWallets: 7413, passportCredentials: 750 } } });

// With `holdBlock` the page is left connected, its first block unanswered until `release`.
async function open(t, reducedMotion, { holdBlock = false } = {}) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion });
  let block = 45200000;
  let release;
  const gate = new Promise((done) => { release = done; });
  if (!holdBlock) release();
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== 'kyaa.test') {
      if (url.search.includes('eth_block_number')) await gate;
      return route.fulfill(json(url.search.includes('eth_block_number') ? { result: `0x${(block += 1).toString(16)}` } : { result: [], items: [], next_page_params: null }));
    }
    if (url.pathname === '/api/live-dashboard') return route.fulfill(json(dashboard()));
    const path = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const body = await readFile(new URL(path, site)).catch(() => null);
    return route.fulfill(body ? { contentType: types[extname(path)], body } : { status: 404 });
  });
  // Counts every ring as it starts, and holds it long enough to be interrupted on a busy machine.
  await page.addInitScript(() => {
    window.rings = 0;
    document.addEventListener('animationstart', (event) => { if (event.animationName === 'beacon') window.rings += 1; }, true);
    document.addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: '.live__dot i { animation-duration: 30s !important; }' })));
  });
  const asked = holdBlock && page.waitForRequest(/eth_block_number/);
  await page.goto('http://kyaa.test/');
  await page.locator('#stats[data-state="live"]').waitFor();
  await page.locator('.stats__tiles').scrollIntoViewIfNeeded();
  if (holdBlock) await asked;
  else await page.locator('#stats-block:not([data-empty])').waitFor();
  return Object.assign(page, { release });
}

// Long enough for a ring that would come back to have started.
const settle = (page) => page.evaluate(() => new Promise((done) => setTimeout(done, 500)));
const rings = (page) => page.evaluate(() => window.rings);

test('a ring stopped by Pause does not go out again on Resume', { skip }, async (t) => {
  const page = await open(t, 'no-preference');
  await page.waitForFunction(() => window.rings === 1);
  await page.locator('.stats__pause').press('Enter');
  await settle(page);
  await page.locator('.stats__pause').press('Enter');
  await page.locator('#stats-block:not([data-empty])').waitFor();
  await settle(page);
  assert.equal(await rings(page), 1);
});

test('a ring stopped by the reduced-motion setting does not go out again when motion returns', { skip }, async (t) => {
  const page = await open(t, 'no-preference');
  await page.waitForFunction(() => window.rings === 1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await settle(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await settle(page);
  assert.equal(await rings(page), 1);
});

test('figures that connected with less motion asked for send no ring when motion returns', { skip }, async (t) => {
  const page = await open(t, 'reduce');
  await settle(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await settle(page);
  assert.equal(await rings(page), 0);
});

test('less motion at connection still means no ring when motion returns before the first block shows', { skip }, async (t) => {
  const page = await open(t, 'reduce', { holdBlock: true });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  page.release();
  await page.locator('#stats-block:not([data-empty])').waitFor();
  await settle(page);
  assert.equal(await rings(page), 0);
});
