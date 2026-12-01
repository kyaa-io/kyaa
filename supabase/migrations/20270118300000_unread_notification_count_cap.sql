-- PERF-ME-SUMMARY-NOTIF-1201: the unread count stops at 100.
-- count_owned_web_notifications asks fan_web_notification_path about every unread row (about 15 nested permission functions each); on prod
-- 2026-12-01 a 509-unread account spent 0.89s of the 1.26s summary there. The header badge shows 99+ above 99, so 100 means "100 or more".
-- Visibility is unchanged: every counted row still passes the same fan_web_notification_path. The LIMIT is over visible unread rows, so
-- invisible rows are neither counted nor able to push visible ones out. Below 100 the number is exactly what it was.
-- The count is not stored: a row that was visible when written can stop being visible (leaving a page, a hidden or unpublished source).
-- Rollback: supabase/rollback/20270118300000_unread_notification_count_cap.sql.
begin;
set local lock_timeout = '5s';

create or replace function public.count_owned_web_notifications(p_app_user_id uuid)
returns integer language sql stable security definer set search_path='' as $$
  select count(*)::integer from (
    select 1 from public.fan_notifications n
    where n.app_user_id = p_app_user_id and n.read_at is null
      and public.fan_web_notification_path(p_app_user_id, n.id) is not null
    limit 100
  ) visible_unread
$$;
comment on function public.count_owned_web_notifications(uuid) is
  'Unread notifications the owner can open now, counted up to 100 (100 means 100 or more; screens show 99+).';

notify pgrst, 'reload schema';
commit;
