// 인스타·SNS 첫 방문 큰 좋아요의 상황별 표 열두 줄과 누름 기록·키보드 순서·로그인 저장. 로컬 앱(kyaa-t3 localdev-port --login)에 붙어 돈다.
// 로그인 저장(15·16·17·18번)은 좋아요 행을 실제로 남긴다. 그 크리에이터를 아직 좋아하지 않은 시험 계정과 비밀번호를 줄 때만 돈다:
//   FIRST_LIKE_SAVE=<계정>:<slug>,<계정>:<slug>,<계정>:<slug> FIRST_LIKE_SAVE_PASSWORD=<로컬 시험 비밀번호>
//   FIRST_LIKE_TWO_TABS=<계정>:<slug A>:<slug B> (18번, 같은 브라우저의 두 로그인 탭)
//   FIRST_LIKE_RACE=<계정>:<slug A>:<slug B> (19번, A 복귀가 자기 기록을 읽는 사이에 B 기록이 쓰이는 순서를 끼워 넣음)
//   FIRST_LIKE_SEED_FAIL=<모임 페이지 ID> (20번, 서버의 첫 조회만 실패하게 만든 앱에서 돈다: 검토 작업 폴더의 loadPublicGroupDetail 이 null 을 돌려주게 바꾼다)
//   FIRST_LIKE_URL=http://localhost:3846 FIRST_LIKE_MEMBER=<local-login storageState.json> node e2e/creator-first-like-local/run.mjs
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium, devices, expect} from '@playwright/test';

const root = process.env.FIRST_LIKE_URL ?? 'http://localhost:3846';
const member = JSON.parse(await readFile(process.env.FIRST_LIKE_MEMBER, 'utf8')).cookies;
const INSTAGRAM_APP = `${devices['iPhone 13'].userAgent.replace(/ Version\/\S+/, '').replace(/ Safari\/\S+/, '')} Instagram 360.0.0.0`;
const home = (slug = 'elina') => `${root}/${slug}?locale=ko`;
const fromInstagram = (slug) => `${home(slug)}&kyaa_browser=instagram`;
const browser = await chromium.launch();
const rows = [];

async function visitor(options = {}) {
  const context = await browser.newContext({viewport: {width: 390, height: 844}, ...options});
  // 촬영 앱의 동의 줄·환영 창은 시험 대상이 아니다.
  await context.addInitScript(() => window.localStorage.setItem('kyaa.analytics-consent.v1', 'denied'));
  return context;
}
const large = (page) => page.locator('a[data-overlay-focus-key="first-reaction-large"]');
// 로그인 확인이 끝난 칩(확인 전에는 비활성 버튼이다).
const chip = (page) => page.locator('#first-reaction a, #first-reaction button:not(:disabled), #first-reaction[data-reaction-complete]');
const write = (page) => page.locator('a[data-fan-action]').filter({hasText: /^글쓰기$/});

