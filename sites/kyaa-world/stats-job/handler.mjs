// Counts the wallets of the last 30 days once an hour and publishes them as /live/stats-monthly.json.
// Runs as an AWS Lambda (handler). `node stats-job/handler.mjs` prints the same JSON without writing anywhere.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { countMonthlyWallets, FALLBACK_HUB_ADDRESS, MONTHLY_STATS_PATH, parseLiveDashboard } from '../lib.mjs';

const DASHBOARD_URL = 'https://kyaa.io/api/public/live-dashboard';

export async function fetchJson(url) {
  const response = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).host}`);
  return response.json();
}

// Throws instead of publishing a partial count: the previous file then ages out on the page after three hours.
export async function aggregate(fetchPage = fetchJson, now = Date.now()) {
  const dashboard = await fetchPage(DASHBOARD_URL).then(parseLiveDashboard, () => null);
  const value = await countMonthlyWallets(fetchPage, dashboard?.hubAddress ?? FALLBACK_HUB_ADDRESS, now);
  if (value === null) throw new Error('explorer history incomplete');
  return { schemaVersion: 1, monthlyActiveWallets: value, windowDays: 30, aggregatedAt: new Date(now).toISOString() };
}

export async function handler() {
  // Shipped with the Lambda runtime; require() finds it through NODE_PATH, which an ES import does not read.
  const { S3Client, PutObjectCommand } = createRequire(import.meta.url)('@aws-sdk/client-s3');
  const result = await aggregate();
  await new S3Client({}).send(new PutObjectCommand({
    Bucket: process.env.STATS_BUCKET,
    Key: MONTHLY_STATS_PATH.slice(1),
    Body: JSON.stringify(result),
    ContentType: 'application/json',
    CacheControl: 'public,max-age=300',
  }));
  console.log(JSON.stringify(result));
  return result;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) console.log(JSON.stringify(await aggregate()));
