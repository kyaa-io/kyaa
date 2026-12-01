// Entry for launchd and for hand registration. Usage: see README.md. Private files live in ~/.config/kyaa-live-commerce.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { collect, failureStreaks, send } from "./collect-core.mjs";

const root = process.env.LIVE_COMMERCE_HOME ?? join(homedir(), ".config", "kyaa-live-commerce");
const readJson = (path, fallback) => existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : fallback;
const config = readJson(join(root, "config.json"), null);
if (!config) { console.error("CONFIG_MISSING"); process.exit(2); }
const names = config.targets ?? ["dev"];
if (!names.length || names.some(name => !["dev", "prod"].includes(name))) { console.error("TARGET_INVALID"); process.exit(2); }
// The same dedicated key as the SNS collector, one per target.
const secretDir = config.secretDir ?? join(homedir(), ".config", "kyaa-sns");
const targets = names.map(name => ({ name, secret: readFileSync(join(secretDir, `${name}.secret`), "utf8").trim(),
  endpoint: `${name === "dev" ? "https://dev.kyaa.io" : "https://kyaa.io"}/api/internal/live-commerce` }));

const manual = process.argv.indexOf("--manual");
if (manual >= 0) {
  // A hand-registered list (Naver). It is never the whole schedule, so nothing is cancelled by it.
  const request = JSON.parse(readFileSync(process.argv[manual + 1], "utf8"));
  for (const target of targets) {
    console.log(target.name, JSON.stringify(await send(fetch, target, { ...request, complete: false, collectorError: null })));
  }
} else {
  mkdirSync(root, { recursive: true });
  const statusPath = join(root, "status.json"), previous = readJson(statusPath, {});
  const run = await collect({ fetcher: fetch, sources: config.sources ?? [], targets, state: previous.state });
  const { streaks, alerts } = failureStreaks(previous.streaks, run.results);
  const failed = run.results.some(result => !result.ok);
  writeFileSync(`${statusPath}.tmp`, JSON.stringify({ ranAt: new Date().toISOString(), exitCode: failed ? 1 : 0, results: run.results, notices: run.notices, streaks, state: run.state }, null, 2), { mode: 0o600 });
  renameSync(`${statusPath}.tmp`, statusPath);
  for (const result of run.results) console.log(JSON.stringify(result));
  for (const message of [...alerts, ...run.notices]) {
    console.log(message);
    execFile("osascript", ["-e", `display notification ${JSON.stringify(message)} with title "kyaa 라이브커머스 수집"`], { timeout: 10_000 }, () => {});
  }
  process.exitCode = failed ? 1 : 0;
}