async function check(page, shown) {
  // 판정은 첫 그림 전에 남고 화면은 hydration 뒤에 한 벌만 남는다. 그 전의 서버 HTML(칩·큰 좋아요·글쓰기 두 벌)로 통과하지 않게 기다린다.
  await page.waitForFunction(() => sessionStorage.getItem('byus.creator-page.visit.v1') !== null && localStorage.getItem('byus.creator-page.seen.v1') !== null
    && !document.querySelector('[data-first-like="pending"], [data-yields-to-first-like]'), null, {timeout: 60_000});
  await expect(write(page)).toBeVisible({timeout: 30_000});
  if (shown === 'large') {
    await expect(large(page)).toBeVisible();
    await expect(chip(page)).toHaveCount(0);
    await expect(write(page)).toHaveClass(/neutral/);
  } else {
    await expect(chip(page)).toBeVisible({timeout: 30_000});
    await expect(large(page)).toHaveCount(0);
    await expect(write(page)).toHaveAttribute('data-fan-action-emphasis', 'primary');
  }
}
// 비로그인 칩은 로그인 링크, 회원 칩은 버튼이다. 글쓰기 주소도 비로그인만 로그인으로 간다.
async function who(page, label) {
  const guestLink = page.locator('#first-reaction a[href*="/login"]');
  const memberButton = page.locator('#first-reaction button:not([disabled]), #first-reaction[data-reaction-complete] button');
  if (label === 'member') {
    await expect(memberButton).toBeVisible({timeout: 30_000});
    await expect(page.locator('#first-reaction a')).toHaveCount(0);
    await expect(write(page)).not.toHaveAttribute('href', /\/login/);
  } else {
    await expect(write(page)).toHaveAttribute('href', /\/login/, {timeout: 30_000});
    await expect(memberButton).toHaveCount(0);
    if (await large(page).count() === 0) await expect(guestLink).toBeVisible();
  }
  const seen = await page.evaluate(() => ({visit: sessionStorage.getItem('byus.creator-page.visit.v1'), chip: document.querySelector('#first-reaction a, #first-reaction button')?.tagName ?? 'none'}));
  console.log(`      ${label}: visit=${seen.visit} chip=${seen.chip} large=${await large(page).count()} write=${(await write(page).getAttribute('href'))?.split('?')[0]} cookies=${(await page.context().cookies()).length}`);
}
// FIRST_LIKE_ONLY=1,2,3 이면 그 줄만 돈다(줄끼리 기대지 않아 나눠서 동시에 돌릴 수 있다).
const only = process.env.FIRST_LIKE_ONLY?.split(',').map(Number);
async function row(number, title, run) {
  if (only && !only.includes(number)) return;
  try { await run(); rows.push([number, title, 'PASS']); }
  catch (error) { rows.push([number, title, `FAIL ${error.message.split('\n')[0]}`]); }
}
async function open(context, url) { const page = await context.newPage(); await page.goto(url); return page; }

