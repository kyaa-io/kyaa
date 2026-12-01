import assert from "node:assert/strict";
import { test } from "node:test";
import { collect, failureStreaks, readClickmate, readKakao, readNaverLinks } from "./collect-core.mjs";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const now = new Date("2026-12-01T12:00:00Z");
const clickmateRow = (extra = {}) => ({ id: 39661, startTime: "2026-12-01T10:00:00.000Z", endTime: "2026-12-01T13:00:00.000Z", status: "onAir",
  seller: { id: 1736303 }, post: { title: "윤미언니 첫 LIVE! 400만원 상당 이벤트", thumbnail: { url: "https://static.clickmate.link/a.png" } }, ...extra });
const clickmateBody = rows => ({ data: { items: rows, meta: { isEnd: true } } });

test("clickmate keeps finished registrations of this seller only", async () => {
  const rows = [clickmateRow(), clickmateRow({ id: 39666, status: "incompletedBroadcast", post: null }), clickmateRow({ id: 5, seller: { id: 9 } })];
  const result = await readClickmate(async () => json(clickmateBody(rows)), { sellerId: 1736303 }, now);
  assert.equal(result.complete, true);
  assert.deepEqual(result.items.map(item => item.externalId), ["39661"]);
  assert.equal(result.items[0].url, "https://player.clickmate.kr/seller/1736303");
  assert.equal(result.items[0].title, "윤미언니 첫 LIVE! 400만원 상당 이벤트");
});

test("a changed shape or a refusal is a failure, never an empty complete list", async () => {
  await assert.rejects(readClickmate(async () => json({ data: {} }), { sellerId: 1 }, now), { code: "STRUCTURE_CHANGED" });
  await assert.rejects(readClickmate(async () => json({}, 403), { sellerId: 1 }, now), { code: "SOURCE_BLOCKED" });
  await assert.rejects(readKakao(async () => new Response("<html>"), {}, now), { code: "STRUCTURE_CHANGED" });
});

test("kakao matches the creator's channel or keyword and reads KST times", async () => {
  const rows = [
    { liveContentId: 62577, liveStartAt: "20261206203000", displayTitle: "이윤미PICK 바르도 특가\n라이브", imageUrl: "https://t1.kakaocdn.net/a.png", liveDisplaySaleChannel: { saleChannelId: 83696 } },
    { liveContentId: 1, liveStartAt: "20261206100000", displayTitle: "다른 방송", liveDisplaySaleChannel: { saleChannelId: 1 } },
  ];
  const asked = [];
  const result = await readKakao(async url => { asked.push(new URL(url).searchParams); return json({ contents: rows, last: true }); }, { saleChannelIds: [83696], keywords: ["이윤미"] }, now, async () => {});
  assert.deepEqual(asked.map(query => [query.get("displayFrom"), query.get("displayTo")]), [["20261201", "20261205"], ["20261206", "20261210"], ["20261211", "20261215"]]);
  assert.equal(result.complete, true);
  let call = 0;
  const cut = await readKakao(async () => json({ contents: [], last: ++call !== 2 }), {}, now, async () => {});
  assert.equal(cut.complete, false, "one truncated window makes the whole read incomplete");
  assert.deepEqual(result.items.map(item => [item.externalId, item.title, item.startsAt]), [["62577", "이윤미PICK 바르도 특가 라이브", "2026-12-06T11:30:00.000Z"]]);
});

test("the naver watch only lists broadcast addresses from the link page", async () => {
  const html = '<script id="__NEXT_DATA__">{"url":"https://view.shoppinglive.naver.com/lives/2101937","u2":"https://view.shoppinglive.naver.com/lives/2101937"}</script>';
  assert.deepEqual(await readNaverLinks(async () => new Response(html), "https://inpk.link/x"), ["2101937"]);
});

test("a run sends each platform once per target, reports failures to the server and skips a switched-off source", async () => {
  const sent = [], asked = [];
  const fetcher = async (url, init) => {
    asked.push(String(url));
    if (init?.method === "POST") { sent.push(JSON.parse(init.body)); return json({ succeeded: true }); }
    if (String(url).includes("clickmate")) return json({}, 403);
    return new Response("__NEXT_DATA__ https://view.shoppinglive.naver.com/lives/7");
  };
  const run = await collect({ fetcher, now, targets: [{ name: "dev", endpoint: "https://dev.kyaa.io/api/internal/live-commerce", secret: "s" }],
    sources: [{ celebritySlug: "leeyoonmi", clickmate: { sellerId: 1736303 }, kakao: { enabled: false }, naverWatch: { linkPage: "https://inpk.link/x", registered: [] } }] });
  assert.deepEqual(sent, [{ celebritySlug: "leeyoonmi", platform: "clickmate", complete: false, collectorError: "SOURCE_BLOCKED", items: [] }]);
  assert.equal(asked.some(url => url.includes("shoppinglive.kakao") || url.includes("naver.com/")), false);
  assert.equal(run.notices.length, 1);
  const again = await collect({ fetcher, now, targets: [], state: run.state, sources: [{ celebritySlug: "leeyoonmi", naverWatch: { linkPage: "https://inpk.link/x" } }] });
  assert.equal(again.notices.length, 0);
});

test("an alert starts at the second failure in a row and a success clears it", () => {
  const failed = [{ source: "a", platform: "clickmate", target: "dev", ok: false, error: "SOURCE_BLOCKED" }];
  const first = failureStreaks({}, failed);
  assert.equal(first.alerts.length, 0);
  assert.equal(failureStreaks(first.streaks, failed).alerts.length, 1);
  assert.equal(failureStreaks(first.streaks, [{ ...failed[0], ok: true }]).streaks["a/clickmate/dev"], 0);
});
