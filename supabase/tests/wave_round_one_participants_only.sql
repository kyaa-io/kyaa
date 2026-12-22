select current_database()='byus_clean' as is_disposable_clean_db \gset
\if :is_disposable_clean_db
begin;
-- Sample values only.
-- kyaa wave round 1 (12/23 decision, migration 20270120363000): the event was private, so a guest and a signed-in reader who has not checked in read none of the
-- Wave page: not its published notices, not the 'wave-home-cheer' thread, not the photos attached to the notices. A checked-in participant reads them, and other
-- creators are untouched.
do $$
declare
 owner_id uuid:='93630000-0000-4000-8000-000000000001'; viewer_id uuid:='93630000-0000-4000-8000-000000000002'; member_id uuid:='93630000-0000-4000-8000-000000000003';
 wave_id uuid; other_id uuid:='93630000-0000-4000-8000-000000000011';
 news_id uuid:='93630000-0000-4000-8000-000000000020'; cheer_id uuid:='93630000-0000-4000-8000-000000000021'; other_notice_id uuid:='93630000-0000-4000-8000-000000000023';
 cheer_comment uuid:='93630000-0000-4000-8000-000000000040'; other_comment uuid:='93630000-0000-4000-8000-000000000042';
 img_news uuid:='93630000-0000-4000-8000-000000000101'; img_other uuid:='93630000-0000-4000-8000-000000000106';
 who uuid;
begin
 insert into public.app_users(id,privy_user_id,verified_email) values(owner_id,'did:privy:wave-r1-owner','wave-r1-owner@example.test'),
  (viewer_id,'did:privy:wave-r1-viewer','wave-r1-viewer@example.test'),(member_id,'did:privy:wave-r1-member','wave-r1-member@example.test');
 select id into wave_id from public.celebrities where slug='kyaa-wave-fanpage';
 if wave_id is null then
  wave_id:='93630000-0000-4000-8000-000000000010';
  insert into public.celebrities(id,slug,status,image_url,published_at,roles,primary_role) values(wave_id,'kyaa-wave-fanpage','published','/wave-qa.webp',now(),'{brand}','brand');
  insert into public.celebrity_localizations(celebrity_id,locale,name,summary,image_alt) values(wave_id,'ko','Wave QA','QA','QA');
 end if;
 insert into public.celebrities(id,slug,status,image_url,published_at,roles,primary_role) values(other_id,'wave-r1-other','published','/other-qa.webp',now(),'{creator}','creator');
 insert into public.celebrity_localizations(celebrity_id,locale,name,summary,image_alt) values(other_id,'ko','Other QA','QA','QA');
 insert into public.kyaa_wave_participants(app_user_id,name_encrypted,name_fingerprint)
 values(member_id,'v1.'||repeat('a',16)||'.'||repeat('b',22)||'.'||repeat('c',24),md5('wave_r1_private')||md5('wave_r1_private'));
 -- The home thread may already exist on a database that carries the real page; the sample thread then uses its own slug check below.
 insert into public.celebrity_notices(id,celebrity_id,slug,publication_status,published_at,ever_published_at) values
 (news_id,wave_id,'wave-r1-news','published',now(),now()),(other_notice_id,other_id,'wave-r1-other-notice','published',now(),now());
 select id into cheer_id from public.celebrity_notices where celebrity_id=wave_id and slug='wave-home-cheer';
 if cheer_id is null then
  cheer_id:='93630000-0000-4000-8000-000000000021';
  insert into public.celebrity_notices(id,celebrity_id,slug,publication_status,published_at,ever_published_at) values(cheer_id,wave_id,'wave-home-cheer','published',now(),now());
  insert into public.celebrity_notice_localizations(notice_id,locale,title,body_json) values(cheer_id,'ko','QA notice',jsonb_build_object('type','doc','content',jsonb_build_array()));
 end if;
 insert into public.celebrity_notice_localizations(notice_id,locale,title,body_json)
 select n,'ko','QA notice',jsonb_build_object('type','doc','content',jsonb_build_array(jsonb_build_object('type','paragraph','content',jsonb_build_array(jsonb_build_object('type','text','text','QA body')))))
 from unnest(array[news_id,other_notice_id]) n;
 insert into public.celebrity_notice_comments(id,notice_id,app_user_id,body,idempotency_key) values
 (cheer_comment,cheer_id,owner_id,'wave r1 home cheer comment',extensions.gen_random_uuid()),(other_comment,other_notice_id,owner_id,'other creator comment',extensions.gen_random_uuid());
 insert into public.content_assets(id,app_user_id,celebrity_id,storage_path,byte_size,width,height,sha256,uploaded_at,notice_id,post_id) values
 (img_news,owner_id,wave_id,'93630000-0000-4000-8000-000000000301/93630000-0000-4000-8000-000000000101.webp',1000,100,100,repeat('a',64),now(),news_id,null),
 (img_other,owner_id,other_id,'93630000-0000-4000-8000-000000000301/93630000-0000-4000-8000-000000000106.webp',1000,100,100,repeat('f',64),now(),other_notice_id,null);

 -- A guest and a signed-in reader who has not checked in read nothing of round 1.
 foreach who in array array[null::uuid, viewer_id] loop
  assert public.fan_web_content_target(who,'notice',news_id,'ko') is null,'published Wave notice is for participants';
  assert public.fan_web_content_target(who,'notice',cheer_id,'ko') is null,'home thread notice is for participants';
  assert public.fan_web_content_target(who,'notice_comment',cheer_comment,'ko') is null,'home thread comment is for participants';
  assert coalesce(public.read_celebrity_notice_comments('kyaa-wave-fanpage','wave-home-cheer',who,null,null,20,'ko')::text,'') not like '%wave r1 home cheer comment%','home thread is not readable';
  assert public.read_content_asset(who,img_news) is null,'photo of a Wave notice is for participants';
  -- Other creators are untouched.
  assert public.fan_web_content_target(who,'notice_comment',other_comment,'ko') is not null,'other creator threads stay public';
  assert public.read_content_asset(who,img_other) is not null,'other creator notice photo stays public';
 end loop;
 -- A checked-in participant reads them.
 assert public.fan_web_content_target(member_id,'notice',news_id,'ko') is not null,'participant reads the Wave notice';
 assert public.fan_web_content_target(member_id,'notice_comment',cheer_comment,'ko') is not null,'participant reads the home thread';
 assert public.read_celebrity_notice_comments('kyaa-wave-fanpage','wave-home-cheer',member_id,null,null,20,'ko')::text like '%wave r1 home cheer comment%','participant reads the home thread comments';
 assert public.read_content_asset(member_id,img_news) is not null,'participant reads the Wave notice photo';
 -- The 12/18 helper is gone.
 assert to_regprocedure('public.kyaa_wave_public_read(text,uuid)') is null,'public read helper is dropped';
end $$;
rollback;
\endif
