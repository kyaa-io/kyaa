-- FB-1210-FRIEND-ADD-POINT (제보 199416): the +1 on "친구 추가하기" was paid only when the other member accepted, so a request that
-- waits (33 of them on production, none accepted since 2026-11-30) paid nothing while the button promised +1.
--
-- 1. record_social_earn friend_add now pays the member who asked when the request is sent: the friendship may be pending or
--    accepted. Everything else is unchanged: the requester is paid, 5 a day, a pair pays once for life whoever asks later, so a
--    cancelled and repeated request or a later acceptance replays the first row. The accept route still calls it, which pays a
--    request that was sent before this migration.
-- 2. read_social_earn_friend_offer(actor, profile) answers whether a request to that member would pay now, by the same checks
--    (active policy, payable account, pair not paid, fewer than 5 paid today), so the profile window draws +1 only when it is true.
--    Read only.
-- Rollback: supabase/rollback/20270120096000_friend_request_earn.sql
begin;
set local lock_timeout = '5s';

do $$
declare definition text;
  anchor text := $a$where f.id = p_source and f.status = 'accepted' and p_actor in (f.requester_id, f.addressee_id);$a$;
  patched text := $r$where f.id = p_source and f.status in ('pending', 'accepted') and p_actor in (f.requester_id, f.addressee_id);$r$;
begin
  definition := pg_get_functiondef('public.record_social_earn(uuid,text,uuid)'::regprocedure);
  if position(patched in definition) > 0 then return; end if;
  if length(definition) - length(replace(definition, anchor, '')) <> length(anchor) then
    raise exception 'FRIEND_REQUEST_EARN_PATCH_DRIFT'; end if;
  execute replace(definition, anchor, patched);
end $$;

create function public.read_social_earn_friend_offer(p_actor uuid, p_profile uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_actor is not null and p_profile is not null and p_actor <> p_profile
    and (public.dukjil_active_policy(public.dukjil_now())).version is not null
    and public.dukjil_b3_payable(p_actor)
    and not exists(select 1 from public.dukjil_action_log l where l.action_key = 'friend_add'
      and l.source_key = 'friend:' || least(p_actor, p_profile)::text || ':' || greatest(p_actor, p_profile)::text)
    and (select count(*) from public.dukjil_action_log l where l.app_user_id = p_actor and l.action_key = 'friend_add'
      and l.kst_date = public.dukjil_kst_date(public.dukjil_now()) and l.points > 0) < 5
$$;

revoke all on function public.read_social_earn_friend_offer(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.read_social_earn_friend_offer(uuid, uuid) to service_role;

do $$ begin
  perform public.b3_owner_execute('public.read_social_earn_friend_offer(uuid,uuid)', array[
    'public.dukjil_now()', 'public.dukjil_kst_date(timestamptz)', 'public.dukjil_b3_payable(uuid)', 'public.dukjil_active_policy(timestamptz)']);
  perform public.b3_owner_access('public.read_social_earn_friend_offer(uuid,uuid)', array['dukjil_action_log:select']);
end $$;

notify pgrst, 'reload schema';
commit;
