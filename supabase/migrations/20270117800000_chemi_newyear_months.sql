-- 새해 운세 달별 풀이(CHEMI-C3-NEWYEAR-1128 R4): 현금 가격 없이 한국 날짜로 하루 3달은 무료로 열고,
-- 그 뒤는 게임 추가 판과 같은 마일리지 사다리 chemi_game_price(10→30→50→100, 이후 100)로 연다.
-- 한 번 연 달은 계속 열려 있고 다시 차감하지 않는다. 풀이 글은 저장하지 않고 지금 생일로 다시 계산한다.
-- 권리는 chemi_entitlements 에 둔다(탈퇴 지우기 chemi_erase_user 가 함께 지운다). 새 표는 없다.
alter table public.chemi_entitlements drop constraint chemi_entitlements_kind_check,
  add constraint chemi_entitlements_kind_check check (kind in ('saju_topic','fortune_date','fortune_goodday','star_month','star_calendar','star_topic',
    'compat_extra','friend_extra','charm','newyear_month'));

do $$
declare f text := pg_get_functiondef('public.group_wallet_post(uuid,text,bigint,text,uuid)'::regprocedure);
begin
  if regexp_count(f, '''chemi_ask_extra''') <> 1 or position('''chemi_newyear_month''' in f) > 0 then
    raise exception 'CHEMI_WALLET_CONTRACT_CHANGED';
  end if;
  execute replace(f, '''chemi_ask_extra''', '''chemi_ask_extra'',''chemi_newyear_month''');
end $$;

-- 화면이 읽는 상태: 연 달, 오늘 남은 무료 수, 다음 한 달의 값(무료가 남으면 0), 마일리지 잔액.
-- 오늘 마일리지를 낸 달은 원장 줄이 있는 달이다. 사다리 칸은 그 수로 정한다.
create function public.chemi_newyear_months(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d date := public.dukjil_kst_date();
  opened jsonb;
  free_used integer;
  paid_used integer;
begin
  if p_user is null then raise exception 'CHEMI_INVALID'; end if;
  select coalesce(jsonb_agg(right(e.target_key, 2)::integer order by e.target_key), '[]'::jsonb),
      count(*) filter (where (e.opened_at at time zone 'Asia/Seoul')::date = d and l.id is null),
      count(*) filter (where (e.opened_at at time zone 'Asia/Seoul')::date = d and l.id is not null)
    into opened, free_used, paid_used
    from public.chemi_entitlements e
    left join public.mobile_fan_economy_ledger l
      on l.app_user_id = e.user_id and l.source_type = 'chemi_newyear_month' and l.source_id = e.id
    where e.user_id = p_user and e.kind = 'newyear_month' and e.target_key like '2027-%' and e.revoked_at is null;
  return jsonb_build_object('opened', opened, 'freeLeft', greatest(3 - free_used, 0),
    'cost', case when free_used < 3 then 0 else public.chemi_game_price(paid_used) end,
    'points', public.group_wallet_balance(p_user, 'fan_point'));
end $$;

-- 한 달 열기. p_expected_cost 는 화면에 보인 값(무료는 0)이다. 그 사이 값이 바뀌었으면 열지 않고 CHEMI_LIMIT.
-- 이미 연 달은 값과 상관없이 지금 상태를 돌려준다(두 번 눌러도 한 번만 차감).
create function public.chemi_newyear_open_month(p_user uuid, p_month integer, p_expected_cost integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  target text;
  state jsonb;
  price integer;
  entitlement uuid;
begin
  perform public.chemi_lock_user(p_user, true);
  if p_month is null or p_month < 1 or p_month > 12 or p_expected_cost is null then raise exception 'CHEMI_INVALID'; end if;
  target := '2027-' || lpad(p_month::text, 2, '0');
  state := public.chemi_newyear_months(p_user);
  if state->'opened' @> to_jsonb(p_month) then return state; end if;
  price := (state->>'cost')::integer;
  if price <> p_expected_cost then raise exception 'CHEMI_LIMIT'; end if;
  if (state->>'points')::bigint < price then raise exception 'CHEMI_PAYMENT_REQUIRED'; end if;
  insert into public.chemi_entitlements(user_id, kind, target_key, opened_at)
    values (p_user, 'newyear_month', target, pg_catalog.clock_timestamp()) returning id into entitlement;
  if price > 0 then
    perform public.group_wallet_post(p_user, 'fan_point', -price, 'chemi_newyear_month', entitlement);
  end if;
  return public.chemi_newyear_months(p_user);
end $$;

revoke all on function public.chemi_newyear_months(uuid), public.chemi_newyear_open_month(uuid, integer, integer)
  from public, anon, authenticated;
grant execute on function public.chemi_newyear_months(uuid), public.chemi_newyear_open_month(uuid, integer, integer) to service_role;

notify pgrst, 'reload schema';
