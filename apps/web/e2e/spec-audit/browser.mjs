// UI-SPEC-AUDIT-1214 — 시스템 Chrome 대신 Playwright 가 받아 둔 chrome-headless-shell 의 경로를 찾는다.
import { chromium } from "@playwright/test";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export function findHeadlessShell() {
  const roots = [process.env.PLAYWRIGHT_BROWSERS_PATH, path.join(os.homedir(), "Library/Caches/ms-playwright"), path.join(os.homedir(), ".cache/ms-playwright")].filter(Boolean);
  const wantRev = /chromium-(\d+)/.exec(chromium.executablePath())?.[1];
  for (const root of roots) {
    if (!existsSync(root)) continue;
    const dirs = readdirSync(root).filter((d) => /^chromium_headless_shell-\d+$/.test(d)).sort((x, y) => Number(y.split("-")[1]) - Number(x.split("-")[1]));
    dirs.sort((x, y) => Number(x.endsWith(`-${wantRev}`)) - Number(y.endsWith(`-${wantRev}`))).reverse();
    for (const d of dirs) {
      const base = path.join(root, d);
      for (const sub of readdirSync(base)) {
        const bin = path.join(base, sub, "chrome-headless-shell");
        if (existsSync(bin)) return bin;
      }
    }
  }
  throw new Error("chrome-headless-shell 를 찾지 못함(npx playwright install chromium-headless-shell). 시스템 Chrome 은 쓰지 않는다.");
}

