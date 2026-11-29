import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { mergeRows, parseCsv, readSpendCsv, readSqlOutput, renderFunnel, renderProposals, sqlFor, toDay } from "./ads-funnel.mjs";
import { ALLOWED_KINDS, countryOf, proposeActions } from "./rules.mjs";
import { checkLink } from "./check-links.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(readFileSync(join(here, "rules.config.json"), "utf8"));

// 가짜 행: 일·채널·캠페인·광고별 지출·클릭·도착·가입
const row = (overrides) => ({ day: "2026-11-28", platform: "x", campaign: "raffle-1125_ph", ad: "v2-soldout", spend: 0, clicks: 0, arrivals: 0, signups: 0, eligible: 0, returned: 0, entered: 0, withClickId: 0, ...overrides });

test("국가 표시는 캠페인 이름 끝 _xx 만 읽는다", () => {
  assert.equal(countryOf("raffle-1125_ph"), "ph");
  assert.equal(countryOf("raffle-1125"), null);
  assert.equal(countryOf("raffle-1125_phl"), null);
  assert.equal(countryOf(undefined), null);
});

test("(a) 표본 가입 5명 이상이고 다시 온 사람 1명당 2만 원을 넘으면 끄기를 제안한다", () => {
  const rows = [
    row({ ad: "bad", spend: 100000, signups: 20, eligible: 20, returned: 4 }), // 25,000
    row({ ad: "edge", spend: 80000, signups: 8, eligible: 8, returned: 4 }), // 20,000 — 넘지 않음
    row({ ad: "good", spend: 30000, signups: 10, eligible: 10, returned: 6 }), // 5,000
    row({ ad: "tiny", spend: 90000, signups: 4, eligible: 4, returned: 0 }), // 표본 부족
    row({ ad: "nobody", spend: 50000, signups: 6, eligible: 6, returned: 0 }), // 0명, 지출 ≥ 상한
    row({ ad: "cheapnobody", spend: 9000, signups: 6, eligible: 6, returned: 0 }), // 0명, 지출 < 상한
  ];
  const off = proposeActions({ rows, config }).filter((p) => p.kind === "off_ad").map((p) => p.target.ad).sort();
  assert.deepEqual(off, ["bad", "nobody"]);
});

test("(a) 이미 멈춘 광고(마지막 날 지출 0)는 끄기를 다시 제안하지 않는다", () => {
  const rows = [
    row({ day: "2026-11-27", ad: "old", spend: 100000, signups: 20, eligible: 20, returned: 1 }),
    row({ day: "2026-11-28", ad: "old", spend: 0 }),
    row({ day: "2026-11-28", ad: "live", spend: 1000 }),
  ];
  assert.deepEqual(proposeActions({ rows, config }).filter((p) => p.kind === "off_ad"), []);
});

test("(b) 클릭 대비 도착이 15% 미만인 국가를 빼자고 제안하고, 클릭이 적으면 판단하지 않는다", () => {
  const rows = [
    row({ campaign: "raffle-1125_id", ad: "a", clicks: 1000, arrivals: 100 }),
    row({ campaign: "raffle-1125_id", ad: "b", clicks: 500, arrivals: 40 }), // 합 1500 중 140 = 9.3%
    row({ campaign: "raffle-1125_ph", clicks: 1000, arrivals: 150 }), // 15.0% — 빼지 않음
    row({ campaign: "raffle-1125_us", clicks: 100, arrivals: 1 }), // 표본 부족
    row({ campaign: "raffle-1125", clicks: 5000, arrivals: 1 }), // 국가 표시 없음
  ];
  const drops = proposeActions({ rows, config }).filter((p) => p.kind === "drop_country");
  assert.equal(drops.length, 1);
  assert.deepEqual(drops[0].target, { platform: "x", country: "id" });
  assert.match(drops[0].reason, /9\.3%/);
});

test("(c) 하루 지출이 승인 상한을 넘으면 경보한다(구글 44,000·X 15,000)", () => {
  const rows = [
    row({ platform: "x", ad: "a", spend: 9000 }), row({ platform: "x", ad: "b", spend: 6001 }),
    row({ platform: "google", ad: "g", spend: 44000 }),
    row({ day: "2026-11-27", platform: "google", ad: "g", spend: 90000 }), // 지난날은 보지 않음
  ];
  const alerts = proposeActions({ rows, config }).filter((p) => p.kind === "alert_spend_cap");
  assert.deepEqual(alerts.map((p) => p.target.platform), ["x"]);
});

