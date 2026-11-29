-- ATTRIBUTION-GAP-1128: every member has a first-touch line, and the server writes their acquisition event.
--
-- 1. A row in app_user_acquisition_touches opens with the account, whichever sign-up path made it.
-- 2. A kept first or latest visit can never be replaced. Later visits keep accumulating in fan_product_events.
-- 3. record_app_user_acquisition_touch() fills the row once and records one acquisition.identified_handoff event
--    (attribution "signup_server") through record_product_event_v1. Before this, the event came only from the new
--    browser tab, so a sign-up after leaving an app's browser often had none.
-- 4. The sign-up alert and the admin reports name the in-app browser or the reason it is unknown.
-- Rollback: supabase/rollback/20270116160000_signup_first_touch_always.sql
begin;
set local lock_timeout = '5s';

create function public.open_app_user_acquisition_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    insert into public.app_user_acquisition_touches (app_user_id) values (new.id) on conflict (app_user_id) do nothing;
  exception when others then
    -- Measurement never blocks a sign-up.
    raise warning 'acquisition touch row skipped: %', sqlstate;
  end;
  return new;
end;
$$;
revoke all on function public.open_app_user_acquisition_touch() from public, anon, authenticated, service_role;
create trigger app_users_acquisition_touch after insert on public.app_users
for each row execute function public.open_app_user_acquisition_touch();

create function public.keep_first_acquisition_touch() returns trigger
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
revoke all on function public.keep_first_acquisition_touch() from public, anon, authenticated, service_role;
create trigger app_user_acquisition_touches_keep_first before update on public.app_user_acquisition_touches
for each row execute function public.keep_first_acquisition_touch();

