#!/usr/bin/env node
// Home load probe (INCIDENT-HOME-OUTAGE-1202): opens the home document at a fixed rate for a fixed time, the way the 12/02 06:10 crowd did
// (document requests only, no follow-up asset or API calls), and prints one JSON summary. No dependencies; runs on the GCP gate VM, mini or a Mac.
//
//   node scripts/home-load-probe.mjs [--url https://dev.kyaa.io/?locale=ko] [--rps 5] [--seconds 180] [--timeout-ms 15000] [--max-p90-ms N]
//
// Only for DEV or a local app. It refuses kyaa.io and other production hosts.
// The database side (reads per render) is counted afterwards from the app logs: see the summary's `window`, and the `public_read` and
// `home_query` events of that window.

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback; };
const url = new URL(opt("url", "https://dev.kyaa.io/?locale=ko"));
const rps = Number(opt("rps", "5"));
const seconds = Number(opt("seconds", "180"));
const timeoutMs = Number(opt("timeout-ms", "15000"));
const maxP90 = opt("max-p90-ms", null);

const PRODUCTION = new Set(["kyaa.io", "www.kyaa.io", "byus.kr", "www.byus.kr", "origin.kyaa.io"]);
if (PRODUCTION.has(url.hostname)) { console.error(`REFUSED: ${url.hostname} is production`); process.exit(2); }
if (!(rps > 0 && rps <= 20) || !(seconds > 0 && seconds <= 600)) { console.error("REFUSED: --rps must be 1..20 and --seconds 1..600"); process.exit(2); }

const results = [];
const startedAt = new Date();
async function hit(index) {
  const started = performance.now();
  try {
    const response = await fetch(url, {
      headers: { accept: "text/html", "user-agent": "kyaa-home-load-probe/1 (INCIDENT-HOME-OUTAGE-1202)" },
      signal: AbortSignal.timeout(timeoutMs), redirect: "manual",
    });
    // The home streams: the request ends when the last section has arrived, which is what a visitor waits for.
    const body = await response.text();
    results.push({ index, status: response.status, ms: performance.now() - started, bytes: body.length, release: response.headers.get("x-release-sha") });
  } catch (error) {
    results.push({ index, status: error?.name === "TimeoutError" ? "timeout" : "error", ms: performance.now() - started, bytes: 0 });
  }
}

const total = Math.round(rps * seconds);
const pending = [];
const t0 = performance.now();
for (let i = 0; i < total; i += 1) {
  const due = t0 + (i * 1000) / rps;
  const wait = due - performance.now();
  if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
  pending.push(hit(i)); // fire at the fixed rate without waiting for the answer, like the 12/02 client
}
await Promise.all(pending);
const endedAt = new Date();

const ms = results.map(r => r.ms).sort((a, b) => a - b);
const pick = q => Math.round(ms[Math.min(ms.length - 1, Math.floor(q * ms.length))] ?? 0);
const statuses = {};
for (const r of results) statuses[r.status] = (statuses[r.status] ?? 0) + 1;
const summary = {
  url: url.href, rps, seconds, requests: results.length,
  window: { from: startedAt.toISOString(), to: endedAt.toISOString() },
  statuses, ms: { p50: pick(0.5), p90: pick(0.9), p99: pick(0.99), max: Math.round(ms.at(-1) ?? 0) },
  releases: [...new Set(results.map(r => r.release).filter(Boolean))],
};
console.log(JSON.stringify(summary));
const ok = results.every(r => r.status === 200) && (maxP90 === null || summary.ms.p90 <= Number(maxP90));
process.exit(ok ? 0 : 1);