await row(1, '인스타에서 처음 들어옴', async () => {
  const context = await visitor();
  await check(await open(context, fromInstagram()), 'large');
  await context.close();
});
await row(2, '직접 본 뒤 새 탭으로 인스타', async () => {
  const context = await visitor();
  await check(await open(context, home()), 'chip');
  await check(await open(context, fromInstagram()), 'chip');
  await context.close();
});
await row(3, '직접 본 뒤 같은 탭에서 인스타 링크', async () => {
  const context = await visitor();
  const page = await open(context, home());
  await check(page, 'chip');
  await page.goto(fromInstagram());
  await check(page, 'chip');
  await context.close();
});
await row(4, '다른 유입으로 처음, 본 기록은 남음', async () => {
  const context = await visitor();
  const page = await open(context, home());
  await check(page, 'chip');
  assert.equal(await page.evaluate(() => localStorage.getItem('byus.creator-page.seen.v1')), '1');
  await context.close();
});
await row(5, '같은 탭 이동·새로고침·다른 크리에이터', async () => {
  const context = await visitor();
  const page = await open(context, fromInstagram());
  await check(page, 'large');
  await page.goto(`${root}/creators?locale=ko`);
  await page.goto(home());
  await check(page, 'large');
  await page.reload();
  await check(page, 'large');
  await page.goto(home('yuna'));
  await check(page, 'large');
  await context.close();
});
await row(6, '누르고 로그인하지 않고 돌아옴', async () => {
  const context = await visitor();
  const page = await open(context, fromInstagram());
  await check(page, 'large');
  await large(page).click();
  await page.waitForURL(/\/login\?/);
  const login = new URL(page.url());
  assert.equal(login.searchParams.get('intent'), 'reaction');
  assert.match(login.searchParams.get('returnTo'), /#first-reaction$/);
  // 로그인 화면에서 브라우저 뒤로 가기(새 주소로 여는 것이 아니다).
  await page.goBack();
  await page.waitForURL(/\/elina/);
  console.log(`      back: ${new URL(page.url()).pathname} history=${await page.evaluate(() => history.length)}`);
  await check(page, 'large');
  await context.close();
});
await row(7, '1번 뒤 새 탭에서 직접', async () => {
  const context = await visitor();
  await check(await open(context, fromInstagram()), 'large');
  await check(await open(context, home()), 'chip');
  await context.close();
});
await row(8, '탭을 닫고 인스타 링크로 다시', async () => {
  const context = await visitor();
  const first = await open(context, fromInstagram());
  await check(first, 'large');
  await first.close();
  await check(await open(context, fromInstagram()), 'chip');
  await context.close();
});
await row(9, '인스타 앱 안 → 처음 여는 바깥 브라우저', async () => {
  const app = await visitor({userAgent: INSTAGRAM_APP, isMobile: true, hasTouch: true});
  await check(await open(app, home()), 'large');
  await app.close();
  const outside = await visitor();
  await check(await open(outside, fromInstagram()), 'large');
  await outside.close();
});
await row(10, '바깥 브라우저로 넘어갔지만 전에 본 적 있음', async () => {
  const context = await visitor();
  const before = await open(context, home());
  await check(before, 'chip');
  await before.close();
  await check(await open(context, fromInstagram()), 'chip');
  await context.close();
});
await row(11, '회원으로 들어왔다가 같은 탭에서 로그아웃', async () => {
  const context = await visitor();
  await context.addCookies(member);
  const page = await open(context, fromInstagram());
  await check(page, 'chip');
  await who(page, 'member');
  // 로그아웃. 회원의 언어 설정이 남지 않게 ko 주소를 다시 연다.
  await context.clearCookies();
  await page.goto(home());
  await check(page, 'chip');
  await who(page, 'guest');
  await context.close();
});
await row(12, '1번 뒤 로그인했다가 같은 탭에서 로그아웃', async () => {
  const context = await visitor();
  const page = await open(context, fromInstagram());
  await check(page, 'large');
  await who(page, 'guest');
  await context.addCookies(member);
  await page.reload();
  await check(page, 'chip');
  await who(page, 'member');
  // 로그아웃. 회원의 언어 설정이 남지 않게 ko 주소를 다시 연다.
  await context.clearCookies();
  await page.goto(home());
  await check(page, 'chip');
  await who(page, 'guest');
  await context.close();
});
await row(13, '로그인 화면이 늦게 열려 연달아 눌러도 누름 기록 1건', async () => {
  const context = await visitor();
  const sent = [];
  await context.route('**/api/events', async (route) => {
    sent.push(route.request().postData() ?? '');
    await route.fulfill({status: 204});
  });
  const page = await open(context, fromInstagram());
  await check(page, 'large');
  await context.route(/\/login\?/, async (route) => { await new Promise((done) => setTimeout(done, 4_000)); await route.continue(); });
  await large(page).click();
  await large(page).click();
  await page.waitForTimeout(1_500);
  await large(page).click();
  await page.waitForURL(/\/login\?/, {timeout: 60_000});
  const pressed = sent.filter((body) => body.includes('creator_first_action_cta')).length;
  console.log(`      creator_first_action_cta sent=${pressed}`);
  assert.equal(pressed, 1);
  await context.close();
});
await row(14, '390 키보드 이동은 큰 좋아요가 본문의 첫 자리', async () => {
  const context = await visitor();
  const page = await open(context, fromInstagram());
  await check(page, 'large');
  const main = page.locator('[class*="creatorHomeMain"]');
  for (let press = 0; press < 40; press += 1) {
    await page.keyboard.press('Tab');
    if (await main.evaluate((node) => node.contains(document.activeElement))) break;
  }
  await expect(large(page)).toBeFocused();
  const top = await large(page).boundingBox();
  const below = await page.locator('nav[class*="creatorShortcuts"]:visible').boundingBox();
  assert.ok(top.y < below.y, `large ${top.y} shortcuts ${below.y}`);
  await context.close();
});

// 로그인 저장(15·16·17번)은 줄마다 좋아요 행을 하나 남긴다. FIRST_LIKE_SAVE 에 줄 순서대로 <계정>:<slug> 를 쉼표로 적는다.
const savePairs = (process.env.FIRST_LIKE_SAVE ?? '').split(',').filter(Boolean).map((pair) => pair.split(':'));
const savePair = (number) => savePairs[number - 15] ?? savePairs[0];
// 누름 기록·로그인 시작·좋아요 저장을 센다. 로그인 시작은 보내자마자 화면이 떠나 응답이 잡히지 않아 요청을 센다(저장된 행은 출력한 key 로 DB 에서 찾는다).
// FIRST_LIKE_STUB_SAVE=1: 좋아요 읽기·저장 응답을 시험이 대신 준다(DB 에 행을 남기지 않는다). 로컬 시험 DB 에 아직 좋아하지 않은
//   계정·크리에이터 조합이 모자랄 때, 돌아온 탭이 저장 요청을 정확히 한 번 보내는지만 본다. 실제 저장은 이 값을 빼고 돌린다.
async function watch(context, slug) {
  const events = [];
  const saves = [];
  if (process.env.FIRST_LIKE_STUB_SAVE) {
    let saved = null;
    await context.route(`**/api/celebrities/${slug}/reactions`, (route) => {
      if (route.request().method() === 'POST') saved = {reactionId: crypto.randomUUID(), status: 'completed', mintStatus: 'queued', blockchainJobId: null, created: true, passportExists: false};
      return route.fulfill({json: route.request().method() === 'POST' ? saved : {reaction: saved && {...saved, created: false}}});
    });
  }
  context.on('request', (request) => {
    if (request.method() !== 'POST' || !request.url().endsWith('/api/events')) return;
    const {eventName, idempotencyKey, properties} = request.postDataJSON();
    if (/first_action|login_started/.test(eventName)) events.push({eventName, entryAction: properties.entryAction, key: idempotencyKey});
  });
  context.on('response', async (response) => {
    if (response.request().method() !== 'POST' || !response.url().endsWith(`/api/celebrities/${slug}/reactions`)) return;
    saves.push({status: response.status(), created: (await response.json()).created});
  });
  return {events, saves};
}
// 새 탭에 넘기려고 남긴 기록들의 intent ID. 기록마다 저장 키가 따로다.
const NEW_TAB_PREFIX = 'byus:auth-intent:new-tab:v2:';
const leftForNewTabs = (page) => page.evaluate((prefix) => Object.keys(localStorage).filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length)), NEW_TAB_PREFIX);
// 로그인 화면이 열린 탭에서 로그인을 끝내고 돌아와 좋아요 1건·머리 칩 완료·누름 1건·로그인 시작 1건을 본다.
async function signInAndSave(page, context, account, {events, saves}) {
  const loginUrl = page.url();
  // Google 로 시작한다. 로컬에는 Google 이 없어 그 뒤 세션은 로컬 시험 로그인 API 가 같은 브라우저에 만든다.
  await page.getByRole('button', {name: /Google/}).or(page.getByRole('link', {name: /Google/})).first().click();
  await expect.poll(() => events.filter((event) => event.eventName === 'login_started').length, {timeout: 30_000}).toBe(1);
  const returnTo = new URL(loginUrl).searchParams.get('returnTo');
  const signedIn = await context.request.post(`${root}/api/auth/local-test/session`, {headers: {origin: root}, data: {account, password: process.env.FIRST_LIKE_SAVE_PASSWORD}});
  assert.ok(signedIn.ok(), `local sign-in ${signedIn.status()}`);
  await page.goto(`${root}${returnTo}`);
  await expect(page.locator('#first-reaction[data-reaction-complete="true"]')).toBeVisible({timeout: 60_000});
  await expect(large(page)).toHaveCount(0);
  console.log(`      saved=${JSON.stringify(saves)} events=${JSON.stringify(events)} chip=${(await page.locator('#first-reaction').innerText()).trim()}`);
  assert.deepEqual(saves, [{status: saves[0]?.status, created: true}]);
  assert.ok(saves[0].status < 300);
  assert.deepEqual(events.map((event) => event.eventName).sort(), ['creator_first_action_cta', 'login_started']);
  assert.equal(events.find((event) => event.eventName === 'login_started').entryAction, 'reaction');
}

