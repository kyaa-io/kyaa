// UI-SPEC-AUDIT-1214 — 경로 수집·늘어난 위반 비교 시험. 실행: node --test apps/web/e2e/spec-audit/unit-test.mjs
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { classify, collectPatterns, fillFromParams, loadConfig, matchFromLinks, patternRegex, recordParams } from "./routes.mjs";
import { diffRuns, perRoute } from "./report.mjs";
import { EventEmitter } from "node:events";
import { watchSession } from "./session-watch.mjs";

const here = path.dirname(new URL(import.meta.url).pathname);

function fakeApp(files) {
  const root = mkdtempSync(path.join(os.tmpdir(), "spec-audit-app-"));
  for (const f of files) {
    const p = path.join(root, f);
    mkdirSync(path.dirname(p), { recursive: true });
    writeFileSync(p, "export default function P(){return null}");
  }
  return root;
}

test("page 파일에서 경로를 모으고 그룹·병렬 슬롯·가로채기는 뺀다", () => {
  const app = fakeApp(["page.tsx", "about/page.tsx", "(shell)/guide/page.tsx", "c/[slug]/page.tsx", "c/[slug]/brands/page.tsx", "@modal/(.)login/page.tsx", "admin/fans/page.tsx", "api/x/route.ts", "[slug]/(page)/page.tsx"]);
  assert.deepEqual(collectPatterns(app), ["/", "/[slug]", "/about", "/admin/fans", "/c/[slug]", "/c/[slug]/brands", "/guide"]);
});

test("새 page 가 생기면 설정을 고치지 않아도 점검 목록에 들어온다", () => {
  const config = loadConfig(path.join(here, "route-config.json"));
  const before = classify(collectPatterns(fakeApp(["about/page.tsx"])), config).filter((c) => c.status === "audit");
  const after = classify(collectPatterns(fakeApp(["about/page.tsx", "brand-new-screen/page.tsx"])), config).filter((c) => c.status === "audit");
  assert.equal(after.length, before.length + 1);
  assert.ok(after.some((c) => c.pattern === "/brand-new-screen"));
});

test("관리자 화면은 제외 목록에 이유와 함께 들어간다", () => {
  const config = loadConfig(path.join(here, "route-config.json"));
  const c = classify(["/admin", "/admin/fans", "/my"], config);
  assert.equal(c[0].status, "excluded");
  assert.equal(c[1].status, "excluded");
  assert.ok(c[0].reason);
  assert.equal(c[2].status, "audit");
});

test("제외 목록의 모든 항목이 이유를 가진다", () => {
  for (const r of loadConfig(path.join(here, "route-config.json")).exclude) assert.ok(r.reason && r.pattern);
});

test("동적 경로 값은 시드 → 같은 첫 조각 파라미터 → 링크 순으로 채운다", () => {
  const values = {};
  recordParams("/c/[slug]", "/c/elina", values);
  assert.equal(fillFromParams("/c/[slug]/brands", values), "/c/elina/brands");
  assert.equal(fillFromParams("/live/[slug]", values), null); // 첫 조각이 다르면 공유하지 않는다
  assert.equal(matchFromLinks("/rankings/[slug]", ["/rankings", "/rankings/weekly", "/c/x"]), "/rankings/weekly");
  assert.ok(patternRegex("/a/[x]/b").test("/a/1/b"));
  assert.ok(!patternRegex("/a/[x]").test("/a/1/b"));
});

const row = (route, rule, key, extra = {}) => ({ route, width: 390, state: "guest", rule, key, count: 1, ...extra });

