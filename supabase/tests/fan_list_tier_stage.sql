\set ON_ERROR_STOP on
-- 20270117600200: 팬·랭킹 탭 목록의 단계 키. 되돌리는 거래 안에서만 시험 행을 넣는다.
begin;
do $$
declare creator uuid:=extensions.gen_random_uuid(); page uuid:=extensions.gen_random_uuid();
 ids uuid[]:=array['a9100000-0000-4000-8000-000000000001','a9100000-0000-4000-8000-000000000002','a9100000-0000-4000-8000-000000000003'];
 i integer; legacy jsonb; staged jsonb; people jsonb; stages jsonb; raised boolean:=false;
begin
 insert into public.celebrities(id,slug,status,image_url,published_at,roles,primary_role)values(creator,'fan-list-stage-fixture','published','/fixture.webp',now(),'{creator}','creator');
 insert into public.celebrity_localizations(celebrity_id,locale,name,summary,image_alt)values(creator,'ko','단계 시험','소개','사진'),(creator,'en','Stage fixture','Summary','Photo');
 insert into public.group_pages(id,kind,celebrity_id,name)values(page,'fan',creator,'Stage fixture');
 for i in 1..3 loop
  insert into public.app_users(id,privy_user_id,verified_email)values(ids[i],'did:privy:fan-stage-'||i,'stage-'||i||'@example.test');
  insert into public.user_profiles(app_user_id,nickname,nickname_normalized)values(ids[i],'stage-'||i,'stage-'||i);
  insert into public.group_memberships(page_id,app_user_id,joined_at)values(page,ids[i],'2026-10-01');
  insert into public.social_profile_settings(app_user_id,profile_visible)values(ids[i],true);
 end loop;
 -- 1: 하트 8개 = 골드 Ⅱ, 2: 하트 1개 = 골드 Ⅰ, 3: 패스포트 없음(등급도 단계도 없음).
 set local session_replication_role=replica;
 -- DEV·운영과 같은 하트 정책(v3). 이 거래는 되돌린다.
 update public.reward_policy_activation set policy_version=3 where singleton;
 insert into public.creator_heart_ledger(celebrity_id,app_user_id,amount,source_type,source_id)
  select creator,fan.id,1,'passport_page_claim',extensions.gen_random_uuid() from (values(ids[1],8),(ids[2],1))fan(id,hearts),generate_series(1,fan.hearts);
 insert into public.fan_passports(app_user_id,celebrity_id,quiz_pass_id,blockchain_job_id)values(ids[1],creator,extensions.gen_random_uuid(),extensions.gen_random_uuid()),(ids[2],creator,extensions.gen_random_uuid(),extensions.gen_random_uuid());
 set local session_replication_role=origin;

 -- 배포돼 있던 웹의 호출(7개 인자 이름)은 그대로: 행에 stage 가 없다.
 execute 'set local role service_role';
 legacy:=public.read_group_fans(p_actor=>null,p_page_id=>page,p_mode=>'members',p_search=>'',p_cursor=>null,p_limit=>30,p_locale=>'ko');
 staged:=public.read_group_fans(p_actor=>null,p_page_id=>page,p_mode=>'members',p_search=>'',p_cursor=>null,p_limit=>30,p_locale=>'ko',p_with_stage=>true);
 people:=public.read_group_people(ids[1],page,'members');
 execute 'reset role';
 if exists(select 1 from jsonb_array_elements(legacy->'items')x where x?'stage') then raise exception 'LEGACY row gained a key: %',legacy;end if;
 select jsonb_object_agg(x->>'nickname',x->'stage')into stages from jsonb_array_elements(staged->'items')x;
 if stages<>'{"stage-1":"gold-2","stage-2":"gold-1","stage-3":null}'::jsonb then raise exception 'FAN LIST stages: %',staged;end if;
 if (select jsonb_agg(x-'stage' order by ord)from jsonb_array_elements(staged->'items')with ordinality t(x,ord))<>legacy->'items' then raise exception 'stage changed other fields: % / %',legacy,staged;end if;
 select jsonb_object_agg(x->>'nickname',x->'stage')into stages from jsonb_array_elements(people->'items')x;
 if stages<>'{"stage-1":"gold-2","stage-2":"gold-1","stage-3":null}'::jsonb then raise exception 'PEOPLE stages: %',people;end if;
 begin execute 'set local role anon';perform public.read_group_fans(null,page,p_with_stage=>true);exception when insufficient_privilege then raised:=true;end;
 execute 'reset role';
 if not raised then raise exception 'anon direct RPC';end if;
 perform public.group_public_directory_owner_check();
 -- 라우트 스키마 시험에 넘기는 실제 SQL 응답.
 raise notice 'SQL_FANS_STAGED %',staged;
 raise notice 'SQL_FANS_LEGACY %',legacy;
 raise notice 'SQL_PEOPLE %',people;
 raise notice 'PASS fan_list_tier_stage: legacy call unchanged, staged rows, no passport has no stage, people rows, anon denied, owner check';
end $$;
rollback;
\ir ../rollback/20270117600200_fan_list_tier_stage.sql
do $$begin
 if to_regprocedure('public.read_group_fans(uuid,uuid,text,text,jsonb,integer,public.content_locale)') is null
  or to_regprocedure('public.read_group_fans(uuid,uuid,text,text,jsonb,integer,public.content_locale,boolean)') is not null then raise exception 'rollback signature';end if;
 if position('fan_public_stage_key' in pg_get_functiondef('public.read_group_fans(uuid,uuid,text,text,jsonb,integer,public.content_locale)'::regprocedure))>0
  or position('fan_public_stage_key' in pg_get_functiondef('public.read_group_people(uuid,uuid,text,text,uuid,integer,public.content_locale)'::regprocedure))>0 then raise exception 'rollback left stage';end if;
 if not has_function_privilege('service_role','public.read_group_fans(uuid,uuid,text,text,jsonb,integer,public.content_locale)','execute') or has_function_privilege('anon','public.read_group_fans(uuid,uuid,text,text,jsonb,integer,public.content_locale)','execute') then raise exception 'rollback grants';end if;
 raise notice 'PASS fan_list_tier_stage rollback';
end $$;
\ir ../migrations/20270117600200_fan_list_tier_stage.sql
do $$begin raise notice 'PASS fan_list_tier_stage reapply';end $$;
