import { execFileSync } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { readSignupRaffleDraw, recordSignupRaffleDraw } from './database';
import type { DataClient } from '../data/client';
import { signupRaffleResultFor } from './result';

// The route GET /api/signup-event/result reads the stored draw with readSignupRaffleDraw and answers with signupRaffleResultFor.
// This runs those two steps (and the admin route's recordSignupRaffleDraw) against the real SQL functions of the disposable
// clean-chain database, as the service_role the app server uses. It only runs when supabase/tests/signup_raffle_draw_evidence.sh
// sets SIGNUP_RAFFLE_LIVE_DB (and PGHOST/PGPORT/PGDATABASE); a normal `vitest run` skips it.
const live = process.env.SIGNUP_RAFFLE_LIVE_DB === '1';

// A DataClient stand-in: each rpc is one psql call as service_role against the disposable database.
function serviceRoleDatabase() {
  const asJson = (value: unknown) => `'${JSON.stringify(value).replace(/'/g, "''")}'::jsonb`;
  const text = (value: string) => `'${value.replace(/'/g, "''")}'`;
  const run = (sql: string) => execFileSync('psql', ['-X', '-A', '-t', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql], {
    encoding: 'utf8', env: { ...process.env, PGOPTIONS: '-c role=service_role' }, stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
  // The code under test only calls rpc(name, args) and reads { data, error }; the stand-in is typed as the client's rpc pick.
  const database = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      try {
        if (name === 'read_signup_raffle_draw') return { data: JSON.parse(run(`select public.read_signup_raffle_draw(${text(String(args.p_event_id))})::text`) || 'null'), error: null };
        if (name === 'record_signup_raffle_draw') {
          const sql = `select public.record_signup_raffle_draw(${text(String(args.p_event_id))}, ${text(String(args.p_closes_at))}::timestamptz, ${text(String(args.p_seed))}, ${text(String(args.p_actor))}::uuid, ${text(String(args.p_allowlist_id))}::uuid, ${asJson(args.p_candidates)}, ${asJson(args.p_winners)})::text`;
          return { data: JSON.parse(run(sql)), error: null };
        }
        throw new Error(`unexpected rpc ${name}`);
      } catch (error) {
        return { data: null, error: { message: String((error as { stderr?: unknown }).stderr ?? (error as Error).message) } };
      }
    },
  } as unknown as Pick<DataClient, 'rpc'>;
  return { run, database };
}

const [alice, bob, carol, dan, erin] = [1, 2, 3, 4, 5].map(n => `ab260500-0000-4000-8000-00000000010${n}`);
const admin = 'ab260500-0000-4000-8000-0000000001a1', allowlist = 'ab260500-0000-4000-8000-0000000001a2';

describe.skipIf(!live)('a stored signup raffle draw and what each member sees (real SQL functions)', () => {
  it('answers pending before any draw, then won / lost / not-entered from the stored draw only', async () => {
    const { run, database } = serviceRoleDatabase();
    expect(run('select current_user')).toBe('service_role');
    const entered = (...ids: string[]) => async () => ids.length > 0;

    // 1. nothing stored yet: the stored-draw read is null and every member sees pending.
    expect(await readSignupRaffleDraw(database)).toBeNull();
    expect(await signupRaffleResultFor(alice, null, entered(alice))).toEqual({ state: 'pending' });

    // 2. the admin route's call: the first draw after the close is stored (the closing time is an hour ago on the database clock).
    const closesAt = new Date(Date.now() - 3600_000).toISOString();
    const candidates = [alice, bob, carol, dan].map((userId, i) => ({ userId, entries: 4 - i }));
    const winners = [alice, bob, carol].map((userId, i) => ({ userId, entries: 4 - i }));
    const first = await recordSignupRaffleDraw(database, { closesAt, seed: 'a'.repeat(64), actor: admin, allowlistId: allowlist, candidates, winners });
    expect(first.created).toBe(true);
    expect(first.winners).toEqual(winners);

    // 3. a second draw (another admin's retry: other seed, other winners) gets the first one back unchanged.
    const again = await recordSignupRaffleDraw(database, { closesAt, seed: 'b'.repeat(64), actor: admin, allowlistId: allowlist, candidates, winners: [{ userId: erin, entries: 1 }] });
    expect(again.created).toBe(false);
    expect(again.winners).toEqual(winners);
    expect(again.seedSha256).toBe(first.seedSha256);

    // 4. the member route's read: the same stored draw, parsed by the strict schema, and what each member is told.
    const stored = await readSignupRaffleDraw(database);
    expect(stored?.winners).toEqual(winners);
    expect(stored?.seedSha256).toBe(first.seedSha256);
    expect(await signupRaffleResultFor(alice, stored, entered(alice))).toEqual({ state: 'won', usd: 100 });
    expect(await signupRaffleResultFor(bob, stored, entered(bob))).toEqual({ state: 'won', usd: 50 });
    expect(await signupRaffleResultFor(carol, stored, entered(carol))).toEqual({ state: 'won', usd: 50 });
    expect(await signupRaffleResultFor(dan, stored, async () => true)).toEqual({ state: 'lost' });
    expect(await signupRaffleResultFor(erin, stored, async () => false)).toEqual({ state: 'not-entered' });
    // The answer never carries another member's id or the seed.
    expect(JSON.stringify(await signupRaffleResultFor(dan, stored, async () => true))).not.toMatch(/userId|seed|ab260500/);
  });
});
