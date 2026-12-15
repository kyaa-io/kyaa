-- replace_onchain_verified_snapshot validates and stores one large jsonb publication. Since 2026-12-08 it needs 3 to 9 seconds
-- (RDS log, ONCHAIN-SNAPSHOT-STALE-LOGS-1215), and the 8 s service_role limit of 20270119900000 cancels it ("canceling statement
-- due to statement timeout"), so the live dashboard's on-chain snapshot stops refreshing. Like ensure_home_rankings, this one
-- RPC gets its own limit; the role default for every other request stays at 8 s. Rollback: supabase/rollback/20270120152000_onchain_snapshot_save_timeout.sql.
begin;
set local lock_timeout = '5s';

alter function public.replace_onchain_verified_snapshot(jsonb, jsonb) set statement_timeout = '30s';

-- PostgREST reads function settings when it loads its schema cache.
notify pgrst, 'reload schema';
commit;