for (const [number, title, press] of [
  [15, 'Cmd·Ctrl 로 새 탭에 열어 로그인 → 좋아요 1건 저장·칩 완료·누름 1건·로그인 시작 1건', {modifiers: ['ControlOrMeta']}],
  [16, '가운데 단추로 새 탭에 열어 로그인 → 좋아요 1건 저장·칩 완료·누름 1건·로그인 시작 1건', {button: 'middle'}],
]) if (savePairs.length) await row(number, title, async () => {
  const [account, slug] = savePair(number);
  const context = await visitor();
  const seen = await watch(context, slug);
  const page = await open(context, fromInstagram(slug));
  await check(page, 'large');
  const opened = context.waitForEvent('page');
  await large(page).click(press);
  const tab = await opened;
  await tab.waitForURL(/\/login\?/, {timeout: 60_000});
  assert.match(page.url(), new RegExp(`/${slug}`));
  const login = new URL(tab.url());
  // 새 탭의 주소가 intent 를 싣고, 그 탭의 세션 저장소에는 intent 가 없다(누른 탭이 남긴 것으로 이어 간다).
  assert.match(login.searchParams.get('authIntent') ?? '', /^[0-9a-f-]{36}$/);
  assert.ok(login.searchParams.get('returnTo').includes(`authIntent=${login.searchParams.get('authIntent')}`));
  const own = await tab.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith('byus:auth-intent:v1:')).length);
  console.log(`      new tab: ${login.pathname} authIntent=${login.searchParams.get('authIntent')} tab sessionStorage intents=${own}`);
  assert.equal(own, 0);
  await signInAndSave(tab, context, account, seen);
  assert.deepEqual(await leftForNewTabs(tab), []);
  await context.close();
});
if (savePairs.length) await row(17, '큰 좋아요 → 로그인 → 좋아요 1건 저장·칩 완료·누름 1건·로그인 시작 1건', async () => {
  const [account, slug] = savePair(17);
  const context = await visitor();
  const seen = await watch(context, slug);
  const page = await open(context, fromInstagram(slug));
  await check(page, 'large');
  await large(page).click();
  await page.waitForURL(/\/login\?/);
  await signInAndSave(page, context, account, seen);
  await context.close();
});