-- The default keeps the three-argument call of the web build that is live while this is applied.
drop function public.record_app_user_acquisition_touch(uuid,jsonb,jsonb);
create function public.record_app_user_acquisition_touch(p_app_user_id uuid, p_first jsonb, p_last jsonb, p_handoff jsonb default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_created timestamptz;
  v_rows integer;
begin
  if (p_first is not null and jsonb_typeof(p_first) <> 'object') or (p_last is not null and jsonb_typeof(p_last) <> 'object')
    or (p_handoff is not null and jsonb_typeof(p_handoff) <> 'object') then
    raise exception 'ACQUISITION_TOUCH_INVALID' using errcode = '22023';
  end if;
  select u.created_at into v_created from public.app_users u
    where u.id = p_app_user_id and u.created_at >= now() - interval '1 hour';
  if not found then
    return false;
  end if;
  insert into public.app_user_acquisition_touches as t (app_user_id, first_touch, last_touch)
  values (p_app_user_id, p_first, p_last)
  on conflict (app_user_id) do update
    set first_touch = excluded.first_touch, last_touch = coalesce(t.last_touch, excluded.last_touch), recorded_at = now()
    where t.first_touch is null and excluded.first_touch is not null;
  get diagnostics v_rows = row_count;
  if v_rows = 1 and p_handoff is not null then
    begin
      -- The visit time, held inside the day the event ledger accepts and never after the account.
      perform public.record_product_event_v1(
        1::smallint, 'creator_page_view', p_app_user_id, null, null, null, null, null,
        'acquisition.identified_handoff', 'acquisition:signup:' || p_app_user_id::text,
        least(greatest(coalesce((p_handoff->>'occurredAt')::timestamptz, v_created), v_created - interval '23 hours'), v_created),
        (p_handoff - 'occurredAt') || jsonb_build_object('attribution', 'signup_server'));
    exception when others then
      raise warning 'signup acquisition event skipped: %', sqlstate;
    end;
  end if;
  return v_rows = 1;
end;
$$;
revoke all on function public.record_app_user_acquisition_touch(uuid,jsonb,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.record_app_user_acquisition_touch(uuid,jsonb,jsonb,jsonb) to service_role;

-- An event that knows the source comes before one that only says why it does not; then the server's sign-up record,
-- then the earliest recorded.
create or replace function public.signup_source_snapshot(p_user_id uuid) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('touch', touch.properties, 'inviter', invite.nickname)
  from public.app_users u
  left join lateral (
    select f.properties
    from public.fan_product_events f
    where f.app_user_id = u.id
      and f.source in ('acquisition.identified_handoff', 'acquisition.session_landing')
      and f.created_at between u.created_at and u.created_at + interval '10 minutes'
      and f.occurred_at between u.created_at - interval '1 day' and u.created_at + interval '1 minute'
    order by (f.properties ? 'unknownReason'), (f.properties->>'attribution' is distinct from 'signup_server'), f.created_at, f.id limit 1
  ) touch on true
  left join lateral (
    select left(p.nickname, 48) as nickname
    from public.community_stamp_invite_redemptions r
    join public.user_profiles p on p.app_user_id = r.inviter_app_user_id
    where r.invitee_app_user_id = u.id
      and r.redeemed_at between u.created_at and u.created_at + interval '10 minutes'
    order by r.redeemed_at, r.id limit 1
  ) invite on true
  where u.id = p_user_id
$$;

create or replace function public.signup_source_alert_line(p_user_id uuid) returns text
language sql stable set search_path='' as $$
  select concat_ws(' · ',
    '유입: ' || case when touch is null or jsonb_typeof(touch) = 'null' then '모름(기록 없음)' else coalesce(
      public.signup_source_site(touch) ||
        case when touch ? 'referrerHost' and public.signup_source_site(touch) <> touch->>'referrerHost'
          then '(' || (touch->>'referrerHost') || ')' else '' end,
      case touch->>'channel' when 'search' then '검색' when 'social' then 'SNS'
        when 'email' then '이메일' when 'paid' then '광고' when 'referral' then '다른 사이트' end,
      case touch->>'inApp' when 'x' then 'X' when 'instagram' then '인스타그램' when 'threads' then '스레드'
        when 'facebook' then '페이스북' when 'tiktok' then '틱톡' when 'telegram' then '텔레그램'
        when 'kakao' then '카카오톡' when 'line' then '라인' when 'webview' then '다른' end || ' 앱 안 브라우저',
      case touch->>'unknownReason' when 'no_cookie' then '모름(방문 쿠키 없음)' when 'cookie_unreadable' then '모름(방문 쿠키 손상)' end,
      '직접 방문') end,
    'utm ' || nullif(concat_ws('/', touch->>'utmSource', touch->>'utmMedium', touch->>'utmCampaign', touch->>'utmContent'), ''),
    '초대: ' || nullif(btrim(regexp_replace(snapshot->>'inviter', '[[:space:][:cntrl:]]+', ' ', 'g')), '')
  )
  from (select public.signup_source_snapshot(p_user_id) as snapshot) s
  cross join lateral (select snapshot->'touch' as touch) t
$$;

-- Admin sign-up table: no record yet, an app's browser, or why there was no cookie, instead of "direct".
create or replace function public.acquisition_touch_path(p_touch jsonb) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_touch is null then 'not_captured'
    when p_touch ? 'src' or p_touch ? 'med' or p_touch ? 'cmp' then
      concat_ws(' / ', coalesce(p_touch->>'src', '-'), coalesce(p_touch->>'med', '-'), p_touch->>'cmp')
    when p_touch ? 'clk' then 'ad click: ' || (p_touch->>'clk')
    when p_touch ? 'ref' then 'invite'
    when p_touch ? 'rh' then 'site: ' || regexp_replace(p_touch->>'rh', '^www\.', '')
    when p_touch ? 'via' then 'app: ' || (p_touch->>'via')
    when p_touch->>'app' <> 'browser' then 'app: ' || (p_touch->>'app')
    when p_touch ? 'why' then 'no_cookie'
    else 'direct'
  end
$$;

do $$
declare
  change record;
  definition text;
begin
  for change in select * from (values
    ('public.read_admin_signup_touches(uuid,uuid,integer)'::regprocedure,
      $old$coalesce(t.first_touch->>'via', t.first_touch->>'app', 'no_cookie')$old$,
      $new$coalesce(t.first_touch->>'via', t.first_touch->>'app', 'not_captured')$new$),
    ('public.read_admin_acquisition_analytics(uuid,uuid,integer)'::regprocedure,
      $old$'live_directory','live','benefit','fan_guide')$old$,
      $new$'live_directory','live','benefit','fan_guide','other')$new$)
  ) c(target, original, replacement) loop
    definition := pg_get_functiondef(change.target);
    if strpos(definition, change.original) = 0 then
      raise exception 'Missing expected text in %', change.target;
    end if;
    execute replace(definition, change.original, change.replacement);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
