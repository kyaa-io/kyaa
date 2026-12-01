-- PERF-ME-SUMMARY-NOTIF-1201 (20270118300100). Synthetic data only, disposable database; all rolled back.
begin;
create function pg_temp.expect(ok boolean,label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAIL %',label; end if; raise notice 'PASS %',label; end $$;
alter table public.fan_passports drop constraint if exists fan_passports_exactly_one_chain_lane;
-- Quiz publication needs three questions; this test is not about quizzes.
alter table public.celebrity_quizzes disable trigger user;
create temp table hearts_fixture(owner uuid, other uuid, nobody uuid) on commit drop;
grant select on hearts_fixture to service_role;
do $$
declare owner uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); nobody uuid:=gen_random_uuid(); c uuid; quiz uuid; attempt uuid; pass uuid; u uuid; i integer;
begin
  insert into public.app_users(id,privy_user_id,verified_email) select x,'did:privy:ophb-'||x,x||'@example.test' from unnest(array[owner,other,nobody]) x;
  for i in 1..3 loop
    c:=gen_random_uuid(); quiz:=gen_random_uuid();
    insert into public.celebrities(id,slug,status,image_url,published_at,roles,primary_role) values(c,'ophb-'||substr(c::text,1,8),'published','/images/creator.webp',now(),'{creator}','creator');
    insert into public.celebrity_quizzes(id,celebrity_id,version,status,published_at) values(quiz,c,1,'published',now());
    -- the owner holds all three, another fan holds the first one
    foreach u in array (case when i=1 then array[owner,other] else array[owner] end) loop
      insert into public.quiz_attempts(id,app_user_id,celebrity_id,quiz_id,quiz_version,idempotency_key,status,score,submitted_at)
        values(gen_random_uuid(),u,c,quiz,1,gen_random_uuid(),'passed',3,now()) returning id into attempt;
      insert into public.quiz_passes(id,app_user_id,celebrity_id,winning_attempt_id) values(gen_random_uuid(),u,c,attempt) returning id into pass;
      insert into public.fan_passports(id,app_user_id,celebrity_id,quiz_pass_id) values(gen_random_uuid(),u,c,pass);
      -- Different on every passport so a value on the wrong passport or the wrong owner shows up: claimed pages plus converted hearts.
      insert into public.creator_heart_ledger(celebrity_id,app_user_id,amount,source_type,source_id)
        select c,u,1,'passport_page_claim',gen_random_uuid() from generate_series(1,case when u=owner then i else 5 end);
      insert into public.fan_heart_conversions(app_user_id,celebrity_id,stamps_counted,hearts,remainder,cutoff_at)
        values(u,c,0,case when u=owner then i*10 else 70 end,0,now());
    end loop;
  end loop;
  insert into hearts_fixture values(owner,other,nobody);
end $$;
-- Called as the role the server uses, so a missing table or function privilege fails here.
set local role service_role;
do $$
declare f record; answer jsonb; expected jsonb;
begin
  select * into f from hearts_fixture;
  select jsonb_object_agg(id, public.passport_hearts(app_user_id,celebrity_id)) into expected from public.fan_passports where app_user_id=f.owner;
  answer:=public.read_owned_passport_hearts(f.owner);
  perform pg_temp.expect(answer=expected and (select array_agg(value::integer order by value::integer) from jsonb_each_text(answer))=array[11,22,33],
    'all three owned passports, each equal to passport_hearts: 11, 22, 33');
  answer:=public.read_owned_passport_hearts(f.other);
  perform pg_temp.expect((select array_agg(value::integer) from jsonb_each_text(answer))=array[75]
    and not exists(select 1 from public.fan_passports p where p.app_user_id=f.owner and answer ? p.id::text),'another owner gets only their own passport');
  perform pg_temp.expect(public.read_owned_passport_hearts(f.nobody)='{}'::jsonb,'no passports gives an empty object');
end $$;
reset role;
do $$ begin
  perform pg_temp.expect(has_function_privilege('service_role','public.read_owned_passport_hearts(uuid)','execute')
    and not has_function_privilege('anon','public.read_owned_passport_hearts(uuid)','execute')
    and not has_function_privilege('authenticated','public.read_owned_passport_hearts(uuid)','execute'),'execute is service_role only');
  perform pg_temp.expect((select not prosecdef from pg_proc where oid='public.read_owned_passport_hearts(uuid)'::regprocedure),'runs with the caller''s rights');
end $$;
rollback;
select 'owned passport hearts batch PASS' as result;
