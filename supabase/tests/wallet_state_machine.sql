-- Wallet state-machine invariants (docs/state-machines/wallet.md, WALLET-STATE-MACHINE-AUDIT-1213).
-- Serial part: retries, replays, refusals and boundaries. The concurrent part is wallet_state_machine_race.sh.
-- Disposable clean-chain DB only; everything rolls back. Dates come from dukjil_kst_date(), so the result does not depend on the day it runs.
begin;
update public.group_wallet_release set enabled=true,write_fenced=false,legacy_writers_verified=true,
  migration_evidence_sha256=repeat('a',64),rewards_start_on=current_date;

create function pg_temp.member(points bigint) returns uuid language plpgsql as $$
declare u uuid:=gen_random_uuid();
begin
  insert into public.app_users(id,privy_user_id,verified_email) values(u,'did:privy:'||u,u||'@example.invalid');
  if points>0 then perform public.group_wallet_post(u,'fan_point',points,'chemi_reward',gen_random_uuid()); end if;
  return u;
end $$;
-- The statement must fail with exactly this message; anything else (or success) is a test failure.
create function pg_temp.refused(stmt text, expected text) returns void language plpgsql as $$
declare msg text;
begin
  begin execute stmt; exception when others then get stacked diagnostics msg = message_text;
    if msg is distinct from expected then raise exception 'expected % but got % for %',expected,msg,stmt; end if; return;
  end;
  raise exception 'accepted (expected %): %',expected,stmt;
end $$;
create function pg_temp.points(u uuid) returns bigint language sql as $$ select public.group_wallet_balance(u,'fan_point') $$;
create function pg_temp.ledger_sum(u uuid) returns bigint language sql as $$
  select coalesce(sum(amount),0) from public.mobile_fan_economy_ledger where app_user_id=u and asset='fan_point' $$;
create function pg_temp.ad_session(u uuid) returns uuid language sql as $$
  insert into public.group_wallet_ad_sessions(app_user_id,expires_at,shown_at,granted_at)
  values(u,clock_timestamp()+interval '10 minutes',clock_timestamp(),clock_timestamp()) returning id $$;

-- 1. Point ledger: balance = sum of rows, a source id is single-use, never below zero.
do $$
declare u uuid:=pg_temp.member(0); src uuid:=gen_random_uuid(); first_id uuid; again uuid;
begin
  first_id:=public.group_wallet_post(u,'fan_point',100,'chemi_reward',src);
  again:=public.group_wallet_post(u,'fan_point',100,'chemi_reward',src);
  assert first_id=again and pg_temp.points(u)=100, 'replay of the same source must not post twice';
  perform pg_temp.refused(format('select public.group_wallet_post(%L,''fan_point'',50,''chemi_reward'',%L)',u,src),'GROUP_WALLET_REQUEST_CONFLICT');
  perform pg_temp.refused(format('select public.group_wallet_post(%L,''fan_point'',-101,''chemi_game_extra'',gen_random_uuid())',u),'GROUP_WALLET_INSUFFICIENT_BALANCE');
  assert pg_temp.points(u)=100 and pg_temp.ledger_sum(u)=100, 'refused debit changed the balance';
end $$;

