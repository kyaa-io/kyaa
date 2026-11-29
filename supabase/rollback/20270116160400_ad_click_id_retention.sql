-- Rollback of 20270116160400_ad_click_id_retention.sql. Roll the web back first (it writes `clkv` into first/last touches).
-- Values still stored stay until their own rows are removed; run purge_expired_ad_click_ids() before this if they must go.
begin;
set local lock_timeout = '5s';

do $cron$
begin
  if exists (select 1 from pg_catalog.pg_namespace where nspname = 'cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'ad-click-id-retention';
  end if;
end $cron$;

drop trigger app_users_purge_ad_click_ids on public.app_users;
drop function public.purge_ad_click_ids_on_signup();
drop function public.purge_expired_ad_click_ids(integer);
drop index public.app_user_acquisition_touches_click_id_idx;
drop function public.ad_click_id_expired(jsonb, timestamptz);

create or replace function public.keep_first_acquisition_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.app_user_id is distinct from old.app_user_id
    or (old.first_touch is not null and new.first_touch is distinct from old.first_touch)
    or (old.last_touch is not null and new.last_touch is distinct from old.last_touch) then
    raise exception 'ACQUISITION_TOUCH_IMMUTABLE' using errcode = '23514';
  end if;
  return new;
end;
$$;

commit;