// 같은 브라우저에서 두 크리에이터의 로그인 탭을 차례로 열고, 먼저 연 탭의 로그인을 나중에 끝낸다. 두 탭이 각자 자기 좋아요 1건을 저장한다.
//   FIRST_LIKE_TWO_TABS=<계정>:<slug A>:<slug B> (그 계정이 아직 좋아하지 않은 두 크리에이터)
const twoTabs = process.env.FIRST_LIKE_TWO_TABS?.split(':');
if (twoTabs) await row(18, '같은 브라우저에서 A 새 탭 → B 새 탭 → A 복귀 저장 1건(B 기록 남음·B 탭은 로그인 화면) → 그 뒤 B 복귀 저장 1건(B 기록 없음)', async () => {
  const [account, slugA, slugB] = twoTabs;
  // 서비스 워커가 화면 이동을 대신 받으면 아래에서 B 의 이동을 붙잡지 못한다.
  const context = await visitor({serviceWorkers: 'block'});
  const tabs = [];
  const returnB = {asked: undefined};
  returnB.gate = new Promise((open) => { returnB.open = open; });
  // 같은 브라우저의 두 번째 크리에이터는 첫 방문이 아니라 머리 칩이 나온다(2번 줄). 칩도 같은 로그인 링크다.
  for (const [slug, shown] of [[slugA, 'large'], [slugB, 'chip']]) {
    const seen = await watch(context, slug);
    const page = await open(context, fromInstagram(slug));
    await check(page, shown);
    const opened = context.waitForEvent('page');
    await (shown === 'large' ? large(page) : page.locator('#first-reaction a[href*="/login"]')).click({modifiers: ['ControlOrMeta']});
    const tab = await opened;
    // B 의 로그인 탭은 A 가 만든 로그인을 알아채 스스로 돌아간다. 그 이동(문서·화면 안 이동 모두)을 A 가 끝난 것을 볼 때까지 붙잡아 순서를 정한다.
    if (slug === slugB) await tab.route((url) => url.pathname === `/${slugB}`, async (route) => {
      returnB.asked ??= Date.now();
      await returnB.gate;
      await route.continue();
    });
    await tab.waitForURL(/\/login\?/, {timeout: 60_000});
    tabs.push({slug, tab, seen, intent: new URL(tab.url()).searchParams.get('authIntent'), returnTo: new URL(tab.url()).searchParams.get('returnTo')});
  }
  const left = () => leftForNewTabs(tabs[0].tab);
  assert.notEqual(tabs[0].intent, tabs[1].intent);
  assert.deepEqual((await left()).sort(), [tabs[0].intent, tabs[1].intent].sort());
  console.log(`      left for new tabs: ${slugA}=${tabs[0].intent} ${slugB}=${tabs[1].intent}`);

  const signedIn = await context.request.post(`${root}/api/auth/local-test/session`, {headers: {origin: root}, data: {account, password: process.env.FIRST_LIKE_SAVE_PASSWORD}});
  assert.ok(signedIn.ok(), `local sign-in ${signedIn.status()}`);
  const finish = async ({slug, tab, seen, intent, returnTo}) => {
    if (new URL(tab.url()).pathname === '/login') await tab.goto(`${root}${returnTo}`).catch(() => {});
    await expect(tab.locator('#first-reaction[data-reaction-complete="true"]')).toBeVisible({timeout: 60_000});
    const at = Date.now();
    const remaining = await left();
    console.log(`      ${slug}: done=${new Date(at).toISOString()} saved=${JSON.stringify(seen.saves)} chip=${(await tab.locator('#first-reaction').innerText()).trim()} still left=${JSON.stringify(remaining)}`);
    assert.deepEqual(seen.saves, [{status: seen.saves[0]?.status, created: true}]);
    assert.ok(seen.saves[0].status < 300);
    assert.ok(!remaining.includes(intent));
    return {at, remaining};
  };
  const [a, b] = tabs;
  // 먼저 연 A 가 B 를 누른 뒤에 돌아온다. 그때 B 탭은 열린 채 아직 로그인 화면이고, B 의 기록은 남아 있고, B 의 저장은 없다.
  const doneA = await finish(a);
  assert.deepEqual(doneA.remaining, [b.intent]);
  assert.equal(b.tab.isClosed(), false);
  assert.equal(new URL(b.tab.url()).pathname, '/login');
  assert.deepEqual(b.seen.saves, []);
  // 그 뒤에 B 가 돌아온다.
  const releasedB = Date.now();
  returnB.open();
  const doneB = await finish(b);
  console.log(`      order: A done → +${releasedB - doneA.at}ms B let back (its tab asked ${returnB.asked === undefined || returnB.asked > releasedB ? 'after that' : 'by itself before A was done or while it was checked'}) → +${doneB.at - releasedB}ms B done`);
  assert.ok(doneA.at <= releasedB && releasedB < doneB.at);
  assert.ok(returnB.asked !== undefined, 'B did not come back through the held address');
  assert.deepEqual(await left(), []);
  // 누름 기록은 큰 버튼만 센다(칩은 세지 않는다).
  assert.equal(tabs[0].seen.events.filter((event) => event.eventName === 'creator_first_action_cta').length, 1);
  await context.close();
});

