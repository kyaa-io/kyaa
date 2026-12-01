begin;
update public.group_wallet_release set enabled=true,write_fenced=false,legacy_writers_verified=true,
  migration_evidence_sha256=repeat('a',64),rewards_start_on=current_date;
-- 아래 추가 판 값은 개정 시행일(2027-01-01) 뒤의 사다리다. 실행하는 날과 상관없게 이 트랜잭션의 한국 날짜를 고정한다.
create or replace function public.dukjil_kst_date(p_at timestamptz default pg_catalog.clock_timestamp()) returns date
language sql stable set search_path = '' as $$ select date '2027-01-02' $$;
do $$
declare u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); k uuid; play uuid; lobby jsonb; done jsonb; balance integer;
  log jsonb := '{"ticks":9000,"inputs":[]}'; price integer;
begin
  insert into public.app_users(id,privy_user_id,verified_email) values(u,'did:privy:course-a','course-a@example.invalid');
  insert into public.app_users(id,privy_user_id,verified_email) values(v,'did:privy:course-b','course-b@example.invalid');
  -- 맵 하루 무료 3판은 최애 런과 따로 센다.
  for i in 1..3 loop perform public.chemi_issue_play(u,gen_random_uuid(),'run','elina',false); end loop;
  lobby := public.chemi_course_lobby(u,'andong',true);
  if lobby->>'freeRemaining'<>'3' then raise exception 'run plays spent course slots %',lobby; end if;
  if (lobby->>'rewardOpen')::boolean is not true then raise exception 'reward closed %',lobby; end if;
  if (lobby#>>'{open,mileage}')::int<>100 then raise exception 'mileage %',lobby; end if;
  -- 로그인 전 기록(prefix)을 붙여 발급하고, 같은 키로 다시 받으면 같은 판이다.
  k := gen_random_uuid();
  play := (public.chemi_course_issue_play(u,'andong',k,false,null,'{"ticks":3600,"inputs":[],"score":100}')->>'playId')::uuid;
  if (public.chemi_course_issue_play(u,'andong',k,false,null,'{"ticks":3600,"inputs":[],"score":100}')->>'replayed')::boolean is not true then raise exception 'not replayed'; end if;
  if public.chemi_course_info(u,play)#>>'{prefix,ticks}'<>'3600' then raise exception 'prefix lost'; end if;
  if public.chemi_course_lobby(u,'andong')->>'freeRemaining'<>'2' then raise exception 'free not counted'; end if;
  -- 첫 완주: 도장과 100 마일리지, 별 3개면 금테.
  balance := public.group_wallet_balance(u,'fan_point');
  done := public.chemi_course_finish(u,play,12345,log,true,3,5,true);
  if (done->>'firstClear')::boolean is not true or (done->>'gold')::boolean is not true or (done->>'reward')::int<>100 then raise exception 'first clear %',done; end if;
  if public.group_wallet_balance(u,'fan_point')<>balance+100 then raise exception 'mileage not posted'; end if;
  -- 같은 결과를 다시 보내도 중복 지급이 없다.
  if public.chemi_course_finish(u,play,12345,log,true,3,5,true)<>done then raise exception 'finish not idempotent'; end if;
  if public.group_wallet_balance(u,'fan_point')<>balance+100 then raise exception 'double reward'; end if;
  -- 두 번째 완주: 도장 그대로, 보상 없음.
  k := gen_random_uuid();
  play := (public.chemi_course_issue_play(u,'andong',k,false)->>'playId')::uuid;
  done := public.chemi_course_finish(u,play,15000,log,true,2,4,true);
  if (done->>'firstClear')::boolean or (done->>'reward')::int<>0 or (done->>'gold')::boolean then raise exception 'second clear %',done; end if;
  if public.chemi_course_stamp_list(u)->0->>'stars'<>'3' then raise exception 'stars lowered'; end if;
  -- 실패한 판은 별 0·도장 없음, 랭킹에도 오르지 않는다.
  k := gen_random_uuid();
  play := (public.chemi_course_issue_play(v,'andong',k,false)->>'playId')::uuid;
  done := public.chemi_course_finish(v,play,900,log,false,0,2,true);
  if (done->>'stamped')::boolean or public.chemi_course_stamp_list(v)<>'[]'::jsonb then raise exception 'failed run stamped'; end if;
  if jsonb_array_length(public.chemi_course_ranking(v,'andong','week'))<>1 then raise exception 'ranking %',public.chemi_course_ranking(v,'andong','week'); end if;
  if public.chemi_course_ranking(v,'andong','week')->0->>'score'<>'15000' then raise exception 'best score'; end if;
  -- 보상 스위치가 꺼져 있으면 도장만 찍는다.
  k := gen_random_uuid();
  play := (public.chemi_course_issue_play(v,'andong',k,false)->>'playId')::uuid;
  balance := public.group_wallet_balance(v,'fan_point');
  done := public.chemi_course_finish(v,play,8000,log,true,1,1,false);
  if (done->>'reward')::int<>0 or (done->>'stamped')::boolean is not true or public.group_wallet_balance(v,'fan_point')<>balance then raise exception 'switch off %',done; end if;
  -- 무료 3판을 쓰면 추가 판은 10 → 30 마일리지, 맵마다 따로 센다.
  perform public.group_wallet_post(u,'fan_point',500,'chemi_reward',gen_random_uuid());
  for i in 1..1 loop perform public.chemi_course_issue_play(u,'andong',gen_random_uuid(),false); end loop;
  begin perform public.chemi_course_issue_play(u,'andong',gen_random_uuid(),false); raise exception 'fourth free accepted';
  exception when raise_exception then if sqlerrm<>'CHEMI_LIMIT' then raise; end if; end;
  foreach price in array array[10,30,50,100] loop
    lobby := public.chemi_course_lobby(u,'andong');
    if (lobby->>'extraCost')::int<>price then raise exception 'quote % %',price,lobby; end if;
    k := gen_random_uuid();
    balance := public.group_wallet_balance(u,'fan_point');
    perform public.chemi_course_issue_play(u,'andong',k,true,price);
    if public.group_wallet_balance(u,'fan_point')<>balance-price then raise exception 'debit %',price; end if;
  end loop;
  -- 판을 받기 전에 떠난 추가 판은 돌려받는다.
  k := gen_random_uuid(); balance := public.group_wallet_balance(u,'fan_point');
  perform public.chemi_course_issue_play(u,'andong',k,true,100);
  if public.chemi_cancel_play(u,'course',k)->>'refunded'<>'true' then raise exception 'not refunded'; end if;
  if public.group_wallet_balance(u,'fan_point')<>balance then raise exception 'refund amount'; end if;
  -- 보상 기간이 지난 뒤의 첫 완주에는 도장도 보상도 없다.
  update public.chemi_courses set opens_at=now()-interval '15 days' where id='andong';
  insert into public.app_users(id,privy_user_id,verified_email) values(w,'did:privy:course-c','course-c@example.invalid');
  play := (public.chemi_course_issue_play(w,'andong',gen_random_uuid(),false)->>'playId')::uuid;
  done := public.chemi_course_finish(w,play,7000,log,true,1,1,true);
  if (done->>'stamped')::boolean or (done->>'reward')::int<>0 or public.chemi_course_stamp_list(w)<>'[]'::jsonb then raise exception 'late clear stamped %',done; end if;
  if (public.chemi_course_lobby(w,'andong',true)->>'rewardOpen')::boolean then raise exception 'reward still open'; end if;
end $$;
rollback;
