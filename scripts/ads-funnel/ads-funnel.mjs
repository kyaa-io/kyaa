#!/usr/bin/env node
// 광고 깔때기 표 + 규칙 제안. 운영 DB 에 연결하지 않는다: 지출·클릭은 플랫폼 CSV, 나머지는 ads-funnel.sql 의 출력 파일을 읽는다.
//
//   node scripts/ads-funnel/ads-funnel.mjs sql 2026-11-25 2026-11-30            # 감독의 prod-read.sh 에 넣을 SQL 출력(날짜 박음, 끝날은 포함 안 함)
//   node scripts/ads-funnel/ads-funnel.mjs report --sql-output out.txt --spend x=x.csv --spend google=google.csv \
//        [--links links.json] [--config rules.config.json] [--out dir]
// 결과: funnel.md(표) · proposals.md/json(규칙 제안·경보). 종료 코드: 0 제안 없음, 10 제안 있음, 12 경보 있음, 2 입력 오류.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { countryOf, groupRows, proposeActions } from "./rules.mjs";

const here = dirname(fileURLToPath(import.meta.url));

const COLUMN_ALIASES = {
  day: ["day", "date", "start date", "일", "날짜", "일자"],
  campaign: ["utm_campaign", "campaign", "campaign name", "캠페인", "캠페인 이름", "캠페인명"],
  ad: ["utm_content", "ad", "ad name", "creative name", "광고", "광고 이름", "광고명"],
  spend: ["spend", "cost", "amount spent", "spend (krw)", "cost (krw)", "지출", "비용", "지출 금액"],
  clicks: ["clicks", "link clicks", "클릭", "클릭수", "링크 클릭"],
};

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  const input = text.replace(/^﻿/, "");
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { cell += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === "," || char === "\t") { row.push(cell); cell = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i += 1;
      row.push(cell); cell = "";
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
    } else cell += char;
  }
  row.push(cell);
  if (row.some((value) => value.trim() !== "")) rows.push(row);
  return rows;
}

function toNumber(value) {
  const cleaned = String(value ?? "").replace(/[₩,\s]|KRW|원/gi, "").replace(/%$/, "");
  if (cleaned === "" || cleaned === "--" || cleaned === "-") return 0;
  const number = Number(cleaned);
  if (!Number.isFinite(number)) throw new Error(`숫자가 아닌 값: "${value}"`);
  return number;
}

export function toDay(value) {
  const text = String(value ?? "").trim();
  const iso = /^(\d{4})[-/.]\s?(\d{1,2})[-/.]\s?(\d{1,2})\.?$/.exec(text);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const parsed = new Date(`${text} UTC`);
  if (Number.isNaN(parsed.getTime())) throw new Error(`날짜를 읽지 못함: "${value}"`);
  return parsed.toISOString().slice(0, 10);
}

/** 플랫폼 내보내기 한 파일 → [{ day, platform, campaign, ad, spend, clicks }]. 앞의 설명 줄과 합계 줄은 건너뛴다. */
export function readSpendCsv(text, platform) {
  const table = parseCsv(text);
  const find = (header, names) => header.findIndex((cell) => names.includes(cell.trim().toLowerCase()));
  const headerAt = table.findIndex((row) => find(row, COLUMN_ALIASES.spend) >= 0 && find(row, COLUMN_ALIASES.day) >= 0);
  if (headerAt < 0) throw new Error(`${platform}: 날짜 열과 지출 열을 찾지 못함`);
  const header = table[headerAt];
  const index = Object.fromEntries(Object.entries(COLUMN_ALIASES).map(([key, names]) => [key, find(header, names)]));
  if (index.clicks < 0) throw new Error(`${platform}: 클릭 열을 찾지 못함`);
  const out = [];
  for (const row of table.slice(headerAt + 1)) {
    const first = (row[index.day] ?? "").trim();
    if (!first || /^(total|합계|--)/i.test(first)) continue;
    out.push({
      day: toDay(first), platform,
      campaign: index.campaign >= 0 ? (row[index.campaign] ?? "").trim().toLowerCase() || "-" : "-",
      ad: index.ad >= 0 ? (row[index.ad] ?? "").trim().toLowerCase() || "-" : "-",
      spend: toNumber(row[index.spend]), clicks: toNumber(row[index.clicks]),
    });
  }
  return out;
}

const SQL_COLUMNS = ["day", "platform", "campaign", "ad", "arrivals", "signups", "eligible", "returned", "entered", "withClickId"];

