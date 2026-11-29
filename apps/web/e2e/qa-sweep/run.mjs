#!/usr/bin/env node
// UI-AUTO-QA-SWEEP-1129 — 주요 화면 × 폭 × 언어를 열어 탐지기 8개를 돌리고 표로 낸다.
//   node apps/web/e2e/qa-sweep/run.mjs --base https://dev.kyaa.io --out <폴더>
// 옵션: --login-all(--storage 를 모든 화면에 적용) · --jobs 3(동시 화면 수) · --screens home,chemi · --widths 390,1440 · --langs ko,en · --detectors dup-content,popover
//       --storage <storageState.json>(로그인 화면용, 없으면 로그인 필요 화면은 미검사) · --no-capture · --strict(경고도 실패)
// 종료 코드: 0 새 오류 없음 · 1 새 오류 있음(오탐 목록에 없는 error) · 2 실행 실패
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DETECTORS, captureFinding, detectorOf, injectDetectors, judgeFontJitter, runPageDetectors, settlePage } from "./core.mjs";
import { FONT_ROLES, FONT_WIDTHS, LANGS, SCREENS, WIDTHS } from "./screens.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const a = { jobs: 3, base: "https://dev.kyaa.io", out: path.join(process.cwd(), "qa-sweep-out"), capture: true, strict: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = () => argv[++i];
    if (k === "--base") a.base = v().replace(/\/$/, "");
    else if (k === "--out") a.out = path.resolve(v());
    else if (k === "--screens") a.screens = v().split(",");
    else if (k === "--widths") a.widths = v().split(",").map(Number);
    else if (k === "--langs") a.langs = v().split(",");
    else if (k === "--detectors") a.detectors = new Set(v().split(","));
    else if (k === "--storage") a.storage = path.resolve(v());
    else if (k === "--fp") a.fp = path.resolve(v());
    else if (k === "--no-capture") a.capture = false;
    else if (k === "--strict") a.strict = true;
    else if (k === "--login-all") a.loginAll = true;
    else if (k === "--jobs") a.jobs = Number(v());
    else if (k === "--help" || k === "-h") a.help = true;
    else throw new Error(`모르는 옵션: ${k}`);
  }
  return a;
}

function loadFalsePositives(file) {
  const f = file || path.join(here, "known-false-positives.json");
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : [];
}
function matchFp(fps, row) {
  return fps.find((p) => p.detector === row.detector && (!p.screen || p.screen === row.screen) && (!p.lang || p.lang === row.lang) && (!p.width || p.width === row.width) && (!p.keyIncludes || (row.key || "").includes(p.keyIncludes) || (row.detail || "").includes(p.keyIncludes)));
}

