select current_database()='byus_clean' as is_disposable_clean_db \gset
\if :is_disposable_clean_db
begin;
-- Sample values only.
-- kyaa wave meeting home (12/18 decision: everything public except the participant space): the photos and videos attached to the published, public Wave
-- notices are readable without check-in. Participant posts, albums, drafts, members-only notices and unattached uploads stay closed, and other creators are untouched.
do $$
declare
 owner_id uuid:='92900000-0000-4000-8000-000000000001'; viewer_id uuid:='92900000-0000-4000-8000-000000000002';
 wave_id uuid; other_id uuid:='92900000-0000-4000-8000-000000000011';
 news_id uuid:='92900000-0000-4000-8000-000000000020'; draft_id uuid:='92900000-0000-4000-8000-000000000022'; members_id uuid:='92900000-0000-4000-8000-000000000023'; other_notice_id uuid:='92900000-0000-4000-8000-000000000024';
 post_id uuid:='92900000-0000-4000-8000-000000000030';
 img_news uuid:='92900000-0000-4000-8000-000000000101'; img_draft uuid:='92900000-0000-4000-8000-000000000102'; img_post uuid:='92900000-0000-4000-8000-000000000103';
 img_loose uuid:='92900000-0000-4000-8000-000000000104'; img_members uuid:='92900000-0000-4000-8000-000000000105'; img_other uuid:='92900000-0000-4000-8000-000000000106';
 vid_news uuid:='92900000-0000-4000-8000-000000000201'; vid_draft uuid:='92900000-0000-4000-8000-000000000202'; vid_post uuid:='92900000-0000-4000-8000-000000000203';
 album uuid:='92900000-0000-4000-8000-000000000204'; vid_members uuid:='92900000-0000-4000-8000-000000000205';
 who uuid;
