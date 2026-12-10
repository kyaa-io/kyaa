-- Rollback of 20270120097000. The app leaves pointsDelta24h out once the function is gone, so no app change is needed first.
begin;
set local lock_timeout = '5s';
drop function if exists public.read_owned_group_wallet_points_delta_24h(uuid);
commit;
notify pgrst, 'reload schema';
