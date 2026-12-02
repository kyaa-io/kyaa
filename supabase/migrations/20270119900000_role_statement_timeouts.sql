-- INCIDENT-STATEMENT-TIMEOUT-1202: production had no statement_timeout (boot value 0), so when the app (10 s) gave up on a
-- request its query kept running. On 2026-12-02 06:10 the queued home gallery reads held both database cores at 99 % for
-- 18 minutes and the site did not recover on its own. Every web and worker call reaches the database through PostgREST as
-- one of the three roles below, and PostgREST v14 applies the impersonated role's settings to each request's transaction.
--   service_role, authenticated: 8 s. anon: 3 s (public requests only; the app server signs as service_role).
-- A function that legitimately runs longer gets its own limit; PostgREST hoists a called function's statement_timeout
-- into the request transaction. Only the functions the app calls by RPC need it (a nested function's limit has no effect):
--   chemi_complete_account_deletion: production mean 7.4 s (pg_stat_user_functions, 83 calls), account deletion worker.
--   ensure_home_rankings: rebuilds the home ranking day when the stored one is stale; a failed rebuild would repeat on
--   every home request.
-- Direct database sessions (byus_admin migrations and manual SQL, kyaa_growth_reporter, the mirsona project) keep their
-- own settings. Rollback: supabase/rollback/20270119900000_role_statement_timeouts.sql.
begin;
set local lock_timeout = '5s';

-- Changing another role's defaults needs CREATEROLE with ADMIN OPTION on that role (PostgreSQL 16+). The apply role
-- (postgres) has neither; the login role (byus_admin) has both for these three roles. Switch for these statements only and
-- return to the role the migration was started with.
do $roles$
declare previous text := current_user;
begin
  reset role;
  alter role service_role set statement_timeout = '8s';
  alter role authenticated set statement_timeout = '8s';
  alter role anon set statement_timeout = '3s';
  execute format('set role %I', previous);
end
$roles$;

alter function public.chemi_complete_account_deletion(uuid, uuid) set statement_timeout = '60s';
alter function public.ensure_home_rankings(timestamp with time zone) set statement_timeout = '30s';

-- PostgREST reads role settings and function settings when it loads its schema cache.
notify pgrst, 'reload schema';
commit;
