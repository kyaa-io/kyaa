// ads-funnel.sql 을 일회용 PostgreSQL(임시 폴더, 소켓만 열림)에서 가짜 데이터로 돌린다. 운영·공유 DB 는 건드리지 않는다.
// 필요한 표만 같은 열 이름으로 만든다(supabase/migrations 의 fan_product_events·app_users·app_user_acquisition_touches·signup_raffle_entries).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { readSqlOutput, sqlFor } from "./ads-funnel.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const binDir = [process.env.PG_BIN, "/opt/homebrew/opt/postgresql@17/bin", "/opt/homebrew/opt/postgresql@16/bin", "/usr/lib/postgresql/17/bin", "/usr/lib/postgresql/16/bin"]
  .find((dir) => dir && existsSync(join(dir, "initdb")));

const SCHEMA = `
create table public.app_users (id uuid primary key, created_at timestamptz not null);
create table public.fan_product_events (id uuid primary key default gen_random_uuid(), app_user_id uuid, anonymous_session_hash text,
  source text not null, occurred_at timestamptz not null, properties jsonb not null default '{}');
create table public.app_user_acquisition_touches (app_user_id uuid primary key, first_touch jsonb, last_touch jsonb);
create table public.signup_raffle_entries (id uuid primary key default gen_random_uuid(), app_user_id uuid not null);
`;

const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const paid = (src, cmp, cnt, extra = {}) => JSON.stringify({ channel: "paid", utmSource: src, utmCampaign: cmp, utmContent: cnt, ...extra });
// 가입 시각은 모두 11/26 KST. 기준 시각 as_of 는 11/30 12:00 KST 이므로 11/29 20:00 이후 가입은 48시간이 안 지났다.
const SEED = `
insert into public.app_users values
 (${`'${U(1)}'`}, '2026-11-26 10:00+09'), ('${U(2)}', '2026-11-26 11:00+09'), ('${U(3)}', '2026-11-26 12:00+09'),
 ('${U(4)}', '2026-11-29 20:00+09'), ('${U(5)}', '2026-11-26 13:00+09'), ('${U(6)}', '2026-11-26 14:00+09'),
 ('${U(7)}', '2026-11-26 15:00+09'), ('${U(8)}', '2026-11-26 16:00+09');
-- 익명 도착: 같은 세션 h1 이 두 번 → 한 사람
insert into public.fan_product_events (anonymous_session_hash, source, occurred_at, properties) values
 ('h1', 'acquisition.session_landing', '2026-11-26 09:00+09', '${paid("x", "raffle-1125_ph", "ad-a")}'),
 ('h1', 'acquisition.session_landing', '2026-11-26 09:05+09', '${paid("x", "raffle-1125_ph", "ad-a")}'),
 ('h2', 'acquisition.session_landing', '2026-11-26 09:10+09', '${paid("x", "raffle-1125_ph", "ad-a")}'),
 ('h3', 'acquisition.session_landing', '2026-11-26 09:20+09', '{"channel":"search","utmSource":"google"}'),
 ('h4', 'acquisition.session_landing', '2026-11-30 09:00+09', '${paid("x", "raffle-1125_ph", "ad-a")}');
-- 회원 1~3: 서버 가입 기록이 광고 ad-a. 1은 +30시간에 돌아옴(응모도 함), 2는 안 옴, 3은 +10시간·+60시간(범위 밖)
insert into public.fan_product_events (app_user_id, source, occurred_at, properties) values
 ('${U(1)}', 'acquisition.identified_handoff', '2026-11-26 10:00+09', '${paid("x", "raffle-1125_ph", "ad-a", { attribution: "signup_server" })}'),
 ('${U(2)}', 'acquisition.identified_handoff', '2026-11-26 11:00+09', '${paid("x", "raffle-1125_ph", "ad-a", { attribution: "signup_server" })}'),
 ('${U(3)}', 'acquisition.identified_handoff', '2026-11-26 12:00+09', '${paid("x", "raffle-1125_ph", "ad-a", { attribution: "signup_server" })}'),
 ('${U(1)}', 'page_view', '2026-11-27 16:00+09', '{}'),
 ('${U(3)}', 'page_view', '2026-11-26 22:00+09', '{}'),
 ('${U(3)}', 'page_view', '2026-11-29 00:30+09', '{}');
-- 회원 4: 가입한 지 48시간이 안 됨 → 가입에는 세고 다시 온 사람 분모에는 안 넣음
insert into public.fan_product_events (app_user_id, source, occurred_at, properties) values
 ('${U(4)}', 'acquisition.identified_handoff', '2026-11-29 20:00+09', '${paid("google", "raffle-1125_us", "ad-g", { attribution: "signup_server" })}');
-- 회원 5: 서버 기록은 직접 방문 → 광고 아님. 앞서 광고 도착이 있어도 서버 기록이 먼저라 세지 않음
insert into public.fan_product_events (app_user_id, source, occurred_at, properties) values
 ('${U(5)}', 'acquisition.session_landing', '2026-11-26 12:30+09', '${paid("x", "raffle-1125_ph", "ad-a")}'),
 ('${U(5)}', 'acquisition.identified_handoff', '2026-11-26 13:00+09', '{"channel":"direct","attribution":"signup_server"}');
-- 회원 6: 서버 기록이 '이유만' 적혀 있고 도착 기록이 광고 ad-b → 도착 기록을 씀
insert into public.fan_product_events (app_user_id, source, occurred_at, properties) values
 ('${U(6)}', 'acquisition.identified_handoff', '2026-11-26 14:00+09', '{"channel":"direct","unknownReason":"no_cookie","attribution":"signup_server"}'),
 ('${U(6)}', 'acquisition.session_landing', '2026-11-26 13:50+09', '${paid("x", "raffle-1125_ph", "ad-b")}');
-- 회원 7: 광고 이름 없는 광고 도착('-'), 회원 8: 광고 아닌 SNS
insert into public.fan_product_events (app_user_id, source, occurred_at, properties) values
 ('${U(7)}', 'acquisition.identified_handoff', '2026-11-26 15:00+09', '{"channel":"paid","utmSource":"x","attribution":"signup_server"}'),
 ('${U(8)}', 'acquisition.identified_handoff', '2026-11-26 16:00+09', '{"channel":"social","utmSource":"x","attribution":"signup_server"}');
insert into public.app_user_acquisition_touches values
 ('${U(1)}', '{"clk":"gclid","clkv":"Cj0KCQiA_secret-value-1","at":"2026-11-26T00:00:00Z"}', null),
 ('${U(2)}', '{"clk":"twclid"}', '{"clk":"twclid","clkv":"abcdefgh12345"}'),
 ('${U(3)}', '{"src":"x"}', null);
insert into public.signup_raffle_entries (app_user_id) values ('${U(1)}');
`;

