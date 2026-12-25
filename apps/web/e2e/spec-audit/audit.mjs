#!/usr/bin/env node
// UI-SPEC-AUDIT-1214 — DEV 전 화면 자동 계측 점검(읽기 전용). 화면 경로를 apps/web/app 에서 자동 수집하고,
// chrome-headless-shell 로 390×844·1440×900 × 비회원·회원 상태를 열어 계산된 스타일을 잰다. 고치지 않고 목록·증거만 남긴다.
//   node apps/web/e2e/spec-audit/audit.mjs --base https://dev.kyaa.io --out <폴더> [--storage <storageState.json>] [--prev <지난 spec-audit.json>]
// 옵션: --widths 390,1440 · --states guest,member · --jobs 3 · --routes <정규식> · --no-capture · --max-captures 400 · --captures-per-page 3 · --app-dir <app 폴더>
// 종료 코드: 0 지난 회차보다 늘어난 위반 없음(첫 회차 포함) · 1 늘어난 위반 있음 · 2 실행 실패
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findHeadlessShell } from "./browser.mjs";
import { settlePage } from "../qa-sweep/core.mjs";
import { buildReport, diffRuns } from "./report.mjs";
import { classify, collectPatterns, fillFromParams, loadConfig, matchFromLinks, recordParams } from "./routes.mjs";
import { watchSession } from "./session-watch.mjs";
import { SPEC } from "./spec.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const MEASURE = readFileSync(path.join(here, "measure.js"), "utf8");
const VIEWPORTS = { 390: { width: 390, height: 844 }, 1440: { width: 1440, height: 900 } };

function parseArgs(argv) {
  const a = { base: "https://dev.kyaa.io", out: path.join(process.cwd(), "spec-audit-out"), widths: [390, 1440], states: ["guest", "member"], jobs: 3, capture: true, maxCaptures: 400, capturesPerPage: 3, appDir: path.join(here, "../../app") };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = () => argv[++i];
    if (k === "--base") a.base = v().replace(/\/$/, "");
    else if (k === "--out") a.out = path.resolve(v());
    else if (k === "--storage") a.storage = path.resolve(v());
    else if (k === "--prev") a.prev = path.resolve(v());
    else if (k === "--widths") a.widths = v().split(",").map(Number);
    else if (k === "--states") a.states = v().split(",");
    else if (k === "--jobs") a.jobs = Number(v());
    else if (k === "--routes") a.routes = new RegExp(v());
    else if (k === "--no-capture") a.capture = false;
    else if (k === "--max-captures") a.maxCaptures = Number(v());
    else if (k === "--captures-per-page") a.capturesPerPage = Number(v());
    else if (k === "--app-dir") a.appDir = path.resolve(v());
    else if (k === "--config") a.config = path.resolve(v());
    else if (k === "--help" || k === "-h") a.help = true;
    else throw new Error(`모르는 옵션: ${k}`);
  }
  return a;
}

const normPath = (p) => (p.replace(/\/+$/, "") || "/");

