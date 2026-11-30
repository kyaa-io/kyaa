\set ON_ERROR_STOP on
-- 20270117900100: 팬 목록은 누적 스탬프가 많은 순. 되돌리는 거래 안에서만 시험 행을 넣는다.
begin;
do $$
declare creator uuid:=extensions.gen_random_uuid(); page uuid:=extensions.gen_random_uuid();
 ids uuid[]:=array['a9200000-0000-4000-8000-000000000001','a9200000-0000-4000-8000-000000000002','a9200000-0000-4000-8000-000000000003','a9200000-0000-4000-8000-000000000004'];
 -- 1: 스탬프 3, 2: 옛 하트 5 + 스탬프 1, 3: 스탬프 2, 4: 아무것도 없음.
 stamps integer[]:=array[3,1,2,0];
 i integer; n integer; r jsonb; page_result jsonb; position jsonb; names text[]; all_rows jsonb:='[]';
begin
 insert into public.celebrities(id,slug,status,image_url,published_at,roles,primary_role)values(creator,'fan-list-stamp-order-fixture','published','/fixture.webp',now(),'{creator}','creator');
 insert into public.celebrity_localizations(celebrity_id,locale,name,summary,image_alt)values(creator,'ko','순서 시험','소개','사진'),(creator,'en','Order fixture','Summary','Photo');
 insert into public.group_pages(id,kind,celebrity_id,name)values(page,'fan',creator,'Order fixture');
 for i in 1..4 loop
  insert into public.app_users(id,privy_user_id,verified_email)values(ids[i],'did:privy:fan-order-'||i,'order-'||i||'@example.test');
  insert into public.user_profiles(app_user_id,nickname,nickname_normalized)values(ids[i],'order-'||i,'order-'||i);
  insert into public.group_memberships(page_id,app_user_id,joined_at)values(page,ids[i],'2026-10-01');
  insert into public.social_profile_settings(app_user_id,profile_visible)values(ids[i],true);
 end loop;
 set local session_replication_role=replica;
 for i in 1..4 loop
  for n in 1..stamps[i] loop
   insert into public.community_stamps(app_user_id,celebrity_id,kind,source_key,blockchain_job_id,issued_at)values(ids[i],creator,'daily_checkin','order-test-'||i||'-'||n,extensions.gen_random_uuid(),'2026-10-06');
  end loop;
 end loop;
 insert into public.creator_heart_ledger(celebrity_id,app_user_id,amount,source_type,source_id,created_at)
  select creator,ids[2],1,'passport_page_claim',extensions.gen_random_uuid(),'2026-10-05' from generate_series(1,5);
 set local session_replication_role=origin;
 execute 'set local role service_role';
 r:=public.read_group_fans(null,page);
 select array_agg(x->>'nickname')into names from jsonb_array_elements(r->'items')x;
 if names<>array['order-1','order-3','order-2','order-4'] then raise exception 'STAMP ORDER: %',r;end if;
 position:=null;
 loop
  page_result:=public.read_group_fans(null,page,'members','',position,1);
  all_rows:=all_rows||(page_result->'items');
  position:=nullif(page_result->'nextCursor','null'::jsonb);
  exit when position is null;
 end loop;
 execute 'reset role';
 if all_rows<>r->'items' then raise exception 'STAMP ORDER cursor missing/duplicate rows: %',all_rows;end if;
 raise notice 'PASS fan_list_stamp_order: stamps first, keyset';
end $$;
rollback;
