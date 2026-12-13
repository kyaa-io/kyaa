#!/usr/bin/env bash
# Signup raffle draw: why signup_raffle_draw.sql stopped on a clean-chain database ("permission denied for schema extensions"),
# the local-only setting that lets it run, and a successful run of the stored draw and the member's result read
# (docs/state-machines/wallet.md §4-1, §10-2; WALLET-STATE-SCENARIO-EVIDENCE).
#
# Cause: scripts/verify-clean-migration-chain.sh creates the `extensions` schema but does not give service_role USAGE on it (the
# Supabase platform does). The migration function record_signup_raffle_draw is security definer and calls extensions.digest as its
# owner, so it works. The test file runs as service_role and calls extensions.digest itself in an assertion (line 44), which is what fails.
# Fix, local disposable database only: grant usage on schema extensions to service_role, then run the unchanged test file.
# No migration, no application code, no DEV or production database.
#
# Run it as the shell assertion of the chain:
#   BYUS_CLEAN_DB_SHELL_ASSERTION_FILE=supabase/tests/signup_raffle_draw_evidence.sh scripts/verify-clean-migration-chain.sh
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../.." && pwd)"
sql() { psql -XAtq -v ON_ERROR_STOP=1 -c "$1"; }
fail() { echo "signup_raffle_draw_evidence failed: $1" >&2; exit 1; }
[[ $(sql 'select current_database()') == byus_clean ]] || fail "not the disposable clean-chain database"

echo "== 1. the privilege picture before the fix"
sql "select 'service_role usage on schema extensions: '||has_schema_privilege('service_role','extensions','usage'),
            'record_signup_raffle_draw security definer: '||(select prosecdef from pg_proc where oid='public.record_signup_raffle_draw(text,timestamptz,text,uuid,uuid,jsonb,jsonb)'::regprocedure),
            'record function owner: '||(select pg_get_userbyid(proowner) from pg_proc where oid='public.record_signup_raffle_draw(text,timestamptz,text,uuid,uuid,jsonb,jsonb)'::regprocedure)"
[[ $(sql "select has_schema_privilege('service_role','extensions','usage')") == f ]] || fail "service_role already has usage on extensions; the cause below no longer applies"

echo "== 2. the unchanged test file fails exactly where the test itself calls extensions.digest"
set +e
out=$(psql -X -v ON_ERROR_STOP=1 -f "$here/signup_raffle_draw.sql" 2>&1); rc=$?
set -e
echo "$out" | tail -6
[[ $rc -ne 0 && "$out" == *"permission denied for schema extensions"* && "$out" == *"extensions.digest(repeat('a',64)"* && "$out" == *"at ASSERT"* ]] || fail "expected the digest assertion of the test to be denied"

echo "== 3. the stored draw itself works as service_role before the fix (the function runs as its owner); only the test's own digest call is denied"
r=$(psql -XAtq -v ON_ERROR_STOP=1 <<'SQL'
begin;
set local role service_role;
select (public.record_signup_raffle_draw('probe-event', now() - interval '1 minute', repeat('c',64),
  'ab260500-0000-4000-8000-0000000000a1', 'ab260500-0000-4000-8000-0000000000a2',
  '[{"userId":"ab260500-0000-4000-8000-000000000001","entries":1}]', '[{"userId":"ab260500-0000-4000-8000-000000000001","entries":1}]'))->>'created';
rollback;
SQL
)
[[ "$r" == true ]] || fail "the stored draw could not be created as service_role: $r"
echo "created via record_signup_raffle_draw as service_role: $r"
d=$(psql -XAtq <<'SQL' 2>&1 || true
begin;
set local role service_role;
select encode(extensions.digest('a','sha256'),'hex');
rollback;
SQL
)
[[ "$d" == *"permission denied for schema extensions"* ]] || fail "expected a direct extensions.digest call as service_role to be denied, got: $d"
echo "direct extensions.digest as service_role: denied (as in step 2)"

echo "== 4. local-only setting: give service_role usage on schema extensions (the Supabase platform already does), then the unchanged test"
sql "grant usage on schema extensions to service_role"
psql -X -v ON_ERROR_STOP=1 -f "$here/signup_raffle_draw.sql" 2>&1 | tail -4
echo "signup_raffle_draw.sql: PASS"

echo "== 5. the stored draw and the member's result read, through the real application code on the real SQL functions"
sql "delete from public.signup_raffle_draws where event_id = 'kyaa-raffle-202611'"
( cd "$root/apps/web" && SIGNUP_RAFFLE_LIVE_DB=1 "$root/node_modules/.bin/vitest" run server/signup-event/result.live-db.test.ts --reporter=verbose 2>&1 | tail -14 )
echo "stored rows after the run: $(sql "select count(*) from public.signup_raffle_draws where event_id = 'kyaa-raffle-202611'")"
# The disposable database is thrown away with the chain; leave nothing behind anyway.
sql "delete from public.signup_raffle_draws where event_id = 'kyaa-raffle-202611'"
echo "signup_raffle_draw_evidence: PASS"