test("(c) 도착률이 전날의 절반 이하로 떨어지면 경보하고, 클릭이 적은 날은 판단하지 않는다", () => {
  const rows = [
    row({ day: "2026-11-27", clicks: 1000, arrivals: 300 }), row({ day: "2026-11-28", clicks: 1000, arrivals: 140 }),
    row({ day: "2026-11-27", platform: "google", clicks: 60, arrivals: 30 }), row({ day: "2026-11-28", platform: "google", clicks: 60, arrivals: 1 }),
    row({ day: "2026-11-27", platform: "meta", clicks: 1000, arrivals: 300 }), row({ day: "2026-11-28", platform: "meta", clicks: 1000, arrivals: 160 }),
  ];
  const drops = proposeActions({ rows, config }).filter((p) => p.kind === "alert_arrival_drop");
  assert.deepEqual(drops.map((p) => p.target.platform), ["x"]);
});

test("(c) 광고 링크가 4xx·5xx 이거나 열리지 않으면 경보하고, 2xx·3xx 는 넘긴다", () => {
  const links = [{ url: "https://kyaa.io/ok", status: 200 }, { url: "https://kyaa.io/moved", status: 302 }, { url: "https://kyaa.io/gone", status: 404 },
    { url: "https://kyaa.io/boom", status: 503 }, { url: "https://kyaa.io/down", error: "ENOTFOUND" }];
  const alerts = proposeActions({ rows: [], links, config }).filter((p) => p.kind === "alert_link_error");
  assert.deepEqual(alerts.map((p) => p.target.url), ["https://kyaa.io/gone", "https://kyaa.io/boom", "https://kyaa.io/down"]);
});

test("엔진은 끄기·국가 빼기·경보 말고는 만들지 못한다(예산 올리기·새 채널은 사용자 결정)", () => {
  assert.deepEqual([...ALLOWED_KINDS], ["off_ad", "drop_country", "alert_spend_cap", "alert_arrival_drop", "alert_link_error"]);
  assert.ok(!ALLOWED_KINDS.some((kind) => /raise|increase|new_channel|budget_up/.test(kind)));
});

test("제안은 경보가 먼저 나온다", () => {
  const rows = [row({ platform: "meta", ad: "bad", spend: 100000, signups: 20, eligible: 20, returned: 1 }), row({ platform: "google", ad: "g", spend: 50000 })];
  assert.deepEqual(proposeActions({ rows, config }).map((p) => p.severity), ["alert", "propose"]);
});

test("플랫폼 CSV: 설명 줄·합계 줄·따옴표·원화 기호·쉼표를 견딘다", () => {
  const csv = '﻿Campaign report\r\n"Nov 25, 2026 - Nov 28, 2026"\r\nDay,Campaign,Ad name,Cost,Clicks\r\n2026-11-26,Raffle-1125_PH,"x-v2-soldout","₩12,345",300\r\n2026/11/27,raffle-1125_ph,x-v2-soldout,0,0\r\nTotal: account,--,--,"₩12,345",300\r\n';
  const rows = readSpendCsv(csv, "x");
  assert.deepEqual(rows, [
    { day: "2026-11-26", platform: "x", campaign: "raffle-1125_ph", ad: "x-v2-soldout", spend: 12345, clicks: 300 },
    { day: "2026-11-27", platform: "x", campaign: "raffle-1125_ph", ad: "x-v2-soldout", spend: 0, clicks: 0 },
  ]);
  assert.equal(toDay("Nov 5, 2026"), "2026-11-05");
  assert.throws(() => readSpendCsv("a,b\n1,2", "x"), /열을 찾지 못함/);
  assert.deepEqual(parseCsv('a,"b,""c"""\n1,2'), [["a", 'b,"c"'], ["1", "2"]]);
});

test("SQL 출력과 CSV 를 합치고 'x-' 가 붙은 광고 이름을 맞춘다", () => {
  const sql = readSqlOutput("psql 안내 줄\nAD|2026-11-26|x|raffle-1125_ph|v2-soldout|40|6|6|2|4|5\nAD|2026-11-26|x|-|-|9|1|1|0|0|0\n");
  assert.equal(sql.length, 2);
  const spend = readSpendCsv("Day,Campaign,Ad,Cost,Clicks\n2026-11-26,raffle-1125_ph,x-v2-soldout,60000,200\n", "x");
  const rows = mergeRows(spend, sql);
  const matched = rows.find((r) => r.ad === "v2-soldout");
  assert.equal(matched.spend, 60000);
  assert.equal(matched.arrivals, 40);
  assert.equal(matched.returned, 2);
  assert.equal(rows.length, 2);
  assert.throws(() => readSqlOutput("AD|2026-11-26|x|only"), /열 10개가 아님/);
  const text = renderFunnel(rows);
  assert.match(text, /₩30,000/); // 다시 온 사람 1명당 60000/2
  assert.match(text, /도착\/클릭/);
  assert.match(text, /광고 이름이 없는 도착·가입/);
  assert.match(text, /클릭 번호 값이 저장된 유료 가입: 5\/7/);
});