begin
 insert into public.app_users(id,privy_user_id,verified_email) values(owner_id,'did:privy:wave-asset-owner','wave-asset-owner@example.test'),(viewer_id,'did:privy:wave-asset-viewer','wave-asset-viewer@example.test');
 select id into wave_id from public.celebrities where slug='kyaa-wave-fanpage';
 if wave_id is null then
  wave_id:='92900000-0000-4000-8000-000000000010';
  insert into public.celebrities(id,slug,status,image_url,published_at,roles,primary_role) values(wave_id,'kyaa-wave-fanpage','published','/wave-qa.webp',now(),'{brand}','brand');
  insert into public.celebrity_localizations(celebrity_id,locale,name,summary,image_alt) values(wave_id,'ko','Wave QA','QA','QA');
 end if;
 insert into public.celebrities(id,slug,status,image_url,published_at,roles,primary_role) values(other_id,'wave-asset-other','published','/other-qa.webp',now(),'{creator}','creator');
 insert into public.celebrity_localizations(celebrity_id,locale,name,summary,image_alt) values(other_id,'ko','Other QA','QA','QA');
 insert into public.celebrity_notices(id,celebrity_id,slug,publication_status,published_at,ever_published_at,visibility) values
 (news_id,wave_id,'wave-asset-news','published',now(),now(),'public'),(draft_id,wave_id,'wave-asset-draft','draft',null,null,'public'),
 (members_id,wave_id,'wave-asset-members','published',now(),now(),'members'),(other_notice_id,other_id,'wave-asset-other-notice','published',now(),now(),'public');
 insert into public.celebrity_notice_localizations(notice_id,locale,title,body_json)
 select n,'ko','QA notice',jsonb_build_object('type','doc','content',jsonb_build_array(jsonb_build_object('type','paragraph','content',jsonb_build_array(jsonb_build_object('type','text','text','QA body')))))
 from unnest(array[news_id,draft_id,members_id,other_notice_id]) n;
 insert into public.fan_posts(id,celebrity_id,app_user_id,body,idempotency_key,create_request_hash) values(post_id,wave_id,owner_id,'private wave body',extensions.gen_random_uuid(),'wave-asset');

 insert into public.content_assets(id,app_user_id,celebrity_id,storage_path,byte_size,width,height,sha256,uploaded_at,notice_id,post_id) values
 (img_news,owner_id,wave_id,'92900000-0000-4000-8000-000000000301/92900000-0000-4000-8000-000000000101.webp',1000,100,100,repeat('a',64),now(),news_id,null),
 (img_draft,owner_id,wave_id,'92900000-0000-4000-8000-000000000301/92900000-0000-4000-8000-000000000102.webp',1000,100,100,repeat('b',64),now(),draft_id,null),
 (img_post,owner_id,wave_id,'92900000-0000-4000-8000-000000000301/92900000-0000-4000-8000-000000000103.webp',1000,100,100,repeat('c',64),now(),null,post_id),
 (img_loose,owner_id,wave_id,'92900000-0000-4000-8000-000000000301/92900000-0000-4000-8000-000000000104.webp',1000,100,100,repeat('d',64),now(),null,null),
 (img_members,owner_id,wave_id,'92900000-0000-4000-8000-000000000301/92900000-0000-4000-8000-000000000105.webp',1000,100,100,repeat('e',64),now(),members_id,null),
 (img_other,owner_id,other_id,'92900000-0000-4000-8000-000000000301/92900000-0000-4000-8000-000000000106.webp',1000,100,100,repeat('f',64),now(),other_notice_id,null);
 -- Notice videos and the participant albums/posts: the attachment rows the public official reader and the member reader judge.
 insert into public.mobile_media_assets(id,app_user_id,kind,purpose,content_type,expected_byte_size,actual_byte_size,storage_path,thumbnail_path,request_id,request_hash,state,width,height,duration_seconds,attached_type,attached_id,access_scope,source_sha256) values
 (vid_news,owner_id,'video','official_post','video/mp4',1000,1000,'wave-asset/news.mp4','wave-asset/news.webp',extensions.gen_random_uuid(),'h1','ready',100,100,5,'notice',news_id,'notice',repeat('1',64)),
 (vid_draft,owner_id,'video','official_post','video/mp4',1000,1000,'wave-asset/draft.mp4','wave-asset/draft.webp',extensions.gen_random_uuid(),'h2','ready',100,100,5,'notice',draft_id,'notice',repeat('2',64)),
 (vid_members,owner_id,'video','official_post','video/mp4',1000,1000,'wave-asset/members.mp4','wave-asset/members.webp',extensions.gen_random_uuid(),'h5','ready',100,100,5,'notice',members_id,'notice',repeat('5',64)),
 (vid_post,owner_id,'video','wave_post','video/mp4',1000,1000,'wave-asset/post.mp4','wave-asset/post.webp',extensions.gen_random_uuid(),'h3','ready',100,100,5,'fan_post',post_id,'fan_post',repeat('3',64)),
 (album,owner_id,'image','wave_album','image/webp',1000,1000,'wave-asset/album/original.webp','wave-asset/album/thumb.webp',extensions.gen_random_uuid(),'h4','ready',100,100,null,null,null,'owner',repeat('4',64));

 foreach who in array array[null::uuid, viewer_id] loop
  -- Open: the attachments of the published public Wave notice, and another creator's public notice as before.
  assert public.read_content_asset(who,img_news) is not null,'photo of a public Wave notice is readable';
  assert public.read_content_asset(who,img_other) is not null,'other creator notice photo is unchanged';
  assert public.authorize_public_official_media_read(vid_news,'original') is not null,'video of a public Wave notice is readable';
  assert public.authorize_public_official_media_read(vid_news,'thumbnail') is not null,'poster of a public Wave notice video is readable';
  -- Closed: drafts, members-only notices (guest only), participant posts and albums, unattached uploads.
  assert public.read_content_asset(who,img_draft) is null,'photo of a draft Wave notice stays closed';
  assert public.read_content_asset(who,img_post) is null,'photo of a participant post stays closed';
  assert public.read_content_asset(who,img_loose) is null,'unattached upload stays closed';
  assert public.authorize_public_official_media_read(vid_draft,'original') is null,'video of a draft Wave notice stays closed';
  assert public.authorize_public_official_media_read(vid_post,'original') is null,'participant post video stays closed to the official reader';
  assert public.authorize_public_official_media_read(album,'original') is null,'participant album stays closed to the official reader';
  assert public.authorize_mobile_media_read(who,vid_post,'original') is null,'participant post video stays behind check-in';
  assert public.authorize_mobile_media_read(who,album,'original') is null,'participant album stays behind check-in';
  assert public.authorize_mobile_media_read(who,album,'thumbnail') is null,'participant album thumbnail stays behind check-in';
 end loop;
 assert public.read_content_asset(null,img_members) is null,'a guest does not read a members-only Wave notice photo';
 assert public.authorize_public_official_media_read(vid_members,'original') is null,'a guest does not read a members-only Wave notice video';
end $$;
rollback;
\endif
