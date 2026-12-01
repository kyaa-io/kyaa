-- PERF-ME-SUMMARY-NOTIF-1201: the hearts of all of one owner's passports in one call.
-- /api/me/summary?hearts=1 read the passport list and then called passport_hearts once per passport (20 passports: 21 requests, 2 waits).
-- Same value per passport (passport_hearts). SECURITY INVOKER: it reads nothing the caller (service_role) could not already read.
-- Apply before the app that calls it; without it the summary still answers and only leaves passport.hearts out.
-- Rollback: supabase/rollback/20270118300100_owned_passport_hearts_batch.sql (roll the app back first).
begin;
set local lock_timeout = '5s';

create function public.read_owned_passport_hearts(p_app_user_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_object_agg(p.id, public.passport_hearts(p.app_user_id, p.celebrity_id)), '{}'::jsonb)
  from public.fan_passports p
  where p.app_user_id = p_app_user_id
$$;
comment on function public.read_owned_passport_hearts(uuid) is
  'passport_hearts for every passport of one owner, as {passport id: hearts}.';
revoke all on function public.read_owned_passport_hearts(uuid) from public, anon, authenticated, service_role;
grant execute on function public.read_owned_passport_hearts(uuid) to service_role;

notify pgrst, 'reload schema';
commit;