/** ads-funnel.sql 출력 → 행. AD| 로 시작하는 줄만 읽고 나머지(psql 안내)는 무시한다. */
export function readSqlOutput(text) {
  return text.split(/\r?\n/).filter((line) => line.startsWith("AD|")).map((line) => {
    const cells = line.split("|").slice(1);
    if (cells.length !== SQL_COLUMNS.length) throw new Error(`열 ${SQL_COLUMNS.length}개가 아님: ${line}`);
    const row = Object.fromEntries(SQL_COLUMNS.map((name, i) => [name, cells[i].trim()]));
    for (const name of SQL_COLUMNS.slice(4)) {
      row[name] = Number(row[name]);
      if (!Number.isInteger(row[name]) || row[name] < 0) throw new Error(`음이 아닌 정수가 아님(${name}): ${line}`);
    }
    return row;
  });
}

const FIELDS = ["spend", "clicks", "arrivals", "signups", "eligible", "returned", "entered", "withClickId"];
const blank = () => Object.fromEntries(FIELDS.map((name) => [name, 0]));

/** 플랫폼 CSV 의 광고 이름이 'x-v2-soldout' 처럼 플랫폼 이름이 앞에 붙어 있어도 SQL 쪽 'v2-soldout' 에 맞춘다. */
function resolveAd(platform, name, known) {
  if (known.has(name)) return name;
  const stripped = name.startsWith(`${platform}-`) ? name.slice(platform.length + 1) : name;
  return known.has(stripped) ? stripped : name;
}

export function mergeRows(spendRows, sqlRows) {
  const knownAds = new Set(sqlRows.map((row) => row.ad));
  const merged = new Map();
  const add = (row, values) => {
    const key = [row.day, row.platform, row.campaign, row.ad].join("|");
    const entry = merged.get(key) ?? { day: row.day, platform: row.platform, campaign: row.campaign, ad: row.ad, ...blank() };
    for (const [name, value] of Object.entries(values)) entry[name] += value;
    merged.set(key, entry);
  };
  for (const row of spendRows) {
    add({ ...row, ad: resolveAd(row.platform, row.ad, knownAds) }, { spend: row.spend, clicks: row.clicks });
  }
  for (const row of sqlRows) {
    add(row, Object.fromEntries(["arrivals", "signups", "eligible", "returned", "entered", "withClickId"].map((name) => [name, row[name]])));
  }
  return [...merged.values()].sort((a, b) => (a.day + a.platform + a.campaign + a.ad).localeCompare(b.day + b.platform + b.campaign + b.ad));
}

const won = (value) => (value === null ? "—" : `₩${Math.round(value).toLocaleString("en-US")}`);
const pct = (num, den) => (den > 0 ? `${((num / den) * 100).toFixed(1)}%` : "—");
const per = (spend, count) => (count > 0 ? spend / count : null);
const table = (header, rows) => [`| ${header.join(" | ")} |`, `|${header.map(() => "---").join("|")}|`, ...rows.map((row) => `| ${row.join(" | ")} |`)].join("\n");

export function renderFunnel(rows) {
  const days = [...new Set(rows.map((row) => row.day))].sort();
  const line = (entry) => [
    won(entry.spend), entry.clicks, entry.arrivals, pct(entry.arrivals, entry.clicks), entry.signups, `${entry.returned}/${entry.eligible}`,
    won(per(entry.spend, entry.signups)), won(per(entry.spend, entry.returned)),
  ];
  const head = ["지출", "클릭", "도착", "도착/클릭", "가입", "다시 온 사람/48시간 지난 가입", "가입 1명당", "다시 온 사람 1명당"];
  const fields = FIELDS;
  const ads = groupRows(rows, (row) => `${row.platform}|${row.campaign}|${row.ad}`, fields)
    .sort((a, b) => b.spend - a.spend || b.signups - a.signups);
  const countries = groupRows(rows, (row) => (countryOf(row.campaign) ? `${row.platform}|${countryOf(row.campaign)}` : null), fields)
    .sort((a, b) => b.spend - a.spend);
  const platforms = groupRows(rows, (row) => row.platform, fields).sort((a, b) => b.spend - a.spend);
  const daily = groupRows(rows, (row) => `${row.day}|${row.platform}`, fields);
  const total = groupRows(rows, () => "all", fields)[0] ?? { ...blank() };
  const untagged = rows.filter((row) => row.ad === "-" && row.arrivals + row.signups > 0);
  const out = [
    `# 광고 깔때기 ${days[0] ?? "-"} ~ ${days.at(-1) ?? "-"}`, "",
    "다시 온 사람 = 가입 20시간 뒤부터 48시간 안에 다시 활동한 회원. 분모는 가입한 지 48시간이 지난 회원만이다. 지출·클릭은 플랫폼 CSV, 도착·가입은 운영 기록이다.", "",
    "## 전체", table(["", ...head], [["합계", ...line(total)], ...platforms.map((entry) => [entry.key, ...line(entry)])]), "",
    "## 광고별", table(["채널", "캠페인", "광고", ...head], ads.map((entry) => [...entry.key.split("|"), ...line(entry)])), "",
    "## 국가별(캠페인 이름 끝 `_xx`)",
    countries.length ? table(["채널", "국가", ...head], countries.map((entry) => [...entry.key.split("|"), ...line(entry)])) : "국가 표시가 있는 캠페인이 없다.", "",
    "## 날짜별", table(["날짜", "채널", ...head], daily.sort((a, b) => a.key.localeCompare(b.key)).map((entry) => [...entry.key.split("|"), ...line(entry)])), "",
  ];
  if (untagged.length) {
    const sums = groupRows(untagged, (row) => row.platform, fields);
    out.push("## 광고 이름이 없는 도착·가입", "광고 주소에 utm_content 가 없어 광고별로 가르지 못한 사람이다.",
      table(["채널", "도착", "가입"], sums.map((entry) => [entry.key, entry.arrivals, entry.signups])), "");
  }
  const clickIds = groupRows(rows, () => "all", ["signups", "withClickId"])[0];
  if (clickIds?.signups) out.push(`클릭 번호 값이 저장된 유료 가입: ${clickIds.withClickId}/${clickIds.signups}명(2단계 전환 돌려주기 가능 인원).`, "");
  return out.join("\n");
}

