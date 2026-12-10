-- OPS-DUKJIL-WIRE-QUEUE-1210-R2: the AWS databases have no pg_cron, so the jobs that migrations registered with cron.schedule never
-- ran there (a failed comment reward waited 27 hours on 2026-12-09). The AWS maintenance schedule now calls them by RPC as
-- service_role (infrastructure/aws/platform/cron-ownership.json maintenanceTasks). Two of them had no service_role grant because
-- they were written for pg_cron, which runs as the owner:
--   retry_fan_tier_bonus_grants(integer): pays tier bonuses left pending.
--   request_share_proof_capture_cleanup(): queues decided repost captures for deletion after the retention period.
-- The retry functions pay up to 50 rows in one call; one slow row under the 8 s request limit of service_role would cancel the
-- whole call and no attempt would be counted, so each gets its own limit (PostgREST hoists a called function's statement_timeout
-- into the request transaction, as in 20270119900000). Rollback: supabase/rollback/20270120087000_maintenance_schedule_runners.sql.
begin;
set local lock_timeout = '5s';

grant execute on function public.retry_fan_tier_bonus_grants(integer), public.request_share_proof_capture_cleanup() to service_role;

alter function public.retry_dukjil_wire_failures(integer) set statement_timeout = '30s';
alter function public.retry_dukjil_content_corrections(integer) set statement_timeout = '30s';
alter function public.retry_fan_tier_bonus_grants(integer) set statement_timeout = '30s';

notify pgrst, 'reload schema';
commit;
