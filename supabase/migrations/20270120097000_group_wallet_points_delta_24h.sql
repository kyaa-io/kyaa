-- Display-only: the signed-in account's net mileage (fan_point) change over the last 24 hours, for the goods tab balance card
-- (report 199427). It sums the same ledger rows group_wallet_balance sums, limited to created_at within 24 hours, so
-- "balance now - balance 24 hours ago" equals this value. No table, ledger row or existing function changes.
-- Deploy order: either. The app asks for it only on GET /api/me/wallet?delta=24h and leaves pointsDelta24h out when the
-- function is missing or fails; nothing calls the function before the app ships.
-- The function reads mobile_fan_economy_ledger directly as its owner, exactly as group_wallet_balance does, so it needs the
-- same owner (the role that applies migrations). Only service_role may execute it.
-- Re-runnable (create or replace; grants are repeatable). Rollback: supabase/rollback/20270120097000_group_wallet_points_delta_24h.sql.
begin;
set local lock_timeout = '5s';
create or replace function public.read_owned_group_wallet_points_delta_24h(p_app_user_id uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('pointsDelta24h', coalesce(sum(amount), 0)::bigint)
  from public.mobile_fan_economy_ledger
  where app_user_id = p_app_user_id and asset = 'fan_point' and created_at > clock_timestamp() - interval '24 hours'
$$;
revoke all on function public.read_owned_group_wallet_points_delta_24h(uuid) from public, anon, authenticated, service_role;
grant execute on function public.read_owned_group_wallet_points_delta_24h(uuid) to service_role;
commit;
notify pgrst, 'reload schema';
