// The AWS databases (RDS) have no pg_cron, pg_net or Vault. A migration that registers a pg_cron job therefore schedules
// nothing there, and the clean-chain check cannot see it because it replays migrations against a stand-in cron schema.
// 2026-12-09: a failed reward stayed in dukjil_wire_failures for 27 hours because 'dukjil-wire-retry' existed only in pg_cron.
// These checks fail when a migration depends on something the AWS databases do not have.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readdir, readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const manifest = JSON.parse(await read('infrastructure/aws/platform/cron-ownership.json'));
const template = JSON.parse(await read('infrastructure/aws/platform/scheduled-workers.json'));
const migrations = [];
for (const file of (await readdir(new URL('supabase/migrations/', root))).filter(name => name.endsWith('.sql')).sort()) {
  migrations.push({ file, sql: (await read(`supabase/migrations/${file}`)).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, '') });
}

// Extensions installed on the AWS databases (pg_extension on prod and dev, 2026-12-10).
const installedExtensions = ['btree_gist', 'pg_trgm', 'pgcrypto', 'plpgsql'];
// Supabase platform extensions. The migration appliers drop these four lines from this one file; nothing after it may add one.
const strippedPlatformExtensions = { '20260720113000_infrastructure.sql': ['pg_cron', 'pg_net', 'supabase_vault'] };
// Files written for Supabase before the move to AWS. Their pg_net and Vault calls were retired with the move.
const legacyPlatformFiles = [
  '20260720144500_infrastructure_health.sql', '20260721003000_queue_maintenance_bootstrap.sql',
  '20260721020000_worker_invocation_bootstrap.sql', '20260721021500_secure_worker_invocation_jwt.sql',
];

// pg_cron registration in any spelling PostgreSQL accepts: cron.schedule('job', …), CRON.SCHEDULE ('job', …),
// "cron" . "schedule"(job_name => 'job', …), cron.schedule_in_database('job', …). Group 1 is the job name when it is a literal.
const cronScheduleMention = /"?\bcron\b"?\s*\.\s*"?schedule(?:_in_database)?\b"?/gi;
const cronScheduleCall = new RegExp(`${cronScheduleMention.source}\\s*\\(\\s*(?:job_name\\s*=>\\s*)?(?:'([^']+)'(?=\\s*,))?`, 'gi');
// pg_net and Vault references, read the same way as the pg_cron calls above: any case, quoted identifiers, and white space or
// line breaks around the dot and before the parenthesis (net . http_post (…), "vault" ."decrypted_secrets", NET.HTTP_GET(…)).
const platformCall = /"?\bnet\b"?\s*\.\s*"?http_[a-z_]+\b"?\s*\(|"?\bvault\b"?\s*\.\s*"?(?:secrets|decrypted_secrets|create_secret|update_secret)\b"?/i;

test('every pg_cron job a migration registers has an AWS schedule that runs it', () => {
  const scheduled = new Map(Object.values(template.Resources).filter(resource => resource.Type === 'AWS::Scheduler::Schedule')
    .map(resource => [JSON.parse(resource.Properties.Target.Input['Fn::Sub']).task ?? 'mint-worker', resource.Properties.ScheduleExpression]));
  const jobs = migrations.flatMap(({ file, sql }) => [...sql.matchAll(cronScheduleCall)].map(match => ({ file, name: match[1] })));
  assert(jobs.length >= 17);
  for (const { file, name } of jobs) {
    // A job name must be a literal so this check can read it.
    assert(name, `PG_CRON_JOB_NAME_NOT_LITERAL ${file}`);
    const replacement = manifest.legacyPgJobs.find(job => job.name === name)?.replacement;
    assert(replacement, `PG_CRON_JOB_WITHOUT_AWS_SCHEDULE ${name} (${file}): add it to cron-ownership.json legacyPgJobs and maintenanceTasks, scheduled-workers.json and maintenanceRpcs`);
    assert(scheduled.has(replacement), `AWS_SCHEDULE_MISSING ${replacement} for ${name} (${file})`);
  }
  // Every mention of a pg_cron scheduling function must be one of the calls read above: a spelling this check cannot parse
  // (a name built at run time, a function reference passed around) fails instead of passing unseen.
  for (const { file, sql } of migrations) {
    assert.equal([...sql.matchAll(cronScheduleMention)].length, jobs.filter(job => job.file === file).length, `PG_CRON_JOB_NAME_NOT_LITERAL ${file}`);
  }
});

test('the maintenance worker runs exactly the listed database functions', async () => {
  const source = await read('apps/web/server/mobile-media/aws-entry.ts');
  const block = source.slice(source.indexOf('export const maintenanceRpcs'), source.indexOf('} as const;'));
  const actual = Object.fromEntries([...block.matchAll(/"([a-z0-9-]+)"\s*:\s*"([a-z0-9_]+)"/g)].map(match => [match[1], match[2]]));
  assert.deepEqual(actual, Object.fromEntries(manifest.maintenanceTasks.map(task => [task.name, task.rpc])));
  const defined = new Set(migrations.flatMap(({ sql }) => [...sql.matchAll(/create\s+(?:or\s+replace\s+)?function\s+public\.([a-z0-9_]+)/gi)].map(match => match[1])));
  for (const task of manifest.maintenanceTasks) assert(defined.has(task.rpc), `MAINTENANCE_FUNCTION_UNDEFINED ${task.rpc}`);
});

test('migrations use only what the AWS databases have', () => {
  for (const { file, sql } of migrations) {
    for (const match of sql.matchAll(/create\s+extension\s+(?:if\s+not\s+exists\s+)?"?([a-z0-9_]+)"?/gi)) {
      const name = match[1].toLowerCase();
      assert(installedExtensions.includes(name) || strippedPlatformExtensions[file]?.includes(name),
        `EXTENSION_NOT_ON_AWS_DATABASE ${name} (${file}): install it on RDS first, then list it in this check`);
    }
    if (legacyPlatformFiles.includes(file)) continue;
    assert(!platformCall.test(sql), `SUPABASE_PLATFORM_CALL ${file}: pg_net and Vault do not exist on RDS`);
  }
});
