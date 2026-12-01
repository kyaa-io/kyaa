-- 게임 추가 판 값: 2026-12-31(한국 시간)까지 이전 약관대로 한 판 20·게임마다 하루 3판, 2027-01-01 00:00 부터 10→30→50→100·상한 없음.
-- 시계는 이 트랜잭션 안에서만 dukjil_kst_date 를 test.now 로 바꿔 고정한다(끝에 되돌린다). 실행하는 날과 상관없이 같은 결과다.
begin;
update public.group_wallet_release set enabled=true,write_fenced=false,legacy_writers_verified=true,
  migration_evidence_sha256=repeat('a',64),rewards_start_on=current_date;

do $$
begin
  -- 실제 함수의 한국 날짜 경계.
  if public.dukjil_kst_date('2026-12-31 23:59:59.999999+09') <> date '2026-12-31'
    or public.dukjil_kst_date('2027-01-01 00:00:00+09') <> date '2027-01-01'
    or public.dukjil_kst_date('2026-12-31T15:00:00Z') <> date '2027-01-01' then raise exception 'KST boundary'; end if;
  if public.chemi_extra_play_price(2,'2026-12-31') is distinct from 20 or public.chemi_extra_play_price(3,'2026-12-31') is not null
    or public.chemi_extra_play_price(0,'2027-01-01') is distinct from 10 or public.chemi_extra_play_price(30,'2027-01-01') is distinct from 100
    or public.chemi_extra_plays_left(5,'2026-12-31') is distinct from 0 or public.chemi_extra_plays_left(0,'2027-01-01') is not null
    then raise exception 'price table'; end if;
  if has_function_privilege('anon','public.chemi_extra_play_price(integer,date)','execute')
    or has_function_privilege('authenticated','public.chemi_extra_play_limit(date)','execute') then raise exception 'public execute'; end if;
end $$;

create or replace function public.dukjil_kst_date(p_at timestamptz default pg_catalog.clock_timestamp()) returns date
language sql stable set search_path = '' as $$ select (pg_catalog.current_setting('test.now')::timestamptz at time zone 'Asia/Seoul')::date $$;

-- 한 게임의 로비·발급을 한 모양으로 부른다.
create function pg_temp.lobby(member uuid, mode text) returns jsonb language plpgsql as $$ begin
  return case mode when 'run' then public.chemi_run_lobby(member) when 'match' then public.chemi_match_lobby(member)
    else public.chemi_course_lobby(member,'andong') end;
end $$;
create function pg_temp.issue(member uuid, mode text, key uuid, extra boolean, expected integer) returns jsonb language plpgsql as $$ begin
  if mode='course' then return public.chemi_course_issue_play(member,'andong',key,extra,expected); end if;
  return public.chemi_issue_play(member,key,mode,'changha',extra,expected);
end $$;
create function pg_temp.refused(member uuid, mode text, expected integer) returns void language plpgsql as $$
declare balance bigint := public.group_wallet_balance(member,'fan_point'); plays bigint;
begin
  select count(*) into plays from public.chemi_game_plays where user_id=member;
  begin
    perform pg_temp.issue(member,mode,gen_random_uuid(),true,expected);
    raise exception 'accepted % %',mode,expected;
  exception when raise_exception then
    if sqlerrm<>'CHEMI_LIMIT' then raise; end if;
  end;
  if public.group_wallet_balance(member,'fan_point')<>balance
    or (select count(*) from public.chemi_game_plays where user_id=member)<>plays then raise exception 'refusal wrote %',mode; end if;
end $$;

