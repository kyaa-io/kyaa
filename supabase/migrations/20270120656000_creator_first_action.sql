-- 인스타·SNS 첫 방문의 큰 '좋아요'(IG-CREATOR-FIRST-ACTION-IMPL-0101): 누름을 익명 탭 세션의 이벤트 하나로 세고,
-- 그 뒤의 로그인 시작·결과를 entryAction 'reaction' 으로 구분한다.
-- record_product_event_v1 은 적용 때의 정의 위에 고쳐 써서 앞선 고침이 남는다.
-- ORDER: 웹보다 먼저. 옛 웹은 새 이름·새 값을 보내지 않으므로 그대로 동작한다.
begin;
set local lock_timeout = '5s';

alter table public.fan_product_events
  drop constraint fan_product_events_event_name_check,
  add constraint fan_product_events_event_name_check check (event_name in (
    'creator_page_view','live_page_view','live_cta_click','benefit_page_view',
    'reaction_completed','passport_issued','reservation_completed',
    'attendance_completed','mission_completed','ticket_credited','ticket_debited',
    'journey_completed','collectible_claimed','benefit_entered','benefit_won',
    'fulfillment_completed','signup_guide_view','signup_guide_cta','login_started',
    'login_result','account_created','profile_completed','outbound_link_click',
    'browser_handoff','ad_impression','page_view','share_completed','fan_verification_started','fan_verification_submitted',
    'daily_checkin_completed','post_created','comment_created','cheer_completed','chemi_result_next',
    'creator_first_action_cta'
  )) not valid;
alter table public.fan_product_events validate constraint fan_product_events_event_name_check;

do $patch$
declare
  old_body text := pg_get_functiondef('public.record_product_event_v1(smallint,text,uuid,text,uuid,uuid,uuid,uuid,text,text,timestamptz,jsonb)'::regprocedure);
  body text;
begin
  body := replace(old_body, '''chemi_result_next'',''ad_impression'',', '''creator_first_action_cta'',''chemi_result_next'',''ad_impression'',');
  if body = old_body then raise exception 'Missing event list'; end if;
  body := replace(body, '''passport_share'',''other'')', '''passport_share'',''reaction'',''other'')');
  body := replace(body, '  if p_event_name in (''ticket_credited'', ''ticket_debited'') then', $rules$
  -- large like of a first visit from SNS (20270120650000). Sent without a login, with the arrival fields only.
  if p_event_name = 'creator_first_action_cta' and (
    p_anonymous_session_hash is null
    or p_celebrity_id is not null or p_live_event_id is not null
    or p_mission_id is not null or p_benefit_id is not null
    or p_source <> 'web.creator_first_action'
    or p_idempotency_key !~ '^creator-first:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    or p_properties - array['channel','landing','browser','os']::text[] <> '{}'::jsonb
    or coalesce(p_properties->>'channel','') not in ('direct','search','social','email','paid','referral','internal','ai','community','kol','unknown')
    or coalesce(p_properties->>'landing','') not in ('home','creator_directory','creator','live_directory','live','benefit','fan_guide','unknown')
    or coalesce(p_properties->>'browser','') not in ('instagram','threads','facebook','line','x','tiktok','telegram','webview','kakao','safari','chrome','other')
    or coalesce(p_properties->>'os','') not in ('ios','android','other')
  ) then raise exception 'PRODUCT_EVENT_INVALID' using errcode = '22023'; end if;
  if p_event_name in ('ticket_credited', 'ticket_debited') then$rules$);
  if position('''passport_share'',''reaction'',''other''' in body) = 0
    or position('if p_event_name = ''creator_first_action_cta''' in body) = 0 then
    raise exception 'Missing validation';
  end if;
  execute body;
end $patch$;
commit;