export function renderProposals(proposals) {
  if (!proposals.length) return "# 광고 규칙 제안\n\n제안·경보 없음.\n";
  const body = proposals.map((proposal) => {
    const target = Object.entries(proposal.target).map(([key, value]) => `${key}=${value}`).join(" ");
    const action = {
      off_ad: "끄기 제안", drop_country: "국가 빼기 제안", alert_spend_cap: "즉시 경보(지출 상한)",
      alert_arrival_drop: "즉시 경보(도착률 급락)", alert_link_error: "즉시 경보(광고 링크 오류)",
    }[proposal.kind];
    return `- **${action}** · ${target}\n  - ${proposal.reason}`;
  });
  return `# 광고 규칙 제안\n\n자율 범위: 끄기·예산 내리기·옮기기. 예산 올리기·새 채널은 사용자 결정.\n\n${body.join("\n")}\n`;
}

function parseArgs(argv) {
  const options = { spend: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) { (options._ ??= []).push(arg); continue; }
    const value = argv[i + 1];
    if (value === undefined) throw new Error(`${arg} 값이 없음`);
    i += 1;
    if (arg === "--spend") options.spend.push(value);
    else options[arg.slice(2)] = value;
  }
  return options;
}

export function sqlFor(startDay, endDay) {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(startDay ?? "") || !day.test(endDay ?? "")) throw new Error("날짜는 YYYY-MM-DD(KST), 끝날은 포함하지 않는다");
  const sql = readFileSync(join(here, "ads-funnel.sql"), "utf8");
  return `\\set starts_at '${startDay} 00:00+09'\n\\set ends_at '${endDay} 00:00+09'\n${sql}`;
}

function report(options) {
  if (!options["sql-output"] || !options.spend.length) throw new Error("--sql-output 와 --spend <채널>=<파일> 이 필요하다");
  const spendRows = options.spend.flatMap((spec) => {
    const [platform, ...path] = spec.split("=");
    if (!platform || !path.length) throw new Error(`--spend 는 <채널>=<파일> 형식: ${spec}`);
    return readSpendCsv(readFileSync(path.join("="), "utf8"), platform.toLowerCase());
  });
  const sqlRows = readSqlOutput(readFileSync(options["sql-output"], "utf8"));
  const rows = mergeRows(spendRows, sqlRows);
  const config = JSON.parse(readFileSync(options.config ?? join(here, "rules.config.json"), "utf8"));
  const links = options.links ? JSON.parse(readFileSync(options.links, "utf8")) : [];
  const proposals = proposeActions({ rows, links, config });
  const outDir = resolve(options.out ?? ".");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "funnel.md"), renderFunnel(rows));
  writeFileSync(join(outDir, "proposals.md"), renderProposals(proposals));
  writeFileSync(join(outDir, "proposals.json"), `${JSON.stringify({ rule: "ads-funnel-rules-v1", proposals }, null, 2)}\n`);
  console.log(`${rows.length}행 · 제안 ${proposals.filter((p) => p.severity === "propose").length}건 · 경보 ${proposals.filter((p) => p.severity === "alert").length}건 → ${outDir}`);
  return proposals.some((proposal) => proposal.severity === "alert") ? 12 : proposals.length ? 10 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [command, ...rest] = process.argv.slice(2);
    const options = parseArgs(rest);
    if (command === "sql") process.stdout.write(sqlFor(...(options._ ?? [])));
    else if (command === "report") process.exitCode = report(options);
    else throw new Error("사용법: ads-funnel.mjs sql <시작일> <끝일> | report --sql-output <파일> --spend <채널>=<파일> ...");
  } catch (error) {
    console.error(`ads-funnel: ${error.message}`);
    process.exitCode = 2;
  }
}