-- 2. 100 points -> 1 ticket per unit, one ad session per exchange, a refusal leaves everything untouched.
do $$
declare u uuid:=pg_temp.member(450); ad uuid:=pg_temp.ad_session(u); k uuid:=gen_random_uuid(); r jsonb; r2 jsonb; ad2 uuid;
begin
  r:=public.exchange_owned_group_wallet(u,k,'group-wallet-v1','ticket',2,ad,5);
  assert pg_temp.points(u)=250 and public.group_wallet_balance(u,'ticket')=2 and (r->>'replayed')::boolean=false, 'exchange 2 units';
  r2:=public.exchange_owned_group_wallet(u,k,'group-wallet-v1','ticket',2,ad,5);
  assert (r2->>'replayed')::boolean and pg_temp.points(u)=250 and public.group_wallet_balance(u,'ticket')=2, 'retry must not exchange again';
  perform pg_temp.refused(format('select public.exchange_owned_group_wallet(%L,%L,''group-wallet-v1'',''ticket'',3,%L,5)',u,k,ad),'GROUP_WALLET_REQUEST_CONFLICT');
  perform pg_temp.refused(format('select public.exchange_owned_group_wallet(%L,gen_random_uuid(),''group-wallet-v1'',''ticket'',1,%L,5)',u,ad),'GROUP_WALLET_AD_SESSION_INVALID');
  -- not enough points: the whole exchange rolls back, the ad session is not spent
  ad2:=pg_temp.ad_session(u);
  perform pg_temp.refused(format('select public.exchange_owned_group_wallet(%L,gen_random_uuid(),''group-wallet-v1'',''ticket'',3,%L,5)',u,ad2),'GROUP_WALLET_INSUFFICIENT_BALANCE');
  assert (select consumed_at is null from public.group_wallet_ad_sessions where id=ad2) and pg_temp.points(u)=250, 'refused exchange spent the session or the points';
  -- daily cap counts spent sessions: cap 1 is already used by the first exchange
  perform pg_temp.refused(format('select public.exchange_owned_group_wallet(%L,gen_random_uuid(),''group-wallet-v1'',''ticket'',1,%L,1)',u,ad2),'GROUP_WALLET_AD_DAILY_LIMIT');
  perform public.exchange_owned_group_wallet(u,gen_random_uuid(),'group-wallet-v1','ticket',1,ad2,5);
  assert pg_temp.points(u)=150 and public.group_wallet_balance(u,'ticket')=3, 'second exchange';
  assert pg_temp.points(u)=pg_temp.ledger_sum(u), 'ledger and balance diverged';
end $$;

-- 3. Game plays: free count, extra ladder, refund exactness and idempotency.
do $$
declare u uuid:=pg_temp.member(1000); d date:=public.dukjil_kst_date(); free_n integer:=public.chemi_free_plays(u);
  k uuid; r jsonb; extra uuid; price integer; limit_n integer:=public.chemi_extra_play_limit(d); n integer; before bigint; late uuid:=gen_random_uuid();
begin
  -- no extra before the free plays are used
  perform pg_temp.refused(format('select public.chemi_issue_play(%L,gen_random_uuid(),''run'',''changha'',true,%s)',u,public.chemi_extra_play_price(0,d)),'CHEMI_LIMIT');
  for i in 1..free_n loop perform public.chemi_issue_play(u,gen_random_uuid(),'run','changha',false); end loop;
  perform pg_temp.refused(format('select public.chemi_issue_play(%L,gen_random_uuid(),''run'',''changha'',false)',u),'CHEMI_LIMIT');
  -- another game has its own free plays
  perform public.chemi_issue_play(u,gen_random_uuid(),'match','changha',false);
  -- the price must be the one the server quotes, nothing else
  price:=public.chemi_extra_play_price(0,d);
  perform pg_temp.refused(format('select public.chemi_issue_play(%L,gen_random_uuid(),''run'',''changha'',true,%s)',u,price+1),'CHEMI_LIMIT');
  before:=pg_temp.points(u);
  k:=gen_random_uuid();
  r:=public.chemi_issue_play(u,k,'run','changha',true,price); extra:=(r->>'playId')::uuid;
  assert pg_temp.points(u)=before-price, 'extra play price';
  assert (public.chemi_issue_play(u,k,'run','changha',true,price)->>'replayed')::boolean and pg_temp.points(u)=before-price, 'a retried start must not charge twice';
  perform pg_temp.refused(format('select public.chemi_issue_play(%L,%L,''run'',''elina'',true,%s)',u,k,price),'CHEMI_REQUEST_KEY_REUSED');
  -- cancel inside the window refunds exactly what was charged, once
  -- (the balance is read in a separate statement: a stable read inside the statement that writes would see the old value)
  r:=public.chemi_cancel_play(u,'run',k);
  assert r->>'refunded'='true' and pg_temp.points(u)=before, 'refund';
  r:=public.chemi_cancel_play(u,'run',k);
  assert r->>'refunded'='true' and pg_temp.points(u)=before, 'second cancel must not refund again';
  perform public.chemi_refund_play(u,extra);
  assert pg_temp.points(u)=before, 'direct second refund must not pay again';
  -- the slot and the price are free again after the refund
  r:=public.chemi_issue_play(u,gen_random_uuid(),'run','changha',true,price); extra:=(r->>'playId')::uuid;
  assert pg_temp.points(u)=before-price and (select slot_no from public.chemi_game_plays where id=extra)=1, 'rebuy after refund';
  -- a play that was left, or is older than 30 seconds, is not refunded
  perform public.chemi_run_leave(u,extra);
  assert public.chemi_cancel_play(u,'run',(select request_key from public.chemi_game_plays where id=extra))->>'refunded'='false', 'left play refunded';
  r:=public.chemi_issue_play(u,gen_random_uuid(),'run','changha',true,public.chemi_extra_play_price(1,d)); extra:=(r->>'playId')::uuid;
  update public.chemi_game_plays set issued_at=now()-interval '31 seconds' where id=extra;
  assert public.chemi_cancel_play(u,'run',(select request_key from public.chemi_game_plays where id=extra))->>'refunded'='false', 'old play refunded';
  -- a cancel that arrives before its start closes that key for good
  assert public.chemi_cancel_play(u,'match',late)->>'refunded'='false';
  perform pg_temp.refused(format('select public.chemi_issue_play(%L,%L,''match'',''changha'',false)',u,late),'CHEMI_REQUEST_KEY_REUSED');
  -- before the 2027 terms the extra plays stop at the limit; after them they do not
  select count(*) into n from public.chemi_game_plays where user_id=u and game='run' and slot_kind='extra' and status<>'refunded';
  if limit_n is not null then
    while n<limit_n loop
      perform public.chemi_issue_play(u,gen_random_uuid(),'run','changha',true,public.chemi_extra_play_price(n,d)); n:=n+1;
    end loop;
    perform pg_temp.refused(format('select public.chemi_issue_play(%L,gen_random_uuid(),''run'',''changha'',true,%s)',u,coalesce(public.chemi_extra_play_price(n,d),0)),'CHEMI_LIMIT');
  end if;
  assert pg_temp.points(u)=pg_temp.ledger_sum(u), 'ledger and balance diverged';
