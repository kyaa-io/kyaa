-- VIEW-ROOM-EARN-1130 R2: chat room entry also stops at 10 rooms per KST day. Once per room per day is unchanged.
-- Only the room_enter cap differs from 20270117600100; replacing the function keeps its owner and grants.
-- Entries already paid today count toward the 10 and stay paid.
-- Rollback: supabase/rollback/20270117600200_room_enter_daily_cap.sql
begin;
set local lock_timeout = '5s';

create or replace function public.record_view_room_earn(p_actor uuid, p_action text, p_source uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := public.dukjil_kst_date(public.dukjil_now());
  pol public.dukjil_policy_versions; prior public.dukjil_action_log; v_content jsonb;
  v_action text; v_found boolean := false; v_celebrity uuid; v_author uuid; v_page uuid; v_room uuid; v_notice uuid;
  v_ref text; v_body text; v_key text; v_target text; v_cap integer; v_reason text;
  log_id uuid := extensions.gen_random_uuid(); entry uuid;
begin
  if p_actor is null or p_action is null or p_source is null then raise exception 'GROUP_WALLET_INVALID' using errcode = 'P0001'; end if;
  if p_action in ('view_fan_post', 'view_notice') then
    v_content := public.fan_web_content_target(p_actor, case p_action when 'view_notice' then 'notice' else 'fan_post' end, p_source, 'ko');
    v_found := v_content is not null;
    v_celebrity := (v_content ->> 'celebrityId')::uuid; v_author := (v_content ->> 'appUserId')::uuid;
    v_ref := case p_action when 'view_notice' then 'notice:' else 'fan_post:' end || p_source::text;
  elsif p_action = 'view_home_notice' then
    v_found := exists(select 1 from public.home_notices n where n.id = p_source and n.publication_status = 'published' and n.archived_at is null);
    v_ref := 'home_notice:' || p_source::text;
  elsif p_action = 'view_group_post' then
    select p.author_id, g.celebrity_id into v_author, v_celebrity
      from public.group_posts p join public.group_pages g on g.id = p.page_id where p.id = p_source;
    v_found := found and public.group_post_visible(p_actor, p_source);
    v_ref := 'group_post:' || p_source::text;
  elsif p_action = 'view_short' then
    select s.celebrity_id, s.source_notice_id into v_celebrity, v_notice from public.home_shortform s
      where s.id = p_source and s.unavailable_at is null and public.home_gallery_creator_public(s.celebrity_id)
        and public.home_shortform_visible(s.source_notice_id);
    v_found := found;
    v_ref := case when v_notice is null then 'short:' || p_source::text else 'notice:' || v_notice::text end;
  elsif p_action = 'room_enter' then
    v_found := public.group_chat_gate(p_actor, p_source) = 'ok';
    select r.id, g.celebrity_id into v_room, v_celebrity from public.group_rooms r join public.group_pages g on g.id = r.page_id
      where r.page_id = p_source and r.default_key = 'chat';
    v_found := v_found and v_room is not null;
  elsif p_action = 'room_chat' then
    select r.page_id, g.celebrity_id, m.body into v_page, v_celebrity, v_body
      from public.group_messages m join public.group_rooms r on r.id = m.room_id join public.group_pages g on g.id = r.page_id
      where m.id = p_source and m.author_id = p_actor and m.removed_at is null and r.default_key = 'chat';
    v_found := found and public.group_chat_gate(p_actor, v_page) = 'ok';
    v_body := lower(regexp_replace(coalesce(v_body, ''), '[[:space:]]+', '', 'g'));
  else
    raise exception 'UNKNOWN_ACTION' using errcode = 'P0001';
  end if;

  if p_action = 'room_enter' then
    v_action := 'room_enter'; v_key := 'room:' || v_room::text || ':' || today::text; v_cap := 10;
  elsif p_action = 'room_chat' then
    v_action := 'room_chat'; v_key := 'room-chat:' || p_source::text; v_target := 'text:' || md5(v_body); v_cap := 20;
  else
    v_action := 'post_view'; v_key := 'view:' || v_ref || ':' || today::text; v_target := v_ref; v_cap := 20;
  end if;

  if not v_found then v_reason := 'EARN_NOT_FOUND';
  elsif public.signup_raffle_referral_excluded(p_actor) then v_reason := 'ACCOUNT_EXCLUDED';
  -- Only kyaa's own notice has no creator page. Every other source needs a published Verified one.
  elsif p_action <> 'view_home_notice' and not exists(select 1 from public.celebrities c
      where c.id = v_celebrity and c.status = 'published' and c.archived_at is null and c.verification = 'verified') then
    v_reason := 'PAGE_UNVERIFIED';
  elsif v_author = p_actor or exists(select 1 from public.group_artist_bindings b join public.group_pages g on g.id = b.page_id
      where b.app_user_id = p_actor and g.celebrity_id = v_celebrity) then
    v_reason := 'SELF_ACTION';
  elsif p_action = 'room_chat' and v_body = '' then v_reason := 'EMPTY_MESSAGE';
  end if;
  if v_reason is not null then
    return jsonb_build_object('points', 0, 'stampId', null, 'capped', false, 'reason', v_reason, 'replayed', false);
  end if;

  perform public.group_wallet_lock(p_actor);
  select * into prior from public.dukjil_action_log l where l.app_user_id = p_actor and l.action_key = v_action and l.source_key = v_key;
  if found then
    return jsonb_build_object('points', prior.points, 'stampId', prior.stamp_id, 'capped', prior.capped, 'reason', prior.reason, 'replayed', true);
  end if;
  pol := public.dukjil_active_policy(public.dukjil_now());
  if pol.version is null then v_reason := 'POLICY_INACTIVE';
  elsif v_action = 'room_chat' and exists(select 1 from public.dukjil_action_log l
      where l.app_user_id = p_actor and l.action_key = v_action and l.target_key = v_target and l.kst_date = today) then
    v_reason := 'REPEAT_TEXT';
  end if;
  if v_reason is not null then
    return jsonb_build_object('points', 0, 'stampId', null, 'capped', false, 'reason', v_reason, 'replayed', false);
  end if;
  if v_cap is not null and (select count(*) from public.dukjil_action_log l
      where l.app_user_id = p_actor and l.action_key = v_action and l.kst_date = today and l.points > 0) >= v_cap then
    return jsonb_build_object('points', 0, 'stampId', null, 'capped', true, 'reason', 'POINT_CAP', 'replayed', false);
  end if;

  entry := public.group_wallet_post(p_actor, 'fan_point', 1::bigint, 'dukjil_action', log_id);
  insert into public.dukjil_action_log(id, app_user_id, celebrity_id, action_key, source_key, request_key, points,
      stamp_id, ledger_id, capped, reason, policy_version, kst_date, target_key)
    values (log_id, p_actor, null, v_action, v_key, log_id, 1, null, entry, false, null, pol.version, today, v_target);
  return jsonb_build_object('points', 1, 'stampId', null, 'capped', false, 'reason', null, 'replayed', false);
end $$;

notify pgrst, 'reload schema';
commit;
