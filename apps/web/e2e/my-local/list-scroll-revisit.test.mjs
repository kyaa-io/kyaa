import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import http from "node:http";
import test from "node:test";
import { chromium, webkit } from "playwright";

// 32 returns: two lists, two widths, two engines and four ways back. Each is
// read 2.3 s and 6 s after the list appears. Run a built local app with
// CHEMI_TAB=true, KYAA_GOODS_MENU=true and a local fan storage state. With the
// goods menu off MY has no mission list: set MY_LIST_PATH=/benefits.
// LIST_API_DELAY (ms) slows every API so the list outlives the route skeleton.
const { MY_TEST_URL, MY_STORAGE_STATE, LIST_API_DELAY = "3500", LIST_VIDEO_DIR, LIST_CREATOR, MY_LIST_PATH } = process.env;
const skip = !MY_TEST_URL || !MY_STORAGE_STATE;

// WebKit does not send Secure cookies to http://localhost. The proxy attaches
// the local test account itself, so both engines see the same signed-in app.
async function startProxy() {
  const upstream = new URL(MY_TEST_URL);
  assert.ok(["localhost", "127.0.0.1"].includes(upstream.hostname));
  const { cookies } = JSON.parse(await readFile(MY_STORAGE_STATE, "utf8"));
  const jar = new Map(cookies.map(item => [item.name, item.value]));
  const server = http.createServer((request, response) => {
    const local = `http://${request.headers.host}`;
    const isApi = request.url.startsWith("/api/");
    const rename = LIST_CREATOR && request.url.startsWith("/api/me/summary");
    const headers = { ...request.headers, host: upstream.host, cookie: [...jar].map(pair => pair.join("=")).join("; ") };
    for (const name of ["origin", "referer"]) if (headers[name]) headers[name] = headers[name].replace(local, upstream.origin);
    if (rename) delete headers["accept-encoding"];
    setTimeout(() => {
      const forwarded = http.request(new URL(request.url, upstream), { method: request.method, headers }, async answer => {
        for (const cookie of answer.headers["set-cookie"] ?? []) {
          const [, name, value] = cookie.match(/^([^=]+)=([^;]*)/) ?? [];
          if (value) jar.set(name, value);
        }
        const sent = { ...answer.headers };
        delete sent["set-cookie"];
        if (sent.location) sent.location = sent.location.replace(upstream.origin, local);
        if (!rename) { response.writeHead(answer.statusCode, sent); answer.pipe(response); return; }
        // Chemi needs a favorite it knows; only this response is renamed.
        delete sent["content-length"];
        let body = "";
        for await (const chunk of answer.setEncoding("utf8")) body += chunk;
        response.writeHead(answer.statusCode, sent);
        response.end(body.replaceAll("local-test-creator", LIST_CREATOR));
      });
      forwarded.on("error", () => { response.writeHead(502); response.end(); });
      request.pipe(forwarded);
    }, isApi ? Number(LIST_API_DELAY) : 0);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return { origin: `http://localhost:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } };
}

async function returns(browser, origin, list, viewport) {
  const label = `${list} ${viewport.width} ${browser.browserType().name()}`;
  const context = await browser.newContext({
    viewport, ...(LIST_VIDEO_DIR ? { recordVideo: { dir: LIST_VIDEO_DIR, size: viewport } } : {}),
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const commit = { waitUntil: "commit" };
  const at = path => page.waitForURL(url => url.pathname === path, commit);
  const top = () => page.evaluate(() => Math.round(window.scrollY));
  const shown = () => page.locator(list === "/my" ? "li[data-mission]:visible" : "#benefits-main section:visible").first().waitFor();
  const misses = [];
  const check = async (name, before) => {
    await at(list);
    await shown();
    await page.waitForTimeout(2300);
    const early = await top();
    await page.waitForTimeout(3700);
    const late = await top();
    console.log([label, name, before, early, late].join(" | "));
    if (Math.abs(early - before) > 24 || Math.abs(late - before) > 24) misses.push(`${name}: ${before} → ${early} → ${late}`);
  };
  const move = async distance => {
    await page.evaluate(y => window.scrollBy({ top: y, behavior: "instant" }), distance);
    await page.waitForTimeout(500);
    return top();
  };
  const home = async () => {
    await page.evaluate(() => [...document.querySelectorAll("a")]
      .find(link => link.pathname === "/" && link.textContent.trim() === "HOME" && link.getBoundingClientRect().width > 0).click());
    await at("/");
    await page.waitForTimeout(1500);
  };
  try {
    await page.goto(`${origin}${list}?locale=ko`);
    await shown();
    await page.waitForTimeout(5000 + Number(LIST_API_DELAY) * 2);
    await page.evaluate(isMy => {
      const links = [...document.querySelectorAll(isMy ? "li[data-mission] a" : "main a")].filter(link =>
        link.origin === location.origin && !link.target && !link.hash && link.pathname !== location.pathname &&
        link.getBoundingClientRect().width > 20 && link.getBoundingClientRect().top + window.scrollY > 500);
      const link = links.find(item => item.pathname === "/chemi") ??
        links.find(item => item.closest('[data-mission="comment"]')) ?? links[0];
      link.dataset.return = "";
      link.scrollIntoView({ block: "center" });
    }, list === "/my");
    await page.waitForTimeout(500);
    const clicked = await top();
    assert.ok(clicked > 0);
    await page.evaluate(() => document.querySelector("[data-return]").click());
    await page.waitForURL(url => url.pathname !== list, commit);
    await page.waitForTimeout(1500);
    await page.goBack(commit);
    await check("list link, back", clicked);

    const moved = await move(430);
    await home();
    await page.goBack(commit);
    await check("another position, HOME, back", moved);

    const further = await move(280);
    await page.reload(commit);
    await check("another position, reload", further);

    const last = await top();
    await home();
    await page.reload(commit);
    await page.waitForTimeout(2500);
    await page.goBack(commit);
    await check("HOME, reload HOME, back", last);
    assert.deepEqual(misses, [], label);
  } finally {
    const video = page.video();
    await context.close();
    if (video) {
      await video.saveAs(`${LIST_VIDEO_DIR}/${label.slice(1).replaceAll(" ", "-")}.webm`);
      await video.delete();
    }
  }
}

test("lists return to the latest position", { skip, concurrency: true }, async t => {
  const proxy = await startProxy();
  const browsers = await Promise.all([chromium.launch(), webkit.launch()]);
  try {
    await Promise.all(browsers.flatMap(browser => (MY_LIST_PATH ? [MY_LIST_PATH] : ["/my", "/benefits"]).flatMap(list =>
      [{ width: 390, height: 844 }, { width: 1440, height: 900 }].map(viewport =>
        t.test(`${list} ${viewport.width} ${browser.browserType().name()}`, () => returns(browser, proxy.origin, list, viewport))))));
  } finally {
    await Promise.all(browsers.map(browser => browser.close()));
    proxy.close();
  }
});
