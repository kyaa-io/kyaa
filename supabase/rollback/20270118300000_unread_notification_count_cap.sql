-- Rollback of 20270118300000: count every visible unread notification again (the body of 20260926013000). Owner and grants are unchanged.
begin;
set local lock_timeout = '5s';

create or replace function public.count_owned_web_notifications(p_app_user_id uuid)
returns integer language sql stable security definer set search_path='' as $$
  select count(*)::integer from public.fan_notifications n where n.app_user_id=p_app_user_id
    and n.read_at is null and public.fan_web_notification_path(p_app_user_id,n.id) is not null
$$;
comment on function public.count_owned_web_notifications(uuid) is null;

notify pgrst, 'reload schema';
commit;