// A 의 로그인 복귀가 자기 기록을 읽고 지우는 사이에 다른 탭이 B 의 기록을 쓰는 순서를 강제로 만든다.
// 탭 사이의 저장소는 하나라서, A 의 탭 안에서 그 순간에 B 의 키를 쓰는 것이 다른 탭이 쓴 것과 저장소에는 같은 일이다.
const race = process.env.FIRST_LIKE_RACE?.split(':');
// FIRST_LIKE_RACE_STEP=getItem 이면 그 순서만 돈다(실제 저장은 조합 하나가 두 행을 쓴다).
if (race) for (const step of (process.env.FIRST_LIKE_RACE_STEP ?? 'getItem,removeItem').split(',')) await row(19, `A 복귀가 자기 기록을 ${step === 'getItem' ? '읽은 직후(지우기 전)' : '지운 직후'}에 B 기록이 쓰임 → A 1건·B 1건, A 는 다시 살아나지 않음`, async () => {
  const [accountA, accountB] = race[0].split('+');
  const account = step === 'getItem' ? accountA : accountB ?? accountA;
  const [, slugA, slugB] = race;
  const context = await visitor();
  const tabs = [];
  for (const [slug, shown] of [[slugA, 'large'], [slugB, 'chip']]) {
    const seen = await watch(context, slug);
    const page = await open(context, fromInstagram(slug));
    await check(page, shown);
    const opened = context.waitForEvent('page');
    await (shown === 'large' ? large(page) : page.locator('#first-reaction a[href*="/login"]')).click({modifiers: ['ControlOrMeta']});
    const tab = await opened;
    await tab.waitForURL(/\/login\?/, {timeout: 60_000});
    tabs.push({slug, page, tab, seen, intent: new URL(tab.url()).searchParams.get('authIntent'), returnTo: new URL(tab.url()).searchParams.get('returnTo')});
  }
  const [a, b] = tabs;
  // B 의 기록을 꺼내 두고 저장소에서는 뺀다: 'B 를 아직 누르지 않은' 때로 되돌린다. B 의 로그인 탭은 닫아 스스로 돌아오지 않게 한다.
  const recordB = await a.page.evaluate((key) => { const raw = localStorage.getItem(key); localStorage.removeItem(key); return raw; }, NEW_TAB_PREFIX + b.intent);
  assert.ok(recordB);
  await b.tab.close();
  assert.deepEqual(await leftForNewTabs(a.page), [a.intent]);
  // A 의 복귀 화면: A 의 키에 대한 첫 getItem 또는 removeItem 이 끝난 바로 그 자리에서 B 의 키가 쓰인다.
  await a.tab.addInitScript(({step, keyA, keyB, recordB}) => {
    const original = Storage.prototype[step];
    Storage.prototype[step] = function (key) {
      const result = original.call(this, key);
      if (this === window.localStorage && key === keyA && !window.__interleaved) {
        window.__interleaved = `${step} · A still stored=${Object.keys(window.localStorage).includes(keyA)}`;
        window.localStorage.setItem(keyB, recordB);
      }
      return result;
    };
  }, {step, keyA: NEW_TAB_PREFIX + a.intent, keyB: NEW_TAB_PREFIX + b.intent, recordB});
  const signedIn = await context.request.post(`${root}/api/auth/local-test/session`, {headers: {origin: root}, data: {account, password: process.env.FIRST_LIKE_SAVE_PASSWORD}});
  assert.ok(signedIn.ok(), `local sign-in ${signedIn.status()}`);
  await a.tab.goto(`${root}${a.returnTo}`);
  await expect(a.tab.locator('#first-reaction[data-reaction-complete="true"]')).toBeVisible({timeout: 60_000});
  const interleaved = await a.tab.evaluate(() => window.__interleaved);
  const afterA = await leftForNewTabs(a.tab);
  console.log(`      ${a.slug}: interleaved at ${interleaved} · saved=${JSON.stringify(a.seen.saves)} · left=${JSON.stringify(afterA)}`);
  assert.ok(interleaved?.startsWith(step), 'the write for B was not interleaved');
  assert.deepEqual(a.seen.saves, [{status: a.seen.saves[0]?.status, created: true}]);
  // 옛 한 칸짜리 묶음에서는 여기서 B 가 사라졌다. 지금은 B 만 남고, 소비된 A 는 없다.
  assert.deepEqual(afterA, [b.intent]);
  const tabB = await context.newPage();
  await tabB.goto(`${root}${b.returnTo}`);
  await expect(tabB.locator('#first-reaction[data-reaction-complete="true"]')).toBeVisible({timeout: 60_000});
  console.log(`      ${b.slug}: saved=${JSON.stringify(b.seen.saves)} · left=${JSON.stringify(await leftForNewTabs(tabB))}`);
  assert.deepEqual(b.seen.saves, [{status: b.seen.saves[0]?.status, created: true}]);
  assert.ok(a.seen.saves[0].status < 300 && b.seen.saves[0].status < 300);
  assert.equal(a.seen.saves.length, 1);
  assert.deepEqual(await leftForNewTabs(tabB), []);
  await context.close();
});