test("ads-funnel.sql: 도착·가입·다시 온 사람을 광고·날짜별로 센다", { skip: binDir ? false : "PostgreSQL 이 없음(PG_BIN 지정)" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "ads-funnel-pg-"));
  const data = join(dir, "data");
  const sock = join("/tmp", `adsf${process.pid}`);
  const run = (cmd, args, input) => spawnSync(join(binDir, cmd), args, { encoding: "utf8", input, env: { ...process.env, LC_ALL: "en_US.UTF-8", LANG: "en_US.UTF-8" } });
  try {
    assert.equal(run("initdb", ["-D", data, "-A", "trust", "-U", "tester"]).status, 0);
    assert.equal(spawnSync("mkdir", ["-p", sock]).status, 0);
    const started = run("pg_ctl", ["-D", data, "-o", `-c listen_addresses='' -c unix_socket_directories='${sock}'`, "-l", join(dir, "pg.log"), "-w", "start"]);
    assert.equal(started.status, 0, started.stderr);
    const psql = (args, input) => run("psql", ["-X", "-h", sock, "-U", "tester", "-d", "postgres", "-v", "ON_ERROR_STOP=1", ...args], input);
    const loaded = psql([], `create schema if not exists public;\n${SCHEMA}\n${SEED}`);
    assert.equal(loaded.status, 0, loaded.stderr);

    const sql = sqlFor("2026-11-25", "2026-11-30");
    const result = psql(["-v", "as_of=2026-11-30 12:00+09"], sql);
    assert.equal(result.status, 0, result.stderr);
    const rows = readSqlOutput(result.stdout);
    const view = Object.fromEntries(rows.map((r) => [`${r.day}|${r.platform}|${r.campaign}|${r.ad}`,
      [r.arrivals, r.signups, r.eligible, r.returned, r.entered, r.withClickId].join(",")]));
    assert.deepEqual(view, {
      // 도착 3(익명 h1 중복은 한 명 + h2 + 회원 5의 광고 도착) · 가입 3(48시간 지난 3명 중 1명 돌아옴 · 응모 1 · 클릭 번호 값 2명)
      "2026-11-26|x|raffle-1125_ph|ad-a": "3,3,3,1,1,2",
      // 회원 6: 도착 1, 가입 1(서버 기록이 '이유만'이라 도착 기록의 광고를 따름)
      "2026-11-26|x|raffle-1125_ph|ad-b": "1,1,1,0,0,0",
      "2026-11-26|x|-|-": "0,1,1,0,0,0",
      "2026-11-29|google|raffle-1125_us|ad-g": "0,1,0,0,0,0",
    });
    // 끝날(11/30)은 포함하지 않으므로 11/30 도착 h4 는 없다. 광고 아닌 채널(search·social·direct)은 없다.
    // 클릭 번호 값 자체는 어디에도 출력되지 않는다.
    assert.doesNotMatch(result.stdout, /secret-value|abcdefgh12345/);

    // 읽기 전용: 같은 연결에서 쓰기를 시도하면 막히고, SQL 에는 쓰기 문장이 없다.
    const readOnly = readFileSync(join(here, "ads-funnel.sql"), "utf8");
    assert.match(readOnly, /begin read only;/);
    assert.doesNotMatch(readOnly.replace(/^--.*$/gm, ""), /\b(insert|update|delete|truncate|drop|alter|create|grant)\b/i);
    const count = psql(["-Atc", "select count(*) from public.fan_product_events"]);
    assert.equal(count.stdout.trim(), "18");

    // 값을 안 주면 기본 기간으로 도는 것도 확인한다(오류 없이 끝나야 함).
    const defaults = psql([], readFileSync(join(here, "ads-funnel.sql"), "utf8"));
    assert.equal(defaults.status, 0, defaults.stderr);
  } finally {
    run("pg_ctl", ["-D", data, "-m", "immediate", "stop"]);
    rmSync(dir, { recursive: true, force: true });
    rmSync(sock, { recursive: true, force: true });
  }
});
