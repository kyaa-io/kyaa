-- Disposable latest-chain database only. Fixtures roll back.
-- Previous / next post on a post detail: same page, latest order, the reader's own permission (the same judgment as
-- post_detail_more_privacy.sql). A guest and a signed-in non-member step over a members-only post; a passport holder does not.
begin;
do $$
declare
  creator uuid := 'fb200000-0000-4000-8000-000000000001';
  other_creator uuid := 'fb200000-0000-4000-8000-000000000011';
  author uuid := 'fb200000-0000-4000-8000-000000000002';
  member uuid := 'fb200000-0000-4000-8000-000000000003';
  outsider uuid := 'fb200000-0000-4000-8000-000000000004';
  first_post uuid := 'fb200000-0000-4000-8000-000000000005';
  members_post uuid := 'fb200000-0000-4000-8000-000000000006';
  middle_post uuid := 'fb200000-0000-4000-8000-000000000007';
  hidden_post uuid := 'fb200000-0000-4000-8000-000000000008';
  last_post uuid := 'fb200000-0000-4000-8000-000000000009';
  deleted_post uuid := 'fb200000-0000-4000-8000-000000000010';
  only_post uuid := 'fb200000-0000-4000-8000-000000000012';
  page jsonb;
  viewer uuid;
begin
  insert into public.app_users(id,privy_user_id,verified_email) values
    (author,'did:privy:nb-author','nb-author@example.test'),
    (member,'did:privy:nb-member','nb-member@example.test'),
    (outsider,'did:privy:nb-outsider','nb-outsider@example.test');
  insert into public.celebrities(id,slug,status,image_url,published_at,roles,primary_role) values
    (creator,'neighbor-privacy-qa','published','/images/creator.webp',now(),'{creator}','creator'),
    (other_creator,'neighbor-single-qa','published','/images/creator.webp',now(),'{creator}','creator');
  insert into public.celebrity_localizations(celebrity_id,locale,name,summary,image_alt) values
    (creator,'ko','이웃 글 시험','소개','사진'),(other_creator,'ko','한 글 시험','소개','사진');
  insert into public.fan_posts(id,celebrity_id,app_user_id,body,visibility,idempotency_key,create_request_hash,created_at,updated_at,hidden_at,deleted_at) values
    (first_post,creator,author,'first','public',extensions.gen_random_uuid(),'nb1',now()-interval '6 hours',now()-interval '6 hours',null,null),
    (members_post,creator,author,'members only title','members',extensions.gen_random_uuid(),'nb2',now()-interval '5 hours',now()-interval '5 hours',null,null),
    (middle_post,creator,author,'middle','public',extensions.gen_random_uuid(),'nb3',now()-interval '4 hours',now()-interval '4 hours',null,null),
    (hidden_post,creator,author,'hidden title','public',extensions.gen_random_uuid(),'nb4',now()-interval '3 hours',now()-interval '3 hours',now(),null),
    (last_post,creator,author,'last','public',extensions.gen_random_uuid(),'nb5',now()-interval '2 hours',now()-interval '2 hours',null,null),
    (deleted_post,creator,author,'deleted title','public',extensions.gen_random_uuid(),'nb6',now()-interval '1 hour',now()-interval '1 hour',null,now()),
    (only_post,other_creator,author,'only','public',extensions.gen_random_uuid(),'nb7',now()-interval '30 minutes',now()-interval '30 minutes',null,null);
  -- The passport row only has to satisfy the member check; its issuing chain is not under test.
  set local session_replication_role = replica;
  insert into public.fan_passports(id,app_user_id,celebrity_id,quiz_pass_id,blockchain_job_id,issued_at)
    values(extensions.gen_random_uuid(),member,creator,extensions.gen_random_uuid(),extensions.gen_random_uuid(),now());
  set local session_replication_role = origin;
  if not public.fan_web_is_member(member,creator) then raise exception 'fixture member is not a member'; end if;

  foreach viewer in array array[null,outsider] loop
    page := public.read_fan_post_neighbors(viewer,middle_post,'ko');
    if page#>>'{older,id}' is distinct from first_post::text or page#>>'{newer,id}' is distinct from last_post::text then
      raise exception 'neighbors for % must step over the members, hidden posts: %',coalesce(viewer::text,'guest'),page; end if;
    if page::text like '%members only title%' or page::text like '%hidden title%' then raise exception 'private title leaked: %',page; end if;
    page := public.read_fan_post_neighbors(viewer,first_post,'ko');
    if jsonb_typeof(page->'older') is distinct from 'null' or page#>>'{newer,id}' is distinct from middle_post::text then
      raise exception 'first post for %: %',coalesce(viewer::text,'guest'),page; end if;
    -- A post the viewer cannot read has no neighbor answer at all.
    if public.read_fan_post_neighbors(viewer,members_post,'ko') is not null then raise exception 'members post answered to %',coalesce(viewer::text,'guest'); end if;
  end loop;

  page := public.read_fan_post_neighbors(member,middle_post,'ko');
  if page#>>'{older,id}' is distinct from members_post::text or page#>>'{newer,id}' is distinct from last_post::text then
    raise exception 'passport holder must see the members post as the older one: %',page; end if;
  page := public.read_fan_post_neighbors(null,last_post,'ko');
  if jsonb_typeof(page->'newer') is distinct from 'null' or page#>>'{older,id}' is distinct from middle_post::text then
    raise exception 'last post (a deleted newer one is skipped): %',page; end if;
  page := public.read_fan_post_neighbors(null,only_post,'ko');
  if jsonb_typeof(page->'newer') is distinct from 'null' or jsonb_typeof(page->'older') is distinct from 'null' then
    raise exception 'a single post has no neighbors, and never another page''s post: %',page; end if;
  if public.read_fan_post_neighbors(null,hidden_post,'ko') is not null or public.read_fan_post_neighbors(null,deleted_post,'ko') is not null then
    raise exception 'hidden or deleted post answered'; end if;
  if has_function_privilege('anon','public.read_fan_post_neighbors(uuid,uuid,public.content_locale)','execute')
     or has_function_privilege('authenticated','public.read_fan_post_neighbors(uuid,uuid,public.content_locale)','execute')
     or not has_function_privilege('service_role','public.read_fan_post_neighbors(uuid,uuid,public.content_locale)','execute') then
    raise exception 'neighbor function grants are wrong'; end if;
end $$;
rollback;
