-- 케미 결과 끝 '다른 최애 · 다른 콘텐츠' 목록(CHEMI-RESULT-LOOP-1128).
-- ① chemi_result_loop: 내 오늘(한국 날짜) 표시값만 읽는다. 지급·저장은 하지 않는다.
--    readings  = 오늘 저장된 풀이(목록에서 바로 다시 여는 번호)
--    seen      = 오늘 콘텐츠별로 이미 본(한) 최애. 같은 날 다른 최애는 같은 풀이를 쓰므로 풀이 행의 character 만으로는 알 수 없다.
--    rewardable = 그 최애의 패스포트가 있고 오늘 3P 를 아직 받지 않은 최애(크리에이터별 하루 1번).
-- ② chemi_share_participation: 결과 공유를 끝낸 회원 수. 참여자 수(chemi_participation)와 같은 규칙이다.
-- ③ chemi_result_next: 목록의 노출(view)·칸 누름(open)·두 번째 결과 도착(arrive) 측정.
begin;
set local lock_timeout = '5s';

create function public.chemi_result_loop(p_user uuid, p_creators jsonb) returns jsonb
language sql stable security definer set search_path='' as $$
  with today as (select public.dukjil_kst_date() as day),
  readings as (
    select r.content, r.character, r.id from public.chemi_readings r, today
    where r.user_id=p_user and r.kst_date=today.day and r.kind in ('daily','first')
  ),
  seen as (
    select e.source as content, e.character from public.chemi_exp_log e, today
      where e.user_id=p_user and e.kst_date=today.day and e.source in ('fortune','saju','star','tarot')
    union select content, character from readings
    union select g.content, g.character from public.chemi_point_grants g, today
      where g.user_id=p_user and g.kst_date=today.day and g.content in ('fortune','saju','star','tarot')
    union select p.game, p.character from public.chemi_game_plays p, today
      where p.user_id=p_user and p.kst_date=today.day and p.status<>'refunded'
  )
  select jsonb_build_object(
    'readings', coalesce((select jsonb_agg(jsonb_build_object('content',content,'character',character,'readingId',id)
      order by content) from readings), '[]'::jsonb),
    'seen', coalesce((select jsonb_agg(jsonb_build_object('content',content,'character',character)
      order by content, character) from seen), '[]'::jsonb),
    'rewardable', coalesce((select jsonb_agg(c.key order by c.key) from jsonb_each_text(p_creators) c, today
      where exists (select 1 from public.fan_passports f where f.app_user_id=p_user and f.celebrity_id=c.value::uuid)
        and not exists (select 1 from public.chemi_point_grants g where g.user_id=p_user and g.character=c.key
          and g.kst_date=today.day and g.status in ('granted','skipped'))), '[]'::jsonb)
  )
$$;

create function public.chemi_share_participation() returns jsonb
language sql stable security definer set search_path='' as $$
  with shares as (
    -- 공유를 끝낸 결과마다 한 줄(chemi_share_done 의 'result_once').
    select user_id, (created_at at time zone 'Asia/Seoul')::date as day
    from public.chemi_share_rewards where kind='result_once'
  ), counts as (
    select count(distinct user_id) filter(where day=public.dukjil_kst_date()) as today,
      count(distinct user_id) filter(where day>=date_trunc('week',public.dukjil_kst_date()::timestamp)::date) as week,
      count(distinct user_id) as total from shares where day<=public.dukjil_kst_date()
  ) select case when today>=7 then jsonb_build_object('period','today','count',today)
    when week>=7 then jsonb_build_object('period','week','count',week)
    when total>0 then jsonb_build_object('period','all','count',total) end from counts
$$;

revoke all on function public.chemi_result_loop(uuid,jsonb), public.chemi_share_participation() from public,anon,authenticated;
grant execute on function public.chemi_result_loop(uuid,jsonb), public.chemi_share_participation() to service_role;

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
    'daily_checkin_completed','post_created','comment_created','cheer_completed','chemi_result_next'
  )) not valid;
alter table public.fan_product_events validate constraint fan_product_events_event_name_check;

do $patch$
declare
  old_body text := pg_get_functiondef('public.record_product_event_v1(smallint,text,uuid,text,uuid,uuid,uuid,uuid,text,text,timestamptz,jsonb)'::regprocedure);
  body text;
begin
  body := replace(old_body, '''ad_impression'',''browser_handoff'',''login_result''',
    '''chemi_result_next'',''ad_impression'',''browser_handoff'',''login_result''');
  if body = old_body then raise exception 'Missing event list'; end if;
  body := replace(body, '  if p_event_name in (''ticket_credited'', ''ticket_debited'') then', $rules$
  -- chemi result list (20270116150000). The browser sends it without a login, owned by the anonymous tab session.
  if p_event_name = 'chemi_result_next' and (
    p_celebrity_id is not null or p_live_event_id is not null
    or p_mission_id is not null or p_benefit_id is not null
    or p_source <> 'web.chemi_result'
    or p_idempotency_key !~ '^chemi-next:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    or coalesce(p_properties->>'step','') not in ('view','open','arrive')
    or coalesce(p_properties->>'from','') not in ('fortune','saju','star','tarot','run','match','none')
    or (p_properties->>'step' = 'view' and p_properties - array['step','from']::text[] <> '{}'::jsonb)
    or (p_properties->>'step' <> 'view' and (
      p_properties - array['step','from','row','to']::text[] <> '{}'::jsonb
      or coalesce(p_properties->>'row','') not in ('creator','content')
      or coalesce(p_properties->>'to','') not in ('fortune','saju','star','tarot','run','match')))
  ) then raise exception 'PRODUCT_EVENT_INVALID' using errcode = '22023'; end if;
  if p_event_name in ('ticket_credited', 'ticket_debited') then$rules$);
  if position('if p_event_name = ''chemi_result_next''' in body) = 0 then raise exception 'Missing validation'; end if;
  execute body;
end $patch$;
commit;
