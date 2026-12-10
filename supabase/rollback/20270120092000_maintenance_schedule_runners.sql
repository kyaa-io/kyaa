-- Rollback of 20270120092000 (schedules first: disable or remove the fan-tier-bonus-retry and share-proof-capture-cleanup AWS
-- schedules, otherwise their calls fail with 42501 every run).
begin;
set local lock_timeout = '5s';

revoke execute on function public.retry_fan_tier_bonus_grants(integer), public.request_share_proof_capture_cleanup() from service_role;

alter function public.retry_dukjil_wire_failures(integer) reset statement_timeout;
alter function public.retry_dukjil_content_corrections(integer) reset statement_timeout;
alter function public.retry_fan_tier_bonus_grants(integer) reset statement_timeout;

notify pgrst, 'reload schema';
commit;
