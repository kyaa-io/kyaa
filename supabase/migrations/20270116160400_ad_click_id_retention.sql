-- ADS-AUTO-R1-1129: the first/last visit of a member may now carry the value of an ad click id (gclid, twclid, fbclid) as
-- `clkv`, so ad platforms can later be told which click became a member. The value is kept 90 days, like the visit cookie.
--
-- 1. The first-touch row is still write-once, except that `clkv` alone may be removed (never changed or added).
-- 2. purge_expired_ad_click_ids() removes values whose click is older than 90 days. It runs on every new account
--    (statement trigger, a bounded batch, never blocks sign-up) and hourly where pg_cron is installed.
-- Rollback: supabase/rollback/20270116160400_ad_click_id_retention.sql
begin;
set local lock_timeout = '5s';

create or replace function public.keep_first_acquisition_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.app_user_id is distinct from old.app_user_id
    or (old.first_touch is not null and new.first_touch is distinct from old.first_touch and new.first_touch is distinct from old.first_touch - 'clkv')
    or (old.last_touch is not null and new.last_touch is distinct from old.last_touch and new.last_touch is distinct from old.last_touch - 'clkv') then
    raise exception 'ACQUISITION_TOUCH_IMMUTABLE' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- A visit's click id value is expired 90 days after the visit (`at`), or after the row was written when `at` is unreadable.
create function public.ad_click_id_expired(p_touch jsonb, p_recorded_at timestamptz) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_touch ? 'clkv', false) and (
    p_recorded_at < now() - interval '90 days'
    or coalesce(p_touch->>'at', '') !~ '^\d{4}-\d{2}-\d{2}T'
    or (p_touch->>'at')::timestamptz < now() - interval '90 days')
$$;
revoke all on function public.ad_click_id_expired(jsonb, timestamptz) from public, anon, authenticated;

create index app_user_acquisition_touches_click_id_idx on public.app_user_acquisition_touches (recorded_at)
  where first_touch ? 'clkv' or last_touch ? 'clkv';

create function public.purge_expired_ad_click_ids(p_limit integer default 200) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_rows integer;
begin
  with due as (
    select t.app_user_id from public.app_user_acquisition_touches t
    where public.ad_click_id_expired(t.first_touch, t.recorded_at) or public.ad_click_id_expired(t.last_touch, t.recorded_at)
    order by t.recorded_at
    limit greatest(coalesce(p_limit, 200), 1)
    for update skip locked)
  update public.app_user_acquisition_touches t
  set first_touch = case when public.ad_click_id_expired(t.first_touch, t.recorded_at) then t.first_touch - 'clkv' else t.first_touch end,
      last_touch = case when public.ad_click_id_expired(t.last_touch, t.recorded_at) then t.last_touch - 'clkv' else t.last_touch end
  from due where t.app_user_id = due.app_user_id;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;
revoke all on function public.purge_expired_ad_click_ids(integer) from public, anon, authenticated;
grant execute on function public.purge_expired_ad_click_ids(integer) to service_role;

create function public.purge_ad_click_ids_on_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform public.purge_expired_ad_click_ids(200);
  exception when others then
    -- Retention housekeeping never blocks a sign-up.
    raise warning 'ad click id purge skipped: %', sqlstate;
  end;
  return null;
end;
$$;
revoke all on function public.purge_ad_click_ids_on_signup() from public, anon, authenticated, service_role;
create trigger app_users_purge_ad_click_ids after insert on public.app_users
for each statement execute function public.purge_ad_click_ids_on_signup();

-- Hourly where pg_cron is installed (same form as 20261215010000); elsewhere the sign-up trigger does the work.
do $cron$
begin
  if exists (select 1 from pg_catalog.pg_namespace where nspname = 'cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'ad-click-id-retention';
    perform cron.schedule('ad-click-id-retention', '17 * * * *', 'select public.purge_expired_ad_click_ids(1000)');
  end if;
end $cron$;

commit;