test("sql 명령은 날짜를 박고, 형식이 틀리면 거절한다", () => {
  const text = sqlFor("2026-11-25", "2026-11-30");
  assert.ok(text.startsWith("\\set starts_at '2026-11-25 00:00+09'\n\\set ends_at '2026-11-30 00:00+09'\n"));
  assert.match(text, /begin read only/);
  assert.doesNotMatch(text, /\b(insert|update|delete|drop|alter|create|grant)\b/i);
  assert.throws(() => sqlFor("11/25", "2026-11-30"), /YYYY-MM-DD/);
});

test("끝에서 끝까지: CSV·SQL 출력·링크 결과를 넣으면 표와 제안 파일이 나오고 종료 코드가 알린다", () => {
  const dir = mkdtempSync(join(tmpdir(), "ads-funnel-"));
  writeFileSync(join(dir, "x.csv"), "Date,Campaign,Ad name,Spend,Link clicks\n2026-11-28,raffle-1125_id,bad,100000,2000\n2026-11-28,raffle-1125_ph,fine,8000,500\n");
  writeFileSync(join(dir, "google.csv"), "Day,Campaign,Ad,Cost,Clicks\n2026-11-28,raffle-1125_ph,g1,50000,100\n");
  writeFileSync(join(dir, "out.txt"), [
    "AD|2026-11-28|x|raffle-1125_id|bad|150|20|20|1|10|3", "AD|2026-11-28|x|raffle-1125_ph|fine|300|10|10|6|9|8", "AD|2026-11-28|google|raffle-1125_ph|g1|90|2|2|1|1|1", "",
  ].join("\n"));
  writeFileSync(join(dir, "links.json"), JSON.stringify([{ url: "https://kyaa.io/s/raffle", status: 500 }]));
  const run = spawnSync(process.execPath, [join(here, "ads-funnel.mjs"), "report", "--sql-output", join(dir, "out.txt"),
    "--spend", `x=${join(dir, "x.csv")}`, "--spend", `google=${join(dir, "google.csv")}`, "--links", join(dir, "links.json"), "--out", join(dir, "result")], { encoding: "utf8" });
  assert.equal(run.status, 12, run.stderr);
  assert.deepEqual(readdirSync(join(dir, "result")).sort(), ["funnel.md", "proposals.json", "proposals.md"]);
  const proposals = JSON.parse(readFileSync(join(dir, "result", "proposals.json"), "utf8")).proposals;
  assert.deepEqual(proposals.map((p) => p.kind).sort(), ["alert_link_error", "alert_spend_cap", "alert_spend_cap", "drop_country", "off_ad"].sort());
  assert.match(readFileSync(join(dir, "result", "proposals.md"), "utf8"), /끄기 제안\*\* · platform=x campaign=raffle-1125_id ad=bad/);
  assert.match(renderProposals([]), /제안·경보 없음/);
  const bad = spawnSync(process.execPath, [join(here, "ads-funnel.mjs"), "report"], { encoding: "utf8" });
  assert.equal(bad.status, 2);
});

test("링크 검사: 리다이렉트를 따라가고 오류·시간 초과를 오류로 돌려준다", async () => {
  const server = http.createServer((req, res) => {
    if (req.url.startsWith("/go")) { res.writeHead(302, { location: "/ok?utm_source=x" }); res.end(); }
    else if (req.url.startsWith("/ok")) { res.writeHead(200); res.end("ok"); }
    else if (req.url.startsWith("/loop")) { res.writeHead(302, { location: "/loop" }); res.end(); }
    else if (req.url.startsWith("/slow")) { setTimeout(() => res.end("late"), 400); }
    else { res.writeHead(404); res.end(); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.deepEqual(await checkLink(`${base}/go`), { url: `${base}/go`, status: 200 });
    assert.equal((await checkLink(`${base}/missing`)).status, 404);
    assert.match((await checkLink(`${base}/loop`)).error, /리다이렉트/);
    assert.equal((await checkLink(`${base}/slow`, { timeoutMs: 50 })).error, "시간 초과");
  } finally {
    server.closeAllConnections();
    server.close();
  }
  const closed = await new Promise((resolve) => { const probe = http.createServer().listen(0, "127.0.0.1", () => { const { port } = probe.address(); probe.close(() => resolve(port)); }); });
  assert.match((await checkLink(`http://127.0.0.1:${closed}/x`, { timeoutMs: 1000 })).error, /ECONNREFUSED/);
});
