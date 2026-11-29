-- ATTRIBUTION-GAP-1128 (20270116150000): every member has a first-touch line whatever made the account; the first
-- value cannot be replaced; the server's acquisition event is what the alert and report read; later events add up.
-- Local or disposable database only (loopback or Unix socket); everything rolls back.
do $$ begin if inet_server_addr() is not null and not inet_server_addr() << '127.0.0.0/8'::inet then
  raise exception 'Local database required'; end if; end $$;
begin;
create function pg_temp.assert(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'SIGNUP_FIRST_TOUCH_TEST: %', label; end if; end $$;
create function pg_temp.member(n integer) returns uuid language plpgsql as $$
declare v uuid := ('a77b0000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid;
begin
  insert into public.app_users (id, privy_user_id, verified_email) values (v, 'did:privy:gap-test-' || n, 'gap-test-' || n || '@example.com');
  return v;
end $$;

do $$
declare
  inapp uuid; unknown uuid; legacy uuid; silent uuid; old uuid;
  at_text text := to_char(now() - interval '1 minute', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  n integer;
begin
  -- Any path that creates an account opens the line, even one that never reports a visit.
  silent := pg_temp.member(1);
  perform pg_temp.assert((select count(*) = 1 and bool_and(first_touch is null) from public.app_user_acquisition_touches where app_user_id = silent), 'every new account has a line');
  perform pg_temp.assert(public.acquisition_touch_path(null) = 'not_captured', 'never reported label');
  perform pg_temp.assert(public.signup_source_alert_line(silent) = '유입: 모름(기록 없음)', 'no event is not called direct: ' || public.signup_source_alert_line(silent));

  -- Instagram's browser without tags or referrer: the app is the source.
  inapp := pg_temp.member(2);
  perform pg_temp.assert(public.record_app_user_acquisition_touch(inapp,
    jsonb_build_object('app', 'instagram', 'lp', '/s/raffle', 'at', now() - interval '40 days'), null,
    jsonb_build_object('channel', 'direct', 'landing', 'benefit', 'landingPath', '/s/raffle', 'inApp', 'instagram', 'occurredAt', now() - interval '40 days')), 'in-app member recorded');
  select count(*) into n from public.fan_product_events where app_user_id = inapp and source = 'acquisition.identified_handoff'
    and properties->>'attribution' = 'signup_server' and properties->>'inApp' = 'instagram' and not properties ? 'occurredAt'
    and occurred_at = (select created_at - interval '23 hours' from public.app_users where id = inapp);
  perform pg_temp.assert(n = 1, 'server acquisition event, old visit time held inside the accepted day');
  perform pg_temp.assert(public.signup_source_alert_line(inapp) = '유입: 인스타그램 앱 안 브라우저', 'alert names the app: ' || public.signup_source_alert_line(inapp));

  -- The first value stays: a second record, a direct update and a later browser event change nothing.
  perform pg_temp.assert(not public.record_app_user_acquisition_touch(inapp, '{"src":"other","app":"browser","lp":"/","at":"2026-11-28T00:00:00.000Z"}', null,
    '{"channel":"paid","landing":"home","utmSource":"other"}'), 'second record ignored');
  begin
    update public.app_user_acquisition_touches set first_touch = '{"src":"other"}' where app_user_id = inapp;
    perform pg_temp.assert(false, 'first touch update refused');
  exception when sqlstate '23514' then perform pg_temp.assert(sqlerrm = 'ACQUISITION_TOUCH_IMMUTABLE', sqlerrm);
  end;
  begin
    update public.app_user_acquisition_touches set first_touch = null where app_user_id = inapp;
    perform pg_temp.assert(false, 'first touch erase refused');
  exception when sqlstate '23514' then null;
  end;
  perform public.record_product_event_v1(1::smallint, 'creator_page_view', inapp, null, null, null, null, null,
    'acquisition.identified_handoff', 'acquisition:identified:gap-later-0001', now(), '{"channel":"email","landing":"home","utmSource":"email","attribution":"session_first_touch"}');
  perform pg_temp.assert((select count(*) = 2 from public.fan_product_events where app_user_id = inapp and source = 'acquisition.identified_handoff'), 'later visit added, not replaced');
  perform pg_temp.assert(public.signup_source_alert_line(inapp) = '유입: 인스타그램 앱 안 브라우저', 'first record still wins');

  -- No cookie: the line says so, and a record that does know the source is read before it.
  unknown := pg_temp.member(3);
  perform public.record_app_user_acquisition_touch(unknown, jsonb_build_object('app', 'browser', 'why', 'no_cookie', 'at', now()), null,
    jsonb_build_object('channel', 'direct', 'landing', 'other', 'unknownReason', 'no_cookie', 'occurredAt', now()));
  perform pg_temp.assert(public.signup_source_alert_line(unknown) = '유입: 모름(방문 쿠키 없음)', 'unknown with reason: ' || public.signup_source_alert_line(unknown));
  perform public.record_product_event_v1(1::smallint, 'creator_page_view', unknown, null, null, null, null, null,
    'acquisition.identified_handoff', 'acquisition:identified:gap-known-0001', now(), '{"channel":"kol","landing":"benefit","utmSource":"x","utmMedium":"kol","kol":"alina"}');
  perform pg_temp.assert(public.signup_source_alert_line(unknown) = '유입: X · utm x/kol', 'known source read before unknown: ' || public.signup_source_alert_line(unknown));

  -- The web build that is live during the apply still calls with three arguments.
  legacy := pg_temp.member(4);
  perform pg_temp.assert(not public.record_app_user_acquisition_touch(p_app_user_id => legacy, p_first => null, p_last => null), 'three-argument call without a visit records nothing');
  perform pg_temp.assert(public.record_app_user_acquisition_touch(legacy, jsonb_build_object('app', 'browser', 'lp', '/', 'at', at_text), null), 'empty line filled later');
  perform pg_temp.assert((select count(*) = 0 from public.fan_product_events where app_user_id = legacy and source = 'acquisition.identified_handoff'), 'no handoff, no event');

  select id into old from public.app_users where created_at < now() - interval '2 hours' order by created_at limit 1;
  if old is not null then
    perform pg_temp.assert(not public.record_app_user_acquisition_touch(old, '{"app":"browser"}', null, '{"channel":"direct","landing":"home"}'), 'old member not back-filled');
    perform pg_temp.assert(not exists(select 1 from public.fan_product_events where idempotency_key = 'acquisition:signup:' || old), 'no event for an old member');
  end if;

  perform pg_temp.assert(to_regprocedure('public.record_app_user_acquisition_touch(uuid,jsonb,jsonb)') is null, 'one signature');
  perform pg_temp.assert(not has_function_privilege('authenticated', 'public.record_app_user_acquisition_touch(uuid,jsonb,jsonb,jsonb)', 'execute'), 'record is server only');
  perform pg_temp.assert(pg_get_functiondef('public.read_admin_acquisition_analytics(uuid,uuid,integer)'::regprocedure) like '%''fan_guide'',''other'')%', 'other landing counted');
end $$;

\echo 'daily report rows:'
select (now() - interval '5 minutes')::text as starts_at, (now() + interval '5 minutes')::text as ends_at \gset
\ir ../reports/signup-sources.sql

select 'SIGNUP_FIRST_TOUCH_TEST PASS';
rollback;
