-- Rollback of 20270120152000: replace_onchain_verified_snapshot goes back to the service_role default (8 s).
begin;
set local lock_timeout = '5s';

alter function public.replace_onchain_verified_snapshot(jsonb, jsonb) reset statement_timeout;

notify pgrst, 'reload schema';
commit;
