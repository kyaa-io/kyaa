-- ADS-AUTO-R1-1129 (20270116160400): an ad click id value in a member's first/last touch is kept 90 days. After that only the
-- value goes (`clkv`); the rest of the row stays write-once. A new account triggers a bounded purge that never blocks it.
-- Local or disposable database only (loopback or Unix socket); everything rolls back.
do $$ begin if inet_server_addr() is not null and not inet_server_addr() << '127.0.0.0/8'::inet then
  raise exception 'Local database required'; end if; end $$;
begin;
create function pg_temp.assert(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'AD_CLICK_ID_TEST: %', label; end if; end $$;
create function pg_temp.member(n integer) returns uuid language plpgsql as $$
declare v uuid := ('a77c0000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid;
begin
  insert into public.app_users (id, privy_user_id, verified_email) values (v, 'did:privy:click-test-' || n, 'click-test-' || n || '@example.com');
  return v;
end $$;

do $$
declare
  old_member uuid; fresh uuid; unreadable uuid; trigger_member uuid; later uuid;
  stamp text := to_char(now() - interval '100 days', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  recent text := to_char(now() - interval '2 days', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  n integer;
begin
  old_member := pg_temp.member(1);
  fresh := pg_temp.member(2);
  unreadable := pg_temp.member(3);
  perform pg_temp.assert(public.record_app_user_acquisition_touch(old_member,
    jsonb_build_object('clk', 'gclid', 'clkv', 'Cj0KCQiA_old-value', 'src', 'google', 'app', 'browser', 'at', stamp),
    jsonb_build_object('clk', 'twclid', 'clkv', 'twclid-fresh-1234', 'app', 'browser', 'at', recent), null), 'old member recorded');
  perform pg_temp.assert(public.record_app_user_acquisition_touch(fresh,
    jsonb_build_object('clk', 'twclid', 'clkv', 'twclid-fresh-5678', 'app', 'browser', 'at', recent), null, null), 'fresh member recorded');
  perform pg_temp.assert(public.record_app_user_acquisition_touch(unreadable,
    jsonb_build_object('clk', 'fbclid', 'clkv', 'fbclid-no-time-1234', 'app', 'browser', 'at', 'not a time'), null, null), 'unreadable-time member recorded');

  -- The value is stored with the visit, and no other role can read it.
  perform pg_temp.assert((select first_touch->>'clkv' from public.app_user_acquisition_touches where app_user_id = old_member) = 'Cj0KCQiA_old-value', 'value stored');
  perform pg_temp.assert(not has_function_privilege('authenticated', 'public.purge_expired_ad_click_ids(integer)', 'execute')
    and not has_function_privilege('anon', 'public.purge_expired_ad_click_ids(integer)', 'execute')
    and has_function_privilege('service_role', 'public.purge_expired_ad_click_ids(integer)', 'execute'), 'only the service role runs the purge');

  -- Everything else stays write-once; the value can be removed but not changed or added.
  begin
    update public.app_user_acquisition_touches set first_touch = first_touch || '{"clkv":"another-value-1"}' where app_user_id = old_member;
    perform pg_temp.assert(false, 'changing the value refused');
  exception when sqlstate '23514' then null;
  end;
  begin
    update public.app_user_acquisition_touches set first_touch = first_touch - 'clkv' || '{"src":"other"}' where app_user_id = old_member;
    perform pg_temp.assert(false, 'changing another field while removing the value refused');
  exception when sqlstate '23514' then null;
  end;
  begin
    perform public.record_app_user_acquisition_touch(pg_temp.member(6), jsonb_build_object('app', 'browser', 'at', recent), null, null);
    update public.app_user_acquisition_touches set first_touch = first_touch || '{"clkv":"added-value-12345"}'
      where app_user_id = ('a77c0000-0000-4000-8000-000000000006')::uuid;
    perform pg_temp.assert(false, 'adding a value to a kept row refused');
  exception when sqlstate '23514' then null;
  end;

  -- 90 days: the old first visit loses its value, the fresh latest visit of the same member keeps its own.
  n := public.purge_expired_ad_click_ids(100);
  perform pg_temp.assert(n >= 2, 'purge touched the expired rows: ' || n);
  perform pg_temp.assert((select not first_touch ? 'clkv' and first_touch->>'clk' = 'gclid' and first_touch->>'src' = 'google'
    and last_touch->>'clkv' = 'twclid-fresh-1234' from public.app_user_acquisition_touches where app_user_id = old_member), 'old value gone, kind and tags and the fresh latest value stay');
  perform pg_temp.assert((select first_touch->>'clkv' = 'twclid-fresh-5678' from public.app_user_acquisition_touches where app_user_id = fresh), 'fresh value stays');
  perform pg_temp.assert((select not first_touch ? 'clkv' and first_touch->>'clk' = 'fbclid' from public.app_user_acquisition_touches where app_user_id = unreadable), 'unreadable visit time is treated as expired');
  perform pg_temp.assert(public.purge_expired_ad_click_ids(100) = 0, 'a second purge finds nothing');

  -- A row written more than 90 days ago loses its value even when the visit time looks recent.
  later := pg_temp.member(4);
  perform public.record_app_user_acquisition_touch(later, jsonb_build_object('clk', 'gclid', 'clkv', 'Cj0KCQiA_row-is-old', 'app', 'browser', 'at', recent), null, null);
  update public.app_user_acquisition_touches set recorded_at = now() - interval '91 days' where app_user_id = later;
  perform pg_temp.assert(public.purge_expired_ad_click_ids(100) = 1, 'old row expires by its own age');
  perform pg_temp.assert((select not first_touch ? 'clkv' from public.app_user_acquisition_touches where app_user_id = later), 'old row lost the value');

  -- Opening an account runs a bounded purge: one expired row goes with the next sign-up.
  alter table public.app_user_acquisition_touches disable trigger app_user_acquisition_touches_keep_first;
  update public.app_user_acquisition_touches set first_touch = first_touch || jsonb_build_object('clkv', 'Cj0KCQiA_again-123456', 'at', stamp) where app_user_id = later;
  alter table public.app_user_acquisition_touches enable trigger app_user_acquisition_touches_keep_first;
  perform pg_temp.assert((select first_touch ? 'clkv' from public.app_user_acquisition_touches where app_user_id = later), 'value put back for the trigger case');
  trigger_member := pg_temp.member(5);
  perform pg_temp.assert((select not first_touch ? 'clkv' from public.app_user_acquisition_touches where app_user_id = later), 'a new account purged the expired value');
  perform pg_temp.assert(exists (select 1 from public.app_user_acquisition_touches where app_user_id = trigger_member), 'the new account still has its line');
end $$;
select 'AD_CLICK_ID_TEST PASS';
rollback;
