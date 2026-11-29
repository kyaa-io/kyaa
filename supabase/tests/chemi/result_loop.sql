-- 결과 끝 목록(20270116180000): 내 오늘 표시값, 공유한 사람 수 기간 규칙, 측정 이벤트 검증. 모두 되돌린다.
begin;
-- 패스포트의 퀴즈 통과 같은 앞 단계 줄은 이 시험의 대상이 아니라서 외래 키 검사를 잠깐 끈다.
set local session_replication_role = replica;
insert into public.app_users(id, privy_user_id, verified_email)
  select ('00000000-0000-4000-8000-0000000b' || lpad(n::text, 4, '0'))::uuid, 'did:privy:loop-' || n, 'loop-' || n || '@example.invalid'
  from generate_series(1, 9) n;
insert into public.fan_passports(app_user_id, celebrity_id, quiz_pass_id, blockchain_job_id)
  values ('00000000-0000-4000-8000-0000000b0001', '00000000-0000-4000-8000-0000000c0001', extensions.gen_random_uuid(), extensions.gen_random_uuid()),
         ('00000000-0000-4000-8000-0000000b0001', '00000000-0000-4000-8000-0000000c0002', extensions.gen_random_uuid(), extensions.gen_random_uuid());
set local session_replication_role = origin;

do $$
declare
  u constant uuid := '00000000-0000-4000-8000-0000000b0001';
  other constant uuid := '00000000-0000-4000-8000-0000000b0002';
  creators constant jsonb := '{"changha":"00000000-0000-4000-8000-0000000c0001","elina":"00000000-0000-4000-8000-0000000c0002","yuna":"00000000-0000-4000-8000-0000000c0003"}';
  d constant date := public.dukjil_kst_date();
  got jsonb;
  reading uuid;
begin
  got := public.chemi_result_loop(u, creators);
  if got <> '{"readings":[],"seen":[],"rewardable":["changha","elina"]}'::jsonb then
    raise exception 'empty member: only passport creators are rewardable: %', got;
  end if;

  -- 오늘 운세를 창하로 만들고 유나로 다시 본 날. 어제 풀이는 세지 않는다.
  insert into public.chemi_readings(user_id,content,kind,character,kst_date,target_key,result,engine_version,table_version)
    values (u,'fortune','daily','changha',d,'','{}','test','test') returning id into reading;
  insert into public.chemi_readings(user_id,content,kind,character,kst_date,target_key,result,engine_version,table_version)
    values (u,'tarot','daily','elina',d-1,'','{}','test','test');
  insert into public.chemi_exp_log(user_id,character,source,kst_date,exp)
    values (u,'changha','fortune',d,10),(u,'yuna','fortune',d,10),(u,'elina','tarot',d-1,10),(u,'changha','share',d,5);
  set local session_replication_role = replica; -- 지급 줄의 지갑 기록 번호도 앞 단계 줄이다.
  insert into public.chemi_point_grants(user_id,character,celebrity_id,kst_date,status,points,reading_id,content,ledger_id)
    values (u,'changha','00000000-0000-4000-8000-0000000c0001',d,'granted',3,reading,'fortune',extensions.gen_random_uuid());
  set local session_replication_role = origin;
  insert into public.chemi_game_plays(user_id,game,character,map,kst_date,slot_kind,slot_no,request_key,request_hash,seed,status)
    values (u,'run','elina','elina',d,'free',1,extensions.gen_random_uuid(),repeat('a',64),1,'verified'),
           (u,'match','yuna','yuna',d,'free',1,extensions.gen_random_uuid(),repeat('b',64),1,'refunded');

  got := public.chemi_result_loop(u, creators);
  if got->'readings' <> jsonb_build_array(jsonb_build_object('content','fortune','character','changha','readingId',reading)) then
    raise exception 'readings must hold today only: %', got;
  end if;
  if got->'seen' <> '[{"content":"fortune","character":"changha"},{"content":"fortune","character":"yuna"},{"content":"run","character":"elina"}]'::jsonb then
    raise exception 'seen must hold each creator per content today, without refunded plays: %', got;
  end if;
  if got->'rewardable' <> '["elina"]'::jsonb then
    raise exception 'granted creator is not rewardable, no-passport creator never is: %', got;
  end if;
  got := public.chemi_result_loop(other, creators);
  if got <> '{"readings":[],"seen":[],"rewardable":[]}'::jsonb then
    raise exception 'another member sees nothing of mine: %', got;
  end if;

  delete from public.chemi_share_rewards;
  if public.chemi_share_participation() is not null then raise exception 'no share must be null'; end if;
  insert into public.chemi_share_rewards(user_id,kind,key,created_at) values (u,'result_once','old',now()-interval '30 days'),(other,'week_pass','w',now());
  if public.chemi_share_participation() <> '{"period":"all","count":1}'::jsonb then
    raise exception 'old share counts only so far; other reward kinds are not shares: %', public.chemi_share_participation();
  end if;
  insert into public.chemi_share_rewards(user_id,kind,key)
    select ('00000000-0000-4000-8000-0000000b' || lpad(n::text, 4, '0'))::uuid, 'result_once', 'r' || n from generate_series(1, 7) n;
  insert into public.chemi_share_rewards(user_id,kind,key) values (u,'result_once','second');
  if public.chemi_share_participation() <> '{"period":"today","count":7}'::jsonb then
    raise exception 'seven members today, one person once: %', public.chemi_share_participation();
  end if;

  perform public.record_product_event_v1(1::smallint,'chemi_result_next',null,repeat('c',64),null,null,null,null,
    'web.chemi_result','chemi-next:11111111-1111-4111-8111-111111111111',now(),'{"step":"view","from":"fortune"}');
  perform public.record_product_event_v1(1::smallint,'chemi_result_next',null,repeat('c',64),null,null,null,null,
    'web.chemi_result','chemi-next:22222222-2222-4222-8222-222222222222',now(),'{"step":"arrive","from":"none","row":"content","to":"run"}');
  begin
    perform public.record_product_event_v1(1::smallint,'chemi_result_next',null,repeat('c',64),null,null,null,null,
      'web.chemi_result','chemi-next:33333333-3333-4333-8333-333333333333',now(),'{"step":"open","from":"fortune"}');
    raise exception 'open without a destination must be rejected';
  exception when sqlstate '22023' then null;
  end;
  if (select count(*) from public.fan_product_events where event_name='chemi_result_next') <> 2 then
    raise exception 'two valid events must be stored';
  end if;
  if has_function_privilege('anon','public.chemi_result_loop(uuid,jsonb)','execute')
    or has_function_privilege('authenticated','public.chemi_share_participation()','execute')
    or not has_function_privilege('service_role','public.chemi_result_loop(uuid,jsonb)','execute') then
    raise exception 'only the server may call these';
  end if;
  raise notice 'result_loop PASS';
end $$;
rollback;
