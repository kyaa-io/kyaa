-- TERMS-5-REVISE-1201-R2: 이용약관 개정(2027-01-01 시행) 전에는 이전 약관(2026-11-23) 5조대로 게임 추가 판을 받는다
-- (한 판 20 마일리지, 게임마다 하루 무료 판을 다 한 뒤 하루 3판까지). 시행일부터는 chemi_game_price 사다리(10→30→50→100),
-- 횟수 제한 없음. 무료 판 수(chemi_free_plays)는 바꾸지 않는다. 새해 달별 풀이는 chemi_game_price 를 그대로 쓴다.
-- 추가 판의 날짜 기준은 아래 chemi_extra_play_limit 한 곳이다. 날짜는 판을 발급하는 한국 날짜(dukjil_kst_date)다.
-- 환급 지급 사유 terms_refund_20261201 를 지갑 원장 함수의 허용 목록에 더한다(지급은 별도 데이터 작업).

-- 그날의 게임별 추가 판 상한. null = 상한 없음.
create function public.chemi_extra_play_limit(p_day date) returns integer
language sql immutable strict set search_path = '' as $$
  select case when p_day < date '2027-01-01' then 3 end
$$;

-- 그날 남은 추가 판 수. null = 상한 없음. 상한을 넘겨 이미 한 날도 0 이다.
create function public.chemi_extra_plays_left(used integer, p_day date) returns integer
language sql immutable strict set search_path = '' as $$
  select case when public.chemi_extra_play_limit(p_day) is not null
    then greatest(public.chemi_extra_play_limit(p_day) - used, 0) end
$$;

-- 그날 다음 추가 판 한 판의 값. null = 더 할 수 없음.
create function public.chemi_extra_play_price(used integer, p_day date) returns integer
language sql immutable strict set search_path = '' as $$
  select case
    when public.chemi_extra_play_limit(p_day) is null then public.chemi_game_price(used)
    when public.chemi_extra_plays_left(used, p_day) > 0 then 20
  end
$$;

revoke all on function public.chemi_extra_play_limit(date), public.chemi_extra_plays_left(integer, date),
  public.chemi_extra_play_price(integer, date) from public, anon, authenticated;
grant execute on function public.chemi_extra_play_limit(date), public.chemi_extra_plays_left(integer, date),
  public.chemi_extra_play_price(integer, date) to service_role;

-- 발급 2개와 로비 3개가 새 함수를 읽게 한다. 로비의 extraCost 0 은 '오늘은 더 살 수 없음'(화면의 기존 의미)이고,
-- extraRemaining 은 상한이 있는 날에만 숫자다. 값이 null 일 때 예상 값도 null 이면 지나가던 비교에 null 거절을 더한다.
do $$
declare p record; d text;
begin
  for p in select * from (values
    ('public.chemi_issue_play(uuid,uuid,text,text,boolean,integer)',
     $o$public.chemi_game_price(used)$o$, $n$public.chemi_extra_play_price(used,d)$n$),
    ('public.chemi_issue_play(uuid,uuid,text,text,boolean,integer)',
     $o$if price is distinct from p_expected_cost then$o$, $n$if price is null or price is distinct from p_expected_cost then$n$),
    ('public.chemi_course_issue_play(uuid,text,uuid,boolean,integer,jsonb)',
     $o$public.chemi_game_price(used)$o$, $n$public.chemi_extra_play_price(used,d)$n$),
    ('public.chemi_course_issue_play(uuid,text,uuid,boolean,integer,jsonb)',
     $o$if price is distinct from p_expected_cost then$o$, $n$if price is null or price is distinct from p_expected_cost then$n$),
    ('public.chemi_match_lobby(uuid,boolean)',
     $o$'extraCost',public.chemi_game_price(extra_used),$o$,
     $n$'extraCost',coalesce(public.chemi_extra_play_price(extra_used,public.dukjil_kst_date()),0),'extraRemaining',public.chemi_extra_plays_left(extra_used,public.dukjil_kst_date()),$n$),
    ('public.chemi_run_lobby(uuid,boolean)',
     $o$'extraCost',public.chemi_game_price(extra_used),$o$,
     $n$'extraCost',coalesce(public.chemi_extra_play_price(extra_used,public.dukjil_kst_date()),0),'extraRemaining',public.chemi_extra_plays_left(extra_used,public.dukjil_kst_date()),$n$),
    ('public.chemi_course_lobby(uuid,text,boolean)',
     $o$'extraCost',public.chemi_game_price(extra_used),$o$,
     $n$'extraCost',coalesce(public.chemi_extra_play_price(extra_used,public.dukjil_kst_date()),0),'extraRemaining',public.chemi_extra_plays_left(extra_used,public.dukjil_kst_date()),$n$)
  ) as patches(fn, old_text, new_text) loop
    d := pg_get_functiondef(p.fn::regprocedure);
    if (length(d) - length(replace(d, p.old_text, ''))) / length(p.old_text) <> 1 then
      raise exception 'CHEMI_EXTRA_PLAY_CONTRACT_CHANGED %', p.fn;
    end if;
    execute replace(d, p.old_text, p.new_text);
  end loop;

  d := pg_get_functiondef('public.group_wallet_post(uuid,text,bigint,text,uuid)'::regprocedure);
  if regexp_count(d, '''chemi_game_refund''') <> 1 or position('''terms_refund_20261201''' in d) > 0 then
    raise exception 'CHEMI_WALLET_CONTRACT_CHANGED';
  end if;
  execute replace(d, '''chemi_game_refund''', '''chemi_game_refund'',''terms_refund_20261201''');
end $$;

notify pgrst, 'reload schema';