test("지난 회차보다 늘어난 (화면·규칙)만 늘어난 것으로 센다", () => {
  const prev = { startedAt: "t0", measured: ["/a", "/b", "/zero"], rows: [row("/a", "touch-target", "k1"), row("/b", "font-size", "k2")] };
  const cur = { measured: ["/a", "/b", "/zero", "/new"], rows: [row("/a", "touch-target", "k1"), row("/a", "touch-target", "k3"), row("/b", "font-size", "k2"), row("/zero", "icon-gap", "k4"), row("/new", "overlap-ui", "k5")] };
  const d = diffRuns(cur, prev);
  assert.equal(d.baseline, false);
  assert.deepEqual(d.increased.map((x) => [x.route, x.rule, x.prev, x.cur]), [["/a", "touch-target", 1, 2], ["/zero", "icon-gap", 0, 1]]);
  assert.deepEqual(d.newRoutes, ["/new"]); // 새 화면은 낱개 깃발이 아니라 한 줄로 묶는다
  assert.equal(d.resolvedTotal, 0);
});

test("줄어든 위반·그대로인 위반은 깃발이 아니다", () => {
  const prev = { measured: ["/a"], rows: [row("/a", "font-size", "k1"), row("/a", "font-size", "k2")] };
  const d = diffRuns({ measured: ["/a"], rows: [row("/a", "font-size", "k1")] }, prev);
  assert.deepEqual(d.increased, []);
  assert.equal(d.resolvedTotal, 1);
});

test("지난 회차가 없으면 기준선으로 보고 깃발을 세우지 않는다", () => {
  const d = diffRuns({ measured: ["/a"], rows: [row("/a", "font-size", "k1")] }, null);
  assert.equal(d.baseline, true);
  assert.deepEqual(d.increased, []);
});

test("화면별 순위는 위반 건수가 많은 순이다", () => {
  const list = perRoute([row("/a", "font-size", "1"), row("/b", "font-size", "1"), row("/b", "icon-gap", "2", { count: 4 })]);
  assert.deepEqual(list.map((r) => r.route), ["/b", "/a"]);
  assert.equal(list[0].instances, 5);
});

// AUTH-SESSION-DROP-1440-1225 — 회원 세션 확인 응답을 지켜보는 도구(앱은 응답이 4초 늦으면 그동안 비회원으로 그린다)
const fakeNet = () => {
  const page = new EventEmitter();
  const url = "https://dev.kyaa.io/api/auth/cognito/session";
  return {
    page,
    request: (u = url) => page.emit("request", { url: () => u }),
    respond: (status, u = url) => page.emit("response", { url: () => u, status: () => status }),
    fail: (u = url) => page.emit("requestfailed", { url: () => u }),
  };
};

test("세션 응답이 늦게 와도 기다렸다가 ok 로 끝난다", async () => {
  const n = fakeNet();
  const w = watchSession(n.page);
  n.request();
  assert.equal(w.result(), "pending");
  setTimeout(() => n.respond(200), 120);
  await w.wait(2000);
  assert.equal(w.result(), "ok");
  assert.ok(w.elapsedMs() >= 100);
});

test("세션 응답이 401·5xx·실패이면 ok 가 아니다, 응답이 끝내 오지 않으면 pending", async () => {
  for (const [act, want] of [[(n) => n.respond(401), "denied"], [(n) => n.respond(503), "error"], [(n) => n.fail(), "error"]]) {
    const n = fakeNet();
    const w = watchSession(n.page);
    n.request();
    act(n);
    assert.equal(w.result(), want);
  }
  const n = fakeNet();
  const w = watchSession(n.page);
  n.request();
  await w.wait(50);
  assert.equal(w.result(), "pending");
});

test("다른 주소의 응답은 세지 않고, 다시 열면(reset) 처음부터 센다", async () => {
  const n = fakeNet();
  const w = watchSession(n.page);
  n.request("https://dev.kyaa.io/api/other");
  n.respond(401, "https://dev.kyaa.io/api/other");
  assert.equal(w.result(), "none");
  n.request();
  n.respond(401);
  assert.equal(w.result(), "denied");
  w.reset();
  assert.equal(w.result(), "none");
  n.request();
  n.respond(200);
  assert.equal(w.result(), "ok");
});
