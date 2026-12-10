-- Check for 20270120097000_group_wallet_points_delta_24h.sql. Disposable clean-chain database only.
-- Run (own temporary PostgreSQL, applies every migration first):
--   BYUS_CLEAN_DB_PORT=55482 BYUS_CLEAN_DB_ASSERTION_FILE=$PWD/supabase/tests/group_wallet_points_delta_24h.sql \
--     scripts/verify-clean-migration-chain.sh
-- Ledger rows cannot be deleted (append-only trigger), so the fixtures stay in the throwaway database.
do $$begin if current_database()<>'byus_clean' or inet_server_addr() is not null then raise exception 'Disposable Unixsocket byus_clean required';end if;end $$;
create function pg_temp.d24_assert(ok boolean,message text)returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'FAIL %',message;end if;raise notice 'PASS %',message;end $$;
create function pg_temp.d24_as(role_name text,statement text)returns text language plpgsql as $$declare r text;begin
 begin execute format('set local role %I',role_name);execute statement into r;execute 'reset role';return r;
 exception when others then execute 'reset role';return 'ERR:'||sqlerrm;end;end $$;
create function pg_temp.d24(owner uuid)returns bigint language sql as $$select (public.read_owned_group_wallet_points_delta_24h(owner)->>'pointsDelta24h')::bigint$$;

-- 1. Re-applying the migration is harmless (create or replace, repeatable grants).
\ir ../migrations/20270120097000_group_wallet_points_delta_24h.sql

-- 2. Privileges: only service_role may execute.
do $$declare fn regprocedure:='public.read_owned_group_wallet_points_delta_24h(uuid)'::regprocedure;begin
 perform pg_temp.d24_assert(has_function_privilege('service_role',fn,'execute')and not has_function_privilege('anon',fn,'execute')and not has_function_privilege('authenticated',fn,'execute')and not exists(select 1 from pg_proc p,aclexplode(p.proacl)x where p.oid=fn and x.grantee=0),'only service_role may execute the reader');
end $$;
select pg_temp.d24_assert(pg_temp.d24_as('authenticated',$$select public.read_owned_group_wallet_points_delta_24h('e9200000-0000-4000-8000-000000000001')::text$$)like'ERR:permission denied%','authenticated cannot call the reader');
select pg_temp.d24_assert(pg_temp.d24_as('anon',$$select public.read_owned_group_wallet_points_delta_24h('e9200000-0000-4000-8000-000000000001')::text$$)like'ERR:permission denied%','anon cannot call the reader');

-- 3. Values. Fixture rows are written with the triggers off so created_at and the balances can be set directly.
insert into public.app_users(id,privy_user_id,verified_email)values
 ('e9200000-0000-4000-8000-000000000001','did:privy:d24-a','d24-a@example.test'),
 ('e9200000-0000-4000-8000-000000000002','did:privy:d24-b','d24-b@example.test'),
 ('e9200000-0000-4000-8000-000000000003','did:privy:d24-c','d24-c@example.test'),
 ('e9200000-0000-4000-8000-000000000004','did:privy:d24-d','d24-d@example.test');
select pg_temp.d24_assert(pg_temp.d24('e9200000-0000-4000-8000-000000000001')=0,'an account with no ledger rows reads 0');
select pg_temp.d24_assert(pg_temp.d24('e9200000-0000-4000-8000-0000000000ff')=0,'an unknown account reads 0 (nothing leaked)');
set session_replication_role = replica;
insert into public.mobile_fan_economy_ledger(app_user_id,asset,amount,source_type,source_id,owner_sequence,resulting_balance,group_policy_version,created_at)
select ('e9200000-0000-4000-8000-00000000000'||x.owner)::uuid,x.asset,x.amount,'d24_test',extensions.gen_random_uuid(),x.n,x.balance,'group-wallet-v1',clock_timestamp()-x.age
from(values
 -- a: +100 before the window, +40 and -13 inside it -> +27
 (1,'fan_point',1,100,100,interval'30 hours'),(1,'fan_point',2,40,140,interval'23 hours'),(1,'fan_point',3,-13,127,interval'1 minute'),
 -- a: hearts inside the window are another asset and are not counted
 (1,'support_voucher',1,7,7,interval'2 hours'),
 -- b: earned long ago, spent inside the window -> -1200
 (2,'fan_point',1,5000,5000,interval'3 days'),(2,'fan_point',2,-1200,3800,interval'5 hours'),
 -- c: +50 and -50 inside the window -> 0; one second outside the window is left out
 (3,'fan_point',1,300,300,interval'24 hours 1 second'),(3,'fan_point',2,50,350,interval'10 hours'),(3,'fan_point',3,-50,300,interval'9 hours'),
 -- d: a row just inside the window is counted
 (4,'fan_point',1,9,9,interval'23 hours 59 minutes')
)x(owner,asset,n,amount,balance,age);
set session_replication_role = origin;
select pg_temp.d24_assert(pg_temp.d24('e9200000-0000-4000-8000-000000000001')=27,'earned 40 and spent 13 in the window reads +27; the earlier 100 and the hearts are left out');
select pg_temp.d24_assert(pg_temp.d24('e9200000-0000-4000-8000-000000000002')=-1200,'spending more than was earned in the window reads a negative number');
select pg_temp.d24_assert(pg_temp.d24('e9200000-0000-4000-8000-000000000003')=0,'equal earning and spending reads 0, and a row 24 hours and 1 second old is outside');
select pg_temp.d24_assert(pg_temp.d24('e9200000-0000-4000-8000-000000000004')=9,'a row 23 hours 59 minutes old is inside');
-- The value is "balance now - balance 24 hours ago" for the same rows group_wallet_balance sums.
select pg_temp.d24_assert(pg_temp.d24(u.id)=public.group_wallet_balance(u.id,'fan_point')-coalesce((select sum(amount) from public.mobile_fan_economy_ledger l where l.app_user_id=u.id and l.asset='fan_point' and l.created_at<=clock_timestamp()-interval'24 hours'),0),'matches balance now minus balance 24 hours ago for '||u.verified_email)
from public.app_users u where u.id::text like 'e9200000-%';
select pg_temp.d24_assert(pg_temp.d24_as('service_role',$$select public.read_owned_group_wallet_points_delta_24h('e9200000-0000-4000-8000-000000000002')::text$$)='{"pointsDelta24h": -1200}','service_role reads the JSON the route parses');
