select current_database()='byus_clean' as is_disposable_clean_db \gset
\if :is_disposable_clean_db
begin;
-- Sample values only.
do $$
declare
 owner_id uuid:='92800000-0000-4000-8000-000000000001'; viewer_id uuid:='92800000-0000-4000-8000-000000000002';
 wave_id uuid:='92800000-0000-4000-8000-000000000010'; other_id uuid:='92800000-0000-4000-8000-000000000011';
 news_id uuid:='92800000-0000-4000-8000-000000000020'; cheer_id uuid:='92800000-0000-4000-8000-000000000021'; draft_id uuid:='92800000-0000-4000-8000-000000000022'; other_notice_id uuid:='92800000-0000-4000-8000-000000000023';
 post_id uuid:='92800000-0000-4000-8000-000000000030';
 cheer_comment uuid:='92800000-0000-4000-8000-000000000040'; news_comment uuid:='92800000-0000-4000-8000-000000000041'; other_comment uuid:='92800000-0000-4000-8000-000000000042';
 page jsonb;
begin
 insert into public.app_users(id,privy_user_id,verified_email) values(owner_id,'did:privy:wave-public-owner','wave-public-owner@example.test'),(viewer_id,'did:privy:wave-public-viewer','wave-public-viewer@example.test');
 insert into public.celebrities(id,slug,status,image_url,published_at,roles,primary_role) values
 (wave_id,'kyaa-wave-fanpage','published','/wave-qa.webp',now(),'{brand}','brand'),(other_id,'wave-public-other','published','/other-qa.webp',now(),'{creator}','creator');
 insert into public.celebrity_localizations(celebrity_id,locale,name,summary,image_alt) values(wave_id,'ko','Wave QA','QA','QA'),(other_id,'ko','Other QA','QA','QA');
 insert into public.celebrity_notices(id,celebrity_id,slug,publication_status,published_at,ever_published_at) values
 (news_id,wave_id,'wave-public-news','published',now(),now()),(cheer_id,wave_id,'wave-home-cheer','published',now(),now()),
 (draft_id,wave_id,'wave-public-draft','draft',null,null),(other_notice_id,other_id,'wave-public-other-notice','published',now(),now());
 insert into public.celebrity_notice_localizations(notice_id,locale,title,body_json)
 select n,'ko','QA notice',jsonb_build_object('type','doc','content',jsonb_build_array(jsonb_build_object('type','paragraph','content',jsonb_build_array(jsonb_build_object('type','text','text','QA body')))))
 from unnest(array[news_id,cheer_id,draft_id,other_notice_id]) n;
 insert into public.fan_posts(id,celebrity_id,app_user_id,body,idempotency_key,create_request_hash) values(post_id,wave_id,owner_id,'private wave body',extensions.gen_random_uuid(),'wave');
 insert into public.celebrity_notice_comments(id,notice_id,app_user_id,body,idempotency_key) values
 (cheer_comment,cheer_id,owner_id,'home cheer comment',extensions.gen_random_uuid()),(news_comment,news_id,owner_id,'news thread comment',extensions.gen_random_uuid()),
 (other_comment,other_notice_id,owner_id,'other creator comment',extensions.gen_random_uuid());

 -- A guest and a signed-in reader who has not checked in see the published notices and the home thread only.
 for who in 1..2 loop
   declare viewer uuid:=case who when 1 then null else viewer_id end;
   begin
     assert public.fan_web_content_target(viewer,'notice',news_id,'ko') is not null,'published Wave notice is public';
     assert public.fan_web_content_target(viewer,'notice',cheer_id,'ko') is not null,'home thread notice is public';
     assert public.fan_web_content_target(viewer,'notice_comment',cheer_comment,'ko') is not null,'home thread comment is public';
     assert public.fan_web_content_target(viewer,'notice',draft_id,'ko') is null,'draft Wave notice stays hidden';
     assert public.fan_web_content_target(viewer,'notice_comment',news_comment,'ko') is null,'other Wave notice threads stay behind check-in';
     assert public.fan_web_content_target(viewer,'fan_post',post_id,'ko') is null,'Wave posts stay behind check-in';
     assert public.read_celebrity_notice_comments('kyaa-wave-fanpage','wave-home-cheer',viewer,null,null,20,'ko')::text like '%home cheer comment%','home thread is readable';
     assert public.read_celebrity_notice_comments('kyaa-wave-fanpage','wave-public-news',viewer,null,null,20,'ko')::text not like '%news thread comment%','other thread comments stay hidden';
   end;
 end loop;
 -- Other creators are untouched.
 assert public.fan_web_content_target(null,'notice_comment',other_comment,'ko') is not null,'other creator threads stay public';

 -- The helper is not callable by clients.
 assert not has_function_privilege('anon','public.kyaa_wave_public_read(text,uuid)','execute') and not has_function_privilege('authenticated','public.kyaa_wave_public_read(text,uuid)','execute')
   and not has_function_privilege('service_role','public.kyaa_wave_public_read(text,uuid)','execute'),'helper is internal';
end $$;
rollback;
\endif