// 서버가 첫 HTML 을 만들며 공개 상세를 읽지 못했고, 브라우저의 조회는 성공한다. 방문 판정은 브라우저가 읽은 뒤에 정해진다.
const unread = process.env.FIRST_LIKE_SEED_FAIL;
if (unread) for (const [shown, title, prepare] of [
  ['large', '비로그인 첫 방문은 큰 좋아요 1개·판정 first·칩이 보인 적 없음', async () => {}],
  ['chip', '본 적 있는 브라우저는 칩·판정 return', async (context) => { const seen = await open(context, home()); await check(seen, 'chip'); await seen.close(); }],
  ['chip', '로그인 쿠키가 있으면 칩·판정 return·큰 좋아요가 보인 적 없음', (context) => context.addCookies(member)],
]) await row(20, `서버 조회 실패 → 브라우저 조회 성공: ${title}`, async () => {
  const context = await visitor();
  await prepare(context);
  await context.addInitScript(() => {
    window.__shown = {chip: 0, large: 0};
    const visible = (selector) => [...document.querySelectorAll(selector)].some((node) => node.getBoundingClientRect().height > 0 && getComputedStyle(node).visibility !== 'hidden');
    const tick = () => { if (visible('#first-reaction')) window.__shown.chip += 1; if (visible('[data-first="true"]')) window.__shown.large += 1; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  const page = await context.newPage();
  const response = await page.goto(`${root}/pages/groups/${unread}?locale=ko&kyaa_browser=instagram`);
  // 서버 HTML 에 큰 좋아요 자리도 첫 그림 전 스크립트의 판정도 없어야 이 줄의 조건이 맞다.
  const html = await response.text();
  assert.ok(!html.includes('data-first-like='), 'the server read did not fail');
  await check(page, shown);
  const {visit, frames} = await page.evaluate(() => ({visit: sessionStorage.getItem('byus.creator-page.visit.v1'), frames: window.__shown}));
  console.log(`      seed unread: visit=${visit} large=${await large(page).count()} frames shown=${JSON.stringify(frames)}`);
  assert.equal(visit, shown === 'large' ? 'first' : 'return');
  assert.equal(await large(page).count(), shown === 'large' ? 1 : 0);
  assert.equal(shown === 'large' ? frames.chip : frames.large, 0);
  await context.close();
});

await browser.close();
for (const [number, title, result] of rows) console.log(`${result === 'PASS' ? 'ok  ' : 'FAIL'} ${number}. ${title}${result === 'PASS' ? '' : ` — ${result}`}`);
assert.equal(rows.filter(([, , result]) => result !== 'PASS').length, 0);