do $$
declare member uuid:=gen_random_uuid(); mode text; paid jsonb; lobby jsonb; key uuid; price int; balance bigint; n int; free_games int;
begin
  insert into public.app_users(id,privy_user_id,verified_email) values(member,'did:privy:'||member,member||'@example.invalid');
  perform public.group_wallet_post(member,'fan_point',5000,'chemi_reward',gen_random_uuid());
  free_games := public.chemi_free_plays(member);

  -- 2026-12-31 23:59:59 KST: 한 판 20, 하루 3판, 네 번째는 어떤 예상 값으로도 거절.
  perform set_config('test.now','2026-12-31 23:59:59+09',true);
  foreach mode in array array['run','match','course'] loop
    for i in 1..free_games loop perform pg_temp.issue(member,mode,gen_random_uuid(),false,null); end loop;
    perform pg_temp.refused(member,mode,10);
    for i in 1..3 loop
      lobby:=pg_temp.lobby(member,mode);
      if (lobby->>'extraCost')::int is distinct from 20 or (lobby->>'extraRemaining')::int is distinct from 4-i then raise exception 'quote % %',mode,lobby; end if;
      key:=gen_random_uuid(); balance:=public.group_wallet_balance(member,'fan_point');
      paid:=pg_temp.issue(member,mode,key,true,20);
      perform pg_temp.issue(member,mode,key,true,20);
      if public.group_wallet_balance(member,'fan_point')<>balance-20 then raise exception 'incorrect debit %',mode; end if;
    end loop;
    lobby:=pg_temp.lobby(member,mode);
    if lobby->>'extraCost' is distinct from '0' or lobby->>'extraRemaining' is distinct from '0' then raise exception 'cap quote % %',mode,lobby; end if;
    foreach price in array array[20,10,100,0] loop perform pg_temp.refused(member,mode,price); end loop;
    perform pg_temp.refused(member,mode,null);
    -- 시작하지 못해 돌려준 판은 하루 상한에서 빠진다.
    perform public.chemi_refund_play(member,(paid->>'playId')::uuid);
    lobby:=pg_temp.lobby(member,mode);
    if lobby->>'extraCost' is distinct from '20' or lobby->>'extraRemaining' is distinct from '1' then raise exception 'refund quote % %',mode,lobby; end if;
    perform pg_temp.issue(member,mode,gen_random_uuid(),true,20);
    perform pg_temp.refused(member,mode,20);
  end loop;

  -- 2027-01-01 00:00:00 KST: 날짜가 바뀌어 처음부터, 새 사다리, 상한 없음.
  perform set_config('test.now','2027-01-01 00:00:00+09',true);
  foreach mode in array array['run','match','course'] loop
    lobby:=pg_temp.lobby(member,mode);
    if (lobby->>'freeRemaining')::int is distinct from free_games or lobby->>'extraCost' is distinct from '10'
      or lobby->>'extraRemaining' is not null then raise exception 'new day % %',mode,lobby; end if;
    for i in 1..free_games loop perform pg_temp.issue(member,mode,gen_random_uuid(),false,null); end loop;
    perform pg_temp.refused(member,mode,20);
    n:=0;
    foreach price in array array[10,30,50,100,100] loop
      lobby:=pg_temp.lobby(member,mode);
      if (lobby->>'extraCost')::int is distinct from price or lobby->>'extraRemaining' is not null then raise exception 'ladder % % %',mode,n,lobby; end if;
      balance:=public.group_wallet_balance(member,'fan_point');
      perform pg_temp.issue(member,mode,gen_random_uuid(),true,price);
      if public.group_wallet_balance(member,'fan_point')<>balance-price then raise exception 'ladder debit %',mode; end if;
      n:=n+1;
    end loop;
    perform pg_temp.refused(member,mode,null);
  end loop;

  -- 개정 배포 전에 새 값으로 네 판 넘게 산 날: 남은 수는 0이고 음수가 아니다.
  perform set_config('test.now','2026-12-31 12:00:00+09',true);
  update public.chemi_game_plays set kst_date=date '2026-12-31', slot_no=slot_no+100
    where user_id=member and kst_date=date '2027-01-01' and slot_kind='extra';
  lobby:=pg_temp.lobby(member,'run');
  if lobby->>'extraCost' is distinct from '0' or lobby->>'extraRemaining' is distinct from '0' then raise exception 'over cap %',lobby; end if;
  perform pg_temp.refused(member,'run',20);

  -- 환급 사유는 허용되고 같은 회원에게 두 번 쌓이지 않는다.
  balance:=public.group_wallet_balance(member,'fan_point');
  perform public.group_wallet_post(member,'fan_point',30,'terms_refund_20261201',member);
  perform public.group_wallet_post(member,'fan_point',30,'terms_refund_20261201',member);
  if public.group_wallet_balance(member,'fan_point')<>balance+30 then raise exception 'refund source'; end if;
end $$;
rollback;
