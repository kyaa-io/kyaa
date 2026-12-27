-- 운세 '좋은 날 찾기'(K-dbe1f1 1: 날짜 지정·좋은 날 찾기 유료). 새 값은 만들지 않고 다른 날짜 운세와 같은
-- chemi_date_reading_price() 를 같은 순서(활동 포인트 → 유료 포인트)로 뺀다. 결과 저장과 차감은 한 거래다.
-- 같은 날·같은 최애·같은 목적으로 다시 열면 처음 결과를 돌려주고 빼지 않는다(chemi_point_date 와 같음).
do $$
declare f text := pg_get_functiondef('public.group_wallet_post(uuid,text,bigint,text,uuid)'::regprocedure);
begin
  if regexp_count(f, '''chemi_date''') <> 1 or position('''chemi_goodday''' in f) > 0 then
    raise exception 'CHEMI_WALLET_CONTRACT_CHANGED';
  end if;
  execute replace(f, '''chemi_date''', '''chemi_date'',''chemi_goodday''');
end $$;

create function public.chemi_point_goodday(p_user uuid, p_character text, p_purpose text, p_result jsonb, p_version text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d date := public.dukjil_kst_date();
  target text := p_character || ':' || p_purpose || ':' || to_char(d, 'YYYY-MM-DD');
  price constant integer := public.chemi_date_reading_price();
  free_balance bigint;
  paid_balance bigint;
  free_used bigint;
  entitlement uuid;
  saved public.chemi_readings;
begin
  perform public.chemi_lock_user(p_user, true);
  perform public.group_wallet_lock(p_user);
  if p_character is null or p_character not in ('dosa','changha','yuna','elina')
    or p_purpose is null or p_purpose not in ('love','work','money','people','fandom') then
    raise exception 'CHEMI_INVALID';
  end if;
  select * into saved from public.chemi_readings
    where user_id = p_user and content = 'fortune' and kind = 'goodday' and target_key = target and kst_date = d;
  select activity_points, paid_points into free_balance, paid_balance from public.chemi_point_balances(p_user);
  if saved.id is not null then
    return jsonb_build_object('price', 0, 'balance', free_balance + paid_balance, 'readingId', saved.id,
      'result', saved.result, 'kstDate', d, 'replayed', true);
  end if;
  if p_result is null or free_balance + paid_balance < price then
    return jsonb_build_object('price', price, 'balance', free_balance + paid_balance);
  end if;
  if jsonb_typeof(p_result -> 'days') is distinct from 'array' or jsonb_array_length(p_result -> 'days') = 0
    or p_result ->> 'purpose' is distinct from p_purpose then
    raise exception 'CHEMI_UNAVAILABLE';
  end if;
  insert into public.chemi_entitlements(user_id, kind, target_key, opened_at)
    values (p_user, 'fortune_goodday', target, now()) returning id into entitlement;
  free_used := least(price, free_balance);
  if free_used > 0 then perform public.group_wallet_post(p_user, 'fan_point', -free_used, 'chemi_goodday', entitlement); end if;
  if price > free_used then
    if public.chemi_debit_paid_points(p_user, entitlement, (price - free_used)::integer) <> price - free_used then
      raise exception 'CHEMI_UNAVAILABLE';
    end if;
  end if;
  insert into public.chemi_readings(user_id, content, kind, character, kst_date, target_key, result, engine_version, table_version)
    values (p_user, 'fortune', 'goodday', p_character, d, target, p_result, p_version, p_version) returning * into saved;
  return jsonb_build_object('price', price, 'balance', free_balance + paid_balance - price, 'readingId', saved.id,
    'result', saved.result, 'kstDate', d);
end $$;
revoke all on function public.chemi_point_goodday(uuid, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.chemi_point_goodday(uuid, text, text, jsonb, text) to service_role;