end $$;

-- 4. Paid points: top-up, cancel and the late-notification orders, one state per order.
do $$
declare u uuid:=pg_temp.member(0); o1 uuid; o2 uuid; o3 uuid; bal text;
begin
  o1:=public.chemi_open_point_order(u); o2:=public.chemi_open_point_order(u); o3:=public.chemi_open_point_order(u);
  perform public.chemi_settle_point_order(u,o1,'dev_points_100',1000,'DONE');
  perform public.chemi_settle_point_order(u,o1,'dev_points_100',1000,'DONE');
  assert (select paid_points from public.chemi_point_balances(u))=100, 'DONE twice credited twice';
  perform public.chemi_settle_point_order(u,o1,'dev_points_100',1000,'CANCELED');
  perform public.chemi_settle_point_order(u,o1,'dev_points_100',1000,'DONE');
  perform public.chemi_settle_point_order(u,o1,'dev_points_100',1000,'CANCELED');
  assert (select paid_points from public.chemi_point_balances(u))=0, 'a late DONE after CANCELED must stay cancelled';
  perform public.chemi_settle_point_order(u,o2,'dev_points_100',1000,'CANCELED');
  perform public.chemi_settle_point_order(u,o2,'dev_points_100',1000,'DONE');
  assert (select paid_points from public.chemi_point_balances(u))=0, 'cancel before approval must net to zero';
  perform public.chemi_settle_point_order(u,o3,'dev_points_100',1000,'DONE');
  perform public.chemi_debit_paid_points(u,gen_random_uuid(),100);
  perform pg_temp.refused(format('select public.chemi_settle_point_order(%L,%L,''dev_points_100'',1000,''CANCELED'')',u,o3),'POINT_REFUND_REVIEW');
  assert (select paid_points from public.chemi_point_balances(u))=0 and not exists(select from public.chemi_paid_point_ledger where order_id=o3 and reason='cancel'),
    'a refused cancel must write nothing';
  perform pg_temp.refused(format('select public.chemi_settle_point_order(%L,%L,''dev_points_100'',999,''DONE'')',u,o3),'POINT_ORDER_MISMATCH');
end $$;

rollback;