const esc = (s) => String(s).replace(/\|/g, "\\|").replace(/\n/g, " ");

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 7).join("\n"));
    return 0;
  }
  const screens = SCREENS.filter((s) => !args.screens || args.screens.includes(s.name));
  const widths = args.widths || WIDTHS;
  const langs = args.langs || LANGS;
  const capDir = path.join(args.out, "captures");
  if (args.capture) mkdirSync(capDir, { recursive: true });
  mkdirSync(args.out, { recursive: true });
  const fps = loadFalsePositives(args.fp);

  const browser = await chromium.launch();
  const rows = [];
  const skipped = [];
  const fontMap = new Map(); // `${screen}|${lang}|${role}` → {width: size}
  const notes = [];
  const startedAt = new Date();
  const wantsFont = !args.detectors || args.detectors.has("font-jitter");
  const fontWidths = [...new Set([...FONT_WIDTHS, ...widths])].sort((a, b) => a - b);
  let sha = "";

  const jobs = [];
  for (const screen of screens) for (const lang of langs) for (const width of fontWidths) jobs.push({ screen, lang, width });
  const runJob = async ({ screen, lang, width }) => {
    const runDetectors = widths.includes(width);
    if (!runDetectors && !wantsFont) return;
    const ctx = await browser.newContext({
      viewport: { width, height: width < 700 ? 844 : 1000 },
      locale: lang === "ko" ? "ko-KR" : lang,
      storageState: args.storage && (screen.needsLogin || args.loginAll) ? args.storage : undefined,
      deviceScaleFactor: 1,
    });
    const page = await ctx.newPage();
    const tag = `${screen.name}·${width}·${lang}`;
    try {
      const url = `${args.base}${screen.path}${screen.path.includes("?") ? "&" : "?"}locale=${lang}`;
      const resp = await page.goto(url, { waitUntil: "load", timeout: 45000 });
      sha = sha || resp?.headers()["x-release-sha"] || "";
      const finalPath = new URL(page.url()).pathname;
      if (resp && resp.status() >= 400) {
        skipped.push({ screen: screen.name, width, lang, why: `HTTP ${resp.status()}` });
        return;
      }
      if (screen.needsLogin && /^\/(login|auth)/.test(finalPath)) {
        skipped.push({ screen: screen.name, width, lang, why: "로그인 필요 — --storage 없이는 미검사" });
        return;
      }
      await settlePage(page);
      await injectDetectors(page);
      if (wantsFont) {
        const fonts = await page.evaluate((roles) => window.__qaSweep.roleFonts(roles), FONT_ROLES);
        for (const [role, v] of Object.entries(fonts)) {
          const k = `${screen.name}|${lang}|${role}`;
          fontMap.set(k, { ...(fontMap.get(k) || {}), [width]: v.size, text: v.text });
        }
      }
      if (!runDetectors) return;
      const { findings, notes: n } = await runPageDetectors(page, { lang, enabled: args.detectors });
      notes.push(`${tag}: ${n.join(" / ")}`);
      const capCount = {};
      for (const f of findings) {
        const detector = detectorOf(f.id);
        const row = { screen: screen.name, width, lang, detector, id: f.id, severity: f.severity, summary: f.summary, detail: f.detail, key: f.key };
        capCount[f.id] = (capCount[f.id] || 0) + 1;
        if (args.capture && capCount[f.id] <= 3) {
          const file = `${screen.name}-${width}-${lang}-${f.id}-${capCount[f.id]}.png`;
          if (await captureFinding(page, f, path.join(capDir, file))) row.capture = `captures/${file}`;
        }
        const fp = matchFp(fps, row);
        if (fp) row.fp = fp.reason;
        rows.push(row);
      }
    } catch (e) {
      skipped.push({ screen: screen.name, width, lang, why: `실행 오류: ${String(e.message || e).split("\n")[0]}` });
    } finally {
      await ctx.close();
    }
  };
  let next = 0;
  await Promise.all(Array.from({ length: Math.max(1, args.jobs) }, async () => {
    while (next < jobs.length) await runJob(jobs[next++]);
  }));
  await browser.close();

  for (const [k, sizes] of fontMap) {
    const [screen, lang, role] = k.split("|");
    const { text, ...bySize } = sizes;
    const j = judgeFontJitter(bySize);
    if (!j) continue;
    const row = { screen, width: "390/1024/1440", lang, detector: "font-jitter", id: "font-jitter", severity: "warn", summary: `${role} 글자 크기가 폭마다 다름(${j.text}, 폭당 크기 편차 ${j.spread}%)`, detail: `"${text}"`, key: `font:${role}` };
    const fp = matchFp(fps, row);
    if (fp) row.fp = fp.reason;
    rows.push(row);
  }

  const order = (r) => `${r.screen}|${String(r.lang)}|${String(r.width).padStart(5)}|${r.detector}`;
  rows.sort((a, b) => order(a).localeCompare(order(b)));
  const real = rows.filter((r) => !r.fp);
  const fpRows = rows.filter((r) => r.fp);
  const errors = real.filter((r) => r.severity === "error");
  const warns = real.filter((r) => r.severity !== "error");

  const md = [];
  md.push(`# UI 자동 훑기 결과`);
  md.push("");
  md.push(`- 실행: ${startedAt.toISOString()} · 대상 ${args.base}${sha ? ` (x-release-sha ${sha.slice(0, 9)})` : ""}`);
  md.push(`- 화면 ${screens.map((s) => s.name).join("·")} × 폭 ${widths.join("·")} × 언어 ${langs.join("·")}`);
  md.push(`- 새 오류 ${errors.length} · 새 경고 ${warns.length} · 오탐 목록 ${fpRows.length} · 건너뜀 ${skipped.length}`);
  md.push("");
  const table = (list) => {
    if (!list.length) return ["(없음)", ""];
    const t = ["| 화면 | 폭 | 언어 | 탐지기 | 등급 | 내용 | 근거 |", "|---|---|---|---|---|---|---|"];
    for (const r of list) t.push(`| ${r.screen} | ${r.width} | ${r.lang} | ${DETECTORS[r.detector] || r.detector} | ${r.severity} | ${esc(r.summary)} — ${esc((r.detail || "").slice(0, 140))} | ${r.capture ? `![](${r.capture})` : ""}${r.capture ? ` ${r.capture}` : ""} |`);
    return [...t, ""];
  };
  md.push("## 새로 찾은 문제", "", ...table([...errors, ...warns]));
  md.push("## 탐지기별 개수(새 문제)", "", "| 탐지기 | error | warn |", "|---|---|---|");
  for (const [d, label] of Object.entries(DETECTORS)) md.push(`| ${label} | ${errors.filter((r) => r.detector === d).length} | ${warns.filter((r) => r.detector === d).length} |`);
  md.push("");
  md.push("## 오탐(알려진 것 — 문제로 세지 않음)", "");
  if (fpRows.length) {
    md.push("| 화면 | 폭 | 언어 | 탐지기 | 내용 | 오탐 사유 |", "|---|---|---|---|---|---|");
    for (const r of fpRows) md.push(`| ${r.screen} | ${r.width} | ${r.lang} | ${DETECTORS[r.detector] || r.detector} | ${esc(r.summary)} | ${esc(r.fp)} |`);
  } else md.push("(없음)");
  md.push("");
  if (skipped.length) {
    md.push("## 건너뜀(미검사)", "", "| 화면 | 폭 | 언어 | 이유 |", "|---|---|---|---|");
    for (const s of skipped) md.push(`| ${s.screen} | ${s.width} | ${s.lang} | ${esc(s.why)} |`);
    md.push("");
  }
  md.push("## 글자 크기 측정(역할별, 폭마다)", "", "| 화면 | 언어 | 역할 | 390 | 1024 | 1440 | 글 |", "|---|---|---|---|---|---|---|");
  for (const [k, sizes] of [...fontMap].sort()) {
    const [screen, lang, role] = k.split("|");
    md.push(`| ${screen} | ${lang} | ${role} | ${sizes[390] ?? "-"} | ${sizes[1024] ?? "-"} | ${sizes[1440] ?? "-"} | ${esc(sizes.text || "")} |`);
  }
  md.push("");
  md.push("## 화면별 측정 메모", "", ...notes.map((n) => `- ${esc(n)}`), "");
  writeFileSync(path.join(args.out, "sweep.md"), md.join("\n"));
  writeFileSync(path.join(args.out, "sweep.json"), JSON.stringify({ base: args.base, sha, startedAt, rows, skipped }, null, 1));
  console.log(`qa-sweep: 새 오류 ${errors.length} · 새 경고 ${warns.length} · 오탐 ${fpRows.length} · 건너뜀 ${skipped.length} → ${path.join(args.out, "sweep.md")}`);
  return errors.length || (args.strict && warns.length) ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(`qa-sweep 실행 실패: ${e.message}`);
    process.exit(2);
  },
);
