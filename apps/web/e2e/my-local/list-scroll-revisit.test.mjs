import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import http from "node:http";
import test from "node:test";
import { chromium, webkit } from "playwright";

// 32 returns: two lists, two widths, two engines and four ways back. Each is
// read 2.3 s and 6 s after the list appears. Run a built local app with
// CHEMI_TAB=true, KYAA_GOODS_MENU=true and a local fan storage state. With the
// goods menu off MY has no mission list: set MY_LIST_PATH=/benefits.
// LIST_SHOT_DIR keeps a picture of every list that came back shorter.
// LIST_API_DELAY (ms) slows every API so the list outlives the route skeleton.
const { MY_TEST_URL, MY_STORAGE_STATE, LIST_API_DELAY = "3500", LIST_VIDEO_DIR, LIST_SHOT_DIR, LIST_CREATOR, MY_LIST_PATH } = process.env;
const skip = !MY_TEST_URL || !MY_STORAGE_STATE;

// WebKit does not send Secure cookies to http://localhost. The proxy attaches
// the local test account itself, so both engines see the same signed-in app.
// `broken` names an API that fails from now on, after `broken.wait` ms.
async function startProxy(app, cookies, delay = Number(LIST_API_DELAY), broken = {}) {
  const upstream = new URL(app);
  assert.ok(["localhost", "127.0.0.1"].includes(upstream.hostname));
  const jar = new Map(cookies.map(item => [item.name, item.value]));
  const server = http.createServer((request, response) => {
    // "//host/path" and absolute URLs resolve away from the app: no cookies.
    const target = URL.canParse(request.url, upstream) ? new URL(request.url, upstream) : null;
    if (target?.origin !== upstream.origin) { response.writeHead(403); response.end(); return; }
    if (target.pathname === broken.api) { setTimeout(() => { response.writeHead(500); response.end("{}"); }, broken.wait); return; }
    const local = `http://${request.headers.host}`;
    const isApi = target.pathname.startsWith("/api/");
    const rename = LIST_CREATOR && target.pathname.startsWith("/api/me/summary");
    const headers = { ...request.headers, host: upstream.host, cookie: [...jar].map(pair => pair.join("=")).join("; ") };
    for (const name of ["origin", "referer"]) if (headers[name]) headers[name] = headers[name].replace(local, upstream.origin);
    if (rename) delete headers["accept-encoding"];
    setTimeout(() => {
      const forwarded = http.request(target, { method: request.method, headers }, async answer => {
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
    }, isApi ? delay : 0);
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

test("the proxy sends the test account only to the app", async () => {
  const seen = [];
  const listen = async name => {
    const server = http.createServer((request, response) => { seen.push([name, request.url, request.headers.cookie]); response.end(); });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    return { host: `127.0.0.1:${server.address().port}`, close: () => server.close() };
  };
  const [app, other] = await Promise.all([listen("app"), listen("other")]);
  const proxy = await startProxy(`http://${app.host}`, [{ name: "session", value: "test" }]);
  const status = path => new Promise((resolve, reject) => http.get(
    { host: "127.0.0.1", port: new URL(proxy.origin).port, path, agent: false },
    answer => { answer.resume(); resolve(answer.statusCode); },
  ).on("error", reject));
  try {
    for (const path of [`//${other.host}/my`, `http://${other.host}/my`, `/\\${other.host}/my`]) assert.equal(await status(path), 403, path);
    assert.equal(await status("/my"), 200);
    assert.deepEqual(seen, [["app", "/my", "session=test"]]);
  } finally {
    for (const server of [proxy, app, other]) server.close();
  }
});

test("lists return to the latest position", { skip, concurrency: true }, async t => {
  const proxy = await startProxy(MY_TEST_URL, JSON.parse(await readFile(MY_STORAGE_STATE, "utf8")).cookies);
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

// A failed response leaves less content than the saved position needs. "input"
// takes over while the list is still loading instead.
async function shorter(browser, cookies, list, api, input) {
  const label = `${list} ${api.split("/").pop()}${input ? " input" : ""} ${browser.browserType().name()}`;
  const broken = {};
  const proxy = await startProxy(MY_TEST_URL, cookies, 0, broken);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(30000);
  const at = path => page.waitForURL(url => url.pathname === path, { waitUntil: "commit" });
  const read = () => page.evaluate(() => ({
    y: Math.round(window.scrollY),
    blank: Math.max(0, Math.round(window.scrollY + innerHeight - document.body.offsetHeight)),
    heldHeight: document.documentElement.style.minHeight,
  }));
  // Loaded, and the height has not changed for 1.5 s.
  const settled = () => page.waitForFunction(() => {
    const height = document.querySelector('[aria-busy="true"]') ? 0 : document.body?.offsetHeight ?? 0;
    if (height < 1000 || window.settledHeight !== height) { window.settledHeight = height; window.settledAt = performance.now(); }
    return performance.now() - window.settledAt > 1500;
  });
  try {
    await page.goto(`${proxy.origin}${list}?locale=ko`);
    await settled();
    await page.evaluate(() => window.scrollTo({ top: document.body.offsetHeight, behavior: "instant" }));
    await page.waitForTimeout(500);
    const before = await read();
    await page.evaluate(() => [...document.querySelectorAll("a")]
      .find(link => link.pathname === "/" && link.textContent.trim() === "HOME" && link.getBoundingClientRect().width > 0).click());
    await at("/");
    Object.assign(broken, { api, wait: input ? 9000 : 0 });
    // A new document: the list cannot come from memory.
    await page.reload({ waitUntil: "load" });
    await page.waitForTimeout(2500);
    await page.goBack({ waitUntil: "commit" });
    await at(list);
    if (input) {
      await page.waitForFunction(y => Math.round(window.scrollY) === y && document.documentElement.style.minHeight, before.y);
      await page.waitForTimeout(1000);
      const held = await read();
      assert.ok(held.heldHeight && held.blank > 0, `${label}: ${JSON.stringify(held)}`);
      await page.mouse.move(200, 400);
      await page.mouse.wheel(0, 1);
      await page.waitForFunction(() => !document.documentElement.style.minHeight, null, { timeout: 1000 });
    } else await settled();
    const after = await read();
    console.log([label, before.y, after.y, `blank ${after.blank}`].join(" | "));
    if (LIST_SHOT_DIR) await page.screenshot({ path: `${LIST_SHOT_DIR}/${label.slice(1).replaceAll(" ", "-")}-390.png` });
    assert.deepEqual([after.blank, after.heldHeight], [0, ""], label);
    assert.ok(after.y < before.y, label);
  } finally {
    await page.close();
    proxy.close();
  }
}

test("a list that came back shorter shows its real end", { skip: skip || Boolean(MY_LIST_PATH), concurrency: true }, async t => {
  const { cookies } = JSON.parse(await readFile(MY_STORAGE_STATE, "utf8"));
  const browsers = await Promise.all([chromium.launch(), webkit.launch()]);
  try {
    await Promise.all(browsers.flatMap(browser => [
      ["/my", "/api/me/summary"], ["/my", "/api/dukjil/catalog"], ["/benefits", "/api/past-events"],
      ["/my", "/api/me/summary", true],
    ].map(([list, api, input]) => t.test(`${list} ${api}${input ? " input" : ""} ${browser.browserType().name()}`,
      () => shorter(browser, cookies, list, api, input)))));
  } finally {
    await Promise.all(browsers.map(browser => browser.close()));
  }
});

// The router can rewrite the entry it returns to without our key, before the
// list mounts. Drop the key from its first write after popstate every time.
async function dropped(browser, origin, list, viewport) {
  const label = `${list} ${viewport.width} ${browser.browserType().name()} dropped`;
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(30000);
  await page.addInitScript(() => {
    const write = history.replaceState.bind(history);
    let drop = false;
    window.droppedKeys = 0;
    addEventListener("popstate", () => { drop = true; });
    history.replaceState = (state, unused, url) => {
      if (drop && state?.listPosition) { state = { ...state, listPosition: undefined }; window.droppedKeys += 1; }
      drop = false;
      write(state, unused, url);
    };
  });
  const at = path => page.waitForURL(url => url.pathname === path, { waitUntil: "commit" });
  const shown = () => page.locator(list === "/my" ? "li[data-mission]:visible" : "#benefits-main section:visible").first().waitFor();
  const top = () => page.evaluate(() => Math.round(window.scrollY));
  const open = async path => {
    await page.evaluate(to => [...document.querySelectorAll("a")]
      .find(link => link.pathname === to && link.getBoundingClientRect().width > 0).click(), path);
    await at(path);
    await page.waitForTimeout(1500);
  };
  try {
    await page.goto(`${origin}${list}?locale=ko`);
    await shown();
    await page.waitForTimeout(5000 + Number(LIST_API_DELAY) * 2);
    await page.evaluate(() => window.scrollTo({ top: 900, behavior: "instant" }));
    await page.waitForTimeout(500);
    const before = await top();
    assert.ok(before > 400, label);
    await open("/");
    await page.goBack({ waitUntil: "commit" });
    await at(list);
    await shown();
    await page.waitForTimeout(2300);
    const after = await top();
    const saved = await page.evaluate(() => history.state?.listPosition?.y);
    const count = await page.evaluate(() => window.droppedKeys);
    await open("/");
    await open(list);
    await shown();
    const fresh = await top();
    console.log([label, before, after, `saved ${saved}`, `dropped ${count}`, `new visit ${fresh}`].join(" | "));
    assert.equal(count, 1, label);
    assert.ok(Math.abs(after - before) <= 24 && Math.abs(saved - before) <= 24, `${label}: ${before} → ${after}, saved ${saved}`);
    // A new visit starts at the top, below the header on phones.
    assert.ok(fresh < 100, `${label}: new visit ${fresh}`);
  } finally {
    await page.close();
  }
}

test("lists return after the router drops the position from the entry", { skip, concurrency: true }, async t => {
  const proxy = await startProxy(MY_TEST_URL, JSON.parse(await readFile(MY_STORAGE_STATE, "utf8")).cookies);
  const browsers = await Promise.all([chromium.launch(), webkit.launch()]);
  try {
    await Promise.all(browsers.flatMap(browser => (MY_LIST_PATH ? [MY_LIST_PATH] : ["/my", "/benefits"]).flatMap(list =>
      [{ width: 390, height: 844 }, { width: 1440, height: 900 }].map(viewport =>
        t.test(`${list} ${viewport.width} ${browser.browserType().name()}`, () => dropped(browser, proxy.origin, list, viewport))))));
  } finally {
    await Promise.all(browsers.map(browser => browser.close()));
    proxy.close();
  }
});