async function applyCapture(page, f, file) {
  await page.evaluate((ids) => {
    for (const id of ids) {
      const el = document.querySelector(`[data-spec-audit-id="${id}"]`);
      if (el) {
        el.style.outline = "3px solid #ff2d55";
        el.style.outlineOffset = "-3px";
      }
    }
  }, f.ids);
  const r = await page.evaluate((ids) => {
    const els = ids.map((id) => document.querySelector(`[data-spec-audit-id="${id}"]`)).filter(Boolean);
    if (!els.length) return null;
    const rs = els.map((e) => e.getBoundingClientRect());
    const left = Math.min(...rs.map((x) => x.left)) + scrollX;
    const top = Math.min(...rs.map((x) => x.top)) + scrollY;
    return { left, top, width: Math.max(...rs.map((x) => x.right)) + scrollX - left, height: Math.max(...rs.map((x) => x.bottom)) + scrollY - top };
  }, f.ids);
  if (!r) return false;
  const pad = 24;
  const docW = await page.evaluate(() => document.documentElement.scrollWidth);
  const left = Math.max(0, r.left - pad);
  const top = Math.max(0, r.top - pad);
  const width = Math.max(40, Math.min(docW - left, Math.max(r.width + pad * 2, 200)));
  const height = Math.min(1000, Math.max(r.height + pad * 2, 120));
  await page.screenshot({ path: file, fullPage: true, clip: { x: left, y: top, width, height } });
  return true;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 8).join("\n"));
    return 0;
  }
  // 읽기 전용 DEV 점검 도구다: 운영·그 밖 주소는 손으로 돌려도 거부한다(nightly.sh 와 같은 기준).
  if (!/^https?:\/\/(dev\.kyaa\.io|localhost|127\.0\.0\.1)(:\d+)?$/.test(args.base)) throw new Error(`DEV(dev.kyaa.io) 또는 로컬 주소만 점검한다: ${args.base}`);
  mkdirSync(args.out, { recursive: true });
  const capDir = path.join(args.out, "captures");
  if (args.capture) mkdirSync(capDir, { recursive: true });
  const config = loadConfig(args.config || path.join(here, "route-config.json"));
  const classified = classify(collectPatterns(args.appDir), config);
  const audited = classified.filter((c) => c.status === "audit" && (!args.routes || args.routes.test(c.pattern)));
  const states = args.states.filter((s) => s === "guest" || (s === "member" && args.storage && existsSync(args.storage)));
  const memberMissing = args.states.includes("member") && !states.includes("member");

  const executablePath = findHeadlessShell();
  const browser = await chromium.launch({ executablePath });
  const startedAt = new Date();
  const rows = [];
  const skipped = [];
  const sessionSlow = []; // 세션 응답이 앱의 4초 기준을 넘긴 화면
  const sessionRetries = []; // 회원 확인이 안 돼 다시 연 화면
  const routeInfo = new Map(); // concrete path → {pattern, widths/states ran}
  const links = new Set();
  const paramValues = {};
  const resolved = new Map(); // pattern → concrete
  let sha = "";
  let capturesTaken = 0;
  const captureFiles = [];

  const runJob = async ({ route, pattern, width, state }) => {
    const ctx = await browser.newContext({ viewport: VIEWPORTS[width] || { width, height: 900 }, locale: "ko-KR", deviceScaleFactor: 1, storageState: state === "member" ? args.storage : undefined });
    const page = await ctx.newPage();
    const tag = { route, pattern, width, state };
    const watch = state === "member" ? watchSession(page) : null;
    try {
      const go = () => page.goto(`${args.base}${route}`, { waitUntil: "load", timeout: 45000 });
      // 연결이 잠깐 바뀌는 오류(ERR_NETWORK_CHANGED 등)는 한 번만 다시 연다
      const resp = await go().catch(async (e) => (/ERR_NETWORK|ERR_CONNECTION|ERR_TIMED_OUT/.test(String(e.message)) ? go() : Promise.reject(e)));
      sha = sha || resp?.headers()["x-release-sha"] || "";
      const finalPath = normPath(new URL(page.url()).pathname);
      if (resp && resp.status() >= 400) return void skipped.push({ ...tag, why: `HTTP ${resp.status()}` });
      // 이동 확인: 처음 열린 직후뿐 아니라 화면이 가라앉은 뒤·잰 직후에도 다시 본다. 회원이 /login·/onboarding/profile 을 열면 앱이 load 뒤에 홈으로 보내서
      // (클라이언트 이동) 홈 화면을 그 화면의 결과로 재 버리는 일이 있었다(12/26 /login 회원 10건).
      const movedAway = () => {
        const nowPath = normPath(new URL(page.url()).pathname);
        if (nowPath === normPath(route.split("?")[0])) return null;
        const loginRedirect = /^\/(login|auth)/.test(nowPath);
        return loginRedirect ? (state === "guest" ? "로그인 필요(비회원은 로그인 화면으로 이동)" : "회원 세션이 로그인 화면으로 이동(상태 파일 만료?)") : `다른 화면으로 이동: ${nowPath}`;
      };
      const movedFirst = movedAway();
      if (movedFirst) return void skipped.push({ ...tag, why: movedFirst });
      // 회원 상태: 앱은 세션 확인이 4초 안에 끝나지 않으면 확인이 끝날 때까지 회원을 비회원으로 그린다(세션은 살아 있고 응답만 늦다 — AUTH-SESSION-DROP-1440-1225).
      // 그래서 재기 전에 세션 응답이 끝나기를 기다리고, 200 이 아니거나 머리가 아직 비회원이면 다시 열어 보며, 그래도 같으면 건너뜀으로 남긴다.
      // 머리의 로그인 버튼은 1440·머리가 있는 화면에서만 보이므로 응답을 먼저 본다. 로그인 안내 화면 4개(/login·/settings·…)는 머리가 없어 이 응답으로만 알 수 있다.
      if (watch) {
        const guestChrome = () => page.evaluate(() => !!document.querySelector('header [class*="guestLogin"]'));
        const memberSeen = async () => { await watch.wait(); await settlePage(page); return ["ok", "none"].includes(watch.result()) && !(await guestChrome()); };
        const slow = watch.elapsedMs();
        if (slow !== null && slow > 4000) sessionSlow.push({ ...tag, ms: slow });
        let seen = await memberSeen();
        for (let again = 0; again < 2 && !seen; again++) {
          sessionRetries.push({ ...tag, session: watch.result(), statuses: watch.statuses() });
          watch.reset();
          await page.reload({ waitUntil: "load", timeout: 45000 });
          seen = await memberSeen();
        }
        if (!seen) return void skipped.push({ ...tag, why: `회원 세션이 확인되지 않아 건너뜀(세션 응답 ${watch.result()} ${watch.statuses().join(",") || "-"}, 다시 열어도 같음)` });
      } else await settlePage(page);
      const movedSettled = movedAway();
      if (movedSettled) return void skipped.push({ ...tag, why: movedSettled });
      for (const h of await page.evaluate(() => [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")))) {
        if (h && h.startsWith("/") && !h.startsWith("//")) links.add(h.split("#")[0].split("?")[0]);
      }
      await page.addScriptTag({ content: MEASURE });
      const findings = await page.evaluate((o) => window.__specAudit.run(o), SPEC);
      findings.push(...(await page.evaluate((o) => window.__specAudit.touchTargets(o), SPEC)));
      const movedMeasured = movedAway();
      if (movedMeasured) return void skipped.push({ ...tag, why: movedMeasured });
      const priv = new RegExp(config.privateRoutes || "^/(my|settings|notifications|onboarding)").test(finalPath);
      const withRows = findings.map((f) => ({ ...tag, rule: f.rule, key: f.key, summary: f.summary, detail: f.detail, count: f.count, value: f.value }));
      // 캡처: 규칙마다 하나씩 먼저, 개수가 많은 규칙 순
      if (args.capture && findings.length) {
        const order = [...findings].filter((f) => f.ids?.length).sort((a, b) => b.count - a.count);
        const pick = [];
        const seenRules = new Set();
        for (const f of order) if (!seenRules.has(f.rule) && pick.length < args.capturesPerPage) { pick.push(f); seenRules.add(f.rule); }
        if (pick.length) {
          const member = state === "member";
          await page.evaluate((o) => window.__specAudit.maskMember(o), { blurAll: member && priv, maskSelectors: member ? [...SPEC.maskSelectors, ...SPEC.personSelectors] : SPEC.personSelectors, maskImageSelectors: member ? SPEC.maskImageSelectors : [] });
        }
        for (const f of pick) {
          if (capturesTaken >= args.maxCaptures) break;
          const name = `${route.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "") || "root"}-${width}-${state}-${f.rule}.png`;
          if (await applyCapture(page, f, path.join(capDir, name)).catch(() => false)) {
            capturesTaken++;
            const row = withRows.find((r) => r.rule === f.rule && r.key === f.key);
            if (row) row.capture = `captures/${name}`;
            captureFiles.push({ ...tag, rule: f.rule, summary: f.summary, file: `captures/${name}`, count: f.count });
          }
        }
      }
      rows.push(...withRows);
      routeInfo.set(route, { pattern, ran: [...(routeInfo.get(route)?.ran || []), `${state}:${width}`] });
    } catch (e) {
      skipped.push({ ...tag, why: `실행 오류: ${String(e.message || e).split("\n")[0]}` });
    } finally {
      await ctx.close();
    }
  };
  const runBatch = async (routes) => {
    const jobs = [];
    for (const { route, pattern } of routes) for (const state of states) for (const width of args.widths) jobs.push({ route, pattern, width, state });
    let next = 0;
    await Promise.all(Array.from({ length: Math.max(1, args.jobs) }, async () => {
      while (next < jobs.length) await runJob(jobs[next++]);
    }));
  };

  // 1단계: 값이 필요 없는 화면. 2단계부터: 1단계에서 본 링크·시드로 값을 채운 동적 화면(최대 4번 되풀이)
  await runBatch(audited.filter((c) => !c.dynamic).map((c) => ({ route: c.pattern, pattern: c.pattern })));
  const staticSet = new Set(classified.filter((c) => !c.dynamic).map((c) => c.pattern));
  const dynamic = audited.filter((c) => c.dynamic);
  const unresolved = new Set(dynamic.map((c) => c.pattern));
  for (let round = 0; round < 4 && unresolved.size; round++) {
    const batch = [];
    for (const pattern of [...unresolved]) {
      const seed = config.seeds?.[pattern];
      const concrete = seed || fillFromParams(pattern, paramValues) || matchFromLinks(pattern, [...links].filter((l) => !staticSet.has(l)));
      if (!concrete) continue;
      unresolved.delete(pattern);
      resolved.set(pattern, concrete);
      recordParams(pattern, concrete, paramValues);
      batch.push({ route: concrete, pattern });
    }
    if (!batch.length) break;
    await runBatch(batch);
  }
  await browser.close();

  const routeList = classified.map((c) => ({
    pattern: c.pattern,
    status: c.status === "excluded" ? "excluded" : c.dynamic ? (resolved.has(c.pattern) ? "audited" : args.routes && !args.routes.test(c.pattern) ? "filtered" : "unresolved") : args.routes && !args.routes.test(c.pattern) ? "filtered" : "audited",
    ...(c.reason ? { reason: c.reason } : {}),
    ...(resolved.has(c.pattern) ? { concrete: resolved.get(c.pattern) } : {}),
  }));
  const prev = args.prev && existsSync(args.prev) ? JSON.parse(readFileSync(args.prev, "utf8")) : null;
  const run = { base: args.base, sha, startedAt: startedAt.toISOString(), finishedAt: new Date().toISOString(), widths: args.widths, states, memberMissing, browser: path.relative(os.homedir(), executablePath), routes: routeList, rows, skipped, sessionSlow, sessionRetries, captures: captureFiles, measured: [...routeInfo.keys()].sort(), pagesMeasured: routeInfo.size };
  const diff = diffRuns(run, prev);
  run.diff = diff;
  writeFileSync(path.join(args.out, "routes.json"), JSON.stringify(routeList, null, 1));
  writeFileSync(path.join(args.out, "spec-audit.json"), JSON.stringify(run, null, 1));
  writeFileSync(path.join(args.out, "diff.json"), JSON.stringify(diff, null, 1));
  writeFileSync(path.join(args.out, "spec-audit.md"), buildReport(run, diff));
  console.log(`spec-audit: 화면 ${run.pagesMeasured}개 · 위반 ${rows.length}건(인스턴스 ${rows.reduce((s, r) => s + r.count, 0)}) · 건너뜀 ${skipped.length} · 늘어난 위반 ${diff.increased.length}${diff.baseline ? "(첫 회차 기준선)" : ""} → ${path.join(args.out, "spec-audit.md")}`);
  return diff.increased.length ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(`spec-audit 실행 실패: ${e.stack || e.message}`);
    process.exit(2);
  },
);
