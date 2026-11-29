begin;
-- 새해 달별 풀이: 하루 3달 무료 → 10·30·50·100M(이후 100M), 연 달은 다시 빠지지 않음,
-- 보인 값이 다르면·잔액이 모자라면 아무것도 남지 않음, 다음 날은 다시 무료 3달, 탈퇴 지우기에 함께 지워짐.
update public.group_wallet_release set enabled=true,write_fenced=false,legacy_writers_verified=true,migration_evidence_sha256=repeat('a',64),rewards_start_on=current_date;
do $$
declare u uuid := gen_random_uuid(); other uuid := gen_random_uuid(); out jsonb; n integer; m integer;
begin
  insert into public.app_users(id, privy_user_id, verified_email) values
    (u, 'did:privy:newyear-months', 'newyear-months@example.test'),
    (other, 'did:privy:newyear-other', 'newyear-other@example.test');
  out := public.chemi_newyear_months(u);
  if out <> '{"opened":[],"freeLeft":3,"cost":0,"points":0}'::jsonb then raise exception 'empty state %', out; end if;
  -- 무료 3달. 잔액 0 이어도 열린다.
  perform public.chemi_newyear_open_month(u, 3, 0);
  perform public.chemi_newyear_open_month(u, 12, 0);
  out := public.chemi_newyear_open_month(u, 1, 0);
  if out <> '{"opened":[1,3,12],"freeLeft":0,"cost":10,"points":0}'::jsonb then raise exception 'free three %', out; end if;
  -- 이미 연 달은 값이 달라도 다시 열리고 빠지지 않는다.
  out := public.chemi_newyear_open_month(u, 3, 0);
  if out->'opened' <> '[1,3,12]'::jsonb then raise exception 'reopen %', out; end if;
  -- 무료가 끝난 뒤 0 으로 보내면 거절(화면이 옛 값을 보였을 때).
  begin
    perform public.chemi_newyear_open_month(u, 2, 0);
    raise exception 'stale price accepted';
  exception when raise_exception then if sqlerrm <> 'CHEMI_LIMIT' then raise; end if; end;
  -- 마일리지가 모자라면 권리도 원장도 남지 않는다.
  begin
    perform public.chemi_newyear_open_month(u, 2, 10);
    raise exception 'opened without mileage';
  exception when raise_exception then if sqlerrm <> 'CHEMI_PAYMENT_REQUIRED' then raise; end if; end;
  if (select count(*) from public.chemi_entitlements where user_id = u) <> 3 then raise exception 'entitlement kept after refusal'; end if;
  perform public.group_wallet_post(u, 'fan_point', 500, 'chemi_reward', gen_random_uuid());
  foreach m in array array[2,4,5,6,7] loop
    out := public.chemi_newyear_months(u);
    perform public.chemi_newyear_open_month(u, m, (out->>'cost')::integer);
  end loop;
  -- 10 + 30 + 50 + 100 + 100 = 290
  out := public.chemi_newyear_months(u);
  if out <> '{"opened":[1,2,3,4,5,6,7,12],"freeLeft":0,"cost":100,"points":210}'::jsonb then raise exception 'ladder %', out; end if;
  select count(*) into n from public.mobile_fan_economy_ledger
    where app_user_id = u and source_type = 'chemi_newyear_month' and amount in (-10, -30, -50, -100);
  if n <> 5 then raise exception 'ledger rows %', n; end if;
  -- 다음 날(오늘 연 기록을 어제로 옮김)은 다시 무료 3달, 연 달은 그대로.
  update public.chemi_entitlements set opened_at = opened_at - interval '1 day' where user_id = u;
  out := public.chemi_newyear_months(u);
  if out <> '{"opened":[1,2,3,4,5,6,7,12],"freeLeft":3,"cost":0,"points":210}'::jsonb then raise exception 'next day %', out; end if;
  -- 남의 권리는 보이지 않는다.
  if public.chemi_newyear_months(other)->'opened' <> '[]'::jsonb then raise exception 'cross account'; end if;
  begin
    perform public.chemi_newyear_open_month(u, 13, 0);
    raise exception 'month 13';
  exception when others then if sqlerrm <> 'CHEMI_INVALID' then raise; end if; end;
  -- 탈퇴 지우기.
  perform public.chemi_erase_user(u, 'account');
  if exists (select from public.chemi_entitlements where user_id = u) then raise exception 'entitlement survived erase'; end if;
  if has_function_privilege('anon', 'public.chemi_newyear_open_month(uuid,integer,integer)', 'execute')
    or has_function_privilege('authenticated', 'public.chemi_newyear_months(uuid)', 'execute') then raise exception 'public execute'; end if;
end $$;
rollback;
